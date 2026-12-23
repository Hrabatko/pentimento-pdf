// Protecting what the app adds to a page (a signature 012, text 020,
// recognised text 008) from the page's own content: that may leave a
// transformation set, "q" open or have an extra "Q", and the added drawing
// would land elsewhere and in a different size (finding Z-008).
import {
	PDFArray,
	type PDFContext,
	type PDFDict,
	PDFName,
	type PDFPage,
	PDFRef,
	PDFStream,
} from "@cantoo/pdf-lib";
import {
	ContentSyntaxError,
	parseContentStream,
} from "./text/content-stream.ts";
import { pageContent } from "./text/content-units.ts";

/** Marks the wrapping layers; removed on saving (freezeSignatures). */
export const KEY_WRAP = PDFName.of("PentimentoWrap");

/** The page's drawing layers (Contents is one layer or an array of layers). */
export function contentRefs(page: PDFPage): PDFRef[] {
	const contents = page.node.get(PDFName.of("Contents"));
	if (contents instanceof PDFRef) {
		const target = page.doc.context.lookup(contents);
		if (target instanceof PDFArray) {
			return target.asArray().filter((item) => item instanceof PDFRef);
		}
		return [contents];
	}
	if (contents instanceof PDFArray) {
		return contents.asArray().filter((item) => item instanceof PDFRef);
	}
	return [];
}

export function streamDict(context: PDFContext, ref: PDFRef): PDFDict | null {
	const stream = context.lookup(ref);
	return stream instanceof PDFStream ? stream.dict : null;
}

interface Imbalance {
	/** "q" without a matching "Q". */
	readonly open: number;
	/** "Q" without a preceding "q". */
	readonly extra: number;
}

function imbalance(page: PDFPage): Imbalance {
	const content = pageContent(page.doc, page);
	let open = 0;
	let extra = 0;
	try {
		for (const { operator } of parseContentStream(
			content ?? new Uint8Array(),
		)) {
			if (operator === "q") {
				open++;
			} else if (operator === "Q" && open > 0) {
				open--;
			} else if (operator === "Q") {
				extra++;
			}
		}
	} catch (error) {
		// Content the app can't read: a single q … Q, the best guess.
		if (error instanceof ContentSyntaxError) {
			return { open: 0, extra: 0 };
		}
		throw error;
	}
	return { open, extra };
}

/**
 * Wraps the page's own content (once per page) in as many q … Q as it takes
 * for the state before it to be restored after it.
 */
export function isolatePageContent(page: PDFPage): void {
	const { context } = page.doc;
	const layers = contentRefs(page);
	if (layers.length === 0) {
		// An empty page: nothing to protect from.
		return;
	}
	const wrapped = layers.some(
		(ref) => streamDict(context, ref)?.get(KEY_WRAP) !== undefined,
	);
	if (wrapped) {
		return;
	}
	// Turns Contents into an array; without it there would be nothing to wrap.
	page.node.normalize();
	const { open, extra } = imbalance(page);
	const layer = (operator: string, count: number): PDFRef =>
		context.register(
			context.stream(Array(count).fill(operator).join("\n"), {
				PentimentoWrap: true,
			}),
		);
	page.node.wrapContentStreams(layer("q", extra + 1), layer("Q", open + 1));
}
