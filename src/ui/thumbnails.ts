// The page thumbnail panel (spec 003). Thumbnails are drawn only when they are
// visible in the panel, so that a document with many pages opens just as fast.
// The panel only shows state and reports user actions; selection logic is in
// the core.
import {
	AnnotationMode,
	AnnotationType,
	type PageViewport,
	type PDFDocumentProxy,
	type PDFPageProxy,
} from "pdfjs-dist";
import type { Selection } from "../core/page-selection.ts";
import { annotationsOf, prepareValues } from "./annotation-data.ts";
import { paintFields } from "./forms/field-paint.ts";
import { onLanguageChange, tr } from "./i18n.ts";
import { NOTE_ICON_SIZE, NOTE_ICON_URL } from "./note-icon.ts";

const THUMB_WIDTH = 120;
const DRAG_TYPE = "application/x-pdf-editor-pages";
/** Filling in a form: thumbnails wait until the user pauses (ms). */
const REDRAW_DELAY = 400;

const pageLabel = (index: number): string =>
	tr("thumbnails.page", { number: index + 1 });

/**
 * Icons of notes without a picture in the file; on the page pdf.js draws them
 * outside the canvas (023). They keep upright on a turned page.
 */
async function drawNoteIcons(
	page: PDFPageProxy,
	canvas: HTMLCanvasElement,
	viewport: PageViewport,
	ratio: number,
): Promise<void> {
	const notes = (await annotationsOf(page)).filter(
		({ type, hasAppearance, hidden }) =>
			type === AnnotationType.TEXT && !hasAppearance && !hidden,
	);
	const context = canvas.getContext("2d");
	if (notes.length === 0 || context === null) {
		return;
	}
	const icon = new Image();
	icon.src = NOTE_ICON_URL;
	await icon.decode();
	const size = NOTE_ICON_SIZE * viewport.scale * ratio;
	for (const { rect } of notes) {
		const [x = 0, y = 0] = viewport.convertToViewportPoint(rect[0], rect[3]);
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.drawImage(icon, x * ratio, y * ratio, size, size);
	}
}

export interface ThumbnailCallbacks {
	/** A click on a thumbnail (with modifiers for selection). */
	onClick(index: number, modifiers: { ctrl: boolean; shift: boolean }): void;
	/** The selected pages were dragged to `target` (gap index). */
	onMove(target: number): void;
	/** Right mouse button on a thumbnail. */
	onContextMenu(index: number, x: number, y: number): void;
}

export class ThumbnailPanel {
	private readonly list: HTMLElement;
	private readonly callbacks: ThumbnailCallbacks;
	private document: PDFDocumentProxy | null = null;
	private items: HTMLElement[] = [];
	private observer: IntersectionObserver | null = null;
	private readonly dropMarker: HTMLElement;
	private dragging = false;
	/** Pages to be drawn again, once the timer ends (026). */
	private readonly changed = new Set<number>();
	private redrawTimer: ReturnType<typeof setTimeout> | null = null;
	private renders = 0;

	constructor(
		list: HTMLElement,
		callbacks: ThumbnailCallbacks,
		closed: AbortSignal,
	) {
		this.list = list;
		this.callbacks = callbacks;
		this.dropMarker = document.createElement("div");
		this.dropMarker.className = "drop-marker";
		this.dropMarker.hidden = true;
		this.listenForDrag();
		onLanguageChange(() => this.relabel(), closed);
		closed.addEventListener("abort", () => this.observer?.disconnect());
	}

	/** Thumbnail names for screen readers in the new language (011). */
	private relabel(): void {
		this.items.forEach((item, index) => {
			item.setAttribute("aria-label", pageLabel(index));
		});
	}

	/** A new or edited document: thumbnails are created again. */
	setDocument(pdf: PDFDocumentProxy, aspectHint: number): void {
		this.observer?.disconnect();
		this.changed.clear();
		this.document = pdf;
		this.list.replaceChildren();
		this.items = [];
		this.observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting && entry.target instanceof HTMLElement) {
						void this.render(entry.target);
					}
				}
			},
			{ root: this.list, rootMargin: "300px 0px" },
		);
		for (let index = 0; index < pdf.numPages; index++) {
			const item = this.createItem(index, aspectHint);
			this.items.push(item);
			this.list.append(item);
			this.observer.observe(item);
		}
		this.list.append(this.dropMarker);
	}

	/** Values in the fields of the pages have changed (026). */
	redrawSoon(indices: readonly number[]): void {
		for (const index of indices) {
			this.changed.add(index);
		}
		if (this.redrawTimer !== null) {
			clearTimeout(this.redrawTimer);
		}
		this.redrawTimer = setTimeout(() => {
			this.redrawTimer = null;
			for (const index of this.changed) {
				const item = this.items[index];
				if (item?.dataset["rendered"] !== undefined) {
					delete item.dataset["rendered"];
					// Observing again reports a visible one; the others wait their turn.
					this.observer?.unobserve(item);
					this.observer?.observe(item);
				}
			}
			this.changed.clear();
		}, REDRAW_DELAY);
	}

	setSelection(selection: Selection): void {
		const selected = new Set(selection.selected);
		this.items.forEach((item, index) => {
			const isSelected = selected.has(index);
			item.classList.toggle("selected", isSelected);
			item.setAttribute("aria-selected", String(isSelected));
		});
	}

	/** A brief highlight of thumbnails (009); an empty list cancels the highlight. */
	flash(indices: readonly number[], className: string): void {
		const marked = new Set(indices);
		this.items.forEach((item, index) => {
			item.classList.toggle(className, marked.has(index));
		});
		const first = this.items[indices[0] ?? -1];
		if (first !== undefined && !this.dragging) {
			first.scrollIntoView({ block: "nearest" });
		}
	}

	setCurrentPage(index: number): void {
		this.items.forEach((item, i) => {
			item.classList.toggle("current", i === index);
		});
		const item = this.items[index];
		if (item !== undefined && !this.dragging) {
			item.scrollIntoView({ block: "nearest" });
		}
	}

	private createItem(index: number, aspectHint: number): HTMLElement {
		const item = document.createElement("div");
		item.className = "thumb";
		item.setAttribute("role", "option");
		item.setAttribute("aria-selected", "false");
		item.setAttribute("aria-label", pageLabel(index));
		item.dataset["index"] = String(index);
		item.draggable = true;

		const canvas = document.createElement("canvas");
		canvas.style.width = `${THUMB_WIDTH}px`;
		canvas.style.height = `${Math.round(THUMB_WIDTH * aspectHint)}px`;
		const label = document.createElement("span");
		label.className = "thumb-number";
		label.textContent = String(index + 1);
		item.append(canvas, label);

		item.addEventListener("click", (event) => {
			this.callbacks.onClick(index, {
				ctrl: event.ctrlKey || event.metaKey,
				shift: event.shiftKey,
			});
		});
		item.addEventListener("contextmenu", (event) => {
			event.preventDefault();
			this.callbacks.onContextMenu(index, event.clientX, event.clientY);
		});
		item.addEventListener("dragstart", (event) => {
			this.dragging = true;
			event.dataTransfer?.setData(DRAG_TYPE, String(index));
			if (event.dataTransfer !== null) {
				event.dataTransfer.effectAllowed = "move";
			}
			// The selection is dragged; when the thumbnail isn't selected, select it first.
			if (!item.classList.contains("selected")) {
				this.callbacks.onClick(index, { ctrl: false, shift: false });
			}
		});
		item.addEventListener("dragend", () => {
			this.dragging = false;
			this.hideMarker();
		});
		return item;
	}

	private async render(item: HTMLElement): Promise<void> {
		const pdf = this.document;
		const index = Number(item.dataset["index"]);
		const canvas = item.querySelector("canvas");
		if (pdf === null || canvas === null || item.dataset["rendered"]) {
			return;
		}
		const render = String(++this.renders);
		item.dataset["rendered"] = render;
		const isCurrent = (): boolean =>
			pdf === this.document && item.dataset["rendered"] === render;
		try {
			const page = await pdf.getPage(index + 1);
			await prepareValues(pdf, index);
			if (!isCurrent()) {
				return;
			}
			const base = page.getViewport({ scale: 1 });
			const ratio = window.devicePixelRatio || 1;
			const viewport = page.getViewport({ scale: THUMB_WIDTH / base.width });
			// Aside, so that the thumbnail doesn't blink while a form is filled in.
			const drawn = document.createElement("canvas");
			drawn.width = Math.round(viewport.width * ratio);
			drawn.height = Math.round(viewport.height * ratio);
			await page.render({
				canvas: drawn,
				viewport,
				transform: [ratio, 0, 0, ratio, 0, 0],
				// The same as on the page (pdf-view.ts).
				annotationMode: AnnotationMode.ENABLE_STORAGE,
			}).promise;
			await paintFields(pdf, index, drawn, viewport, ratio);
			await drawNoteIcons(page, drawn, viewport, ratio);
			if (isCurrent()) {
				canvas.width = drawn.width;
				canvas.height = drawn.height;
				canvas.style.height = `${Math.round(viewport.height)}px`;
				canvas.getContext("2d")?.drawImage(drawn, 0, 0);
			}
		} catch {
			// The thumbnail failed (e.g. the document changed meanwhile); try again next time.
			if (isCurrent()) {
				delete item.dataset["rendered"];
			}
		}
	}

	/** Gap index by the mouse position: before the thumbnail, or after it. */
	private gapAt(clientY: number): number {
		for (let index = 0; index < this.items.length; index++) {
			const item = this.items[index];
			if (item === undefined) {
				continue;
			}
			const rect = item.getBoundingClientRect();
			if (clientY < rect.top + rect.height / 2) {
				return index;
			}
		}
		return this.items.length;
	}

	private listenForDrag(): void {
		this.list.addEventListener("dragover", (event) => {
			if (!event.dataTransfer?.types.includes(DRAG_TYPE)) {
				return;
			}
			event.preventDefault();
			event.dataTransfer.dropEffect = "move";
			this.showMarker(this.gapAt(event.clientY));
		});
		this.list.addEventListener("dragleave", (event) => {
			if (
				event.relatedTarget instanceof Node &&
				this.list.contains(event.relatedTarget)
			) {
				return;
			}
			this.hideMarker();
		});
		this.list.addEventListener("drop", (event) => {
			if (!event.dataTransfer?.types.includes(DRAG_TYPE)) {
				return;
			}
			event.preventDefault();
			// Must not reach the handler for files dragged from File Explorer.
			event.stopPropagation();
			// The place by the position at drop (the panel may have scrolled while dragging).
			const target = this.gapAt(event.clientY);
			this.hideMarker();
			this.dragging = false;
			this.callbacks.onMove(target);
		});
	}

	private showMarker(gap: number): void {
		const before = this.items[gap];
		const last = this.items.at(-1);
		const top =
			before !== undefined
				? before.offsetTop - 4
				: last !== undefined
					? last.offsetTop + last.offsetHeight + 2
					: 0;
		this.dropMarker.style.top = `${top}px`;
		this.dropMarker.hidden = false;
	}

	private hideMarker(): void {
		this.dropMarker.hidden = true;
	}
}
