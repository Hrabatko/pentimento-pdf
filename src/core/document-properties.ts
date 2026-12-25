// What a document says about itself (spec 021): title, author, the program it
// was made in, dates… A PDF keeps it in two places, in the Info dictionary (ISO
// 32000-1, 14.3.3) and in XMP (xmp.ts). When they differ, XMP applies, as in
// Acrobat.
import {
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	type PDFObject,
	PDFString,
} from "@cantoo/pdf-lib";
import {
	changeXmp,
	EDITABLE_ITEMS,
	readXmp,
	XMP_ITEMS,
	type XmpChanges,
	type XmpItem,
} from "./xmp.ts";

export interface DocumentDate {
	/** null = written in a way that isn't a date. */
	readonly date: Date | null;
	/** As it is in the document. */
	readonly text: string;
}

export interface DocumentProperties {
	/** "" = the document doesn't have the item. */
	readonly title: string;
	readonly author: string;
	readonly subject: string;
	readonly keywords: string;
	/** The program the document was written in ("Creator"). */
	readonly creator: string;
	/** The program that made the PDF ("Producer"). */
	readonly producer: string;
	readonly created: DocumentDate | null;
	readonly modified: DocumentDate | null;
	/** Such as "1.7". */
	readonly pdfVersion: string;
}

export const INFO_KEYS: Readonly<Record<XmpItem, string>> = {
	title: "Title",
	author: "Author",
	subject: "Subject",
	keywords: "Keywords",
	creator: "Creator",
	producer: "Producer",
	created: "CreationDate",
	modified: "ModDate",
};

const name = (text: string): PDFName => PDFName.of(text);

export function infoOf(doc: PDFDocument): PDFDict | null {
	const { context } = doc;
	const info = context.lookup(context.trailerInfo.Info);
	return info instanceof PDFDict ? info : null;
}

/** The text of an Info item; "" = missing, or not a text. */
export function infoText(value: PDFObject | undefined): string {
	if (!(value instanceof PDFString || value instanceof PDFHexString)) {
		return "";
	}
	const bytes = value.asBytes();
	// PDF 2.0 allows UTF-8 too, which pdf-lib doesn't know.
	const isUtf8 = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
	const text = isUtf8 ? new TextDecoder().decode(bytes) : value.decodeText();
	// Some programs end the text with a zero, as in the language C.
	return text.replaceAll("\0", "").trim();
}

/** "D:20261225100000+01'00'" in Info, "2026-12-25T10:00:00+01:00" in XMP. */
const DATE =
	/^(?:D:)?(\d{4})(?:-?(\d\d)(?:-?(\d\d)(?:T?(\d\d)(?::?(\d\d)(?::?(\d\d)(?:\.\d+)?)?)?)?)?)?(?:(Z)|([+-])(\d\d)[:']?(\d\d)?)?/i;

export function parseDate(text: string): Date | null {
	const parts = DATE.exec(text);
	if (parts === null) {
		return null;
	}
	const number = (index: number, missing: number): number =>
		parts[index] === undefined ? missing : Number(parts[index]);
	const [year, month, day] = [number(1, 0), number(2, 1), number(3, 1)];
	const [hour, minute, second] = [number(4, 0), number(5, 0), number(6, 0)];
	if (
		month < 1 ||
		month > 12 ||
		day < 1 ||
		day > new Date(Date.UTC(year, month, 0)).getUTCDate() ||
		hour > 23 ||
		minute > 59 ||
		second > 59
	) {
		return null;
	}
	if (parts[7] === undefined && parts[8] === undefined) {
		// Without a time zone: the time as it is written, wherever it is read.
		return new Date(year, month - 1, day, hour, minute, second);
	}
	const shift =
		(number(9, 0) * 60 + number(10, 0)) * (parts[8] === "-" ? -1 : 1);
	return new Date(
		Date.UTC(year, month - 1, day, hour, minute, second) - shift * 60_000,
	);
}

function readDate(text: string): DocumentDate | null {
	return text === "" ? null : { date: parseDate(text), text };
}

/** The higher one of the versions in the file's header and in the catalog. */
function pdfVersion(doc: PDFDocument): string {
	const header = doc.context.header.getVersionString();
	const written = doc.catalog.lookup(name("Version"));
	const later = written instanceof PDFName ? written.decodeText() : "";
	return /^\d\.\d$/.test(later) && later > header ? later : header;
}

function readTexts(doc: PDFDocument): Record<XmpItem, string> {
	const xmp = readXmp(doc);
	const info = infoOf(doc);
	const texts = Object.fromEntries(
		XMP_ITEMS.map((item) => [
			item,
			xmp[item] ?? infoText(info?.lookup(name(INFO_KEYS[item]))),
		]),
	);
	return texts as Record<XmpItem, string>;
}

export function propertiesOf(doc: PDFDocument): DocumentProperties {
	const { created, modified, ...texts } = readTexts(doc);
	return {
		...texts,
		created: readDate(created),
		modified: readDate(modified),
		pdfVersion: pdfVersion(doc),
	};
}

/** Items that are different after editing; {} = nothing to change. */
export function changedItems(
	before: XmpChanges,
	after: XmpChanges,
): XmpChanges {
	return Object.fromEntries(
		EDITABLE_ITEMS.map(
			(item) => [item, (after[item] ?? "").trim()] as const,
		).filter(([item, value]) => value !== (before[item] ?? "")),
	);
}

/** Writes the changed items to both places; an empty one is removed. */
export function setProperties(doc: PDFDocument, changes: XmpChanges): void {
	const { context } = doc;
	let info = infoOf(doc);
	for (const item of EDITABLE_ITEMS) {
		const value = changes[item];
		if (value === undefined) {
			continue;
		}
		if (value === "") {
			info?.delete(name(INFO_KEYS[item]));
			continue;
		}
		if (info === null) {
			info = context.obj({});
			context.trailerInfo.Info = context.register(info);
		}
		info.set(name(INFO_KEYS[item]), PDFHexString.fromText(value));
	}
	changeXmp(doc, changes);
}

/**
 * Takes the properties over to a new document made of pages of `source`. Only
 * the known items: the whole XMP may hold a picture of the first page, the
 * history of the file or a claim (PDF/A) that isn't true for the new one.
 */
export function copyProperties(source: PDFDocument, target: PDFDocument): void {
	const { context } = target;
	const xmp = readXmp(source);
	const info = infoOf(source);
	const copy = context.obj({});
	for (const item of XMP_ITEMS) {
		const key = name(INFO_KEYS[item]);
		const original = info?.lookup(key);
		const text = xmp[item];
		const date = item === "created" || item === "modified";
		if (text === undefined) {
			if (infoText(original) !== "" && original !== undefined) {
				copy.set(key, original.clone());
			}
		} else if (!date) {
			copy.set(key, PDFHexString.fromText(text));
		} else {
			const parsed = parseDate(text);
			if (parsed !== null) {
				copy.set(key, PDFString.fromDate(parsed));
			}
		}
	}
	if (copy.keys().length > 0) {
		context.trailerInfo.Info = context.register(copy);
	}
}
