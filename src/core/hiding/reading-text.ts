// The text of a page in the order a person reads it (spec 027), to be given to
// somebody else as plain text. The order of drawing is mostly the right one;
// what was written over the finished page (filled-in fields, added text) is put
// where it stands on the page.
import type { PageFlow, Segment } from "./page-flow.ts";
import { textOf } from "./places.ts";

/** Pieces of one row differ in height less than this (in font sizes). */
const SAME_ROW = 0.35;
/** A wider gap in a row is a column of a table. */
const COLUMN = 2;
/** Rows further apart than this are divided by an empty one (in font sizes). */
const PARAGRAPH = 2;
/** So few rows drawn out of order belong to the rows around them. */
const FEW_ROWS = 2;

interface Row {
	readonly segments: Segment[];
	readonly angle: number;
	readonly height: number;
	size: number;
}

const rowOf = (segment: Segment): Row => ({
	segments: [segment],
	angle: segment.angle,
	height: segment.height,
	size: segment.size,
});

const startOf = ({ segments }: Row): number =>
	Math.min(...segments.map(({ start }) => start));
const endOf = ({ segments }: Row): number =>
	Math.max(...segments.map(({ end }) => end));

const isBeside = (row: Row, { angle, height, size }: Segment | Row): boolean =>
	row.angle === angle &&
	Math.abs(row.height - height) < SAME_ROW * Math.max(row.size, size);

function addTo(row: Row, segment: Segment): void {
	const after = row.segments.findIndex(({ start }) => start > segment.start);
	row.segments.splice(after < 0 ? row.segments.length : after, 0, segment);
	row.size = Math.max(row.size, segment.size);
}

/** Copies of a character are less than this apart (in font sizes). */
const COPY_SHIFT = 0.2;
/** Side of the squares the characters are looked up in (points). */
const SQUARE = 4;

/** Without the same text drawn again over itself (imitated bold, a shadow). */
function withoutCopies(flow: PageFlow): Segment[] {
	/** Characters drawn so far by what they are and where. */
	const drawn = new Map<string, Array<readonly [number, number]>>();
	const key = (char: string, x: number, y: number): string =>
		`${Math.floor(x / SQUARE)} ${Math.floor(y / SQUARE)} ${char}`;
	const isDrawn = (char: string, x: number, y: number, near: number) =>
		NEIGHBOURS.some(([dx, dy]) =>
			drawn
				.get(key(char, x + dx * SQUARE, y + dy * SQUARE))
				?.some(([a, b]) => Math.abs(a - x) < near && Math.abs(b - y) < near),
		);
	return flow.segments
		.toSorted((a, b) => a.order - b.order)
		.filter((segment) => {
			const chars: Array<readonly [string, number, number]> = [];
			for (let i = segment.from; i < segment.to; i++) {
				const char = flow.chars[i] ?? "";
				if (char.trim() !== "") {
					chars.push([
						char,
						flow.boxes[4 * i] ?? 0,
						flow.boxes[4 * i + 1] ?? 0,
					]);
				}
			}
			const near = Math.min(COPY_SHIFT * segment.size, SQUARE);
			if (chars.every(([char, x, y]) => isDrawn(char, x, y, near))) {
				// Also a piece with nothing but spaces.
				return false;
			}
			for (const [char, x, y] of chars) {
				const place = key(char, x, y);
				drawn.set(place, [...(drawn.get(place) ?? []), [x, y]]);
			}
			return true;
		});
}

const NEIGHBOURS = [-1, 0, 1].flatMap((dx) =>
	[-1, 0, 1].map((dy): readonly [number, number] => [dx, dy]),
);

/** Rows in the order of drawing, in runs that go down the page. */
function runsOf(segments: readonly Segment[]): Row[][] {
	const runs: Row[][] = [];
	for (const segment of segments) {
		const run = runs.at(-1);
		const row = run?.at(-1);
		if (
			row !== undefined &&
			isBeside(row, segment) &&
			segment.start > endOf(row) - segment.size
		) {
			addTo(row, segment);
		} else if (
			run !== undefined &&
			row !== undefined &&
			row.angle === segment.angle &&
			segment.height < row.height + segment.size
		) {
			run.push(rowOf(segment));
		} else {
			runs.push([rowOf(segment)]);
		}
	}
	return runs;
}

/** Puts a row drawn out of order beside or between the other rows. */
function insert(rows: Row[], row: Row): void {
	const beside = rows.find((other) => isBeside(other, row));
	if (beside !== undefined) {
		for (const segment of row.segments) {
			addTo(beside, segment);
		}
		return;
	}
	const isLower = (other: Row): boolean =>
		other.angle === row.angle && other.height < row.height;
	const under = rows.findIndex(
		(other) =>
			isLower(other) &&
			startOf(other) < endOf(row) &&
			endOf(other) > startOf(row),
	);
	const index = under >= 0 ? under : rows.findIndex(isLower);
	rows.splice(index < 0 ? rows.length : index, 0, row);
}

function rowText(flow: PageFlow, { segments }: Row): string {
	return segments
		.map((segment, i) => {
			const previous = segments[i - 1];
			const between =
				previous === undefined
					? ""
					: segment.start - previous.end >= COLUMN * segment.size
						? "\t"
						: " ";
			return between + textOf(flow, [segment]);
		})
		.join("");
}

/** The text of the page; an empty one when it has none. */
export function readingText(flow: PageFlow): string {
	const all = withoutCopies(flow);
	const runs = runsOf(all.filter(({ added }) => !added));
	const rows: Row[] = [];
	const late: Row[] = [];
	for (const [i, run] of runs.entries()) {
		(i > 0 && run.length <= FEW_ROWS ? late : rows).push(...run);
	}
	for (const row of late) {
		insert(rows, row);
	}
	for (const segment of all.filter(({ added }) => added)) {
		insert(rows, rowOf(segment));
	}
	let text = "";
	for (const [i, row] of rows.entries()) {
		const previous = rows[i - 1];
		if (previous !== undefined) {
			const down = previous.height - row.height;
			const near =
				previous.angle === row.angle &&
				down > 0 &&
				down <= PARAGRAPH * Math.max(previous.size, row.size);
			text += near ? "\n" : "\n\n";
		}
		text += rowText(flow, row);
	}
	return text;
}
