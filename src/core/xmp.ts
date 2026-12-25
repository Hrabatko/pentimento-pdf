// Descriptive data of a document in XMP (ISO 16684-1): a piece of XML in the
// document's catalog. The same data are also in the older Info dictionary
// (document-properties.ts). Only the known items are read and changed here;
// everything else in the XML stays exactly as it was.
import { type PDFDocument, PDFName, PDFRef, utf8Encode } from "@cantoo/pdf-lib";
import { streamBytes } from "./text/fonts.ts";
import { encodeEntities, parseXml, type XmlElement } from "./xml.ts";

const METADATA = PDFName.of("Metadata");

const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
const DC = "http://purl.org/dc/elements/1.1/";
const PDF = "http://ns.adobe.com/pdf/1.3/";
const XMP = "http://ns.adobe.com/xap/1.0/";
const DESCRIPTION = `${RDF}Description`;
const LIST_KINDS = ["Alt", "Bag", "Seq"].map((kind) => RDF + kind);

/** The document's metadata as they are in the file; null = none or unreadable. */
export function readMetadata(doc: PDFDocument): Uint8Array | null {
	return streamBytes(doc, doc.catalog.get(METADATA)) ?? null;
}

/** Not compressed, so that programs that don't know PDF find them too. */
export function writeMetadata(doc: PDFDocument, bytes: Uint8Array): void {
	const { context, catalog } = doc;
	const metadata = context.stream(bytes, { Type: "Metadata", Subtype: "XML" });
	const ref = catalog.get(METADATA);
	if (ref instanceof PDFRef) {
		context.assign(ref, metadata);
	} else {
		catalog.set(METADATA, context.register(metadata));
	}
}

/** XMP is in UTF-8, or in UTF-16 with a mark of the order at the beginning. */
function decode(bytes: Uint8Array): string {
	const [first, second] = bytes;
	const encoding =
		first === 0xfe && second === 0xff
			? "utf-16be"
			: first === 0xff && second === 0xfe
				? "utf-16le"
				: "utf-8";
	return new TextDecoder(encoding).decode(bytes);
}

/** Items the program shows, as they are called in XMP. */
export interface XmpItems {
	readonly title?: string;
	readonly author?: string;
	readonly subject?: string;
	readonly keywords?: string;
	readonly creator?: string;
	readonly producer?: string;
	readonly created?: string;
	readonly modified?: string;
}

export type XmpItem = keyof XmpItems;

/** Items the user can change (spec 021). */
export const EDITABLE_ITEMS = [
	"title",
	"author",
	"subject",
	"keywords",
] as const satisfies readonly XmpItem[];

export type EditableItem = (typeof EDITABLE_ITEMS)[number];

/** Where each item is; keywords are in two places, the first one wins. */
const NAMES: Readonly<Record<XmpItem, readonly string[]>> = {
	title: [`${DC}title`],
	author: [`${DC}creator`],
	subject: [`${DC}description`],
	keywords: [`${PDF}Keywords`, `${DC}subject`],
	creator: [`${XMP}CreatorTool`],
	producer: [`${PDF}Producer`],
	created: [`${XMP}CreateDate`],
	modified: [`${XMP}ModifyDate`],
};

/** Everything the program shows, in this order. */
export const XMP_ITEMS = [
	...EDITABLE_ITEMS,
	"creator",
	"producer",
	"created",
	"modified",
] as const satisfies readonly XmpItem[];

/** The element RDF with the descriptions; null = not XMP or damaged. */
function findRdf(xml: string): XmlElement | null {
	const root = parseXml(xml);
	const inside = root?.children ?? [];
	return (
		[...inside, ...inside.flatMap(({ children }) => children)].find(
			({ name }) => name === `${RDF}RDF`,
		) ?? null
	);
}

const descriptionsIn = (rdf: XmlElement): XmlElement[] =>
	rdf.children.filter(({ name }) => name === DESCRIPTION);

function allText(element: XmlElement): string {
	return [element.text, ...element.children.map(allText)].join("");
}

/** The value of a property: a text, or a list of texts. */
function textOf(property: XmlElement): string {
	const list = property.children.find(({ name }) => LIST_KINDS.includes(name));
	if (list === undefined) {
		return allText(property).trim();
	}
	const texts = list.children.map((item) => allText(item).trim());
	if (list.name !== `${RDF}Alt`) {
		return texts.filter((text) => text !== "").join("; ");
	}
	// The same text in more languages: the one for everybody, or the first.
	const common = list.children.findIndex(({ attributes }) =>
		attributes.some(
			({ name, value }) => name === "xml:lang" && value === "x-default",
		),
	);
	return texts[Math.max(common, 0)] ?? "";
}

function readItem(
	descriptions: readonly XmlElement[],
	item: XmpItem,
): string | undefined {
	for (const wanted of NAMES[item]) {
		for (const { attributes, children } of descriptions) {
			const element = children.find(({ name }) => name === wanted);
			const value =
				element === undefined
					? attributes.find(({ name }) => name === wanted)?.value.trim()
					: textOf(element);
			if (value !== undefined && value !== "") {
				return value;
			}
		}
	}
	return undefined;
}

/** Items in the document's XMP; missing ones aren't in the result. */
export function readXmp(doc: PDFDocument): XmpItems {
	const bytes = readMetadata(doc);
	const rdf = bytes === null ? null : findRdf(decode(bytes));
	if (rdf === null) {
		return {};
	}
	const descriptions = descriptionsIn(rdf);
	const found: { -readonly [Item in XmpItem]?: string } = {};
	for (const item of XMP_ITEMS) {
		const value = readItem(descriptions, item);
		if (value !== undefined) {
			found[item] = value;
		}
	}
	return found;
}

/** The item written in XML; `value` isn't empty. */
function writeItem(item: EditableItem, value: string): string {
	const text = encodeEntities(value);
	const inLanguages = (tag: string): string =>
		`<${tag}><rdf:Alt><rdf:li xml:lang="x-default">${text}</rdf:li></rdf:Alt></${tag}>`;
	switch (item) {
		case "title":
			return inLanguages("dc:title");
		case "subject":
			return inLanguages("dc:description");
		case "author":
			// One entry even for more names: PDF/A wants the same text as in Info.
			return `<dc:creator><rdf:Seq><rdf:li>${text}</rdf:li></rdf:Seq></dc:creator>`;
		case "keywords": {
			const words = value
				.split(/[;,]/)
				.map((word) => word.trim())
				.filter((word) => word !== "")
				.map((word) => `<rdf:li>${encodeEntities(word)}</rdf:li>`);
			return `<pdf:Keywords>${text}</pdf:Keywords><dc:subject><rdf:Bag>${words.join("")}</rdf:Bag></dc:subject>`;
		}
	}
}

export type XmpChanges = Readonly<Partial<Record<EditableItem, string>>>;

function newDescription(changes: XmpChanges, about: string): string {
	const items = EDITABLE_ITEMS.flatMap((item) => {
		const value = changes[item] ?? "";
		return value === "" ? [] : [writeItem(item, value)];
	});
	return items.length === 0
		? ""
		: `<rdf:Description rdf:about="${encodeEntities(about)}" xmlns:rdf="${RDF}" xmlns:dc="${DC}" xmlns:pdf="${PDF}">${items.join("")}</rdf:Description>\n`;
}

/** Places of the items that change; a description left empty goes as a whole. */
function placesOf(
	descriptions: readonly XmlElement[],
	names: ReadonlySet<string>,
): Array<{ readonly start: number; readonly end: number }> {
	return descriptions.flatMap((description) => {
		const { attributes, children } = description;
		const found = [...attributes, ...children].filter(({ name }) =>
			names.has(name),
		);
		const left =
			children.length +
			attributes.filter(
				({ name }) =>
					name !== `${RDF}about` &&
					name !== "xmlns" &&
					!name.startsWith("xmlns:"),
			).length;
		return found.length > 0 && found.length === left ? [description] : found;
	});
}

/**
 * Writes the changed items to the document's XMP; an empty one is removed. A
 * document without XMP, or with one nobody can read, gets a new one.
 */
export function changeXmp(doc: PDFDocument, changes: XmpChanges): void {
	const bytes = readMetadata(doc);
	const xml = bytes === null ? "" : decode(bytes);
	const rdf = bytes === null ? null : findRdf(xml);
	if (rdf === null || rdf.closing === null) {
		const description = newDescription(changes, "");
		if (description === "") {
			doc.catalog.delete(METADATA);
			return;
		}
		writeMetadata(
			doc,
			utf8Encode(
				`<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/">\n<rdf:RDF xmlns:rdf="${RDF}">\n${description}</rdf:RDF>\n</x:xmpmeta>\n<?xpacket end="w"?>`,
				false,
			),
		);
		return;
	}
	const descriptions = descriptionsIn(rdf);
	const names = new Set(
		EDITABLE_ITEMS.filter((item) => changes[item] !== undefined).flatMap(
			(item) => NAMES[item],
		),
	);
	// All descriptions must say they are about the same thing.
	const about =
		descriptions
			.flatMap(({ attributes }) => attributes)
			.find(({ name }) => name === `${RDF}about`)?.value ?? "";
	const edits = [
		...placesOf(descriptions, names).map((place) => ({ ...place, text: "" })),
		{
			start: rdf.closing,
			end: rdf.closing,
			text: newDescription(changes, about),
		},
	].sort((a, b) => b.start - a.start);
	let result = xml;
	for (const { start, end, text } of edits) {
		result = result.slice(0, start) + text + result.slice(end);
	}
	// Written in UTF-8, whatever the original said about itself.
	writeMetadata(
		doc,
		utf8Encode(result.replace(/^<\?xml\s[^>]*\?>\s*/, ""), false),
	);
}
