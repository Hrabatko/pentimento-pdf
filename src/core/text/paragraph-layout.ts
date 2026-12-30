// Dividing the new text of a paragraph into rows (018). Rows the change didn't
// reach stay exactly as they were, spacing and divided words included; the
// others are filled word by word up to the width of the paragraph.
import type { Glyph, Letters, Unit, Word } from "./paragraph-letters.ts";
import type { ParagraphText, Shape, TextRow } from "./paragraph-text.ts";
import { isSpace } from "./text-rows.ts";

/** A row of the new text. */
export interface NewRow {
	readonly y: number;
	/** The old row it is a copy of; it may lie elsewhere. */
	readonly copyOf: number | null;
	/** Letters with their places on the page (empty for a copy). */
	readonly glyphs: readonly Glyph[];
}

/** A word and the spaces before it. */
interface Item {
	readonly spaces: readonly Unit[];
	readonly units: readonly Unit[];
}

/** The same with the letters put next to each other. */
interface SetItem extends Item {
	readonly word: Word;
}

/** Text between two new lines the user typed. */
type Block = readonly Item[];

export function blocksOf(units: readonly Unit[]): Block[] {
	const blocks: Item[][] = [[]];
	let spaces: Unit[] = [];
	let word: Unit[] = [];
	const endWord = (): void => {
		if (word.length > 0) {
			blocks.at(-1)?.push({ spaces, units: word });
			[spaces, word] = [[], []];
		}
	};
	for (const unit of units) {
		if (unit.text === "\n") {
			endWord();
			spaces = [];
			blocks.push([]);
		} else if (isSpace(unit.text)) {
			endWord();
			// A space the text was divided at isn't an indent of the new line.
			const starts = blocks.length > 1 && blocks.at(-1)?.length === 0;
			if (!starts || spaces.length > 0 || unit.piece === null) {
				spaces.push(unit);
			}
		} else {
			word.push(unit);
		}
	}
	endWord();
	return blocks;
}

/** Rounding must not move the last word of a row to the next one. */
const TOLERANCE = 0.01;

/** Rows of the old text and what of the new one is the same. */
class OldRows {
	readonly #old: ParagraphText;
	/** Place in the new text → the place in the old one. */
	readonly #kept = new Map<number, number>();
	/** Place in the new text → where the part that is the same ends. */
	readonly #runEnds = new Map<number, number>();

	constructor(old: ParagraphText, units: readonly Unit[]) {
		this.#old = old;
		let next: { from: number; end: number } | null = null;
		for (const { at, text, old: from } of [...units].reverse()) {
			if (from === -1) {
				next = null;
				continue;
			}
			const end: number =
				next !== null && next.from === from + text.length
					? next.end
					: at + text.length;
			this.#kept.set(at, from);
			this.#runEnds.set(at, end);
			next = { from, end };
		}
	}

	/** The old row whose whole text is at this place of the new one. */
	at(place: number): { readonly index: number; readonly row: TextRow } | null {
		const from = this.#kept.get(place);
		const index = this.#old.rows.findIndex((row) => row.from === from);
		const row = this.#old.rows[index];
		return row !== undefined && this.#same(place) >= row.to - row.from
			? { index, row }
			: null;
	}

	/** Is the first word of the next row still behind the row? */
	isFollowed(place: number, index: number): boolean {
		const [row, next] = [this.#old.rows[index], this.#old.rows[index + 1]];
		if (row === undefined || next === undefined) {
			return false;
		}
		const space = this.#old.text.indexOf(" ", next.from);
		const end = space === -1 ? this.#old.text.length : space;
		return this.#same(place) >= end - row.from;
	}

	/** How much of the text from this place on is the same. */
	#same(place: number): number {
		return (this.#runEnds.get(place) ?? place) - place;
	}
}

/** Divides the text into rows with places on the page. */
export function layOut(
	old: ParagraphText,
	shape: Shape,
	letters: Letters,
	units: readonly Unit[],
): NewRow[] {
	const oldRows = new OldRows(old, units);
	const rows: NewRow[] = [];
	const [top] = old.rows;
	let y = top?.y ?? 0;
	const blocks = blocksOf(units);

	for (const [blockIndex, block] of blocks.entries()) {
		/** The baseline of the next row. */
		const nextY = (isFirst: boolean): number => {
			const last = rows.at(-1);
			const same = blockIndex === 0 ? old.rows[rows.length]?.y : undefined;
			return last === undefined
				? y
				: (same ?? last.y - (isFirst ? shape.spacing : shape.leading));
		};
		const set = (item: Item): SetItem => ({
			...item,
			word: letters.setWord(item.units),
		});
		const queue = block.map(set);
		if (queue.length === 0) {
			// An empty line the user left there.
			rows.push({ y: nextY(true), copyOf: null, glyphs: [] });
			continue;
		}
		for (let at = 0; at < queue.length; ) {
			const isFirst = at === 0;
			y = nextY(isFirst);
			const start = shape.left + (isFirst ? shape.indent : 0);
			const right = shape.rightAt(y);
			const place = queue[at]?.word.from ?? 0;
			const found = oldRows.at(place);
			const fits =
				found !== null &&
				right === shape.rightAt(found.row.y) &&
				(shape.indent === 0 || isFirst === (found.index === 0)) &&
				!(isFirst && (queue[at]?.spaces.length ?? 0) > 0);
			// Words that surely fit: they were in this row before.
			let sure = at + 1;
			if (found !== null && fits) {
				const end = place + (found.row.to - found.row.from);
				while (sure < queue.length && (queue[sure]?.word.to ?? 0) <= end) {
					sure++;
				}
				const isEnd = (queue.at(-1)?.word.to ?? 0) <= end;
				const isOldEnd = found.index === old.rows.length - 1;
				const isWhole = found.row.hyphen === null;
				if (
					isEnd
						? isWhole && (isOldEnd || shape.alignment !== "justify")
						: oldRows.isFollowed(place, found.index)
				) {
					rows.push({ y, copyOf: found.index, glyphs: [] });
					// The rest of a word divided at the end of the row comes next.
					const rest = queue[sure];
					if (rest !== undefined && rest.word.from < end) {
						queue[sure] = set({
							spaces: [],
							units: rest.units.filter((unit) => unit.at >= end),
						});
					}
					at = sure;
					continue;
				}
			}
			at = fillRow(queue, at, sure, { y, start, right });
		}
	}
	return rows;

	/** Fills one row; returns the index of the first word of the next one. */
	function fillRow(
		queue: SetItem[],
		from: number,
		sure: number,
		{ y, start, right }: { y: number; start: number; right: number },
	): number {
		const room = right - start + TOLERANCE * shape.space;
		const placed: Array<{
			readonly spaces: readonly Unit[];
			readonly gap: number;
			readonly word: Word;
		}> = [];
		let width = 0;
		let next = from;
		for (; next < queue.length; next++) {
			const item = queue[next];
			if (item === undefined) {
				break;
			}
			const isFirst = next === from;
			// Spaces at a place where the text was divided disappear.
			const spaces = isFirst && from > 0 ? [] : item.spaces;
			const gap = gapOf(spaces, isFirst ? undefined : queue[next - 1], item);
			if (width + gap + item.word.width > room && next >= sure) {
				break;
			}
			if (isFirst && gap + item.word.width > room) {
				const [head, tail] = divide(item.word, room - gap);
				if (tail !== null) {
					queue.splice(
						next,
						1,
						{ ...item, word: head },
						{ ...item, spaces: [], word: tail },
					);
					placed.push({ spaces, gap, word: head });
					width = gap + head.width;
					next++;
					break;
				}
			}
			placed.push({ spaces, gap, word: item.word });
			width += gap + item.word.width;
		}
		const isLast = next >= queue.length;
		const spare = right - start - width;
		const gaps = placed.slice(1).filter(({ gap }) => gap > 0).length;
		const stretch =
			shape.alignment === "justify" && !isLast && gaps > 0 && spare > 0
				? spare / gaps
				: 0;
		let x =
			start +
			(shape.alignment === "right"
				? spare
				: shape.alignment === "center"
					? spare / 2
					: 0);
		const glyphs: Glyph[] = [];
		for (const [i, { spaces, gap, word }] of placed.entries()) {
			const wide = gap + (i > 0 && gap > 0 ? stretch : 0);
			glyphs.push(...letters.setSpaces(spaces, x, wide));
			x += wide;
			const at = x;
			glyphs.push(
				...word.glyphs.map((glyph) => ({
					...glyph,
					x: at + glyph.x,
					end: at + glyph.end,
				})),
			);
			x += word.width;
		}
		rows.push({ y, copyOf: null, glyphs });
		return next;
	}

	/** Width of the spaces: as before when nothing around them changed. */
	function gapOf(
		spaces: readonly Unit[],
		before: Item | undefined,
		after: Item,
	): number {
		const [left, right] = [before?.units.at(-1)?.piece, after.units[0]?.piece];
		const end = left?.letters.at(-1)?.end;
		return shape.alignment !== "justify" &&
			left != null &&
			right != null &&
			end !== undefined &&
			left.row === right.row &&
			spaces.every(({ piece }) => piece !== null) &&
			right.at - (left.at + left.text.length) === spaces.length
			? right.letters[0].x - end
			: spaces.length * shape.space;
	}
}

/** Divides a word longer than the row; null = it can't be divided. */
function divide(word: Word, room: number): [Word, Word | null] {
	const count = Math.max(
		1,
		word.glyphs.filter(({ end }) => end <= room).length,
	);
	const [last, next] = [word.glyphs[count - 1], word.glyphs[count]];
	if (last === undefined || next === undefined) {
		return [word, null];
	}
	return [
		{ ...word, glyphs: word.glyphs.slice(0, count), width: next.x },
		{
			...word,
			glyphs: word.glyphs.slice(count).map((glyph) => ({
				...glyph,
				x: glyph.x - next.x,
				end: glyph.end - next.x,
			})),
			width: word.width - next.x,
		},
	];
}
