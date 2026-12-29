// Rows of text as a person sees them (018). A line that can be edited on its
// own ends where the look changes (a bold word, a colour); a row puts such
// parts together again: they lie on one baseline and follow each other.
import type { ContentUnit, UnitLine } from "./content-units.ts";
import { apply, multiply } from "./geometry.ts";
import type { LineBetween } from "./page-shapes.ts";
import {
	COLUMN_GAP,
	INVISIBLE_TEXT,
	type Letter,
	lettersOf,
	sharesClip,
	type TextLine,
	WORD_GAP,
} from "./text-lines.ts";

/** A letter of a row; a space between two parts belongs to the left one. */
export interface RowLetter extends Letter {
	readonly part: TextLine;
}

export interface Row {
	readonly unit: ContentUnit;
	/** From left to right. */
	readonly parts: readonly TextLine[];
	readonly letters: readonly RowLetter[];
	readonly text: string;
	/** The part with most of the text: the others are exceptions in it. */
	readonly base: TextLine;
	/** Its size and baseline on the page. */
	readonly size: number;
	readonly y: number;
	/** From the first to the last character that isn't a space. */
	readonly x0: number;
	readonly x1: number;
}

/** Parts of a row differ in height less than this (in font sizes). */
const SAME_HEIGHT = 0.2;
/** A smaller part (an index above the line) may lie this much higher or lower. */
const INDEX_HEIGHT = 0.6;
export const INDEX_SIZE = 0.85;
const INDEX_GAP = 0.35;
/**
 * A wider gap than this is a part of the row only between texts drawn one
 * after the other; columns of a page may be closer than words in a row.
 */
const SURE_GAP = 0.6;
/** Parts may overlap by less than this. */
const OVERLAP = 0.5;

/** More texts at one height aren't a text for people; the search would be slow. */
const MAX_AT_HEIGHT = 500;

interface Part {
	readonly line: TextLine;
	readonly unit: ContentUnit;
	readonly letters: readonly Letter[];
	readonly y: number;
	readonly x0: number;
	readonly x1: number;
	previous: Part | null;
	next: Part | null;
}

/** Spaces a row may be divided at; a no-break space keeps words together. */
export const isSpace = (text: string): boolean =>
	/^[ \t\u2000-\u200a]+$/.test(text);

function toPart({ line, unit }: UnitLine): Part | null {
	const letters = lettersOf(line.records);
	const [first, last] = [letters[0], letters.at(-1)];
	const [record] = line.records;
	if (
		line.notEditable === INVISIBLE_TEXT ||
		first === undefined ||
		last === undefined ||
		record === undefined ||
		!(line.fontSize > 0)
	) {
		return null;
	}
	const [, y] = apply(multiply(record.startTm, record.ctm), 0, 0);
	return {
		line,
		unit,
		letters,
		y,
		x0: first.x,
		x1: last.end,
		previous: null,
		next: null,
	};
}

/** How far from the end of `left` the part starts; null = it doesn't follow. */
function distance(left: Part, right: Part): number | null {
	const [a, b] = [left.line.fontSize, right.line.fontSize];
	const size = Math.max(a, b);
	const height = Math.abs(left.y - right.y);
	const gap = right.x0 - left.x1;
	const isIndex = Math.min(a, b) < INDEX_SIZE * size;
	const isNext = right.line.index === left.line.index + 1;
	const fits =
		gap > -OVERLAP * Math.min(a, b) &&
		(height < SAME_HEIGHT * size
			? gap < (isNext ? COLUMN_GAP : SURE_GAP) * size
			: isIndex && height < INDEX_HEIGHT * size && gap < INDEX_GAP * size);
	return fits ? Math.abs(gap) : null;
}

function toRow(parts: readonly Part[]): Row | null {
	const letters: RowLetter[] = [];
	for (const { line, letters: own, x0 } of parts) {
		const last = letters.at(-1);
		if (
			last !== undefined &&
			x0 - last.end >= WORD_GAP * line.fontSize &&
			last.text.trim() !== "" &&
			own[0]?.text.trim() !== ""
		) {
			letters.push({
				text: " ",
				code: null,
				record: last.record,
				x: last.end,
				end: x0,
				part: last.part,
			});
		}
		letters.push(...own.map((letter) => ({ ...letter, part: line })));
	}
	const written = letters.filter(({ text }) => text.trim() !== "");
	const [first, last] = [written[0], written.at(-1)];
	const [some, ...others] = parts;
	if (some === undefined || first === undefined || last === undefined) {
		return null;
	}
	const lengthOf = ({ line }: Part): number => line.text.trim().length;
	const base = others.reduce(
		(most, part) => (lengthOf(part) > lengthOf(most) ? part : most),
		some,
	);
	return {
		unit: some.unit,
		parts: parts.map(({ line }) => line),
		letters,
		text: letters.map(({ text }) => text).join(""),
		base: base.line,
		size: base.line.fontSize,
		y: base.y,
		x0: first.x,
		x1: last.end,
	};
}

/** Rows of one content unit from the top down. */
export function rowsOf(
	lines: readonly UnitLine[],
	crossed: LineBetween,
): Row[] {
	const parts = lines.map(toPart).filter((part) => part !== null);
	// Texts by their height, to look for neighbours only among a few of them.
	const step = Math.max(1, ...parts.map(({ line }) => line.fontSize));
	const byHeight = new Map<number, Part[]>();
	for (const part of parts) {
		const level = Math.floor(part.y / step);
		const known = byHeight.get(level) ?? [];
		byHeight.set(level, known);
		known.push(part);
	}
	if ([...byHeight.values()].some((all) => all.length > MAX_AT_HEIGHT)) {
		return [];
	}
	const follows = (left: Part, right: Part): boolean => {
		const [from, to] = [left.line.records.at(-1), right.line.records[0]];
		const size = right.line.fontSize;
		return (
			from !== undefined &&
			to !== undefined &&
			sharesClip(from, to) &&
			!crossed(
				left.x1 - 0.1 * size,
				right.x0 + 0.1 * size,
				right.y + 0.1 * size,
				right.y + 0.4 * size,
			)
		);
	};
	const pairs = parts.flatMap((right) => {
		const level = Math.floor(right.y / step);
		return [level - 1, level, level + 1]
			.flatMap((near) => byHeight.get(near) ?? [])
			.flatMap((left) => {
				const gap =
					left === right || left.x0 >= right.x0 ? null : distance(left, right);
				return gap === null ? [] : [{ left, right, gap }];
			});
	});
	// The closest ones first: each part has at most one neighbour on each side.
	for (const { left, right } of pairs.sort((a, b) => a.gap - b.gap)) {
		if (left.next === null && right.previous === null && follows(left, right)) {
			left.next = right;
			right.previous = left;
		}
	}
	return parts
		.filter(({ previous }) => previous === null)
		.flatMap((first) => {
			const row: Part[] = [];
			for (let part: Part | null = first; part !== null; part = part.next) {
				row.push(part);
			}
			return toRow(row) ?? [];
		})
		.sort((a, b) => b.y - a.y || a.x0 - b.x0);
}
