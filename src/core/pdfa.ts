// PDF/A, the format for archiving (ISO 19005; some invoices and official
// documents). It forbids encryption, so pdf-lib refuses to encrypt a document
// that says it is PDF/A (finding Z-014). A document with a password therefore
// loses the mark; everything else in it stays.
import { PDFDocument } from "@cantoo/pdf-lib";
import { latin1 } from "./text/content-stream.ts";
import { readMetadata, writeMetadata } from "./xmp.ts";

/**
 * The mark is kept in the document's metadata (XMP): the part of the standard
 * and the conformance level, as elements or as attributes. Without "g": a
 * global expression would remember its place between the calls.
 */
const MARK = /<pdfaid:part[\s>]|\spdfaid:part\s*=/;
const ELEMENTS = /<pdfaid:(\w+)(?:\s[^<>]*)?>[^<]*<\/pdfaid:\1\s*>/g;
const ATTRIBUTES = /\spdfaid:\w+\s*=\s*(?:"[^"<]*"|'[^'<]*')/g;

/** The metadata, one character per byte: only the mark may change in it. */
function metadataText(doc: PDFDocument): string | null {
	const bytes = readMetadata(doc);
	if (bytes === null) {
		return null;
	}
	return latin1(bytes);
}

/** Does the document say it is PDF/A? */
export async function isPdfA(bytes: Uint8Array): Promise<boolean> {
	try {
		const doc = await PDFDocument.load(bytes, { updateMetadata: false });
		return MARK.test(metadataText(doc) ?? "");
	} catch {
		// Saving reports a document that can't be read.
		return false;
	}
}

/** The document no longer says it is PDF/A. */
export function removePdfAMark(doc: PDFDocument): void {
	const text = metadataText(doc);
	if (text === null || !MARK.test(text)) {
		return;
	}
	writeMetadata(
		doc,
		Uint8Array.from(
			text.replace(ELEMENTS, "").replace(ATTRIBUTES, ""),
			(character) => character.charCodeAt(0),
		),
	);
}
