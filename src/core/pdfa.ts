// PDF/A, the format for archiving (ISO 19005; some invoices and official
// documents). It forbids encryption, so pdf-lib refuses to encrypt a document
// that says it is PDF/A (finding Z-014). A document with a password therefore
// loses the mark; everything else in it stays.
import {
	decodePDFRawStream,
	PDFDocument,
	PDFName,
	PDFRawStream,
	PDFRef,
} from "@cantoo/pdf-lib";

const METADATA = PDFName.of("Metadata");

/**
 * The mark is kept in the document's metadata (XMP): the part of the standard
 * and the conformance level, as elements or as attributes. Without "g": a
 * global expression would remember its place between the calls.
 */
const MARK = /<pdfaid:part[\s>]|\spdfaid:part\s*=/;
const ELEMENTS = /<pdfaid:(\w+)(?:\s[^<>]*)?>[^<]*<\/pdfaid:\1\s*>/g;
const ATTRIBUTES = /\spdfaid:\w+\s*=\s*(?:"[^"<]*"|'[^'<]*')/g;

/** The metadata, one character per byte: only the mark may change in it. */
function readMetadata(doc: PDFDocument): string | null {
	const metadata = doc.catalog.lookup(METADATA);
	if (!(metadata instanceof PDFRawStream)) {
		return null;
	}
	try {
		const bytes = decodePDFRawStream(metadata).decode();
		let text = "";
		for (const byte of bytes) {
			text += String.fromCharCode(byte);
		}
		return text;
	} catch {
		// Unreadable metadata mark nothing.
		return null;
	}
}

/** Does the document say it is PDF/A? */
export async function isPdfA(bytes: Uint8Array): Promise<boolean> {
	try {
		const doc = await PDFDocument.load(bytes, { updateMetadata: false });
		return MARK.test(readMetadata(doc) ?? "");
	} catch {
		// Saving reports a document that can't be read.
		return false;
	}
}

/** The document no longer says it is PDF/A. */
export function removePdfAMark(doc: PDFDocument): void {
	const text = readMetadata(doc);
	if (text === null || !MARK.test(text)) {
		return;
	}
	const { context, catalog } = doc;
	const metadata = context.stream(
		Uint8Array.from(
			text.replace(ELEMENTS, "").replace(ATTRIBUTES, ""),
			(character) => character.charCodeAt(0),
		),
		{ Type: "Metadata", Subtype: "XML" },
	);
	const ref = catalog.get(METADATA);
	if (ref instanceof PDFRef) {
		context.assign(ref, metadata);
	} else {
		catalog.set(METADATA, context.register(metadata));
	}
}
