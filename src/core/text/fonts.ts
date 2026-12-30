// Description of a page font for rewriting text (006): how to decode and
// re-encode characters, how wide they are and what style the font has (for a
// fallback font).
import fontkit, { type Font, type Glyph } from "@cantoo/fontkit";
import {
	decodePDFRawStream,
	PDFArray,
	PDFContentStream,
	PDFDict,
	type PDFDocument,
	PDFName,
	PDFNumber,
	type PDFObject,
	type PDFPage,
	PDFRawStream,
	PDFRef,
} from "@cantoo/pdf-lib";
import { type Message, message } from "../i18n/index.ts";
import {
	type BaseEncoding,
	baseEncodingTable,
	glyphNameToText,
} from "./encodings.ts";
import {
	standardGlyphName,
	standardWidth,
	symbolEncoding,
} from "./standard-fonts.ts";
import { parseToUnicode } from "./to-unicode.ts";

export interface FontStyle {
	readonly serif: boolean;
	readonly bold: boolean;
	readonly italic: boolean;
}

export interface FontInfo {
	/** Name of the font without the mark of a subset ("" = unknown). */
	readonly name: string;
	/** Why the font can't be used for editing; null = it can. */
	readonly unsupported: Message | null;
	/** Bytes per code: 1 for simple fonts, 2 for Identity-H. */
	readonly codeLength: 1 | 2;
	readonly style: FontStyle;
	/** Code → text (undefined = unknown character). */
	decode(code: number): string | undefined;
	/** Text of one character → code in this font; undefined = the font lacks the character. */
	encode(char: string): number | undefined;
	/** Character width in thousandths of the font size. */
	width(code: number): number;
	/** The code is used with this font in the document (so its glyph is in the font). */
	markUsed(code: number): void;
}

// Standard fonts that a PDF reader always has (ISO 32000-1, 9.6.2.2).
const STANDARD_14 =
	/^(Times|Helvetica|Courier|Symbol|ZapfDingbats|Arial|TimesNewRoman|CourierNew)/;

function lookup(
	doc: PDFDocument,
	value: PDFObject | undefined,
): PDFObject | undefined {
	return value instanceof PDFRef ? doc.context.lookup(value) : value;
}

function dictOf(
	doc: PDFDocument,
	value: PDFObject | undefined,
): PDFDict | undefined {
	const object = lookup(doc, value);
	return object instanceof PDFDict ? object : undefined;
}

function nameOf(
	doc: PDFDocument,
	value: PDFObject | undefined,
): string | undefined {
	const object = lookup(doc, value);
	return object instanceof PDFName ? object.decodeText() : undefined;
}

function numberOf(
	doc: PDFDocument,
	value: PDFObject | undefined,
): number | undefined {
	const object = lookup(doc, value);
	return object instanceof PDFNumber ? object.asNumber() : undefined;
}

function arrayOf(
	doc: PDFDocument,
	value: PDFObject | undefined,
): PDFArray | undefined {
	const object = lookup(doc, value);
	return object instanceof PDFArray ? object : undefined;
}

/**
 * The dictionary stored under the key. undefined = nothing is there, or
 * something else (a damaged file; pdf-lib's own lookupMaybe throws then).
 */
export function dictIn(
	dict: PDFDict | undefined,
	key: string,
): PDFDict | undefined {
	const value = dict?.context.lookup(dict.get(PDFName.of(key)));
	return value instanceof PDFDict ? value : undefined;
}

/**
 * Resources of a page (its own or inherited). undefined = there are none, or
 * the page's place in the document tree is damaged (pdf-lib throws then).
 */
export function pageResources(page: PDFPage): PDFDict | undefined {
	try {
		return page.node.Resources();
	} catch {
		return undefined;
	}
}

/**
 * Content of a data stream (decompressed). undefined = there is none, or it
 * can't be read: pdf-lib throws for damaged data and unknown compression.
 */
export function streamBytes(
	doc: PDFDocument,
	value: PDFObject | undefined,
): Uint8Array | undefined {
	const object = lookup(doc, value);
	if (object instanceof PDFRawStream) {
		try {
			return decodePDFRawStream(object).decode();
		} catch {
			return undefined;
		}
	}
	// Streams created by pdf-lib itself (e.g. when normalising a page).
	if (object instanceof PDFContentStream) {
		return object.getUnencodedContents();
	}
	return undefined;
}

const get = (dict: PDFDict | undefined, key: string): PDFObject | undefined =>
	dict?.get(PDFName.of(key));

function styleOf(
	doc: PDFDocument,
	baseFont: string,
	descriptor: PDFDict | undefined,
): FontStyle {
	// Without the subset prefix ("ABCDEF+Calibri-Bold").
	const name = baseFont.replace(/^[A-Z]{6}\+/, "");
	const flags = numberOf(doc, get(descriptor, "Flags")) ?? 0;
	const weight = numberOf(doc, get(descriptor, "FontWeight")) ?? 0;
	const italicAngle = numberOf(doc, get(descriptor, "ItalicAngle")) ?? 0;
	const serifByName =
		/Times|Serif|Georgia|Garamond|Cambria|Book|Roman|Minion|Palatino|Bookman|Century/i.test(
			name,
		) && !/Sans/i.test(name);
	return {
		// The Serif flag (bit 2) is more reliable when the program wrote it.
		serif: (flags & 2) !== 0 || serifByName,
		bold:
			/Bold|Black|Heavy|Semibold|Demi/i.test(name) ||
			weight >= 600 ||
			(flags & 0x40000) !== 0,
		italic:
			/Italic|Oblique/i.test(name) || italicAngle !== 0 || (flags & 0x40) !== 0,
	};
}

function hasEmbeddedProgram(descriptor: PDFDict | undefined): boolean {
	return ["FontFile", "FontFile2", "FontFile3"].some(
		(key) => get(descriptor, key) !== undefined,
	);
}

/** A font without its name, which is the same for all kinds. */
type FontReading = Omit<FontInfo, "name">;

function unsupportedFont(reason: Message, style: FontStyle): FontReading {
	return {
		unsupported: reason,
		codeLength: 1,
		style,
		decode: () => undefined,
		encode: () => undefined,
		width: () => 0,
		markUsed: () => undefined,
	};
}

/** Codes used with a font in the document and how many times. */
class UsedCodes {
	readonly #counts = new Map<number, number>();

	mark(code: number): void {
		this.#counts.set(code, (this.#counts.get(code) ?? 0) + 1);
	}

	/**
	 * The code to write a character with: the one used most often (a font may
	 * have several shapes of a character, e.g. small capitals), otherwise the
	 * first one whose glyph is in the font.
	 */
	choose(
		codes: readonly number[],
		available: (code: number) => boolean,
	): number | undefined {
		const count = (code: number): number => this.#counts.get(code) ?? 0;
		const most = Math.max(0, ...codes.map(count));
		return codes.find((code) =>
			most > 0 ? count(code) === most : available(code),
		);
	}
}

/** Characters → codes. A ligature isn't a character people type. */
function codesByChar(
	codes: Iterable<readonly [number, string | undefined]>,
): Map<string, number[]> {
	const result = new Map<string, number[]>();
	for (const [code, text] of codes) {
		if (text !== undefined && text.length === 1) {
			result.set(text, [...(result.get(text) ?? []), code]);
		}
	}
	return result;
}

/** Font description from the font dictionary in the page resources. */
export function readFont(doc: PDFDocument, fontDict: PDFDict): FontInfo {
	const baseFont = nameOf(doc, get(fontDict, "BaseFont")) ?? "";
	return {
		...readFontOfType(doc, fontDict, baseFont),
		name: withoutSubsetMark(baseFont),
	};
}

const withoutSubsetMark = (name: string): string =>
	name.replace(/^[A-Z]{6}\+/, "");

function readFontOfType(
	doc: PDFDocument,
	fontDict: PDFDict,
	baseFont: string,
): FontReading {
	const subtype = nameOf(doc, get(fontDict, "Subtype")) ?? "";
	if (subtype === "Type0") {
		return readCidFont(doc, fontDict, baseFont);
	}
	const descriptor = dictOf(doc, get(fontDict, "FontDescriptor"));
	const style = styleOf(doc, baseFont, descriptor);
	if (subtype === "Type3") {
		return unsupportedFont(message("reason.type3"), style);
	}
	if (!["Type1", "TrueType", "MMType1"].includes(subtype)) {
		return unsupportedFont(
			message("reason.unknownFontType", { type: subtype }),
			style,
		);
	}
	return readSimpleFont(doc, fontDict, baseFont, descriptor, style);
}

function readSimpleFont(
	doc: PDFDocument,
	fontDict: PDFDict,
	baseFont: string,
	descriptor: PDFDict | undefined,
	style: FontStyle,
): FontReading {
	// Code → text: the encoding first (+Differences), ToUnicode takes precedence.
	const encodingValue = lookup(doc, get(fontDict, "Encoding"));
	let baseName: BaseEncoding | undefined;
	let differences: PDFArray | undefined;
	if (encodingValue instanceof PDFName) {
		baseName = encodingName(encodingValue.decodeText());
	} else if (encodingValue instanceof PDFDict) {
		baseName = encodingName(nameOf(doc, get(encodingValue, "BaseEncoding")));
		differences = arrayOf(doc, get(encodingValue, "Differences"));
	}
	const fontName = withoutSubsetMark(baseFont);
	// Symbol and ZapfDingbats have their own encoding: the code of "a" is "α".
	const symbols = baseName === undefined ? symbolEncoding(fontName) : null;
	const table =
		symbols === null
			? [...baseEncodingTable(baseName ?? "StandardEncoding")]
			: Array.from({ length: 256 }, (_, code) => symbols.get(code)?.char);
	const glyphNames = new Map<number, string>();
	if (differences !== undefined) {
		let code = 0;
		for (let i = 0; i < differences.size(); i++) {
			const item = lookup(doc, differences.get(i));
			if (item instanceof PDFNumber) {
				code = item.asNumber();
			} else if (item instanceof PDFName) {
				table[code] = glyphNameToText(item.decodeText());
				glyphNames.set(code, item.decodeText());
				code++;
			}
		}
	}
	const toUnicodeBytes = streamBytes(doc, get(fontDict, "ToUnicode"));
	const toUnicode =
		toUnicodeBytes === undefined ? null : parseToUnicode(toUnicodeBytes);
	const decode = (code: number): string | undefined =>
		toUnicode?.map.get(code) ?? table[code];

	// Widths.
	const firstChar = numberOf(doc, get(fontDict, "FirstChar")) ?? 0;
	const widths = arrayOf(doc, get(fontDict, "Widths"));
	const missingWidth = numberOf(doc, get(descriptor, "MissingWidth")) ?? 0;
	const ofStandardFont = standardWidth(fontName, style);
	const width = (code: number): number => {
		if (widths !== undefined) {
			const index = code - firstChar;
			return index >= 0 && index < widths.size()
				? (numberOf(doc, widths.get(index)) ?? missingWidth)
				: missingWidth;
		}
		// Only the standard fonts may leave out /Widths. Of another font without
		// them (a damaged file) the width is an estimate.
		const char = table[code];
		const glyph =
			glyphNames.get(code) ??
			symbols?.get(code)?.glyph ??
			standardGlyphName(char ?? "");
		return ofStandardFont(glyph) ?? 556;
	};

	// Text → code by the encoding. Whether the glyph really is in the font is
	// checked only when writing (glyphIsAvailable).
	const candidates = codesByChar(
		Array.from({ length: 256 }, (_, code) => [code, decode(code)] as const),
	);
	const embedded = hasEmbeddedProgram(descriptor);
	const standard = STANDARD_14.test(fontName);
	const glyphs = embedded ? programGlyphCheck(doc, descriptor, "simple") : null;
	const used = new UsedCodes();
	return {
		unsupported: null,
		codeLength: 1,
		style,
		decode,
		// A reader has a non-embedded standard font complete. Otherwise only
		// characters already used with this font in the document, or whose
		// glyph really is in the embedded font (an embedded font is often only
		// a subset, even when the character table lists more).
		encode: (char) =>
			used.choose(candidates.get(char) ?? [], (code) => {
				// For unused characters PowerPoint writes zero into /Widths, even when
				// the glyph is in the font; a reader would draw the character over the
				// next one (007).
				if (widths !== undefined && width(code) <= 0 && !/\s/.test(char)) {
					return false;
				}
				return embedded ? glyphs?.(code, char) === true : standard;
			}),
		width,
		markUsed: (code) => used.mark(code),
	};
}

type GlyphCheck = (code: number, char: string) => boolean;

/**
 * Checks whether an embedded font (TrueType/OpenType) contains a glyph.
 * null = the font can't be read (Type1 etc.) — then only used characters count.
 */
function programGlyphCheck(
	doc: PDFDocument,
	descriptor: PDFDict | undefined,
	kind: "simple" | "cid",
	cidToGid?: (cid: number) => number,
): GlyphCheck | null {
	const program =
		streamBytes(doc, get(descriptor, "FontFile2")) ??
		streamBytes(doc, get(descriptor, "FontFile3"));
	if (program === undefined) {
		return null;
	}
	let font: Font;
	try {
		const created = fontkit.create(program);
		const first = "fonts" in created ? created.fonts[0] : created;
		if (first === undefined) {
			return null;
		}
		font = first;
	} catch {
		return null;
	}
	const hasOutline = (glyph: Glyph | null, char: string): boolean => {
		if (glyph === null || glyph.id === 0) {
			return false;
		}
		// A space has no glyph shape, but it is in the font.
		return /\s/.test(char) || glyph.path.commands.length > 0;
	};
	// fontkit reads the font's tables only when asked and throws for a missing
	// or damaged one: such a glyph then counts as not available.
	const safely = (check: () => boolean): boolean => {
		try {
			return check();
		} catch {
			return false;
		}
	};
	if (kind === "cid") {
		// A CFF font can number its characters by itself (CID-keyed); fontkit
		// doesn't tell which glyph belongs to a number.
		const tables = font as unknown as FontTables;
		if (safely(() => tables["CFF "]?.isCIDFont === true)) {
			return null;
		}
		return (code, char) => {
			const gid = cidToGid === undefined ? code : cidToGid(code);
			return safely(
				() => gid < font.numGlyphs && hasOutline(font.getGlyph(gid), char),
			);
		};
	}
	const has = (codePoint: number, char: string): boolean =>
		safely(() => hasOutline(font.glyphForCodePoint(codePoint), char));
	if (hasUnicodeTable(font)) {
		// Only the character decides: under the number of the code there may be
		// another one (Z-036).
		return (_, char) => has(char.codePointAt(0) ?? 0, char);
	}
	// Symbolic TrueType fonts have a (3,0) table with codes 0xF000+code, or
	// (1,0) with codes directly. For the second one the character must fit too:
	// better a fallback font than a wrong letter.
	return (code, char) =>
		has(0xf000 + code, char) ||
		(has(code, char) && has(char.codePointAt(0) ?? 0, char));
}

/** Tables of a font as fontkit reads them (its types leave them out). */
interface FontTables {
	readonly cmap?: {
		readonly tables?: readonly {
			readonly platformID: number;
			readonly encodingID: number;
		}[];
	};
	readonly "CFF "?: { readonly isCIDFont?: boolean };
}

/** Does the font tell its characters by Unicode (not only by its own codes)? */
function hasUnicodeTable(font: Font): boolean {
	const { cmap }: FontTables = font as unknown as FontTables;
	return (cmap?.tables ?? []).some(
		({ platformID, encodingID }) =>
			platformID === 0 || (platformID === 3 && encodingID !== 0),
	);
}

function encodingName(name: string | undefined): BaseEncoding | undefined {
	return name === "WinAnsiEncoding" ||
		name === "MacRomanEncoding" ||
		name === "StandardEncoding"
		? name
		: undefined;
}

function readCidFont(
	doc: PDFDocument,
	fontDict: PDFDict,
	baseFont: string,
): FontReading {
	const descendants = arrayOf(doc, get(fontDict, "DescendantFonts"));
	const cidFont = dictOf(doc, descendants?.get(0));
	const descriptor = dictOf(doc, get(cidFont, "FontDescriptor"));
	const style = styleOf(doc, baseFont, descriptor);
	const encoding = nameOf(doc, get(fontDict, "Encoding"));
	if (encoding === "Identity-V") {
		return unsupportedFont(message("reason.verticalFont"), style);
	}
	if (encoding !== "Identity-H") {
		return unsupportedFont(
			encoding === undefined
				? message("reason.customFontEncoding")
				: message("reason.fontEncoding", { encoding }),
			style,
		);
	}
	const toUnicodeBytes = streamBytes(doc, get(fontDict, "ToUnicode"));
	const toUnicode =
		toUnicodeBytes === undefined ? null : parseToUnicode(toUnicodeBytes);
	if (toUnicode === null) {
		return unsupportedFont(message("reason.noToUnicode"), style);
	}
	// Widths: /W [c [w1 w2 …]] or [c1 c2 w]; /DW is the default.
	const defaultWidth = numberOf(doc, get(cidFont, "DW")) ?? 1000;
	const widths = new Map<number, number>();
	const w = arrayOf(doc, get(cidFont, "W"));
	if (w !== undefined) {
		let i = 0;
		while (i < w.size()) {
			const first = numberOf(doc, w.get(i));
			const next = lookup(doc, w.get(i + 1));
			if (first === undefined) {
				break;
			}
			if (next instanceof PDFArray) {
				for (let j = 0; j < next.size(); j++) {
					widths.set(first + j, numberOf(doc, next.get(j)) ?? defaultWidth);
				}
				i += 2;
			} else {
				const last = numberOf(doc, next) ?? first;
				const value = numberOf(doc, w.get(i + 2)) ?? defaultWidth;
				for (let code = first; code <= last && code - first < 65536; code++) {
					widths.set(code, value);
				}
				i += 3;
			}
		}
	}
	// Text → code by ToUnicode; only a code whose glyph really is in the font,
	// or that is already used in the document, is used (ToUnicode sometimes
	// lists characters that the embedded font subset doesn't have).
	const candidates = codesByChar(toUnicode.map);
	const cidToGid = readCidToGid(doc, cidFont);
	const glyphs =
		cidToGid === null
			? null
			: programGlyphCheck(doc, descriptor, "cid", cidToGid ?? undefined);
	const used = new UsedCodes();
	return {
		unsupported: null,
		codeLength: 2,
		style,
		decode: (code) => toUnicode.map.get(code),
		encode: (char) =>
			used.choose(
				candidates.get(char) ?? [],
				(code) => glyphs?.(code, char) === true,
			),
		width: (code) => widths.get(code) ?? defaultWidth,
		markUsed: (code) => used.mark(code),
	};
}

/**
 * CID → glyph number in the font (/CIDToGIDMap). undefined = Identity
 * (or not given), null = can't be determined (then only used characters).
 */
function readCidToGid(
	doc: PDFDocument,
	cidFont: PDFDict | undefined,
): ((cid: number) => number) | undefined | null {
	const value = get(cidFont, "CIDToGIDMap");
	if (value === undefined || nameOf(doc, value) === "Identity") {
		return undefined;
	}
	const map = streamBytes(doc, value);
	if (map === undefined) {
		return null;
	}
	return (cid) => ((map[2 * cid] ?? 0) << 8) | (map[2 * cid + 1] ?? 0);
}
