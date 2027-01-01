// Edits of page content that replace the text of a line (006). Everything
// else drawn there must stay as it is: in PDF a text often continues where the
// previous one ended, with the colour and spacing set before it. So the new
// text is drawn at the place of the old one — nothing around it changes the
// colour, clip or order of drawing — and then the position and spacing go back
// to what they were after the old text (independent review 2026-12-23).
import {
	formatExact,
	formatOperation,
	type Operand,
	type Operation,
} from "./content-stream.ts";
import type { Edit } from "./content-writer.ts";
import { substituteFor } from "./font-characters.ts";
import type { FontInfo } from "./fonts.ts";
import { type Matrix, multiply } from "./geometry.ts";
import { keptCharacters } from "./text-change.ts";
import {
	firstWithLetters,
	type Letter,
	lettersOf,
	type ShowRecord,
	type TextLine,
	type TextState,
} from "./text-lines.ts";

export type Records = readonly [ShowRecord, ...ShowRecord[]];

/** A part of the new text: characters in the codes of one font, spaces as shifts. */
export interface TextPart {
	/** Name of the font in the page resources. */
	readonly font: string;
	readonly items: readonly Operand[];
}

/**
 * How the new text of a line is drawn: like its first piece with letters.
 * Spaced-out letters are often written as shifts between them; the new text
 * gets them as spacing.
 */
export function drawingState(records: Records, line: TextLine): TextState {
	const ts = (firstWithLetters(records) ?? records[0]).textState;
	return {
		...ts,
		charSpacing: ts.charSpacing + line.letterSpacing * ts.size,
	};
}

/**
 * The same for a copy of the line drawn over it: its own look, but the spacing
 * of the line, for which the shifts between the letters are counted.
 */
export function copyState(records: Records, line: TextState): TextState {
	const own = (firstWithLetters(records) ?? records[0]).textState;
	// The size may be written differently (in the matrix).
	const ratio = line.size === 0 ? 1 : own.size / line.size;
	return {
		...own,
		charSpacing: line.charSpacing * ratio,
		wordSpacing: line.wordSpacing * ratio,
		scale: line.scale,
	};
}

/**
 * The text matrix of the new text: at the place where the line starts, with
 * the size of its first letter. Spaces before it may have another one (finding
 * Z-052); the transformation is the same in the whole line.
 */
export function startMatrix(records: Records): Matrix {
	const [a, b, c, d] = (firstWithLetters(records) ?? records[0]).startTm;
	const [, , , , e, f] = records[0].startTm;
	return [a, b, c, d, e, f];
}

/** Text in the font's codes; null = the font lacks a character. */
export function encodeWithFont(
	font: FontInfo,
	text: string,
): Uint8Array | null {
	const codes: number[] = [];
	for (const char of text) {
		const substitute = substituteFor(char);
		const code =
			font.encode(char) ??
			(substitute === " " ? font.encode(substitute) : undefined);
		if (code !== undefined) {
			codes.push(code);
		} else if (substitute !== "") {
			return null;
		}
	}
	return codesToBytes(font, codes);
}

/** What of a font is needed for drawing its characters. */
export type DrawnFont = Pick<FontInfo, "codeLength" | "width">;

function codesToBytes(font: DrawnFont, codes: readonly number[]): Uint8Array {
	const out = new Uint8Array(codes.length * font.codeLength);
	codes.forEach((code, i) => {
		if (font.codeLength === 2) {
			out[2 * i] = code >> 8;
			out[2 * i + 1] = code & 0xff;
		} else {
			out[i] = code;
		}
	});
	return out;
}

/**
 * Draws characters one after another and knows where the next one would be (in
 * text units from the start). Moving elsewhere is written as a shift.
 */
export class Pen {
	readonly #font: DrawnFont;
	readonly #state: TextState;
	readonly #items: Operand[] = [];
	#codes: number[] = [];
	#x = 0;

	constructor(font: DrawnFont, state: TextState) {
		this.#font = font;
		this.#state = state;
	}

	get x(): number {
		return this.#x;
	}

	draw(code: number): void {
		const { size, charSpacing, wordSpacing, scale } = this.#state;
		const space = this.#font.codeLength === 1 && code === 32 ? wordSpacing : 0;
		this.#codes.push(code);
		this.#x +=
			((this.#font.width(code) / 1000) * size + charSpacing + space) *
			(scale / 100);
	}

	moveTo(x: number): void {
		const unit = (this.#state.size * this.#state.scale) / 100000;
		const shift = unit === 0 ? 0 : Math.round((this.#x - x) / unit);
		if (shift !== 0) {
			this.#endString();
			this.#items.push({ kind: "number", value: shift });
			this.#x -= shift * unit;
		}
	}

	finish(): Operand[] {
		this.#endString();
		return this.#items;
	}

	#endString(): void {
		if (this.#codes.length > 0) {
			const bytes = codesToBytes(this.#font, this.#codes);
			this.#items.push({ kind: "string", bytes });
			this.#codes = [];
		}
	}
}

/** Letters that stay together, with the text they stand for. */
export interface Piece<L extends Letter = Letter> {
	readonly text: string;
	readonly letters: readonly [L, ...L[]];
}

/** Characters without any text belong to the one before them. */
export function piecesOf<L extends Letter>(letters: readonly L[]): Piece<L>[] {
	const pieces: Piece<L>[] = [];
	for (const letter of letters) {
		const last = pieces.at(-1);
		if (last !== undefined && (letter.text === "" || last.text === "")) {
			const text = last.text + letter.text;
			pieces[pieces.length - 1] = { text, letters: [...last.letters, letter] };
		} else {
			pieces.push({ text: letter.text, letters: [letter] });
		}
	}
	return pieces;
}

/** The codes a text has for its characters, for choosing among them. */
export function codeFinder(
	pieces: readonly Piece[],
): (char: string, near: number, beside: number | null) => number | undefined {
	const byText = new Map<string, Array<{ index: number; code: number }>>();
	for (const [index, { text, letters }] of pieces.entries()) {
		const { code } = letters[0];
		if (code !== null && letters.length === 1) {
			const known = byText.get(text) ?? [];
			byText.set(text, known);
			known.push({ index, code });
		}
	}
	return (char, near, beside) => {
		// A font may have more shapes of a character (small capitals, old-style
		// digits) and usually keeps those of one kind together.
		const distance = (item: { index: number; code: number }): number =>
			beside === null
				? Math.abs(item.index - near)
				: Math.abs(item.code - beside);
		const [first, ...rest] = byText.get(char) ?? [];
		return first === undefined
			? undefined
			: rest.reduce((a, b) => (distance(b) < distance(a) ? b : a), first).code;
	};
}

/**
 * New text of a line in the font's codes, and its width; null = the font lacks
 * a character. What the user didn't change keeps its shapes and distances
 * (findings Z-050 and Z-051). A font without a space (LaTeX writes none,
 * subsets often leave it out) isn't a reason for a fallback font: the spaces
 * are written as shifts, as wide as elsewhere in the line.
 */
export function encodeLine(
	font: FontInfo,
	text: string,
	line: TextLine,
): { readonly items: Operand[]; readonly advance: number } | null {
	const [firstRecord, ...others] = line.records;
	if (firstRecord === undefined) {
		return null;
	}
	const records: Records = [firstRecord, ...others];
	const state = drawingState(records, line);
	const [a, b] = multiply(startMatrix(records), firstRecord.ctm);
	const pointsPerUnit = Math.hypot(a, b) || 1;
	const pieces = piecesOf(lettersOf(records));
	const ownCode = codeFinder(pieces);
	/** Pieces by the place in the old text where they start. */
	const byPlace = new Map<number, Piece & { readonly index: number }>();
	let place = 0;
	for (const [index, piece] of pieces.entries()) {
		byPlace.set(place, { ...piece, index });
		place += piece.text.length;
	}
	const kept = keptCharacters(line.text, text);
	const pen = new Pen(font, state);
	/** The last kept piece: its start now, its old start, the end of its text. */
	let last: { x: number; oldX: number; to: number } | null = null;
	let near = 0;
	let beside: number | null = null;
	/** The next one starts as far from the last kept piece as the old one did. */
	const nextX = (): number => {
		const next = last === null ? undefined : byPlace.get(last.to)?.letters[0];
		return last === null || next === undefined
			? pen.x
			: last.x + (next.x - last.oldX) / pointsPerUnit;
	};

	for (let i = 0; i < text.length; ) {
		const old = kept[i] ?? -1;
		const piece = byPlace.get(old);
		if (
			piece !== undefined &&
			Array.from(piece.text, (_, j) => kept[i + j]).every(
				(from, j) => from === old + j,
			)
		) {
			const oldX = piece.letters[0].x;
			const x = nextX();
			for (const letter of piece.letters) {
				pen.moveTo(x + (letter.x - oldX) / pointsPerUnit);
				if (letter.code === null) {
					pen.moveTo(x + (letter.end - oldX) / pointsPerUnit);
				} else {
					pen.draw(letter.code);
				}
				beside = letter.code;
			}
			last = { x, oldX, to: old + piece.text.length };
			near = piece.index;
			i += piece.text.length;
			continue;
		}
		const typed = String.fromCodePoint(text.codePointAt(i) ?? 0);
		i += typed.length;
		const codeOf = (char: string): number | undefined =>
			ownCode(char, near, beside) ?? font.encode(char);
		const char =
			codeOf(typed) === undefined ? (substituteFor(typed) ?? typed) : typed;
		if (char === "") {
			continue;
		}
		pen.moveTo(nextX());
		last = null;
		const code = codeOf(char);
		if (code !== undefined) {
			pen.draw(code);
		} else if (char === " ") {
			pen.moveTo(pen.x + (line.spaceWidth * state.size * state.scale) / 100);
		} else {
			return null;
		}
		beside = char === " " ? null : (code ?? null);
	}
	return { items: pen.finish(), advance: pen.x };
}

/** Where the line has its characters, for those a fallback font lacks. */
export function ownCharacters(
	font: FontInfo | null,
	line: TextLine,
): (char: string, near: number) => number | undefined {
	const [first, ...others] = line.records;
	if (font === null || first === undefined) {
		return () => undefined;
	}
	const ownCode = codeFinder(piecesOf(lettersOf([first, ...others])));
	return (char, near) => ownCode(char, near, null) ?? font.encode(char);
}

export const setMatrix = (matrix: Matrix): string =>
	`${matrix.map(formatExact).join(" ")} Tm`;

export const setFont = (name: string, size: number): string =>
	formatOperation("Tf", [
		{ kind: "name", value: name },
		{ kind: "number", value: size },
	]);

export function draw(items: readonly Operand[]): string {
	const [only] = items;
	return items.length === 1 && only?.kind === "string"
		? formatOperation("Tj", items)
		: formatOperation("TJ", [{ kind: "array", items: [...items] }]);
}

/** Operations changing the spacing and way of drawing from one state to another. */
export function stateChange(from: TextState, to: TextState): string[] {
	const change = (operator: string, old: number, value: number): string[] =>
		old === value ? [] : [`${formatExact(value)} ${operator}`];
	return [
		...change("Tc", from.charSpacing, to.charSpacing),
		...change("Tw", from.wordSpacing, to.wordSpacing),
		...change("Tz", from.scale, to.scale),
		...change("Ts", from.rise, to.rise),
		...change("Tr", from.render, to.render),
	];
}

/** What ' and " do before drawing: spacing and the move to the next line. */
export function leadIn({ operator, operands }: Operation): string[] {
	if (operator === "'") {
		return ["T*"];
	}
	if (operator !== '"') {
		return [];
	}
	const [wordSpacing, charSpacing] = operands.map((operand) =>
		operand.kind === "number" ? formatExact(operand.value) : "0",
	);
	return [`${wordSpacing ?? "0"} Tw ${charSpacing ?? "0"} Tc T*`];
}

/** What of the text position the operations after this one still need. */
type Needed = "nothing" | "line" | "text";

function neededAfter(
	operations: readonly Operation[],
	index: number,
	rewritten: ReadonlySet<number>,
): Needed {
	for (let i = index + 1; i < operations.length; i++) {
		switch (operations[i]?.operator) {
			case "Tj":
			case "TJ":
				// A removed text needs nothing, a new one sets its own place — but
				// the line may go on from there.
				if (!rewritten.has(i)) {
					return "text";
				}
				break;
			case "Td":
			case "TD":
			case "T*":
			case "'":
			case '"':
				return "line";
			case "Tm":
			case "BT":
			case "ET":
				return "nothing";
			default:
				break;
		}
	}
	return "nothing";
}

/** Sets the text position back to the place where the old text ended. */
function restorePosition(record: ShowRecord, needed: Needed): string[] {
	if (needed === "nothing") {
		return [];
	}
	const line = setMatrix(record.lineTm);
	const { size, scale } = record.textState;
	const unit = (size * scale) / 100;
	if (needed === "line" || record.advance === 0 || unit === 0) {
		return [line];
	}
	const shift = `[${formatExact((-1000 * record.advance) / unit)}] TJ`;
	return [line, shift];
}

/**
 * Edits replacing the line's text (and its copies drawn over it) with the new
 * one; no parts = the text is only removed.
 */
export function rewriteLine(
	operations: readonly Operation[],
	line: TextLine,
	newText: readonly TextPart[],
): Edit[] {
	const layers = [line.records, ...line.copies];

	const write = (records: Records, last: ShowRecord): string[] => {
		const [first, ...rest] = line.records;
		if (first === undefined || newText.length === 0) {
			return [];
		}
		const own = drawingState([first, ...rest], line);
		const state = records[0] === first ? own : copyState(records, own);
		const { font, size } = state;
		let current = font;
		const change = (to: string | null): string[] => {
			if (font === null || to === null || to === current) {
				return [];
			}
			current = to;
			return [setFont(to, size)];
		};
		return [
			...stateChange(last.textState, state),
			setMatrix(startMatrix(records)),
			...newText.flatMap((part) => [...change(part.font), draw(part.items)]),
			...change(font),
			...stateChange(state, last.textState),
		];
	};

	const written = new Map<ShowRecord, readonly string[]>();
	for (const [first, ...rest] of layers) {
		// The new text goes to the place of the last piece: shapes drawn
		// between the pieces (a highlight) would otherwise cover it.
		const last = rest.at(-1) ?? first;
		if (first !== undefined && last !== undefined) {
			written.set(last, write([first, ...rest], last));
		}
	}
	return replaceRecords(operations, layers.flat(), written);
}

/**
 * Edits removing the pieces of text and drawing something else in the place of
 * some of them. What the content draws around them stays where it was.
 */
export function replaceRecords(
	operations: readonly Operation[],
	records: readonly ShowRecord[],
	drawn: ReadonlyMap<ShowRecord, readonly string[]>,
): Edit[] {
	const rewritten = new Set(records.map((r) => r.operationIndex));
	return records.map((record): Edit => {
		const { operation, operationIndex, before, after } = record;
		const written = drawn.get(record) ?? [];
		const needed =
			after.length > 0
				? "text"
				: neededAfter(operations, operationIndex, rewritten);
		const moved = written.length > 0 || before.length > 0;
		return {
			start: operation.start,
			end: operation.end,
			text: [
				...leadIn(operation),
				...(before.length > 0 ? [draw(before)] : []),
				...written,
				...(needed === "line" && !moved ? [] : restorePosition(record, needed)),
				...(after.length > 0 ? [draw(after)] : []),
			].join("\n"),
		};
	});
}
