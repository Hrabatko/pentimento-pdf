// Characters a font doesn't have (finding Z-062). Written anyway, they would be
// an empty box that nobody can find or copy, so such a text isn't written and
// the user learns which characters are the problem.
import type { PDFFont } from "@cantoo/pdf-lib";
import { type Message, message } from "../i18n/index.ts";

/**
 * What is written instead of a character the font lacks: nothing for an
 * invisible one (phones put some after "©"), a space for an unusual space.
 * null = the reader would miss it.
 */
export function substituteFor(char: string): "" | " " | null {
	if (/^[\p{Default_Ignorable_Code_Point}\p{Cc}]$/u.test(char)) {
		return "";
	}
	return /^\s$/u.test(char) ? " " : null;
}

/** Characters of a fallback font. */
export interface FontCharacters {
	has(char: string): boolean;
	/** The text with substitutes; what nothing replaces stays there. */
	writable(text: string): string;
	/** Characters of the text that can't be written, each once. */
	missing(text: string): string[];
}

export function charactersOf(font: PDFFont): FontCharacters {
	const known = new Set(font.getCharacterSet());
	const has = (char: string): boolean => known.has(char.codePointAt(0) ?? 0);
	return {
		has,
		writable: (text) =>
			Array.from(text, (char) =>
				has(char) ? char : (substituteFor(char) ?? char),
			).join(""),
		missing: (text) =>
			[...new Set(text)].filter(
				(char) => !has(char) && substituteFor(char) === null,
			),
	};
}

/** The text as an embedded font writes it in the page content. */
export function codesIn(font: PDFFont, text: string): Uint8Array {
	const digits = font
		.encodeText(text)
		.toString()
		.replace(/[<>\s]/g, "");
	const out = new Uint8Array(digits.length / 2);
	for (let i = 0; i < out.length; i++) {
		out[i] = Number.parseInt(digits.slice(2 * i, 2 * i + 2), 16);
	}
	return out;
}

/** The document didn't change: no font has these characters. */
export interface MissingCharacters {
	readonly kind: "missing-characters";
	readonly characters: readonly string[];
}

/** More of them (a text in Chinese) would only make the message long. */
const MOST_SHOWN = 10;

export function missingCharactersMessage(
	characters: readonly string[],
): Message {
	const shown = characters.slice(0, MOST_SHOWN);
	return message("textEdit.missingCharacters", {
		characters: [
			...shown,
			...(characters.length > MOST_SHOWN ? ["…"] : []),
		].join(" "),
	});
}
