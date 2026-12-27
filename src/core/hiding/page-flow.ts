// The text of a page as a person reads it (spec 027): characters in pieces of
// rows, each with its place on the page and the place in the content it was
// drawn by. A name may be drawn letter by letter, by several nested objects or
// go on in the next row, so every piece also knows which pieces may follow it.
import {
	type ContentUnit,
	type DrawnUnit,
	imageArea,
	isImage,
	type PageUnits,
} from "../text/content-units.ts";
import { apply, type Box, boxAround, multiply } from "../text/geometry.ts";
import { COLUMN_GAP, type ShowRecord, WORD_GAP } from "../text/text-lines.ts";
import { ADDED_TAG, LABEL_TAG } from "./marks.ts";
import { isSeeThrough } from "./pictures.ts";

/** Pieces of a row differ in height less than this (in font sizes). */
const SAME_ROW = 0.35;
/** The next row is at most this far below (in font sizes). */
const NEXT_ROW = 3;
/** A character drawn over the previous one by more than this starts a new piece. */
const OVERLAP = 0.5;
/** Fewer characters don't show whether the letters are spaced out. */
const SPACED_OUT_MIN = 5;
/** A shift this wide is a space even between spaced-out letters. */
const USUAL_SPACE = 0.25;

/** Text rendering mode of recognised text. */
const INVISIBLE = 3;

/** A character the font doesn't tell. */
export const UNKNOWN = "\ufffd";

/** Where in the content a character is. */
export interface CharSource {
	readonly drawn: DrawnUnit;
	readonly record: ShowRecord;
	/** Its order in the record. */
	readonly index: number;
	/** The label of the copy it belongs to; null = ordinary text. */
	readonly label: LabelPlace | null;
}

/** From where to where the black box is, in the direction of the text. */
export interface LabelPlace {
	readonly start: number;
	readonly end: number;
}

/** A piece of a row: the characters from `from` up to `to` (without it). */
export interface Segment {
	readonly from: number;
	readonly to: number;
	/** Order of drawing on the page. */
	readonly order: number;
	/** Written over a finished page (a filled-in field, added text). */
	readonly added: boolean;
	readonly size: number;
	/** The row in its own direction: its height, and from where to where it is. */
	readonly angle: number;
	readonly height: number;
	readonly start: number;
	readonly end: number;
	/** Pieces the text may go on in (their indexes). */
	readonly next: readonly number[];
}

export interface PageFlow {
	/** Characters as the font tells them; the piece of a row they are in tells their order. */
	readonly chars: readonly string[];
	/** 1 = there is a space before the character (written as a shift). */
	readonly spaces: Uint8Array;
	/** The place of each character on the page: x0, y0, x1, y1. */
	readonly boxes: Float64Array;
	/**
	 * 1 = the letters a person sees are drawn by something else: the text is
	 * invisible (recognised in a scan, 008) or a picture covers it.
	 */
	readonly scanned: Uint8Array;
	readonly segments: readonly Segment[];
}

/** The flow together with where its characters come from. */
export interface SourcedFlow extends PageFlow {
	readonly sources: readonly CharSource[];
}

/** One record with its characters in the direction of its row. */
interface Piece {
	readonly drawn: DrawnUnit;
	readonly record: ShowRecord;
	readonly order: number;
	readonly added: boolean;
	/** How many pictures of the page are drawn before it. */
	readonly picturesBefore: number;
	readonly size: number;
	/** Shift between all the letters (in font sizes), not a space. */
	readonly spacing: number;
	readonly label: LabelPlace | null;
	readonly angle: number;
	/** Where the row and the characters are in the direction of the text. */
	readonly height: number;
	readonly starts: readonly number[];
	readonly ends: readonly number[];
}

interface Lane {
	readonly pieces: Piece[];
	end: number;
}

/** Widths and shifts of the characters: from where to where each of them is. */
export function charPlaces(
	unit: ContentUnit,
	{ textState, chars, offset }: ShowRecord,
): Array<{ from: number; to: number }> {
	const font = textState.font === null ? null : unit.fonts.get(textState.font);
	const { size, charSpacing, wordSpacing } = textState;
	const horizontal = textState.scale / 100;
	let place = offset;
	return chars.map(({ code, gap }) => {
		place += gap * size * horizontal;
		const width = ((font?.width(code) ?? 0) / 1000) * size * horizontal;
		const from = place;
		const space = font?.codeLength === 1 && code === 32 ? wordSpacing : 0;
		place += width + (charSpacing + space) * horizontal;
		return { from, to: from + width };
	});
}

/** Boxes of the characters on the page. */
function charBoxes(unit: ContentUnit, record: ShowRecord): Box[] {
	const { lineTm, ctm, textState } = record;
	const matrix = multiply(lineTm, ctm);
	const bottom = textState.rise - 0.25 * textState.size;
	const top = textState.rise + 0.85 * textState.size;
	return charPlaces(unit, record).map(({ from, to }) =>
		boxAround([
			apply(matrix, from, bottom),
			apply(matrix, from, top),
			apply(matrix, to, bottom),
			apply(matrix, to, top),
		]),
	);
}

/** Operations inside marks with these tags; gives the index of the mark. */
function markedOperations(
	{ unit }: DrawnUnit,
	tags: ReadonlySet<string>,
): (index: number) => number | null {
	const ranges: Array<readonly [number, number]> = [];
	const open: Array<{ wanted: boolean; from: number }> = [];
	unit.operations.forEach(({ operator, operands }, index) => {
		if (operator === "BMC" || operator === "BDC") {
			const [tag] = operands;
			open.push({
				wanted: tag?.kind === "name" && tags.has(tag.value),
				from: index,
			});
		} else if (operator === "EMC") {
			const mark = open.pop();
			if (mark?.wanted === true) {
				ranges.push([mark.from, index]);
			}
		}
	});
	return (index) =>
		ranges.find(([from, to]) => index > from && index < to)?.[0] ?? null;
}

interface DrawnPieces {
	readonly pieces: readonly Piece[];
	/** Places of the pictures nothing can be seen through; null = of another one. */
	readonly pictures: ReadonlyArray<Box | null>;
}

/** The records of the page in the order of drawing, and the pictures. */
function piecesOf({ units }: PageUnits): DrawnPieces {
	const byUnit = new Map(units.map((drawn) => [drawn.unit, drawn]));
	const pieces: Piece[] = [];
	const pictures: Array<Box | null> = [];
	const read = (drawn: DrawnUnit, inAdded: boolean): void => {
		const isAdded = markedOperations(drawn, ADDED_TAG);
		const labelAt = markedOperations(drawn, LABEL_TAGS);
		const steps = [
			...drawn.records.map((record) => ({
				index: record.operationIndex,
				record,
				inner: null,
			})),
			...[...drawn.drawn].map(([index, inner]) => ({
				index,
				record: null,
				inner,
			})),
		].sort((a, b) => a.index - b.index);
		for (const { index, record, inner } of steps) {
			const added = inAdded || isAdded(index) !== null;
			if (record !== null) {
				const piece = {
					...pieceOf(drawn, record, pieces.length, added),
					picturesBefore: pictures.length,
				};
				const label = labelAt(index);
				pieces.push(label === null ? piece : asWideAsBox(piece, label));
			} else if (isImage(inner)) {
				pictures.push(isSeeThrough(inner.image) ? null : imageArea(inner));
			} else {
				const nested = byUnit.get(inner);
				if (nested !== undefined) {
					read(nested, added);
				}
			}
		}
	};
	const [top] = units;
	if (top !== undefined) {
		read(top, false);
	}
	return { pieces, pictures };
}

function pieceOf(
	drawn: DrawnUnit,
	record: ShowRecord,
	order: number,
	added: boolean,
): Omit<Piece, "picturesBefore"> {
	const matrix = multiply(record.lineTm, record.ctm);
	const [a, b, c, d, e, f] = matrix;
	const { size, scale, charSpacing } = record.textState;
	// A negative size turns the letters, and the text goes the other way.
	const turn = size * scale < 0 ? -1 : 1;
	const along = turn * Math.hypot(a, b);
	const angle = Math.round((Math.atan2(turn * b, turn * a) * 180) / Math.PI);
	const radians = (angle * Math.PI) / 180;
	const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
	const start = e * cos + f * sin;
	const places = charPlaces(drawn.unit, record);
	return {
		drawn,
		record,
		order,
		added,
		size: Math.abs(size) * Math.hypot(c, d),
		spacing: size === 0 ? 0 : Math.max(0, charSpacing / size),
		label: null,
		angle,
		height: f * cos - e * sin,
		starts: places.map(({ from }) => start + from * along),
		ends: places.map(({ to }) => start + to * along),
	};
}

const LABEL_TAGS: ReadonlySet<string> = new Set([LABEL_TAG]);

/** A label reaches as far as its box: nothing is missing around it. */
function asWideAsBox(piece: Piece, mark: number): Piece {
	const operations = piece.drawn.unit.operations.slice(mark);
	const at = operations.findIndex(({ operator }) => operator === "re");
	const [x, , width] = operations[at]?.operands ?? [];
	if (x?.kind !== "number" || width?.kind !== "number") {
		return piece;
	}
	// A box with round corners is drawn with an outline around it (028).
	const [line] =
		operations.slice(0, at).find(({ operator }) => operator === "w")
			?.operands ?? [];
	const outline = line?.kind === "number" ? line.value / 2 : 0;
	const along = (value: number): number => {
		const [px, py] = apply(piece.record.ctm, value, 0);
		const radians = (piece.angle * Math.PI) / 180;
		return px * Math.cos(radians) + py * Math.sin(radians);
	};
	const sides = [
		along(x.value - outline),
		along(x.value + width.value + outline),
	];
	const [start, end] = [Math.min(...sides), Math.max(...sides)];
	return {
		...piece,
		label: { start, end },
		starts: [start, ...piece.starts.slice(1)],
		ends: [...piece.ends.slice(0, -1), end],
	};
}

/** Divides the pieces of a row where a column ends or texts lie over each other. */
function lanesOf(row: readonly Piece[]): Lane[] {
	const lanes: Lane[] = [];
	const sorted = row.toSorted(
		(a, b) => (a.starts[0] ?? 0) - (b.starts[0] ?? 0) || a.order - b.order,
	);
	for (const piece of sorted) {
		const start = piece.starts[0] ?? 0;
		let best: Lane | null = null;
		for (const lane of lanes) {
			const gap = start - lane.end;
			if (
				(gap > -OVERLAP * piece.size ||
					isNextWord(lane.pieces.at(-1), piece)) &&
				gap < COLUMN_GAP * piece.size &&
				(best === null || Math.abs(gap) < Math.abs(start - best.end))
			) {
				best = lane;
			}
		}
		if (best === null) {
			best = { pieces: [], end: start };
			lanes.push(best);
		}
		best.pieces.push(piece);
		best.end = Math.max(best.end, piece.ends.at(-1) ?? start);
	}
	return lanes;
}

/**
 * Recognised words often reach over the next one: the program that recognised
 * them wasn't sure where they end.
 */
const isNextWord = (last: Piece | undefined, piece: Piece): boolean =>
	last !== undefined &&
	piece.order === last.order + 1 &&
	last.record.textState.render === INVISIBLE &&
	piece.record.textState.render === INVISIBLE &&
	last.record.chars.at(-1)?.char?.trim() === "";

/** Pieces on one line, from the top of the page (in the direction of the text). */
function rowsOf(pieces: readonly Piece[]): Piece[][] {
	const rows: Piece[][] = [];
	const sorted = pieces.toSorted(
		(a, b) => a.angle - b.angle || b.height - a.height || a.order - b.order,
	);
	for (const piece of sorted) {
		const row = rows.at(-1);
		const first = row?.[0];
		if (
			row !== undefined &&
			first !== undefined &&
			first.angle === piece.angle &&
			first.height - piece.height <= SAME_ROW * Math.min(first.size, piece.size)
		) {
			row.push(piece);
		} else {
			rows.push([piece]);
		}
	}
	return rows;
}

/** Which characters have a space before them that is written only as a shift. */
function spacesIn(lane: Lane): boolean[] {
	const gaps: number[] = [];
	/** Gaps between letters, not beside a label. */
	const inside: number[] = [];
	let previous: Piece | null = null;
	let end = 0;
	for (const piece of lane.pieces) {
		const { starts, ends, size, spacing, label } = piece;
		for (const [i, start] of starts.entries()) {
			const gap: number =
				previous === null || size === 0
					? 0
					: (start - end) / size - (i === 0 ? previous.spacing : spacing);
			if (previous !== null && label === null && previous.label === null) {
				inside.push(gap);
			}
			gaps.push(gap);
			end = ends[i] ?? start;
			previous = piece;
		}
	}
	// In a spaced-out text ("T I T L E") the shift is between all the letters.
	const narrowest = inside.reduce((a, b) => Math.min(a, b), Infinity);
	const spacing =
		inside.length >= SPACED_OUT_MIN - 1 &&
		narrowest > 0 &&
		narrowest < USUAL_SPACE
			? narrowest
			: 0;
	return gaps.map((gap) => gap - spacing >= WORD_GAP);
}

/** Invisible text (rendering mode 3 or 7), or one under a picture. */
function isDrawnElsewhere(
	{ textState: { render } }: ShowRecord,
	[x0, y0, x1, y1]: Box,
	picturesOver: ReadonlyArray<Box | null>,
): boolean {
	const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
	return (
		render === INVISIBLE ||
		render === 7 ||
		picturesOver.some(
			(box) =>
				box !== null && x > box[0] && x < box[2] && y > box[1] && y < box[3],
		)
	);
}

/** Reads what the page draws; invisible text (of a scan) is there too. */
export function readFlow(units: PageUnits): SourcedFlow {
	const chars: string[] = [];
	const spaces: number[] = [];
	const boxes: number[] = [];
	const scanned: number[] = [];
	const sources: CharSource[] = [];
	const drafts: Array<Omit<Segment, "next"> & { row: number; last: number }> =
		[];
	/** The piece of a row with the record of this order. */
	const byOrder = new Map<number, number>();
	const { pieces, pictures } = piecesOf(units);
	const rows = rowsOf(pieces);
	rows.forEach((row, rowIndex) => {
		for (const lane of lanesOf(row)) {
			const from = chars.length;
			const laneSpaces = spacesIn(lane);
			for (const { drawn, record, picturesBefore, label } of lane.pieces) {
				const over = pictures.slice(picturesBefore);
				charBoxes(drawn.unit, record).forEach((box, index) => {
					const char = record.chars[index]?.char;
					spaces.push(laneSpaces[chars.length - from] === true ? 1 : 0);
					chars.push(char ?? UNKNOWN);
					boxes.push(...box);
					scanned.push(isDrawnElsewhere(record, box, over) ? 1 : 0);
					sources.push({ drawn, record, index, label });
				});
			}
			const [first] = lane.pieces;
			if (first === undefined || chars.length === from) {
				continue;
			}
			for (const { order } of lane.pieces) {
				byOrder.set(order, drafts.length);
			}
			drafts.push({
				from,
				to: chars.length,
				order: Math.min(...lane.pieces.map(({ order }) => order)),
				last: lane.pieces.at(-1)?.order ?? 0,
				added: lane.pieces.every(({ added }) => added),
				size: Math.max(...lane.pieces.map(({ size }) => size)),
				angle: first.angle,
				height: first.height,
				start: first.starts[0] ?? 0,
				end: lane.end,
				row: rowIndex,
			});
		}
	});
	return {
		chars,
		spaces: Uint8Array.from(spaces),
		boxes: Float64Array.from(boxes),
		scanned: Uint8Array.from(scanned),
		sources,
		segments: drafts.map(({ row: _, last, ...segment }, index) => {
			const drawnNext = byOrder.get(last + 1);
			return {
				...segment,
				next: [
					...new Set([
						...below(drafts, index),
						...(drawnNext === undefined || drawnNext === index
							? []
							: [drawnNext]),
					]),
				],
			};
		}),
	};
}

interface InRow {
	readonly row: number;
	readonly angle: number;
	readonly height: number;
	readonly size: number;
	readonly start: number;
	readonly end: number;
}

/**
 * The pieces below: the ones under this piece, and the nearest one on the left
 * in the next row (the last word of a row may stick out).
 */
function below(segments: readonly InRow[], index: number): number[] {
	const segment = segments[index];
	if (segment === undefined) {
		return [];
	}
	const isBelow = (other: InRow | undefined): other is InRow =>
		other !== undefined &&
		other.angle === segment.angle &&
		segment.height - other.height <= NEXT_ROW * segment.size;
	let i = index + 1;
	while (segments[i]?.row === segment.row) {
		i++;
	}
	const nextRow = segments[i]?.row;
	let left: number | null = null;
	const under: number[] = [];
	for (let row = nextRow; under.length === 0; row = segments[i]?.row) {
		if (!isBelow(segments[i])) {
			break;
		}
		for (; segments[i]?.row === row; i++) {
			const other = segments[i];
			if (!isBelow(other)) {
				continue;
			}
			if (other.start < segment.end && other.end > segment.start) {
				under.push(i);
			} else if (other.end <= segment.start && row === nextRow) {
				left = i;
			}
		}
	}
	return [...under.slice(0, 2), ...(left === null ? [] : [left])];
}
