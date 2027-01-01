// Letters of the new text of a paragraph (018): how each of them is drawn. What
// the user didn't change keeps its shape, font and distances; new text looks
// like the text it was written into. A character the document's font lacks
// takes its whole word to a fallback font, the rest stays in the document's;
// so does a sign in that word the fallback font lacks (≤, →).
import { substituteFor } from "./font-characters.ts";
import type { FontInfo, FontStyle } from "./fonts.ts";
import { type Matrix, multiply } from "./geometry.ts";
import {
	codeFinder,
	copyState,
	type DrawnFont,
	drawingState,
	type Records,
	startMatrix,
} from "./line-rewrite.ts";
import type { ParagraphText, PlacedPiece } from "./paragraph-text.ts";
import { keptCharacters } from "./text-change.ts";
import {
	firstWithLetters,
	origin,
	type ShowRecord,
	type TextLine,
	type TextState,
} from "./text-lines.ts";
import { isSpace, type Row } from "./text-rows.ts";

/** A font to draw with, under its name in the resources of the content. */
export interface NamedFont extends DrawnFont {
	readonly name: string;
	encode(char: string): number | undefined;
}

/** One drawing of the text; imitated bold and shadows have more of them. */
export interface Layer {
	readonly record: ShowRecord;
	readonly state: TextState;
	/** From text units to points on the page, without the place. */
	readonly matrix: Matrix;
	/** How far from the first drawing it is. */
	readonly dx: number;
	readonly dy: number;
}

/** How a part of the paragraph is drawn. */
export interface Format {
	readonly line: TextLine;
	readonly font: NamedFont;
	readonly layers: readonly [Layer, ...Layer[]];
	/** Points on the page in a unit of text space. */
	readonly unit: number;
	/** How far above the baseline of the row it lies (an index). */
	readonly rise: number;
}

/** A letter to draw; x is counted from the start of its word or row. */
export interface Glyph {
	readonly code: number;
	readonly font: NamedFont;
	readonly format: Format;
	readonly x: number;
	readonly end: number;
}

/** A part of the new text: a kept piece of the old one, or a new character. */
export interface Unit {
	readonly text: string;
	/** Where it is in the new text. */
	readonly at: number;
	/** Where it was in the old one; -1 = it is new. */
	readonly old: number;
	/** null also for a space between two rows, which wasn't drawn. */
	readonly piece: PlacedPiece | null;
	readonly format: Format;
}

export interface Word {
	readonly glyphs: readonly Glyph[];
	readonly width: number;
	/** Where it is in the new text. */
	readonly from: number;
	readonly to: number;
}

const styleKey = ({ serif, bold, italic }: FontStyle): string =>
	[serif, bold, italic].map(Number).join("");

const point = (record: ShowRecord): [number, number] =>
	origin(record.startTm, record.ctm);

function layersOf(line: TextLine): [Layer, ...Layer[]] | null {
	const layers: Layer[] = [];
	let main: { state: TextState; x: number; y: number } | null = null;
	for (const [first, ...rest] of [line.records, ...line.copies]) {
		if (first === undefined) {
			continue;
		}
		const records: Records = [first, ...rest];
		const record = firstWithLetters(records) ?? first;
		const [x, y] = point(record);
		const state: TextState =
			main === null
				? drawingState(records, line)
				: copyState(records, main.state);
		main ??= { state, x, y };
		const [a, b, c, d] = multiply(startMatrix(records), first.ctm);
		layers.push({
			record,
			state,
			matrix: [a, b, c, d, 0, 0],
			dx: x - main.x,
			dy: y - main.y,
		});
	}
	const [first, ...copies] = layers;
	return first === undefined ? null : [first, ...copies];
}

/** Reads how the paragraph is written and prepares its new text. */
export class Letters {
	readonly #fonts: ReadonlyMap<string, FontInfo | null>;
	readonly #rows: readonly Row[];
	readonly #formats = new Map<TextLine, Format>();
	readonly #codes = new Map<string, ReturnType<typeof codeFinder>>();
	readonly #order = new Map<PlacedPiece, number>();
	/** Fallback fonts by style, filled in by the caller. */
	readonly #fallbacks = new Map<string, NamedFont>();
	readonly #old: ParagraphText;

	constructor(
		old: ParagraphText,
		rows: readonly Row[],
		fonts: ReadonlyMap<string, FontInfo | null>,
	) {
		this.#old = old;
		this.#rows = rows;
		this.#fonts = fonts;
		const byFont = new Map<string, PlacedPiece[]>();
		for (const [index, piece] of old.pieces.entries()) {
			this.#order.set(piece, index);
			const name = this.formatOf(piece.letters[0].part).font.name;
			const own = byFont.get(name) ?? [];
			byFont.set(name, own);
			own.push(piece);
		}
		for (const [name, pieces] of byFont) {
			this.#codes.set(name, codeFinder(pieces));
		}
	}

	formatOf(line: TextLine): Format {
		const known = this.#formats.get(line);
		if (known !== undefined) {
			return known;
		}
		const layers = layersOf(line);
		const name = layers?.[0].state.font ?? "";
		const font = this.#fonts.get(name) ?? null;
		if (layers === null || font === null) {
			// Such a line isn't editable, so the paragraph isn't either.
			throw new Error("A line without a readable font");
		}
		const [{ matrix, record }] = layers;
		const row = this.#rows.find(({ parts }) => parts.includes(line));
		const format: Format = {
			line,
			font: named(name, font),
			layers,
			unit: Math.hypot(matrix[0], matrix[1]) || 1,
			rise: point(record)[1] - (row?.y ?? point(record)[1]),
		};
		this.#formats.set(line, format);
		return format;
	}

	/** Divides the new text and finds how each part of it will look. */
	unitsOf(newText: string): Unit[] {
		const { text: oldText, pieces } = this.#old;
		const kept = keptCharacters(oldText, newText);
		const byPlace = new Map(pieces.map((piece) => [piece.at, piece]));
		const found: Array<Omit<Unit, "format"> & { format: Format | null }> = [];
		for (let i = 0; i < newText.length; ) {
			const old = kept[i] ?? -1;
			const piece = byPlace.get(old);
			const whole =
				piece !== undefined &&
				Array.from(piece.text, (_, j) => j).every(
					(j) => kept[i + j] === old + j,
				);
			const text = whole
				? piece.text
				: String.fromCodePoint(newText.codePointAt(i) ?? 0);
			found.push({
				text,
				at: i,
				old: whole || (piece === undefined && text === " ") ? old : -1,
				piece: whole ? piece : null,
				format: whole ? this.formatOf(piece.letters[0].part) : null,
			});
			i += Math.max(1, text.length);
		}
		return this.#withFormats(found, kept);
	}

	/**
	 * New text that replaced something looks like it; text only added looks
	 * like what is before it, at the start of the paragraph what is after it.
	 */
	#withFormats(
		units: ReadonlyArray<Omit<Unit, "format"> & { format: Format | null }>,
		kept: readonly number[],
	): Unit[] {
		const { text: oldText, pieces } = this.#old;
		const first = pieces[0];
		if (first === undefined) {
			return [];
		}
		const result: Unit[] = [];
		let replaced: Format | null = null;
		for (const [i, unit] of units.entries()) {
			if (unit.format !== null) {
				replaced = null;
				result.push({ ...unit, format: unit.format });
				continue;
			}
			const before = result.at(-1);
			// A part of a ligature, or a space between rows.
			const own = kept[unit.at] ?? -1;
			if (own !== -1) {
				replaced = null;
				const old = pieces.find(
					({ at, text }) => at <= own && own < at + text.length,
				);
				result.push({
					...unit,
					format:
						old === undefined
							? (before?.format ?? this.formatOf(first.letters[0].part))
							: this.formatOf(old.letters[0].part),
				});
				continue;
			}
			if (before === undefined || (kept[unit.at - 1] ?? -1) !== -1) {
				const from = (kept[unit.at - 1] ?? -1) + 1;
				let end = unit.at;
				while (end < kept.length && (kept[end] ?? -1) < from) {
					end++;
				}
				const to = kept[end] ?? oldText.length;
				const old = pieces.find(
					({ at, text }) => at >= from && at < to && text.trim() !== "",
				);
				replaced =
					old === undefined ? null : this.formatOf(old.letters[0].part);
			}
			const next = units.find(({ format }, j) => j > i && format !== null);
			result.push({
				...unit,
				format:
					replaced ??
					before?.format ??
					next?.format ??
					this.formatOf(first.letters[0].part),
			});
		}
		return result;
	}

	/** Styles of fallback fonts the words need. */
	missingStyles(words: readonly (readonly Unit[])[]): FontStyle[] {
		const styles = new Map<string, FontStyle>();
		for (const word of words) {
			for (const { line } of this.#lacking(word)) {
				styles.set(styleKey(line.style), line.style);
			}
		}
		return [...styles.values()];
	}

	addFallback(style: FontStyle, font: NamedFont): void {
		this.#fallbacks.set(styleKey(style), font);
	}

	/** Formats of the word whose font lacks some of its characters. */
	#lacking(word: readonly Unit[]): Set<Format> {
		const lacking = new Set<Format>();
		for (const unit of word) {
			if (
				unit.piece === null &&
				this.#find(unit, 0, null) === null &&
				substituteFor(unit.text) === null
			) {
				lacking.add(unit.format);
			}
		}
		return lacking;
	}

	/** Characters no font has, each once; the fallback ones are added already. */
	missingCharacters(words: readonly (readonly Unit[])[]): string[] {
		const missing = words.flatMap((word) => {
			const lacking = this.#lacking(word);
			return word.filter(
				(unit) =>
					unit.piece === null &&
					lacking.has(unit.format) &&
					this.#find(unit, 0, null) === null &&
					this.#fallback(unit) === null,
			);
		});
		return [...new Set(missing.map(({ text }) => text))];
	}

	/** The character in the font of its format, or in another part of it. */
	#find(
		{ text, format }: Unit,
		near: number,
		beside: number | null,
	): { readonly font: NamedFont; readonly code: number } | null {
		const { font, line } = format;
		const own = this.#codes.get(font.name)?.(text, near, beside);
		const code = own ?? font.encode(text);
		if (code !== undefined) {
			return { font, code };
		}
		// Word divides one font into two: Czech letters are in the other one.
		for (const [name, other] of this.#fonts) {
			if (
				other !== null &&
				other.unsupported === null &&
				other.name !== "" &&
				other.name === line.fontName
			) {
				const found =
					this.#codes.get(name)?.(text, near, beside) ?? other.encode(text);
				if (found !== undefined) {
					return { font: named(name, other), code: found };
				}
			}
		}
		return null;
	}

	/** Width of a character on the page. */
	#advance(format: Format, font: DrawnFont, code: number): number {
		const [{ state }] = format.layers;
		return (
			((font.width(code) / 1000) * state.size + state.charSpacing) *
			(state.scale / 100) *
			format.unit
		);
	}

	/** Width of a space in the font of the format; null = it has none. */
	spaceWidth(format: Format): number | null {
		const code = format.font.encode(" ");
		return code === undefined ? null : this.#advance(format, format.font, code);
	}

	/** Puts the letters of a word next to each other. */
	setWord(units: readonly Unit[]): Word {
		const lacking = this.#lacking(units);
		const glyphs: Glyph[] = [];
		let x = 0;
		let near = 0;
		let last: { readonly piece: PlacedPiece; readonly x: number } | null = null;
		for (const unit of units) {
			const { piece, format } = unit;
			const fallback = lacking.has(format) ? this.#fallback(unit) : null;
			if (piece !== null && fallback === null) {
				const [first] = piece.letters;
				if (
					last !== null &&
					last.piece.row === piece.row &&
					last.piece.at + last.piece.text.length === piece.at
				) {
					x = last.x + (first.x - last.piece.letters[0].x);
				}
				last = { piece, x };
				for (const letter of piece.letters) {
					const from = x + (letter.x - first.x);
					if (letter.code !== null) {
						glyphs.push({
							code: letter.code,
							font: format.font,
							format,
							x: from,
							end: from + (letter.end - letter.x),
						});
					}
				}
				x += (piece.letters.at(-1) ?? first).end - first.x;
				near = this.#order.get(piece) ?? near;
				continue;
			}
			last = null;
			const own =
				fallback === null
					? this.#find(unit, near, glyphs.at(-1)?.code ?? null)
					: null;
			for (const { font, code } of fallback ?? (own === null ? [] : [own])) {
				const end = x + this.#advance(format, font, code);
				glyphs.push({ code, font, format, x, end });
				x = end;
			}
		}
		const [first] = units;
		const end = units.at(-1);
		return {
			glyphs,
			width: x,
			from: first?.at ?? 0,
			to: end === undefined ? 0 : end.at + end.text.length,
		};
	}

	/** The characters in the fallback font; null = it lacks some of them. */
	#fallback({
		format: { line },
		text,
	}: Unit): Array<{ readonly font: NamedFont; readonly code: number }> | null {
		const font = this.#fallbacks.get(styleKey(line.style));
		const drawn: Array<{ readonly font: NamedFont; readonly code: number }> =
			[];
		for (const char of text) {
			const code = font?.encode(char);
			if (font !== undefined && code !== undefined) {
				drawn.push({ font, code });
			} else if (substituteFor(char) === null) {
				return null;
			}
		}
		return drawn;
	}

	/** Spaces of a gap as characters, so that copying the text finds them. */
	setSpaces(units: readonly Unit[], x: number, width: number): Glyph[] {
		return units.flatMap((unit, i): Glyph[] => {
			const { format, piece } = unit;
			const code = piece?.letters[0].code ?? format.font.encode(" ");
			if (code === null || code === undefined || !isSpace(unit.text)) {
				return [];
			}
			const from = x + (i * width) / units.length;
			return [
				{
					code,
					font: format.font,
					format,
					x: from,
					end: from + this.#advance(format, format.font, code),
				},
			];
		});
	}
}

const named = (name: string, font: FontInfo): NamedFont => ({
	name,
	codeLength: font.codeLength,
	width: (code) => font.width(code),
	encode: (char) => font.encode(char),
});
