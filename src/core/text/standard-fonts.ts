// The 14 standard fonts (ISO 32000-1, 9.6.2.2): a PDF may use them without a
// table of widths and, for Symbol and ZapfDingbats, without an encoding —
// every reader knows both. pdf-lib brings the published metrics with it.
import { StandardFontEmbedder } from "@cantoo/pdf-lib";

export interface StandardStyle {
	readonly bold: boolean;
	readonly italic: boolean;
}

/** What a code of a simple font means. */
export interface CodeMeaning {
	readonly char: string;
	readonly glyph: string;
}

const NBSP = "\u00a0";

/** Font name without the subset prefix → the standard font readers use for it. */
function standardName(
	fontName: string,
	{ bold, italic }: StandardStyle,
): string | null {
	if (/^Symbol(MT)?\b/.test(fontName)) {
		return "Symbol";
	}
	if (/^ZapfDingbats\b/.test(fontName)) {
		return "ZapfDingbats";
	}
	const slanted = (style: string): string =>
		`${bold ? "Bold" : ""}${italic ? style : ""}`;
	const named = (family: string, style: string): string =>
		style === "" ? family : `${family}-${style}`;
	if (/^(Helvetica|Arial)/.test(fontName)) {
		return named("Helvetica", slanted("Oblique"));
	}
	if (/^Courier/.test(fontName)) {
		return named("Courier", slanted("Oblique"));
	}
	return /^Times/.test(fontName)
		? `Times-${slanted("Italic") || "Roman"}`
		: null;
}

function load(name: string): StandardFontEmbedder {
	// The library names its parameter type, but doesn't export it.
	return StandardFontEmbedder.for(
		name as Parameters<typeof StandardFontEmbedder.for>[0],
	);
}

/**
 * Width of a glyph (in thousandths of the size) in the standard font that
 * stands for this one; undefined = not a standard font, or an unknown glyph.
 */
export function standardWidth(
	fontName: string,
	style: StandardStyle,
): (glyph: string | undefined) => number | undefined {
	const name = standardName(fontName, style);
	if (name === null) {
		return () => undefined;
	}
	const { font } = load(name);
	return (glyph) =>
		glyph === undefined
			? undefined
			: (font.getWidthOfGlyph(glyph) ?? undefined);
}

/** Glyph name of a character in the Latin standard fonts. */
export function standardGlyphName(char: string): string | undefined {
	const { encoding } = load("Helvetica");
	const code = (char === NBSP ? " " : char).codePointAt(0) ?? 0;
	return encoding.canEncodeUnicodeCodePoint(code)
		? encoding.encodeUnicodeCodePoint(code).name
		: undefined;
}

const isGreek = (code: number): boolean => code >= 0x370 && code <= 0x3ff;

/** The font's own encoding (Symbol, ZapfDingbats); null = another font. */
export function symbolEncoding(
	fontName: string,
): Map<number, CodeMeaning> | null {
	const name = standardName(fontName, { bold: false, italic: false });
	if (name !== "Symbol" && name !== "ZapfDingbats") {
		return null;
	}
	const { encoding } = load(name);
	const table = new Map<number, CodeMeaning>();
	for (const codePoint of encoding.supportedCodePoints) {
		const { code, name: glyph } = encoding.encodeUnicodeCodePoint(codePoint);
		// Some codes have two characters (μ as a letter and as a unit): the
		// letter is what people type.
		if (!table.has(code) || isGreek(codePoint)) {
			table.set(code, { char: String.fromCodePoint(codePoint), glyph });
		}
	}
	return table;
}
