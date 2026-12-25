// A document that says a lot about itself (spec 021): descriptive data in both
// places, attached files and scripts wherever a PDF can keep them.
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	type PDFRef,
	PDFString,
	StandardFonts,
} from "@cantoo/pdf-lib";

const name = (text: string): PDFName => PDFName.of(text);

/** What is written in the document; none of it may stay after the removal. */
export const HIDDEN = {
	title: "Smlouva klienta A",
	/** In the Info dictionary; XMP has another title, which applies. */
	olderTitle: "Starsi nazev",
	author: "Jana Vzorova",
	subject: "Najem bytu",
	keywords: "najem; smlouva",
	creator: "Textovy program 7",
	producer: "Prevodnik 3",
	company: "Contoso",
	/** Names of the attached files, in the order the program lists them. */
	attachments: ["faktura.xml", "poznamka.txt", "podklad.csv"],
	attachmentTexts: ["OBSAHFAKTURY", "OBSAHPOZNAMKY", "OBSAHPODKLADU"],
	script: "TAJNYSKRIPT",
	notes: "SOUKROMAPOZNAMKA",
} as const;

export const PAGE_TEXT = ["Prvni strana", "Druha strana"] as const;

export const xmpWith = (descriptions: string): string =>
	`<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
${descriptions}
</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

export function setXmp(doc: PDFDocument, xml: string | Uint8Array): void {
	const { context, catalog } = doc;
	const bytes = typeof xml === "string" ? new TextEncoder().encode(xml) : xml;
	catalog.set(
		name("Metadata"),
		context.register(
			context.stream(bytes, { Type: "Metadata", Subtype: "XML" }),
		),
	);
}

const XMP = xmpWith(`<rdf:Description rdf:about=""
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:xmp="http://ns.adobe.com/xap/1.0/"
  xmlns:pdf="http://ns.adobe.com/pdf/1.3/"
  xmp:CreateDate="2024-03-05T09:30:00+01:00">
 <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${HIDDEN.title}</rdf:li></rdf:Alt></dc:title>
 <pdf:Producer>${HIDDEN.producer}</pdf:Producer>
</rdf:Description>`);

/** The document's lists of names: of attached files, of scripts… */
function namesOf(doc: PDFDocument): PDFDict {
	const existing = doc.catalog.lookupMaybe(name("Names"), PDFDict);
	const names = existing ?? doc.context.obj({});
	doc.catalog.set(name("Names"), names);
	return names;
}

function script(doc: PDFDocument, next?: PDFRef): PDFRef {
	const { context } = doc;
	const action = context.obj({
		S: "JavaScript",
		JS: PDFString.of(`app.alert("${HIDDEN.script}")`),
	});
	if (next !== undefined) {
		action.set(name("Next"), next);
	}
	return context.register(action);
}

function file(doc: PDFDocument, index: number): PDFRef {
	const { context } = doc;
	const content = context.register(
		context.stream(HIDDEN.attachmentTexts[index] ?? "", {
			Type: "EmbeddedFile",
		}),
	);
	const title = PDFString.of(HIDDEN.attachments[index] ?? "");
	return context.register(
		context.obj({ Type: "Filespec", F: title, UF: title, EF: { F: content } }),
	);
}

function setProperties(doc: PDFDocument): void {
	const { context } = doc;
	context.trailerInfo.Info = context.register(
		context.obj({
			Title: PDFString.of(HIDDEN.olderTitle),
			Author: PDFString.of(HIDDEN.author),
			Subject: PDFString.of(HIDDEN.subject),
			Keywords: PDFString.of(HIDDEN.keywords),
			Creator: PDFString.of(HIDDEN.creator),
			ModDate: PDFString.of("D:20240306120000Z"),
			Company: PDFString.of(HIDDEN.company),
		}),
	);
	setXmp(doc, XMP);
	const [page] = doc.getPages();
	page?.node.set(
		name("PieceInfo"),
		context.obj({
			Program: {
				LastModified: PDFString.of("D:20240306120000Z"),
				Private: PDFString.of(HIDDEN.notes),
			},
		}),
	);
}

/** One in the document's list, one in a comment, one of the invoice kind. */
function addAttachments(doc: PDFDocument): void {
	const { context, catalog } = doc;
	const [invoice, note, source] = [0, 1, 2].map((index) => file(doc, index));
	if (invoice === undefined || note === undefined || source === undefined) {
		throw new Error("Přílohy chybí.");
	}
	namesOf(doc).set(
		name("EmbeddedFiles"),
		context.obj({ Names: [PDFString.of("0001"), invoice] }),
	);
	catalog.set(name("AF"), context.obj([invoice, source]));
	const page = doc.getPage(0);
	const comment = context.register(
		context.obj({
			Type: "Annot",
			Subtype: "FileAttachment",
			Rect: [300, 300, 320, 320],
			FS: note,
			Contents: PDFString.of("Komentar s prilohou"),
		}),
	);
	const popup = context.register(
		context.obj({
			Type: "Annot",
			Subtype: "Popup",
			Rect: [320, 300, 380, 340],
			Parent: comment,
		}),
	);
	const text = context.register(
		context.obj({
			Type: "Annot",
			Subtype: "Text",
			Rect: [300, 200, 320, 220],
			Contents: PDFString.of("Obycejny komentar"),
		}),
	);
	page.node.set(name("Annots"), context.obj([popup, comment, text]));
}

/** At opening, in the list, on a page, and before a link's own action. */
function addScripts(doc: PDFDocument): void {
	const { context, catalog } = doc;
	namesOf(doc).set(
		name("JavaScript"),
		context.obj({ Names: [PDFString.of("start"), script(doc)] }),
	);
	catalog.set(name("OpenAction"), script(doc));
	catalog.set(name("AA"), context.obj({ WS: script(doc) }));
	const [first, second] = doc.getPages();
	if (first === undefined || second === undefined) {
		throw new Error("Stránky chybí.");
	}
	first.node.set(name("AA"), context.obj({ O: script(doc) }));
	const goTo = context.register(
		context.obj({ S: "GoTo", D: [second.ref, "Fit"] }),
	);
	const link = (action: PDFRef): PDFDict =>
		context.obj({
			Type: "Annot",
			Subtype: "Link",
			Rect: [20, 100, 120, 120],
			A: action,
		});
	const annotations = first.node.lookupMaybe(name("Annots"), PDFArray);
	const links = [link(script(doc, goTo)), link(script(doc))].map((each) =>
		context.register(each),
	);
	first.node.set(
		name("Annots"),
		context.obj([...(annotations?.asArray() ?? []), ...links]),
	);
}

export interface Parts {
	readonly properties?: boolean;
	readonly attachments?: boolean;
	readonly scripts?: boolean;
}

/** Two pages with the texts of `PAGE_TEXT`; everything when nothing is chosen. */
export async function withHiddenData(
	parts: Parts = { properties: true, attachments: true, scripts: true },
): Promise<PDFDocument> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	const font = await doc.embedFont(StandardFonts.Helvetica);
	for (const text of PAGE_TEXT) {
		doc.addPage([400, 400]).drawText(text, { x: 20, y: 350, size: 14, font });
	}
	if (parts.properties) {
		setProperties(doc);
	}
	if (parts.attachments) {
		addAttachments(doc);
	}
	if (parts.scripts) {
		addScripts(doc);
	}
	return doc;
}
