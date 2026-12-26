// Everything written in a PDF, also what no page shows. Tests of hidden content
// (code reviews 2026-12-21 and 2026-12-23) look for texts that must not be there.
import {
	decodePDFRawStream,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFRawStream,
} from "@cantoo/pdf-lib";

/** A photo (JPG) stays packed, as in its own file. */
function contentsOf(stream: PDFRawStream): Uint8Array {
	return stream.dict.lookup(PDFName.of("Filter")) === PDFName.of("DCTDecode")
		? stream.getContents()
		: decodePDFRawStream(stream).decode();
}

/** Everything written in the file, also what no page shows. */
export async function wholeFile(
	bytes: Uint8Array,
): Promise<{ text: string; pages: number }> {
	const doc = await PDFDocument.load(bytes, { updateMetadata: false });
	let text = "";
	let pages = 0;
	for (const [, object] of doc.context.enumerateIndirectObjects()) {
		const dict = object instanceof PDFRawStream ? object.dict : object;
		if (
			dict instanceof PDFDict &&
			dict.get(PDFName.of("Type")) === PDFName.of("Page")
		) {
			pages++;
		}
		text += `${dict.toString()}\n`;
		if (object instanceof PDFRawStream) {
			text += Buffer.from(contentsOf(object)).toString("latin1");
		}
	}
	return { text: text.toLowerCase(), pages };
}

/** Which of the texts are in the file, written directly or as hex strings. */
export async function foundIn(
	bytes: Uint8Array,
	texts: readonly string[],
): Promise<string[]> {
	const file = await wholeFile(bytes);
	const forms = (text: string): string[] => [
		text.toLowerCase(),
		Buffer.from(text, "latin1").toString("hex"),
		PDFHexString.fromText(text).asString().toLowerCase(),
	];
	return texts.filter((text) => forms(text).some((f) => file.text.includes(f)));
}
