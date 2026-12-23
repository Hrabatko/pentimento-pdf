// What a reader draws on the pages of a PDF (through pdf.js), for tests that
// an edit left the other pages as they were.
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export interface PageDrawing {
	/** Size and position of the page: left, bottom, right, top. */
	readonly view: readonly number[];
	readonly rotate: number;
	/** The drawing commands, including those of nested objects. */
	readonly operators: readonly number[];
	readonly text: readonly string[];
	readonly annotations: number;
}

export async function drawings(bytes: Uint8Array): Promise<PageDrawing[]> {
	const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
	try {
		const doc = await task.promise;
		const pages: PageDrawing[] = [];
		for (let i = 1; i <= doc.numPages; i++) {
			const page = await doc.getPage(i);
			const operators = await page.getOperatorList();
			const { items } = await page.getTextContent();
			pages.push({
				view: page.view,
				rotate: page.rotate,
				operators: operators.fnArray,
				text: items.map((item) => ("str" in item ? item.str : "")),
				annotations: (await page.getAnnotations()).length,
			});
		}
		return pages;
	} finally {
		await task.destroy();
	}
}
