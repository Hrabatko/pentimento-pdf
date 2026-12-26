// Finds all places of the data to be hidden in the text of a page (spec 027),
// also when they go on in the next row, and decides what belongs to which data.
import { type Box, boxAround } from "../text/geometry.ts";
import type { PageFlow, Segment } from "./page-flow.ts";
import { isAbbreviation, type Match } from "./patterns.ts";
import {
	beginningOf,
	endOf,
	isDigit,
	isLetter,
	joinRows,
	type SearchText,
	searchText,
	type WrittenChar,
} from "./search-text.ts";

/** Characters of the page from `from` up to `to` (without it), in one row. */
export interface Range {
	readonly from: number;
	readonly to: number;
}

/** A place where the data may be. */
export interface Found {
	/** One range for every row the text is in. */
	readonly ranges: readonly Range[];
	readonly rank: Match["rank"];
	/** The text as it is written there. */
	readonly text: string;
}

export interface Place<Id> extends Found {
	readonly item: Id;
	/** The same text drawn again over it (imitated bold, a shadow). */
	readonly copies: ReadonlyArray<readonly Range[]>;
}

/** What to look for on a page and whose the found places are. */
export interface Finder<Owner> {
	/** The longest text it may find, roughly. */
	readonly reach: number;
	/** The last sign of the text when it isn't compared: the dot of "s.r.o.". */
	readonly ending: string;
	/** The text is in at most this many rows. */
	readonly rows: number;
	/** May the whole row be in the middle of the text? */
	mayBeInside(row: SearchText): boolean;
	find(text: SearchText): ReadonlyArray<Match & { readonly owner: Owner }>;
}

const MARK = /^\p{M}+$/u;

/** The rest of the row before and after the text, at most `length` characters. */
export function textAround(
	flow: PageFlow,
	ranges: readonly Range[],
	length: number,
): { before: string; after: string } {
	const first = ranges[0]?.from ?? 0;
	const last = (ranges.at(-1)?.to ?? 1) - 1;
	const row = (source: number): Segment | undefined =>
		flow.segments.find((segment) => isIn(segment, source));
	const text = (from: number, to: number): string => {
		let written = "";
		for (let i = from; i < to; i++) {
			written += `${flow.spaces[i] === 1 ? " " : ""}${flow.chars[i] ?? ""}`;
		}
		return written;
	};
	const space = flow.spaces[first] === 1 ? " " : "";
	const before = text(row(first)?.from ?? first, first) + space;
	const after = text(last + 1, row(last)?.to ?? last + 1);
	// Whole words only, so that a piece of a word isn't taken for another one.
	return {
		before:
			before.length > length
				? before.slice(-length).replace(/^\S*/, "…")
				: before,
		after:
			after.length > length
				? after.slice(0, length).replace(/\S*$/, "…")
				: after,
	};
}

/** Prepares the texts of the page, so that every search in it is fast. */
export const prepareSearch = (flow: PageFlow): void =>
	void textsOfSegments(flow);

/** Prepared texts of the pieces of rows, the same for all data. */
const prepared = new WeakMap<PageFlow, SearchText[]>();

function textsOfSegments(flow: PageFlow): readonly SearchText[] {
	const known = prepared.get(flow);
	if (known !== undefined) {
		return known;
	}
	const texts = flow.segments.map(({ from, to }) => {
		const written: WrittenChar[] = [];
		for (let source = from; source < to; source++) {
			const spaceBefore = flow.spaces[source] === 1;
			// A character of the font may stand for more letters (ligatures).
			for (const [i, char] of [...(flow.chars[source] ?? "")].entries()) {
				written.push({ char, source, spaceBefore: spaceBefore && i === 0 });
			}
		}
		return searchText(written);
	});
	prepared.set(flow, texts);
	return texts;
}

/** The text of the characters, with spaces and one space for the end of a row. */
export function textOf(flow: PageFlow, ranges: readonly Range[]): string {
	return ranges
		.map(({ from, to }) => {
			let text = "";
			for (let i = from; i < to; i++) {
				const char = flow.chars[i] ?? "";
				text += `${i > from && flow.spaces[i] === 1 ? " " : ""}${char}`;
			}
			return text;
		})
		.join(" ")
		.replace(/\s+/g, " ")
		.trim();
}

/** The ranges of the characters between two of them, row by row. */
function rangesOf(
	flow: PageFlow,
	path: readonly Segment[],
	sources: readonly number[],
	ending: string,
): Range[] {
	const ranges: Range[] = [];
	const parts = path.flatMap(({ from, to }) => {
		const inside = sources.filter((source) => source >= from && source < to);
		const [first] = inside;
		return first === undefined
			? []
			: [{ from, to, first, last: inside.at(-1) ?? first }];
	});
	for (const [i, { from, to, first, last }] of parts.entries()) {
		// What isn't compared (a dash dividing a word) goes with the text around.
		let end = i < parts.length - 1 ? to : last + 1;
		while (end < to && MARK.test(flow.chars[end] ?? "")) {
			end++;
		}
		const range = { from: i > 0 ? from : first, to: end };
		if (i === 0 && first > from && flow.chars[first - 1] === "(") {
			// The bracket of "(+420) 777 123 456" goes with the other one.
			const inside = flow.chars.slice(first, end).join("");
			range.from -= /^[^(]*\)/.test(inside) ? 1 : 0;
		}
		const next = flow.chars[end];
		if (
			i === parts.length - 1 &&
			end < to &&
			(next === ending ||
				(next === "." && isAbbreviation(textOf(flow, [range]))))
		) {
			range.to++;
		}
		ranges.push(range);
	}
	return ranges;
}

export function findPlaces<Owner>(
	flow: PageFlow,
	finder: Finder<Owner>,
): Map<Owner, Found[]> {
	const { segments } = flow;
	const texts = textsOfSegments(flow);
	const found = new Map<Owner, Map<string, Found>>();
	const reach = 2 * finder.reach + 10;
	const add = (path: readonly Segment[], searched: SearchText): void => {
		const last = path.at(-1);
		const crossing = path.length > 1;
		for (const { from, to, rank, owner } of finder.find(searched)) {
			const sources = searched.sources.slice(from, to);
			const ranges = rangesOf(flow, path, sources, finder.ending);
			const inFirst = sources.some((source) => isIn(path[0], source));
			const inLast = sources.some((source) => isIn(last, source));
			if (ranges.length === 0 || (crossing && !(inFirst && inLast))) {
				continue;
			}
			const key = ranges.map((range) => `${range.from}-${range.to}`).join();
			const own = found.get(owner) ?? new Map<string, Found>();
			const known = own.get(key);
			if (known === undefined || RANKS[rank] < RANKS[known.rank]) {
				own.set(key, { ranges, rank, text: textOf(flow, ranges) });
			}
			found.set(owner, own);
		}
	};
	const extend = (path: readonly Segment[], searched: SearchText): void => {
		const last = path.at(-1);
		if (last === undefined || path.length >= finder.rows) {
			return;
		}
		for (const index of last.next) {
			const next = segments[index];
			const text = texts[index];
			if (next === undefined || text === undefined || path.includes(next)) {
				continue;
			}
			const joined = joinRows(searched, beginningOf(text, reach));
			add([...path, next], joined);
			if (text.text.length < finder.reach && finder.mayBeInside(text)) {
				extend([...path, next], joined);
			}
		}
	};
	for (const [i, segment] of segments.entries()) {
		const text = texts[i];
		if (text !== undefined) {
			add([segment], text);
			extend([segment], endOf(text, reach));
		}
	}
	return new Map(
		[...found].map(([owner, places]) => [owner, [...places.values()]]),
	);
}

/** The value of a filled-in field (or an added text) at the point of the page. */
export function addedTextAt(flow: PageFlow, x: number, y: number): string {
	const segment = flow.segments.find((each) => {
		if (!each.added) {
			return false;
		}
		const [x0, y0, x1, y1] = boxOfRange(flow, each);
		return x >= x0 && x <= x1 && y >= y0 && y <= y1;
	});
	return segment === undefined ? "" : textOf(flow, [segment]);
}

const isIn = (segment: Segment | undefined, source: number): boolean =>
	segment !== undefined && source >= segment.from && source < segment.to;

const RANKS = { whole: 0, part: 1, form: 2 } as const;

const lengthOf = ({ ranges }: Found): number =>
	ranges.reduce((sum, { from, to }) => sum + to - from, 0);

/** The box around the characters of one range. */
export function boxOfRange(flow: PageFlow, { from, to }: Range): Box {
	const points: Array<readonly [number, number]> = [];
	for (let i = from; i < to; i++) {
		const at = (offset: number): number => flow.boxes[4 * i + offset] ?? 0;
		points.push([at(0), at(1)], [at(2), at(3)]);
	}
	return boxAround(points);
}

/**
 * What belongs to which data when their places overlap. The longer text goes
 * first; of the rest what isn't hidden yet is hidden too, so that no piece of
 * the data stays visible between them.
 */
export function assignPlaces<Id>(
	flow: PageFlow,
	found: ReadonlyMap<Id, readonly Found[]>,
): Place<Id>[] {
	const all = [...found].flatMap(([item, places]) =>
		places.map((place) => ({ item, place })),
	);
	all.sort(
		(a, b) =>
			lengthOf(b.place) - lengthOf(a.place) ||
			RANKS[a.place.rank] - RANKS[b.place.rank],
	);
	const taken = new Set<number>();
	const kept: Array<{ item: Id; place: Found }> = [];
	const keep = (item: Id, place: Found): void => {
		for (const { from, to } of place.ranges) {
			for (let i = from; i < to; i++) {
				taken.add(i);
			}
		}
		kept.push({ item, place });
	};
	const overlapping: typeof all = [];
	for (const each of all) {
		const { item, place } = each;
		const ranges = place.ranges.flatMap((range) => freeParts(range, taken));
		if (lengthOf({ ...place, ranges }) === lengthOf(place)) {
			keep(item, place);
		} else {
			overlapping.push(each);
		}
	}
	for (const { item, place } of overlapping) {
		const ranges = place.ranges.flatMap((range) => freeParts(range, taken));
		if (ranges.some((range) => hasContent(flow, range))) {
			keep(item, { ...place, ranges, text: textOf(flow, ranges) });
		}
	}
	return joinCopies(flow, kept).sort(
		(a, b) => (a.ranges[0]?.from ?? 0) - (b.ranges[0]?.from ?? 0),
	);
}

function freeParts({ from, to }: Range, taken: ReadonlySet<number>): Range[] {
	const parts: Range[] = [];
	let start = from;
	for (let i = from; i <= to; i++) {
		if (i === to || taken.has(i)) {
			if (i > start) {
				parts.push({ from: start, to: i });
			}
			start = i + 1;
		}
	}
	return parts;
}

const hasContent = (flow: PageFlow, { from, to }: Range): boolean =>
	flow.chars
		.slice(from, to)
		.some((text) => [...text].some((char) => isLetter(char) || isDigit(char)));

/** Side of the squares the copies are looked up in (points). */
const SQUARE = 4;

/** Puts the same text drawn more than once at the same place together. */
function joinCopies<Id>(
	flow: PageFlow,
	places: ReadonlyArray<{ item: Id; place: Found }>,
): Place<Id>[] {
	const squares = new Map<
		string,
		Array<{ box: Box; copies: Array<readonly Range[]> }>
	>();
	const result: Place<Id>[] = [];
	const ids = new Map<Id, number>();
	for (const { item, place } of places) {
		const [first] = place.ranges;
		if (first === undefined) {
			continue;
		}
		const box = boxOfRange(flow, first);
		const id = ids.get(item) ?? ids.size;
		ids.set(item, id);
		const text = place.text.replace(/\s+/g, "").toLowerCase();
		const [x, y] = [box[0], box[1]].map((v) => Math.floor(v / SQUARE));
		const key = (dx: number, dy: number): string =>
			`${id} ${(x ?? 0) + dx} ${(y ?? 0) + dy} ${text}`;
		const original = [-1, 0, 1]
			.flatMap((dx) =>
				[-1, 0, 1].flatMap((dy) => squares.get(key(dx, dy)) ?? []),
			)
			.find((other) => mostlySame(other.box, box));
		if (original !== undefined) {
			original.copies.push(place.ranges);
			continue;
		}
		const copies: Array<readonly Range[]> = [];
		squares.set(key(0, 0), [
			...(squares.get(key(0, 0)) ?? []),
			{ box, copies },
		]);
		result.push({ ...place, item, copies });
	}
	return result;
}

/** Do the boxes lie (almost) over each other? */
export function mostlySame(a: Box, b: Box): boolean {
	const width = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
	const height = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
	const area = (box: Box): number => (box[2] - box[0]) * (box[3] - box[1]);
	return (
		width > 0 && height > 0 && width * height > 0.7 * Math.max(area(a), area(b))
	);
}
