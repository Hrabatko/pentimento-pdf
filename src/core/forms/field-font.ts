// Widths of the characters of a bundled font (spec 026), read once from its file.
import fontkit from "@cantoo/fontkit";
import type { FieldFont } from "./field-picture.ts";

const known = new WeakMap<Uint8Array, FieldFont>();

export function fieldFont(file: Uint8Array): FieldFont {
	const cached = known.get(file);
	if (cached !== undefined) {
		return cached;
	}
	const created = fontkit.create(file);
	const font = "fonts" in created ? created.fonts[0] : created;
	if (font === undefined) {
		throw new Error("The font file has no font in it.");
	}
	const widths = new Map<string, number>();
	const charWidth = (char: string): number => {
		let width = widths.get(char);
		if (width === undefined) {
			const glyph = font.glyphForCodePoint(char.codePointAt(0) ?? 0);
			width = (glyph?.advanceWidth ?? 0) / font.unitsPerEm;
			widths.set(char, width);
		}
		return width;
	};
	const measured: FieldFont = {
		has: (char) => font.hasGlyphForCodePoint(char.codePointAt(0) ?? 0),
		width: (text) => {
			let width = 0;
			for (const char of text) {
				width += charWidth(char);
			}
			return width;
		},
	};
	known.set(file, measured);
	return measured;
}

/** Characters of the text the font doesn't have, each once. */
export function missingCharacters(text: string, font: FieldFont): string[] {
	return [...new Set(text.normalize("NFC"))].filter(
		(char) => !/[\r\n\t]/u.test(char) && !font.has(char),
	);
}
