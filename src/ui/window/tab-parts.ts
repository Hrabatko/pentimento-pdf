// The parts of the window every document has of its own (spec 015): the pages,
// the list of thumbnails and the panel for hiding data. index.html has them
// once; each tab gets a copy. Only those of the shown tab are in the page, so
// their ids are there once and nothing in the other tabs can be reached.
import { element, elementIn } from "../elements.ts";
import { applyStaticTexts } from "../i18n.ts";

export interface TabParts {
	/** #viewer-container, what scrolls. */
	readonly viewer: HTMLDivElement;
	/** #viewer inside it, for pdf.js. */
	readonly pages: HTMLDivElement;
	readonly thumbnails: HTMLDivElement;
	readonly hidingPanel: HTMLElement;
}

const OUTER = ["viewer", "thumbnails", "hidingPanel"] as const;

/** What may be scrolled inside the parts. */
const SCROLLED = ".hiding-items, textarea, select";

const copyOf = <T extends HTMLElement>(original: T): T =>
	original.cloneNode(true) as T;

export class TabPlace {
	/** From index.html, never used: for copying and for a window without a document. */
	readonly #empty: TabParts = {
		viewer: element("viewer-container", HTMLDivElement),
		pages: element("viewer", HTMLDivElement),
		thumbnails: element("thumbnail-list", HTMLDivElement),
		hidingPanel: element("hiding-panel", HTMLElement),
	};
	#shown = this.#empty;
	/** An element out of the page forgets how far it was scrolled. */
	readonly #scrolled = new WeakMap<
		TabParts,
		ReadonlyMap<Element, readonly [left: number, top: number]>
	>();

	constructor() {
		// Scrollable areas must be focusable so that arrows, PageUp/PageDown,
		// Home/End and Delete work (accessibility: scrollable region focusable).
		this.#empty.viewer.tabIndex = 0;
		this.#empty.thumbnails.tabIndex = 0;
	}

	create(): TabParts {
		const { viewer, thumbnails, hidingPanel } = this.#empty;
		const copy = copyOf(viewer);
		return {
			viewer: copy,
			pages: elementIn(copy, "viewer", HTMLDivElement),
			thumbnails: copyOf(thumbnails),
			hidingPanel: copyOf(hidingPanel),
		};
	}

	/** null = no document is open. */
	show(parts: TabParts | null): void {
		const shown = parts ?? this.#empty;
		if (shown === this.#shown) {
			return;
		}
		this.#scrolled.set(this.#shown, this.#placesIn(this.#shown));
		for (const part of OUTER) {
			// The language may have changed since it was in the page (011).
			applyStaticTexts(shown[part]);
			this.#shown[part].replaceWith(shown[part]);
		}
		this.#shown = shown;
		for (const [each, [left, top]] of this.#scrolled.get(shown) ?? []) {
			each.scrollLeft = left;
			each.scrollTop = top;
		}
	}

	#placesIn(parts: TabParts): Map<Element, readonly [number, number]> {
		const all = OUTER.flatMap((part) => [
			parts[part],
			...parts[part].querySelectorAll(SCROLLED),
		]);
		return new Map(
			all.map((each) => [each, [each.scrollLeft, each.scrollTop]]),
		);
	}
}
