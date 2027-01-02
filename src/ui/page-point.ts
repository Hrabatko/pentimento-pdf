// Where on a page the user clicked (specs 006, 012, 020). The place comes from
// the page itself, not from its picture: a page just being redrawn has no
// picture yet and the click would be lost (2026-12-26).
import type { PageViewport } from "pdfjs-dist";
import type { PdfView } from "./pdf-view.ts";

export type ClickPoint = Pick<MouseEvent, "clientX" | "clientY" | "target">;

export interface PagePoint {
	/** From 0. */
	readonly pageIndex: number;
	readonly pageElement: HTMLElement;
	readonly viewport: PageViewport;
	readonly pdfX: number;
	readonly pdfY: number;
}

/** The left top corner of the page in the window, inside its border. */
export function pageCorner(pageElement: HTMLElement): { x: number; y: number } {
	const { left, top } = pageElement.getBoundingClientRect();
	return { x: left + pageElement.clientLeft, y: top + pageElement.clientTop };
}

/** Is it a field that is filled in on the page (026)? */
export const isInForm = (target: EventTarget | null): boolean =>
	target instanceof Element && target.closest(".form-layer") !== null;

/** Is it an open field for the text of the page, or its bar (006, 018, 020)? */
export const isInTextField = (target: EventTarget | null): boolean =>
	target instanceof Element &&
	target.closest(".text-line-editor, .text-paragraph-editor, .text-add-box") !==
		null;

/** Is it the frame of the selected signature (012)? */
export const isInSignature = (target: EventTarget | null): boolean =>
	target instanceof Element && target.closest(".signature-frame") !== null;

const pageOf = (element: Element): HTMLElement | null =>
	element.closest<HTMLElement>(".page");

/**
 * The clicked page and the place on it; null = outside the pages of the view
 * (also when another document is shown meanwhile, 015).
 */
export function pagePoint(view: PdfView, event: ClickPoint): PagePoint | null {
	const { target, clientX, clientY } = event;
	const pageElement =
		target instanceof Element && view.scrollContainer.contains(target)
			? isInForm(target)
				? // The fields lie over the pages, not in them.
					(document
						.elementsFromPoint(clientX, clientY)
						.map(pageOf)
						.find((page) => page !== null) ?? null)
				: pageOf(target)
			: null;
	const number = Number(pageElement?.dataset["pageNumber"]);
	if (pageElement === null || !Number.isInteger(number)) {
		return null;
	}
	const viewport = view.pageViewport(number - 1);
	if (viewport === null) {
		return null;
	}
	const { x, y } = pageCorner(pageElement);
	const [pdfX = 0, pdfY = 0] = viewport.convertToPdfPoint(
		clientX - x,
		clientY - y,
	);
	return { pageIndex: number - 1, pageElement, viewport, pdfX, pdfY };
}
