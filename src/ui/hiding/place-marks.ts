// Marks over the pages: what will be hidden, what is only similar and what the
// user leaves visible (spec 027). In parts of the page, so that they fit at any
// zoom; pdf.js removes them whenever it draws the page again.
import type { Tone } from "../../core/hiding/tones.ts";
import type { Box } from "../../core/text/geometry.ts";
import { screenBox } from "../change-highlight.ts";
import type { PdfView } from "../pdf-view.ts";

export interface PageMark {
	/** The same for the same place. */
	readonly id: string;
	/** The page from 0. */
	readonly page: number;
	/** One box for every row it is in, on the page. */
	readonly boxes: readonly Box[];
	readonly look: "hidden" | "similar" | "visible" | "black";
	/** The colour of what will be hidden (028). */
	readonly tone?: Tone;
}

const percent = (part: number, whole: number): string =>
	`${(100 * part) / whole}%`;

export class PlaceMarks {
	readonly #view: PdfView;
	#places = new Map<number, PageMark[]>();
	/** The place the user went to. */
	#current: string | null = null;

	constructor(view: PdfView) {
		this.#view = view;
	}

	/** Shows these places instead of the ones before. */
	show(places: Iterable<PageMark>): void {
		this.#places = Map.groupBy(places, ({ page }) => page);
		for (const layer of this.#layers()) {
			layer.remove();
		}
		for (const page of this.#places.keys()) {
			if (this.#isDrawn(page)) {
				this.drawPage(page);
			}
		}
	}

	clear(): void {
		this.#current = null;
		this.show([]);
	}

	/** pdf.js has just drawn the page. */
	drawPage(page: number): void {
		const places = this.#places.get(page);
		const element = this.#view.pageElement(page);
		const viewport = this.#view.pageViewport(page);
		element?.querySelector(":scope > .hiding-marks")?.remove();
		if (places === undefined || element === null || viewport === null) {
			return;
		}
		const layer = document.createElement("div");
		layer.className = "hiding-marks";
		for (const { id, boxes, look, tone } of places) {
			for (const box of boxes) {
				const { left, top, width, height } = screenBox(viewport, box);
				const mark = document.createElement("div");
				mark.className = `hiding-mark is-${look} tone-${tone ?? "none"}`;
				mark.classList.toggle("is-current", id === this.#current);
				mark.dataset["place"] = id;
				Object.assign(mark.style, {
					left: percent(left, viewport.width),
					top: percent(top, viewport.height),
					width: percent(width, viewport.width),
					height: percent(height, viewport.height),
				});
				layer.append(mark);
			}
		}
		element.append(layer);
	}

	/** The mark at the point of the page; what will be hidden goes first. */
	at(page: number, x: number, y: number): PageMark | null {
		const found = (this.#places.get(page) ?? []).filter(({ boxes }) =>
			boxes.some(
				([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1,
			),
		);
		return found.find(({ look }) => look !== "visible") ?? found[0] ?? null;
	}

	/** No place is the current one any more. */
	leave(): void {
		this.#current = null;
		for (const mark of this.#view.scrollContainer.querySelectorAll(
			".hiding-mark.is-current",
		)) {
			mark.classList.remove("is-current");
		}
	}

	/** Goes to the place; the view moves only when the place isn't seen. */
	goTo({ page, id }: Pick<PageMark, "page" | "id">): void {
		this.leave();
		this.#current = id;
		this.drawPage(page);
		const mark = this.#view
			.pageElement(page)
			?.querySelector(".hiding-mark.is-current");
		if (mark != null && !this.#isInView(mark)) {
			mark.scrollIntoView({ block: "center", inline: "nearest" });
		}
	}

	/** Does the user see the place, or at least a row of it? */
	isSeen({ page, id }: Pick<PageMark, "page" | "id">): boolean {
		const marks =
			this.#view
				.pageElement(page)
				?.querySelectorAll<HTMLElement>(".hiding-mark") ?? [];
		return [...marks].some(
			(mark) => mark.dataset["place"] === id && this.#isInView(mark),
		);
	}

	#isInView(mark: Element): boolean {
		const box = mark.getBoundingClientRect();
		const seen = this.#view.scrollContainer.getBoundingClientRect();
		return (
			box.top >= seen.top &&
			box.bottom <= seen.bottom &&
			box.left >= seen.left &&
			box.right <= seen.right
		);
	}

	#layers(): NodeListOf<Element> {
		return this.#view.scrollContainer.querySelectorAll(".hiding-marks");
	}

	#isDrawn(page: number): boolean {
		return this.#view.pageElement(page)?.querySelector("canvas") != null;
	}
}
