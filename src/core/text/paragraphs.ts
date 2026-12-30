// Paragraphs of a page (018). A PDF doesn't know them, it only has pieces of
// text at some places, so they are found the way a person sees them: rows
// below each other in the same font and size, with a common edge and regular
// distances. When in doubt rows stay separate: editing a line is always
// possible, joining what doesn't belong together would change the document.
import { type Message, message } from "../i18n/index.ts";
import { ADDED_TEXT_TAG } from "./add-text.ts";
import type { ContentUnit, PageText, UnitLine } from "./content-units.ts";
import type { Box } from "./geometry.ts";
import { boxAround } from "./geometry.ts";
import { lineBetween } from "./page-shapes.ts";
import { sharesClip, type TextLine } from "./text-lines.ts";
import {
	INDEX_SIZE,
	isSpace,
	type Row,
	type RowLetter,
	rowsOf,
} from "./text-rows.ts";

export type Alignment = "left" | "right" | "center";

export interface Paragraph {
	readonly unit: ContentUnit;
	/** From the top down, at least two. */
	readonly rows: readonly [Row, Row, ...Row[]];
	/** Where the text starts in the letters of the first row, after a bullet. */
	readonly from: number;
	readonly alignment: Alignment;
	/** How much longer than the longest row the text may get. */
	readonly spare: number;
	/** Pictures the rows end at. */
	readonly pictures: readonly Box[];
	/** Distance of baselines to the paragraph below (or above) it. */
	readonly spacing: number | null;
	readonly box: Box;
	/** Why it can't be edited as a whole; null = it can. */
	readonly notEditable: Message | null;
}

// Distances are in font sizes.
/** Rows of a paragraph are at least and at most this far from each other. */
const MIN_LEADING = 0.8;
const MAX_LEADING = 2.6;
/** The same without another row to compare with (1.5 of the usual spacing). */
const MAX_UNSURE_LEADING = 1.9;
/** Differences of the distances inside a paragraph. */
const LEADING_TOLERANCE = 0.2;
/** Indexes above and below the line push the rows apart. */
const INDEX_TOLERANCE = 0.5;
const SIZE_TOLERANCE = 0.03;
const EDGE_TOLERANCE = 0.12;
/** The first row starts at most this far from the others. */
const MAX_INDENT = 6;
/** A bullet drawn as a shape is at most this far from its text. */
const BULLET_GAP = 3;
/** A paragraph further away doesn't show the usual distance of paragraphs. */
const MAX_SPACING = 4;
const SPACE = 0.25;
/** A gap this wide among smaller ones divides columns of a table. */
const TABLE_GAP = 0.9;

/** The longest text that can be a cell of a table next to the text. */
const CELL_LENGTH = 15;
/** Rows shorter than this don't show that the text was divided by its width. */
const MIN_WORDS = 2.5;
const MIN_LENGTH = 14;
/** The same for two rows, which could be just two lines of an address. */
const MIN_PAIR_LENGTH = 20;
/** The same when no row starts with a small letter. */
const MIN_SURE_LENGTH = 40;

const BULLET = /^[•‣◦▪▫●○■□▶►➢✓✔❖⁃∙·*\ue000-\uf8ff]$/;
const DASH = /^[-–—]$/;
const NUMBER =
	/^\(?(?:\d{1,3}|[a-z]|[ivx]{1,4})[.)]$|^\d{1,2}(?:\.\d{1,2}){1,4}\.?$/i;

/** A bullet or number at the start of a row, and the text after it. */
interface Marker {
	readonly text: string;
	readonly kind: "bullet" | "dash" | "number";
	/** The first letter of the text after it, and where it is. */
	readonly from: number;
	readonly x: number;
}

function markerOf(row: Row): Marker | null {
	const start = row.letters.findIndex(({ text }) => text.trim() !== "");
	const space = row.letters.findIndex(
		({ text }, i) => i > start && text.trim() === "",
	);
	// A bullet in a font of its own doesn't need a space, its place is enough.
	const [first] = row.parts;
	const alone =
		first !== undefined &&
		row.parts.length > 1 &&
		first.records.reduce((sum, { chars }) => sum + chars.length, 0) === 1 &&
		first.fontName !== row.base.fontName
			? row.letters.findIndex(({ part }) => part !== first)
			: -1;
	const end = space === -1 || (alone !== -1 && alone < space) ? alone : space;
	const from = row.letters.findIndex(
		({ text }, i) => i >= end && text.trim() !== "",
	);
	const letter = row.letters[from];
	if (end === -1 || letter === undefined) {
		return null;
	}
	const text = row.letters
		.slice(start, end)
		.map((l) => l.text)
		.join("");
	const kind =
		BULLET.test(text) || (end === alone && first?.notEditable !== null)
			? "bullet"
			: DASH.test(text)
				? "dash"
				: NUMBER.test(text)
					? "number"
					: null;
	return kind === null ? null : { text, kind, from, x: letter.x };
}

/** The value of the last part of a number: "2.3." is 3, "c)" is 3. */
function itemNumber({ text }: Marker): number {
	const last =
		text
			.replace(/[().]+$/, "")
			.split(/[.(]/)
			.at(-1) ?? "";
	return /^\d+$/.test(last)
		? Number(last)
		: last.toLowerCase().charCodeAt(0) - 96;
}

/** A row with what is known about its surroundings. */
interface Placed {
	readonly row: Row;
	readonly marker: Marker | null;
	/** A bullet drawn as a shape lies before it. */
	readonly dotted: boolean;
	/** Has a gap that divides columns of a table. */
	readonly tabular: boolean;
	/** Pictures next to it, where the row had to end. */
	readonly pictures: readonly Box[];
	above: Placed | null;
	below: Placed | null;
	/** Short texts at the same height that lie in a column of short texts. */
	cells: readonly Row[];
}

/** Is one gap in the row much wider than the others? */
function isTabular(row: Row, marker: Marker | null): boolean {
	const letters = row.letters.slice(marker?.from ?? 0);
	const gaps: number[] = [];
	let end: number | null = null;
	for (const { text, x, end: to } of letters) {
		if (text.trim() === "") {
			continue;
		}
		if (end !== null && x - end > 0.5 * SPACE * row.size) {
			gaps.push((x - end) / row.size);
		}
		end = to;
	}
	gaps.sort((a, b) => a - b);
	const widest = gaps.at(-1) ?? 0;
	const usual = gaps.length < 2 ? SPACE : (gaps[(gaps.length - 1) >> 1] ?? 0);
	return widest > TABLE_GAP && widest > 2.5 * usual;
}

const overlaps = (a: Row, b: Row): boolean =>
	Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.1 * Math.min(a.size, b.size);

/** What else lies on the page next to the text. */
type Surroundings = Pick<PageText, "dots" | "imageAreas">;

/** Does a bullet drawn as a shape lie right before the row? */
const isDotted = ({ x0, y, size }: Row, dots: readonly Box[]): boolean =>
	dots.some(
		(dot) =>
			dot[2] <= x0 &&
			x0 - dot[2] <= BULLET_GAP * size &&
			dot[1] >= y - 0.1 * size &&
			dot[3] <= y + 0.8 * size,
	);

/** Does the picture lie at the height of a row? */
export const isBeside = (picture: Box, y: number, size: number): boolean =>
	picture[1] < y + 0.7 * size && picture[3] > y;

/** Pictures to the right of the row. */
const picturesBeside = (
	{ x1, y, size }: Row,
	pictures: readonly Box[],
): readonly Box[] =>
	pictures.filter((box) => box[0] >= x1 && isBeside(box, y, size));

/** Finds for every row the only one right above and below it. */
function placeRows(
	rows: readonly Row[],
	{ dots, imageAreas }: Surroundings,
): Placed[] {
	const placed = rows.map((row): Placed => {
		const marker = markerOf(row);
		return {
			row,
			marker,
			dotted: isDotted(row, dots),
			pictures: picturesBeside(row, imageAreas),
			tabular: isTabular(row, marker),
			above: null,
			below: null,
			cells: [],
		};
	});
	/** Rows in the direction whose distance is (almost) the smallest one. */
	const nearest = (index: number, step: 1 | -1): Placed[] => {
		const found: Placed[] = [];
		const from = placed[index]?.row;
		let limit = Number.POSITIVE_INFINITY;
		for (let i = index + step; from !== undefined; i += step) {
			const other = placed[i];
			const away = other === undefined ? 0 : Math.abs(other.row.y - from.y);
			if (other === undefined || away > Math.min(limit, 4 * from.size)) {
				break;
			}
			if (away > 0.5 * from.size && overlaps(other.row, from)) {
				limit = Math.min(limit, away + 0.3 * from.size);
				found.push(other);
			}
		}
		return found;
	};
	const below = placed.map((_, i) => nearest(i, 1));
	const above = placed.map((_, i) => nearest(i, -1));
	for (const [i, item] of placed.entries()) {
		const [next, ...others] = below[i] ?? [];
		if (next === undefined || others.length > 0) {
			continue;
		}
		const back = above[placed.indexOf(next)] ?? [];
		if (back.length === 1 && back[0] === item) {
			item.below = next;
			next.above = item;
		}
	}
	const isShort = (item: Placed | undefined, length: number): boolean =>
		item === undefined || item.row.text.trim().length <= length;
	const isCell = placed.map(
		(item, i) =>
			isShort(item, CELL_LENGTH) &&
			isShort(below[i]?.[0], 1.7 * CELL_LENGTH) &&
			isShort(above[i]?.[0], 1.7 * CELL_LENGTH),
	);
	for (const [i, item] of placed.entries()) {
		const cells: Row[] = [];
		for (const step of [1, -1]) {
			for (let j = i + step; ; j += step) {
				const other = placed[j]?.row;
				if (
					other === undefined ||
					Math.abs(other.y - item.row.y) > 0.3 * item.row.size
				) {
					break;
				}
				if (isCell[j]) {
					cells.push(other);
				}
			}
		}
		item.cells = cells;
	}
	return placed;
}

const near = (a: number, b: number, tolerance: number): boolean =>
	Math.abs(a - b) <= tolerance;

/** The same font, size and colour? */
function sameFont(a: TextLine | undefined, b: TextLine | undefined): boolean {
	return (
		a !== undefined &&
		b !== undefined &&
		a.fontName === b.fontName &&
		a.style.bold === b.style.bold &&
		a.style.italic === b.style.italic &&
		a.records[0]?.colorKey === b.records[0]?.colorKey &&
		near(a.fontSize / b.fontSize, 1, SIZE_TOLERANCE)
	);
}

/** May the text go on from one row to the other, as far as its look goes? */
function sameWriting(a: Row, b: Row): boolean {
	const written = ({ text }: TextLine): boolean => text.trim() !== "";
	return (
		near(a.size / b.size, 1, SIZE_TOLERANCE) &&
		(sameFont(a.base, b.base) ||
			// A bold sentence may start in one row and fill the next one.
			sameFont(a.parts.findLast(written), b.parts.find(written)))
	);
}

const leading = (a: Row, b: Row): number => (a.y - b.y) / a.size;

/** The usual distance of rows in each font: where two in a row are the same. */
function usualLeadings(
	chains: readonly (readonly Row[])[],
): Map<string, number> {
	const counts = new Map<string, Map<number, number>>();
	for (const chain of chains) {
		for (const [i, row] of chain.entries()) {
			const [b, c] = [chain[i + 1], chain[i + 2]];
			if (
				b !== undefined &&
				c !== undefined &&
				near(leading(row, b), leading(b, c), 0.05)
			) {
				const own = counts.get(keyOf(row)) ?? new Map<number, number>();
				counts.set(keyOf(row), own);
				const rounded = Math.round(leading(row, b) * 20) / 20;
				own.set(rounded, (own.get(rounded) ?? 0) + 1);
			}
		}
	}
	return new Map(
		[...counts].map(([key, own]) => [
			key,
			[...own].reduce((a, b) => (b[1] > a[1] ? b : a))[0],
		]),
	);
}

const keyOf = ({ base, size }: Row): string =>
	`${base.fontName} ${size.toFixed(1)}`;

/** Divides rows where the look changes, or the distance is bigger than usual. */
function divideByLook(
	chain: readonly Placed[],
	usual: ReadonlyMap<string, number>,
	ruled: (a: Row, b: Row) => boolean,
): Placed[][] {
	const parts: Placed[][] = [];
	/** The distance to the next row; null = the text doesn't go on there. */
	const distances = chain.map(({ row }, i): number | null => {
		const next = chain[i + 1]?.row;
		if (next === undefined || !sameWriting(row, next) || ruled(row, next)) {
			return null;
		}
		const away = leading(row, next);
		return away >= MIN_LEADING && away <= MAX_LEADING ? away : null;
	});
	let current: Placed[] = [];
	for (const [i, item] of chain.entries()) {
		current.push(item);
		const away = distances[i] ?? null;
		const others = [distances[i - 1], distances[i + 1]].filter(
			(other) => other !== undefined && other !== null,
		);
		const known = usual.get(keyOf(item.row));
		const indexed = [item.row, chain[i + 1]?.row].some((row) =>
			row?.parts.some(({ fontSize }) => fontSize < INDEX_SIZE * row.size),
		);
		const usually = others.length > 0 ? Math.min(...others) : known;
		const most =
			usually === undefined
				? MAX_UNSURE_LEADING
				: usually + (indexed ? INDEX_TOLERANCE : LEADING_TOLERANCE);
		if (away === null || away > most) {
			parts.push(current);
			current = [];
		}
	}
	return parts;
}

/** Does the row start an item of a list (next to its neighbours)? */
function startsItem(items: readonly Placed[], index: number): boolean {
	const item = items[index];
	const marker = item?.marker ?? null;
	if (item?.dotted) {
		return true;
	}
	if (item === undefined || marker === null) {
		return false;
	}
	if (marker.kind === "bullet") {
		return true;
	}
	// A number or a dash may also be just the first word of a row.
	const tolerance = EDGE_TOLERANCE * item.row.size;
	const next = items[index + 1]?.row;
	const hangs =
		next !== undefined &&
		near(next.x0, marker.x, tolerance) &&
		marker.x - item.row.x0 > 4 * tolerance;
	return (
		hangs ||
		items.some(
			({ marker: other, row }) =>
				other !== null &&
				other !== marker &&
				other.kind === marker.kind &&
				near(row.x0, item.row.x0, tolerance) &&
				(marker.kind === "dash" ||
					Math.abs(itemNumber(other) - itemNumber(marker)) === 1),
		)
	);
}

const center = ({ x0, x1 }: Row): number => (x0 + x1) / 2;

/** Can the row at `index` belong to the paragraph starting at `start`? */
function isAligned(
	items: readonly Placed[],
	start: number,
	index: number,
	alignment: Alignment,
): boolean {
	const [first, second, row] = [items[start], items[start + 1], items[index]];
	if (first === undefined || second === undefined || row === undefined) {
		return false;
	}
	const { size } = first.row;
	const tolerance = EDGE_TOLERANCE * size;
	if (alignment === "right") {
		return near(row.row.x1, first.row.x1, tolerance);
	}
	if (alignment === "center") {
		return near(center(row.row), center(first.row), tolerance);
	}
	const left = second.row.x0;
	if (index > start + 1) {
		return near(row.row.x0, left, tolerance);
	}
	const indent = first.row.x0 - left;
	if (first.marker !== null && startsItem(items, start)) {
		return near(first.marker.x, left, tolerance) || near(indent, 0, tolerance);
	}
	if (indent >= -tolerance) {
		return indent <= MAX_INDENT * size;
	}
	// The first row sticks out to the left: the others must show it.
	const third = items[start + 2]?.row;
	return (
		indent >= -MAX_INDENT * size &&
		third !== undefined &&
		near(third.x0, left, tolerance)
	);
}

/** Do both rows start in the same column of a table? */
const inOneTable = (a: Placed, b: Placed): boolean =>
	a.cells.some((cell) => b.cells.some((other) => overlaps(cell, other)));

/** How many rows from `start` on have a common edge. */
function alignedRows(
	items: readonly Placed[],
	start: number,
	alignment: Alignment,
): number {
	const first = items[start];
	let end = start + 1;
	for (; first !== undefined && !first.tabular; end++) {
		const item = items[end];
		if (
			item === undefined ||
			item.tabular ||
			startsItem(items, end) ||
			inOneTable(first, item) ||
			!isAligned(items, start, end, alignment)
		) {
			break;
		}
	}
	return end - start;
}

/**
 * Width of the beginning of the row that a program would have put at the end
 * of the previous one. Short words, numbers and abbreviations stay with the
 * next word ("v Praze", "10 000 Kč"), so they are taken together.
 */
function beginningOf(row: Row): number {
	let end = row.x0;
	let word = "";
	let words = 0;
	for (const { text, end: to } of row.letters) {
		if (isSpace(text)) {
			if (word !== "" && (/\p{L}{3}/u.test(word) || ++words >= 4)) {
				break;
			}
			word = "";
			continue;
		}
		word += text;
		end = to;
	}
	return end - row.x0;
}

const endsWithHyphen = (row: Row): boolean =>
	/\p{L}[-\u00ad\u2010]$/u.test(row.text.trimEnd());

/**
 * Did the paragraph end with this row? It did when the beginning of the next
 * one would still have fitted in it.
 */
function endsHere(
	{ row, pictures }: Placed,
	next: Row,
	width: number,
	indent: number,
): boolean {
	const limit = Math.min(...pictures.map(([left]) => left));
	const room = Math.min(width - indent, limit - row.x0) - (row.x1 - row.x0);
	return (
		!endsWithHyphen(row) &&
		room - EDGE_TOLERANCE * row.size > SPACE * row.size + beginningOf(next)
	);
}

/** The width of the text: of its longest row, with what it lacks on the left. */
function widthOf(rows: readonly Row[], alignment: Alignment): number {
	const left = Math.min(
		...rows.slice(rows.length > 1 ? 1 : 0).map((r) => r.x0),
	);
	return Math.max(
		...rows.map((row) =>
			alignment === "left" ? row.x1 - left : row.x1 - row.x0,
		),
	);
}

/** A small letter, but not of an address of a page or a mailbox. */
const startsSmall = ({ text }: Row): boolean =>
	/^[^\p{L}\p{N}]*\p{Ll}/u.test(text.trim()) &&
	!/^(?:www\.|\S*(?:@|:\/\/))/u.test(text.trim());

/** Do the rows look like a text divided by its width? */
function isText(
	items: readonly Placed[],
	column: readonly Row[],
	alignment: Alignment,
): boolean {
	const rows = items.map(({ row }) => row);
	const divided = rows.slice(0, -1);
	const average = (value: (row: Row) => number): number =>
		divided.reduce((sum, row) => sum + value(row), 0) / divided.length;
	const length = average(({ text }) => text.trim().length);
	const words = average(({ text }) => text.trim().split(/\s+/).length);
	const least = rows.length === 2 ? MIN_PAIR_LENGTH : MIN_LENGTH;
	if (length < least || words < MIN_WORDS) {
		return false;
	}
	const [first, second] = items;
	if (items.length === 2 && first !== undefined && second !== undefined) {
		// Two rows alone don't show the width of the text, others below may.
		const width = widthOf([first.row, ...column], alignment);
		const indent = alignment === "left" ? first.row.x0 - second.row.x0 : 0;
		if (endsHere(first, second.row, width, indent)) {
			return false;
		}
		// Short lines may end at a similar place just by chance.
		const isConfirmed =
			length >= MIN_SURE_LENGTH &&
			column.some(
				(row) =>
					row !== first.row &&
					row !== second.row &&
					row.x1 >= first.row.x1 - first.row.size,
			);
		return isConfirmed || startsSmall(second.row) || endsWithHyphen(first.row);
	}
	return (
		length >= MIN_SURE_LENGTH ||
		rows.slice(1).some(startsSmall) ||
		divided.some(endsWithHyphen)
	);
}

/** The nearest thing to the right of the rows: a text, a line, a picture. */
type RoomAt = (rows: readonly Row[]) => number;

/**
 * How much longer than the longest row the text may get. The width of a text
 * that isn't aligned to both edges isn't known, only that the beginning of the
 * next row never fitted. The truth lies between, so half of it is taken:
 * correcting a letter in the longest row then doesn't move its last word.
 */
function spareOf(
	items: readonly Placed[],
	column: readonly Row[],
	alignment: Alignment,
	roomAt: RoomAt,
): number {
	const rows = items.map(({ row }) => row);
	const isLeft = alignment === "left";
	const reach = ({ x0, x1 }: Row): number => (isLeft ? x1 : x1 - x0);
	const longest = Math.max(...rows.map(reach));
	const size = Math.max(...rows.map((row) => row.size));
	const most = Math.min(
		...items.flatMap(({ row, pictures }, i) => {
			const next = rows[i + 1];
			return next === undefined || pictures.length > 0
				? []
				: [reach(row) + SPACE * size + beginningOf(next)];
		}),
	);
	const known = Math.max(
		longest,
		...(isLeft ? column.map(reach).filter((x1) => x1 < most) : []),
	);
	// More rows ending at the same place show the edge itself.
	const others = new Set([...rows, ...column]);
	const isKnown =
		[...others].filter((row) => known - reach(row) <= EDGE_TOLERANCE * size)
			.length > 1;
	const guess = known + (isKnown ? 0 : Math.min((most - known) / 2, size));
	const room = isLeft ? roomAt(rows) - 0.3 * size : guess;
	return Math.max(0, Math.min(guess, room) - longest);
}

/** How far the next paragraph of the same column is; null = there is none. */
function spacingOf(
	rows: readonly Row[],
	chain: readonly Placed[],
): number | null {
	const [first, last] = [rows[0], rows.at(-1)];
	const from = chain.findIndex(({ row }) => row === first);
	const [above, below] = [chain[from - 1], chain[from + rows.length]];
	const distance = (a: Row | undefined, b: Row | undefined): number | null =>
		a !== undefined &&
		b !== undefined &&
		sameWriting(a, b) &&
		rows.some(({ x0 }) => near(x0, (a === last ? b : a).x0, 0.5 * a.size)) &&
		a.y - b.y <= MAX_SPACING * a.size
			? a.y - b.y
			: null;
	return distance(last, below?.row) ?? distance(above?.row, first);
}

/** Why the paragraph can't be rewritten at once, although its lines can. */
function problemOf(lines: ReadonlySet<TextLine>): Message | null {
	const all = [...lines];
	const hindered = all.find(({ notEditable }) => notEditable !== null);
	if (hindered !== undefined) {
		return hindered.notEditable;
	}
	const records = all.flatMap((line) => [line.records, ...line.copies].flat());
	const [first] = records;
	return first !== undefined &&
		records.every(
			(record) => record.look === first.look && sharesClip(record, first),
		)
		? null
		: message("reason.mixedLook");
}

function toParagraph(
	items: readonly Placed[],
	isItem: boolean,
	alignment: Alignment,
	column: readonly Row[],
	chain: readonly Placed[],
	roomAt: RoomAt,
): Paragraph | null {
	const [first, second, ...rest] = items.map(({ row }) => row);
	if (first === undefined || second === undefined) {
		return null;
	}
	const marker = isItem ? (items[0]?.marker ?? null) : null;
	const from = marker?.from ?? 0;
	const rows: [Row, Row, ...Row[]] = [first, second, ...rest];
	// A bullet stays as it is, so it doesn't matter how it is written.
	const written = new Set<RowLetter["part"]>(
		rows.flatMap(({ letters }, i) =>
			letters.slice(i === 0 ? from : 0).map(({ part }) => part),
		),
	);
	const box = boxAround(
		[...written].flatMap(({ bbox: [x0, y0, x1, y1] }) => [
			[x0, y0],
			[x1, y1],
		]),
	);
	const left = Math.min(
		marker?.x ?? first.x0,
		...rows.slice(1).map((r) => r.x0),
	);
	return {
		unit: first.unit,
		rows,
		from,
		alignment,
		spare: spareOf(items, column, alignment, roomAt),
		pictures: [...new Set(items.flatMap(({ pictures }) => pictures))],
		spacing: spacingOf(rows, chain),
		box: [marker === null ? box[0] : left, box[1], box[2], box[3]],
		notEditable: problemOf(written),
	};
}

/** Paragraphs in rows of one look that follow each other regularly. */
function divideByEdges(
	items: readonly Placed[],
	chain: readonly Placed[],
	roomAt: RoomAt,
): Paragraph[] {
	const found: Paragraph[] = [];
	for (let start = 0; start < items.length; ) {
		const alignments: readonly Alignment[] = ["left", "center", "right"];
		const [alignment, count] = alignments
			.map((each) => [each, alignedRows(items, start, each)] as const)
			.reduce((best, next) => (next[1] > best[1] ? next : best));
		const group = items.slice(start, start + count);
		const rows = group.map(({ row }) => row);
		const isItem = startsItem(items, start);
		const width = widthOf(rows, alignment);
		const left = rows[1]?.x0 ?? 0;
		let end = 0;
		for (; end < group.length - 1; end++) {
			const [item, next] = [group[end], group[end + 1]];
			const indent =
				alignment === "left" && end === 0 ? (rows[0]?.x0 ?? left) - left : 0;
			if (
				item === undefined ||
				next === undefined ||
				endsHere(item, next.row, width, indent)
			) {
				break;
			}
		}
		const paragraph = group.slice(0, end + 1);
		const column = chain
			.map(({ row }) => row)
			.filter(
				(row) =>
					alignment === "left" &&
					rows[0] !== undefined &&
					sameWriting(row, rows[0]) &&
					near(row.x0, left, EDGE_TOLERANCE * row.size),
			);
		if (paragraph.length > 1 && isText(paragraph, column, alignment)) {
			const result = toParagraph(
				paragraph,
				isItem,
				alignment,
				column,
				chain,
				roomAt,
			);
			if (result !== null) {
				found.push(result);
			}
			start += paragraph.length;
		} else {
			start++;
		}
	}
	return found;
}

/** Texts added in this program (020) are edited line by line. */
function addedOperations({ operations }: ContentUnit): ReadonlySet<number> {
	const added = new Set<number>();
	const marks: boolean[] = [];
	for (const [index, { operator, operands }] of operations.entries()) {
		if (operator === "BMC" || operator === "BDC") {
			const [tag] = operands;
			marks.push(tag?.kind === "name" && tag.value === ADDED_TEXT_TAG);
		} else if (operator === "EMC") {
			marks.pop();
		} else if (marks.includes(true)) {
			added.add(index);
		}
	}
	return added;
}

/** Paragraphs of the page with more than one row. */
export function findParagraphs(page: PageText): Paragraph[] {
	const { lines, verticals, horizontals } = page;
	const crossed = lineBetween(verticals);
	const units = new Map<ContentUnit, UnitLine[]>();
	for (const item of lines) {
		const own = units.get(item.unit) ?? [];
		units.set(item.unit, own);
		own.push(item);
	}
	/** Is there a line across the whole width between the rows (a table)? */
	const ruled = (a: Row, b: Row): boolean => {
		const [high, low] = [a.y - 0.22 * a.size, b.y + 0.7 * b.size];
		return horizontals.some(
			([x0, y0, x1, y1]) =>
				y0 >= low &&
				y1 <= high &&
				x0 <= Math.min(a.x0, b.x0) + 0.5 * a.size &&
				x1 >= Math.max(a.x1, b.x1) - 0.5 * a.size,
		);
	};
	return [...units].flatMap(([unit, own]) => {
		const added = addedOperations(unit);
		const written = own.filter(
			({ line }) =>
				!line.records.some(({ operationIndex }) => added.has(operationIndex)),
		);
		const all = rowsOf(written, crossed);
		const roomAt = (rows: readonly Row[]): number => {
			const [first, last] = [rows[0], rows.at(-1)];
			const right = Math.max(...rows.map(({ x1 }) => x1));
			const [high, low] = [
				(first?.y ?? 0) + 0.7 * (first?.size ?? 0),
				last?.y ?? 0,
			];
			return Math.min(
				page.visible?.[2] ?? Infinity,
				...rows.flatMap(({ base }) =>
					base.records.map(({ clip }) => clip?.[2] ?? Infinity),
				),
				...all
					.filter(({ x0, y }) => x0 >= right && y >= low && y <= high)
					.map(({ x0 }) => x0),
				...[...verticals, ...page.imageAreas]
					.filter(([x0, y0, , y1]) => x0 >= right && y0 <= high && y1 >= low)
					.map(([x0]) => x0),
			);
		};
		const chains = placeRows(all, page)
			.filter(({ above }) => above === null)
			.map((first) => {
				const chain: Placed[] = [];
				for (
					let item: Placed | null = first;
					item !== null;
					item = item.below
				) {
					chain.push(item);
				}
				return chain;
			});
		const usual = usualLeadings(
			chains.map((chain) => chain.map(({ row }) => row)),
		);
		return chains.flatMap((chain) =>
			divideByLook(chain, usual, ruled).flatMap((items) =>
				divideByEdges(items, chain, roomAt),
			),
		);
	});
}
