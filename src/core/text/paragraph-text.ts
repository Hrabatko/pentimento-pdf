// The text of a paragraph as the user edits it (018): its rows joined into one
// text, with the place of every letter remembered, and the shape the text is
// written back into — edges, distances of rows, alignment.
import { type Piece, piecesOf } from "./line-rewrite.ts";
import { type Alignment, isBeside, type Paragraph } from "./paragraphs.ts";
import type { Row, RowLetter } from "./text-rows.ts";

/** A piece of a row and where it is in the text of the paragraph. */
export interface PlacedPiece extends Piece<RowLetter> {
	readonly at: number;
	/** Index of its row. */
	readonly row: number;
}

export interface TextRow {
	/** Where its text starts and ends in the text of the paragraph. */
	readonly from: number;
	readonly to: number;
	/** Its baseline and where its text starts and ends on the page. */
	readonly y: number;
	readonly x0: number;
	readonly x1: number;
	readonly pieces: readonly PlacedPiece[];
	/** The hyphen of a divided word: drawn, but not a part of the text. */
	readonly hyphen: Piece<RowLetter> | null;
}

export interface ParagraphText {
	readonly text: string;
	readonly rows: readonly TextRow[];
	/** All pieces in the order of the text. */
	readonly pieces: readonly PlacedPiece[];
}

export interface Shape {
	readonly alignment: Alignment | "justify";
	readonly left: number;
	readonly right: number;
	/** How far from the left edge the first row starts. */
	readonly indent: number;
	/** Distance of baselines of rows, and of paragraphs. */
	readonly leading: number;
	readonly spacing: number;
	/** Usual width of a space between words. */
	readonly space: number;
	/** The right edge of a row at this height (a picture may be next to it). */
	rightAt(y: number): number;
}

/** Edges closer than this are the same (in font sizes). */
const SAME_EDGE = 0.12;
/** Spaces differing more than this were stretched to the width of the text. */
const SAME_SPACE = 0.02;
const USUAL_SPACE = 0.25;

const isBlank = (text: string): boolean => text.trim() === "";

/** Pieces of the row without spaces at its ends (and without a bullet). */
function piecesOfRow(row: Row, from: number): Piece<RowLetter>[] {
	const pieces = piecesOf(row.letters.slice(from));
	const first = pieces.findIndex(({ text }) => !isBlank(text));
	const last = pieces.findLastIndex(({ text }) => !isBlank(text));
	return first === -1 ? [] : pieces.slice(first, last + 1);
}

/** Words that are written with a hyphen and may be divided right at it. */
const JOINED_BY_HYPHEN = /^li(?!\p{L})/u;

/**
 * Does the hyphen at the end of a row only divide a word? The one in
 * "Frýdek-Místek" or "e-mail" belongs to the word.
 */
function dividesWord(row: string, next: string): boolean {
	return (
		/\p{L}\u00ad$/u.test(row) ||
		(/\p{L}{2}[-\u2010]$/u.test(row) &&
			/^\p{Ll}/u.test(next) &&
			!JOINED_BY_HYPHEN.test(next))
	);
}

export function textOfParagraph({ rows, from }: Paragraph): ParagraphText {
	const read = rows.map((row, i) => piecesOfRow(row, i === 0 ? from : 0));
	const textOf = (pieces: readonly Piece[]): string =>
		pieces.map(({ text }) => text).join("");
	let text = "";
	const found = rows.map((row, index): TextRow => {
		const own = read[index] ?? [];
		const next = textOf(read[index + 1] ?? []);
		const written = textOf(own);
		const divided = next !== "" && dividesWord(written, next);
		const start = text.length;
		const pieces: PlacedPiece[] = [];
		for (const piece of divided ? own.slice(0, -1) : own) {
			pieces.push({ ...piece, at: text.length, row: index });
			text += piece.text;
		}
		const to = text.length;
		if (next !== "" && !/\p{L}[-\u00ad\u2010]$/u.test(written)) {
			text += " ";
		}
		return {
			from: start,
			to,
			y: row.y,
			x0: own[0]?.letters[0].x ?? row.x0,
			x1: own.at(-1)?.letters.at(-1)?.end ?? row.x1,
			pieces,
			hyphen: divided ? (own.at(-1) ?? null) : null,
		};
	});
	return { text, rows: found, pieces: found.flatMap(({ pieces }) => pieces) };
}

const median = (values: readonly number[]): number | undefined =>
	[...values].sort((a, b) => a - b)[(values.length - 1) >> 1];

/** Widths of single spaces between words of a row. */
function spacesIn({ pieces }: TextRow): number[] {
	return pieces.flatMap(({ text }, i) => {
		const [before, after] = [pieces[i - 1], pieces[i + 1]];
		return text === " " &&
			before !== undefined &&
			after !== undefined &&
			!isBlank(before.text) &&
			!isBlank(after.text)
			? [after.letters[0].x - (before.letters.at(-1)?.end ?? 0)]
			: [];
	});
}

/**
 * The shape of the paragraph. `fontSpace` = the width of a space in its font,
 * null when the font has none.
 */
export function shapeOf(
	paragraph: Paragraph,
	{ rows }: ParagraphText,
	fontSpace: number | null,
): Shape {
	const [first] = paragraph.rows;
	const { size } = first;
	const near = SAME_EDGE * size;
	const others = rows.slice(1);
	const last = rows.at(-1);
	const longest = Math.max(...rows.map(({ x1 }) => x1));
	const spaces = rows.map((row) => median(spacesIn(row)));
	// The last row isn't stretched, unless it is as long as the others.
	const natural =
		(last === undefined || longest - last.x1 <= near
			? undefined
			: median(spacesIn(last))) ??
		fontSpace ??
		Math.min(
			USUAL_SPACE * size,
			...spaces.filter((width) => width !== undefined),
		);
	const isStretched =
		paragraph.alignment === "left" &&
		rows.slice(0, -1).every(({ x1 }) => longest - x1 <= near) &&
		spaces
			.slice(0, -1)
			.some(
				(width) =>
					width !== undefined && Math.abs(width - natural) > SAME_SPACE * size,
			);
	const alignment = isStretched ? "justify" : paragraph.alignment;
	const width =
		Math.max(...rows.map(({ x0, x1 }) => x1 - x0)) + paragraph.spare;
	const middle = ((rows[0]?.x0 ?? 0) + (rows[0]?.x1 ?? 0)) / 2;
	const [left, right] =
		alignment === "center"
			? [middle - width / 2, middle + width / 2]
			: alignment === "right"
				? [longest - width, longest]
				: [
						others[0]?.x0 ?? first.x0,
						isStretched ? longest : longest + paragraph.spare,
					];
	const distances = others.map(({ y }, i) => (rows[i]?.y ?? y) - y);
	const leading = median(distances) ?? 1.2 * size;
	return {
		alignment,
		left,
		right,
		indent:
			alignment === "left" || alignment === "justify"
				? (rows[0]?.x0 ?? left) - left
				: 0,
		leading,
		spacing: Math.max(leading, paragraph.spacing ?? leading),
		space: isStretched ? natural : (median(rows.flatMap(spacesIn)) ?? natural),
		rightAt(y) {
			const beside = paragraph.pictures.filter((box) => isBeside(box, y, size));
			const narrowed = rows.filter((row) =>
				beside.some((box) => isBeside(box, row.y, size)),
			);
			return narrowed.length === 0
				? right
				: Math.min(right, Math.max(...narrowed.map(({ x1 }) => x1)));
		},
	};
}
