// Reads the copy without personal data (027) by pdf.js, which knows nothing
// about how the copy was made. A mistake in our own reading of the document
// therefore can't hide that some of the data stayed in the copy.
import type { PDFDocumentProxy } from "pdfjs-dist";

/** Rows further apart than this (in heights of the letters) don't belong together. */
const MAX_ROW_GAP = 3;

/**
 * Texts of the pages, each in pieces that belong together. The pieces follow
 * each other in the order they were drawn, not as they are read.
 */
export async function readByPdfJs(
	pdf: PDFDocumentProxy,
	onPage: () => Promise<boolean> = async () => true,
): Promise<string[][] | null> {
	const pages: string[][] = [];
	for (let number = 1; number <= pdf.numPages; number++) {
		if (!(await onPage())) {
			return null;
		}
		const page = await pdf.getPage(number);
		const { items } = await page.getTextContent();
		page.cleanup();
		const pieces: string[] = [];
		let piece = "";
		let previous: { x: number; y: number; height: number } | null = null;
		for (const item of items) {
			if (!("str" in item)) {
				continue;
			}
			const [x, y] = [Number(item.transform[4]), Number(item.transform[5])];
			if (item.str !== "") {
				const place = { x, y, height: item.height };
				if (previous !== null && !areTogether(previous, place)) {
					pieces.push(piece);
					piece = "";
				}
				previous = place;
			}
			piece += item.str + (item.hasEOL ? "\n" : "");
		}
		pieces.push(piece);
		pages.push(pieces);
	}
	return pages;
}

interface Place {
	readonly x: number;
	readonly y: number;
	readonly height: number;
}

/** In one row (also a turned one), or in rows close to each other. */
function areTogether(a: Place, b: Place): boolean {
	const near = MAX_ROW_GAP * Math.max(a.height, b.height, 1);
	return Math.abs(a.x - b.x) <= near || Math.abs(a.y - b.y) <= near;
}
