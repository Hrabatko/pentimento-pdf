// Draws pages by pdf.js for hiding personal data (spec 027): pictures are read
// by letting it draw them, and a page that can't be cleaned part by part is
// turned into a picture. Works also in Node.js, for the tests.
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Pixels } from "../../core/hiding/pictures.ts";

export interface Surface {
	readonly canvas: HTMLCanvasElement;
	readonly context: CanvasRenderingContext2D;
}

/** pdf.js draws comments and fields itself; the copy has none of them. */
const WITHOUT_ANNOTATIONS = 0;

/**
 * Draws the page (from 0) without its rotation, so many points of the picture
 * for a point of the page.
 */
export async function drawPage(
	pdf: PDFDocumentProxy,
	index: number,
	scale: number,
	onPaper: boolean,
	surfaceOf: (width: number, height: number) => Surface,
): Promise<Pixels> {
	const page = await pdf.getPage(index + 1);
	const viewport = page.getViewport({
		// pdf.js makes a page with larger units (14.11) larger.
		scale: scale / page.userUnit,
		rotation: 0,
	});
	const width = Math.max(1, Math.round(viewport.width));
	const height = Math.max(1, Math.round(viewport.height));
	const { canvas, context } = surfaceOf(width, height);
	try {
		await page.render({
			canvas,
			canvasContext: context,
			viewport,
			annotationMode: WITHOUT_ANNOTATIONS,
			background: onPaper ? "#fff" : "rgba(0, 0, 0, 0)",
			// Printing doesn't wait until the window is seen.
			intent: onPaper ? "display" : "print",
		}).promise;
		return context.getImageData(0, 0, width, height);
	} finally {
		page.cleanup();
		// The memory is given back right away, not only some time later.
		canvas.width = 0;
		canvas.height = 0;
	}
}
