// Marks a rectangle of a page to be black (spec 027): by dragging the mouse, or
// by the keyboard – then the rectangle appears in the middle of what is seen of
// the page and arrows move it. One rectangle at a time, then the tool turns off,
// so that text can be marked again.
import type { Box } from "../../core/text/geometry.ts";
import { tr } from "../i18n.ts";
import type { PdfView } from "../pdf-view.ts";

export interface AreaToolDeps {
	readonly view: PdfView;
	/** The page (from 0) and the rectangle in its coordinates. */
	onArea(page: number, box: Box): void;
	/** Turned on or off; also when nothing was marked. */
	onChange(isActive: boolean): void;
}

/** A rectangle in parts of the shown page, so that it stays at any zoom. */
interface Part {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** Less is a click, not a rectangle (points of the screen). */
const SMALLEST = 4;
/** How far one press of an arrow moves (points of the screen). */
const STEP = 4;
/** The first rectangle of the keyboard (points of the screen). */
const FIRST_WIDTH = 160;
const FIRST_HEIGHT = 48;

const between = (value: number, low: number, high: number): number =>
	Math.min(Math.max(value, low), Math.max(low, high));

const percent = (part: number): string => `${100 * part}%`;

export class AreaTool {
	readonly #deps: AreaToolDeps;
	/** Covers the page the rectangle is on. */
	readonly #layer = document.createElement("div");
	readonly #frame = document.createElement("div");
	#isActive = false;
	/** The page the rectangle is on (from 0). */
	#page: number | null = null;
	#part: Part | null = null;
	/** Where the dragging has started, in parts of the page. */
	#start: readonly [number, number] | null = null;

	constructor(deps: AreaToolDeps) {
		this.#deps = deps;
		this.#layer.className = "hiding-area-layer";
		this.#frame.className = "hiding-area-frame";
		this.#layer.append(this.#frame);
		this.#frame.addEventListener("keydown", (event) => this.#onKey(event));
		this.#listen(deps.view.scrollContainer);
	}

	get isActive(): boolean {
		return this.#isActive;
	}

	/** `byKeyboard` = shows a rectangle to be moved by the arrows. */
	start(byKeyboard: boolean): void {
		this.cancel();
		this.#isActive = true;
		this.#deps.view.scrollContainer.classList.add("hiding-area-tool");
		this.#deps.onChange(true);
		if (byKeyboard) {
			this.#showForKeyboard();
		}
	}

	cancel(): void {
		if (!this.#isActive) {
			return;
		}
		this.#isActive = false;
		this.#page = null;
		this.#part = null;
		this.#start = null;
		this.#layer.remove();
		this.#deps.view.scrollContainer.classList.remove("hiding-area-tool");
		this.#deps.onChange(false);
	}

	/** pdf.js has drawn the page again and removed what was over it. */
	pageDrawn(page: number): void {
		if (page === this.#page && !this.#layer.isConnected) {
			const hadKeyboard = this.#start === null;
			this.#deps.view.pageElement(page)?.append(this.#layer);
			if (hadKeyboard) {
				this.#frame.focus({ preventScroll: true });
			}
		}
	}

	#listen(container: HTMLElement): void {
		// Captured before a text is selected or a signature chosen.
		const capture = (
			type: "pointerdown" | "pointermove" | "pointerup",
			run: (event: PointerEvent) => void,
		): void =>
			container.addEventListener(
				type,
				(event) => {
					if (this.#isActive) {
						event.stopPropagation();
						run(event);
					}
				},
				true,
			);
		capture("pointerdown", (event) => {
			if (event.button !== 0) {
				return;
			}
			event.preventDefault();
			this.#startDragging(event);
			if (this.#start !== null) {
				container.setPointerCapture(event.pointerId);
			}
		});
		capture("pointermove", (event) => this.#drag(event));
		capture("pointerup", (event) => {
			if (this.#start !== null) {
				this.#drag(event);
				this.#start = null;
				this.#finish();
			}
		});
		container.addEventListener("pointercancel", () => {
			if (this.#start !== null) {
				this.cancel();
			}
		});
	}

	#startDragging(event: PointerEvent): void {
		const { target } = event;
		const page =
			target instanceof Element ? target.closest<HTMLElement>(".page") : null;
		const index = Number(page?.dataset["pageNumber"]) - 1;
		if (page === null || !(index >= 0)) {
			return;
		}
		this.#page = index;
		page.append(this.#layer);
		// Only the keyboard needs to come to the rectangle.
		this.#frame.removeAttribute("tabindex");
		const start = this.#partOf(event);
		this.#start = start;
		this.#show({ left: start[0], top: start[1], width: 0, height: 0 });
	}

	#drag(event: PointerEvent): void {
		if (this.#start === null) {
			return;
		}
		const [ax, ay] = this.#start;
		const [bx, by] = this.#partOf(event);
		this.#show({
			left: Math.min(ax, bx),
			top: Math.min(ay, by),
			width: Math.abs(bx - ax),
			height: Math.abs(by - ay),
		});
	}

	/** The place of the mouse, never outside the page. */
	#partOf({ clientX, clientY }: PointerEvent): readonly [number, number] {
		const page = this.#layer.getBoundingClientRect();
		return [
			between((clientX - page.left) / page.width, 0, 1),
			between((clientY - page.top) / page.height, 0, 1),
		];
	}

	#showForKeyboard(): void {
		const { view } = this.#deps;
		const index = view.currentPage - 1;
		const element = view.pageElement(index);
		if (element === null) {
			this.cancel();
			return;
		}
		this.#page = index;
		element.append(this.#layer);
		const page = this.#layer.getBoundingClientRect();
		const seen = view.scrollContainer.getBoundingClientRect();
		const [width, height] = [
			Math.min(FIRST_WIDTH / page.width, 1),
			Math.min(FIRST_HEIGHT / page.height, 1),
		];
		const middle = (a0: number, a1: number, b0: number, b1: number): number =>
			((Math.max(a0, b0) + Math.min(a1, b1)) / 2 - a0) / (a1 - a0);
		this.#show({
			left: between(
				middle(page.left, page.right, seen.left, seen.right) - width / 2,
				0,
				1 - width,
			),
			top: between(
				middle(page.top, page.bottom, seen.top, seen.bottom) - height / 2,
				0,
				1 - height,
			),
			width,
			height,
		});
		this.#frame.tabIndex = 0;
		this.#frame.setAttribute("role", "group");
		this.#frame.setAttribute("aria-label", tr("hide.area.frame"));
		this.#frame.focus();
	}

	#show(part: Part): void {
		this.#part = part;
		Object.assign(this.#frame.style, {
			left: percent(part.left),
			top: percent(part.top),
			width: percent(part.width),
			height: percent(part.height),
		});
	}

	#onKey(event: KeyboardEvent): void {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			event.stopPropagation();
			this.#finish();
			return;
		}
		const directions: Readonly<Record<string, readonly [number, number]>> = {
			ArrowLeft: [-1, 0],
			ArrowRight: [1, 0],
			ArrowUp: [0, -1],
			ArrowDown: [0, 1],
		};
		const direction = directions[event.key];
		if (direction === undefined || this.#part === null) {
			return;
		}
		// Otherwise the document would scroll.
		event.preventDefault();
		event.stopPropagation();
		const page = this.#layer.getBoundingClientRect();
		const [dx, dy] = [
			(direction[0] * STEP) / page.width,
			(direction[1] * STEP) / page.height,
		];
		const { left, top, width, height } = this.#part;
		this.#show(
			event.shiftKey
				? {
						left,
						top,
						width: between(width + dx, STEP / page.width, 1 - left),
						height: between(height + dy, STEP / page.height, 1 - top),
					}
				: {
						left: between(left + dx, 0, 1 - width),
						top: between(top + dy, 0, 1 - height),
						width,
						height,
					},
		);
		this.#frame.scrollIntoView({ block: "nearest", inline: "nearest" });
	}

	#finish(): void {
		const page = this.#page;
		const part = this.#part;
		const viewport = page === null ? null : this.#deps.view.pageViewport(page);
		if (page === null || part === null || viewport === null) {
			return;
		}
		const { left, top, width, height } = part;
		const size = this.#layer.getBoundingClientRect();
		if (width * size.width < SMALLEST || height * size.height < SMALLEST) {
			// Only a click: the tool waits for a real rectangle.
			this.#page = null;
			this.#part = null;
			this.#layer.remove();
			return;
		}
		const point = (x: number, y: number): number[] =>
			viewport
				.convertToPdfPoint(x * viewport.width, y * viewport.height)
				.map(Number);
		const [ax = 0, ay = 0] = point(left, top);
		const [bx = 0, by = 0] = point(left + width, top + height);
		this.cancel();
		this.#deps.onArea(page, [
			Math.min(ax, bx),
			Math.min(ay, by),
			Math.max(ax, bx),
			Math.max(ay, by),
		]);
	}
}
