// A rewritten line in a fallback font (006). Signs that font lacks (≤, →) stay
// in the font of the line when it has them: the user may not have touched them
// at all (finding Z-062).
import type { PDFFont } from "@cantoo/pdf-lib";
import { fail, ok, type Result } from "../result.ts";
import {
	charactersOf,
	codesIn,
	type MissingCharacters,
} from "./font-characters.ts";
import type { FontInfo } from "./fonts.ts";
import { ownCharacters, Pen, type TextPart } from "./line-rewrite.ts";
import type { TextLine, TextState } from "./text-lines.ts";

/** A font with its name in the resources of the content. */
export interface NamedFontOf<F> {
	readonly name: string;
	readonly font: F;
}

export interface FallbackLine {
	readonly parts: readonly TextPart[];
	readonly advance: number;
}

/** `line` is drawn in the `own` font, with the `state` of the new text. */
export function encodeWithFallback(
	newText: string,
	line: TextLine,
	state: TextState,
	own: NamedFontOf<FontInfo | null>,
	fallback: NamedFontOf<PDFFont>,
): Result<FallbackLine, MissingCharacters> {
	const characters = charactersOf(fallback.font);
	const ownCode = ownCharacters(own.font, line);
	const text = characters.writable(newText);
	const missing = characters
		.missing(text)
		.filter((char) => ownCode(char, 0) === undefined);
	if (missing.length > 0) {
		return fail({ kind: "missing-characters", characters: missing });
	}
	const parts: TextPart[] = [];
	let advance = 0;
	let plain = "";
	const endPlain = (): void => {
		if (plain !== "") {
			const bytes = codesIn(fallback.font, plain);
			parts.push({ font: fallback.name, items: [{ kind: "string", bytes }] });
			advance +=
				(fallback.font.widthOfTextAtSize(plain, state.size) +
					[...plain].length * state.charSpacing) *
				(state.scale / 100);
			plain = "";
		}
	};
	for (const [i, char] of [...text].entries()) {
		const code = characters.has(char) ? undefined : ownCode(char, i);
		if (own.font === null || code === undefined) {
			plain += char;
			continue;
		}
		endPlain();
		const pen = new Pen(own.font, state);
		pen.draw(code);
		parts.push({ font: own.name, items: pen.finish() });
		advance += pen.x;
	}
	endPlain();
	return ok({ parts, advance });
}
