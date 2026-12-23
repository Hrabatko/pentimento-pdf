// A document that says it is PDF/A, the format for archiving (finding Z-014).
import { PDFDocument, PDFName } from "@cantoo/pdf-lib";

export interface PdfAMark {
	readonly part: number;
	readonly level?: string;
	/** Written as attributes (Acrobat) instead of elements. */
	readonly attributes?: boolean;
}

/** Adds the metadata: the mark and the title „Smlouva klienta A“. */
export function markAsPdfA(doc: PDFDocument, mark: PdfAMark): void {
	const entries: Array<readonly [string, string]> = [
		["pdfaid:part", String(mark.part)],
	];
	if (mark.level !== undefined) {
		entries.push(["pdfaid:conformance", mark.level]);
	}
	const attributes = entries.map(([key, value]) => ` ${key}="${value}"`);
	const elements = entries.map(([key, value]) => `<${key}>${value}</${key}>`);
	const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">Smlouva klienta A</rdf:li></rdf:Alt></dc:title></rdf:Description>
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"${mark.attributes ? attributes.join("") : ""}>${mark.attributes ? "" : elements.join("")}</rdf:Description>
</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
	const { context, catalog } = doc;
	catalog.set(
		PDFName.of("Metadata"),
		context.register(context.stream(xmp, { Type: "Metadata", Subtype: "XML" })),
	);
}

/** Two pages with the mark and the title. */
export async function pdfA(mark: PdfAMark): Promise<Uint8Array> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	doc.addPage([200, 300]);
	doc.addPage([210, 300]);
	markAsPdfA(doc, mark);
	return doc.save();
}
