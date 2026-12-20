// Which page is "current" while the user scrolls (spec 002): the page number
// in the toolbar and the selected thumbnail follow it.

/** Vertical place of a page in the scrolled content (pages in order). */
export interface PageSpan {
	readonly top: number;
	readonly bottom: number;
}

/**
 * The current page (from 1) by the scroll position. It is the page at a line
 * that moves from the top edge of the window (start of the document) to its
 * bottom edge (end): so every page gets its turn, even when several small ones
 * fit into the window at once, and at the end it is always the last one.
 */
export function pageAtScroll(
	pages: readonly PageSpan[],
	scrollTop: number,
	viewHeight: number,
	contentHeight: number,
): number {
	const range = contentHeight - viewHeight;
	const progress = range > 0 ? Math.min(1, Math.max(0, scrollTop / range)) : 0;
	const line = scrollTop + progress * viewHeight;
	let current = 1;
	pages.forEach((page, index) => {
		if (page.top <= line) {
			current = index + 1;
		}
	});
	return current;
}
