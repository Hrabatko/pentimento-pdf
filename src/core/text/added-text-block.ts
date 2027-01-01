// Reading an added text (020) as a whole: its lines, font and place. The
// program wrote it itself, so its structure is known; when another program has
// changed it into something else, it is edited line by line as any other text.
import { LINE_HEIGHT, UNDERLINE_TAG } from "./add-text.ts";
import type { Operation } from "./content-stream.ts";
import type { PageText } from "./content-units.ts";
import type { FontInfo } from "./fonts.ts";
import {
	apply,
	type Box,
	boxAround,
	IDENTITY,
	invert,
	type Matrix,
	multiply,
	sameMatrix,
} from "./geometry.ts";
import type { InfoRow } from "./paragraph-info.ts";
import { lettersOf, type ShowRecord } from "./text-lines.ts";

/** A line with some text. */
export interface BlockRow extends Omit<InfoRow, "width"> {
	/** Its order among the lines, also the empty ones. */
	readonly index: number;
	readonly text: string;
	/** Name of its font in the resources of the page. */
	readonly font: string;
}

export interface AddedTextBlock {
	/** The lines as the user typed them, empty ones too. */
	readonly text: string;
	readonly rows: readonly [BlockRow, ...BlockRow[]];
	/**
	 * The space of the text on the page: the first baseline starts at 0, 0 and
	 * runs along x. Places in `rows` are in it, lengths in points.
	 */
	readonly space: Matrix;
	readonly size: number;
	/** The font of the first line. */
	readonly font: FontInfo;
}

/** What reading needs to know about the marked sequence (added-texts.ts). */
export interface MarkedRange {
	readonly operations: readonly Operation[];
	readonly begin: number;
	readonly end: number;
	readonly joinedStart: number;
	readonly joinedEnd: number;
}

/** What the program writes into an added text besides its underlines. */
const KNOWN = new Set(
	"rg g k cs sc scn BT ET Tf Tm Td TD T* Tj TJ Tc Tw Tz Ts TL Tr".split(" "),
);

const isUnderline = ({ operator, operands: [tag] }: Operation): boolean =>
	operator === "BMC" && tag?.kind === "name" && tag.value === UNDERLINE_TAG;

/** Is the text underlined? null = there is something unknown in it. */
export function underlineIn({
	operations,
	begin,
	end,
}: MarkedRange): boolean | null {
	let found = false;
	// The translation made by moving the text is right after the marker.
	const start =
		operations[begin + 1]?.operator === "cm" ? begin + 2 : begin + 1;
	for (let i = start; i < end; i++) {
		const operation = operations[i];
		if (operation !== undefined && isUnderline(operation)) {
			found = true;
			while (i < end && operations[i]?.operator !== "EMC") {
				i++;
			}
		} else if (operation === undefined || !KNOWN.has(operation.operator)) {
			return null;
		}
	}
	return found;
}

/** Text records of the marked sequence with the fonts of the page. */
function recordsIn(
	page: PageText,
	{ joinedStart, joinedEnd }: MarkedRange,
): { records: ShowRecord[]; fonts: ReadonlyMap<string, FontInfo | null> } {
	const own = page.lines.filter(({ unit }) => unit.form === null);
	return {
		records: own.flatMap(({ line }) =>
			[line.records, ...line.copies]
				.flat()
				.filter(
					({ operation: { start, end } }) =>
						start >= joinedStart && end <= joinedEnd,
				),
		),
		fonts: own[0]?.unit.fonts ?? new Map(),
	};
}

const near = (a: number, b: number, tolerance: number): boolean =>
	Math.abs(a - b) <= tolerance;

/** Only turned and moved, not made larger, skewed or mirrored. */
const isTurnedOnly = ([a, b, c, d]: Matrix): boolean =>
	near(Math.hypot(a, b), 1, 1e-3) && near(c, -b, 1e-3) && near(d, a, 1e-3);

const isUpright = ([a, b]: Matrix): boolean => near(b, 0, 1e-3) && a > 0;

/** One look, as the program writes it: the text has just one format. */
const looksSame = (a: ShowRecord, b: ShowRecord): boolean =>
	a.colorKey === b.colorKey &&
	a.look === b.look &&
	a.textState.size === b.textState.size &&
	sameMatrix(a.ctm, b.ctm);

const isPlain = ({ textState: state, undecodable }: ShowRecord): boolean =>
	!undecodable &&
	state.size > 0 &&
	state.charSpacing === 0 &&
	state.wordSpacing === 0 &&
	state.scale === 100 &&
	state.rise === 0 &&
	state.render === 0;

export interface ReadBlock extends AddedTextBlock {
	/** One of its records: colour and the transformation it is drawn with. */
	readonly record: ShowRecord;
	readonly underline: boolean;
	readonly fonts: ReadonlyMap<string, FontInfo | null>;
}

/** The added text as a whole; null = it isn't as the program writes it. */
export function readBlock(
	page: PageText,
	marked: MarkedRange,
): ReadBlock | null {
	const underline = underlineIn(marked);
	const { records, fonts } = recordsIn(page, marked);
	const [first] = records;
	if (first === undefined || underline === null) {
		return null;
	}
	const direction = multiply(first.startTm, first.ctm);
	const toBlock = invert(direction);
	if (
		toBlock === null ||
		!isTurnedOnly(direction) ||
		!records.every((record) => isPlain(record) && looksSame(record, first))
	) {
		return null;
	}
	// In the space of the first record the text is upright on any page.
	const upright = records.map((record) => {
		const ctm = multiply(record.ctm, toBlock);
		const place = multiply(record.startTm, ctm);
		return { record: { ...record, ctm }, place, x: place[4], y: place[5] };
	});
	const { size } = first.textState;
	if (
		!upright.every(({ place: [a, b, c, d] }) =>
			sameMatrix([a, b, c, d, 0, 0], IDENTITY),
		)
	) {
		return null;
	}
	const lines: Array<typeof upright> = [];
	for (const item of upright.sort((a, b) => b.y - a.y)) {
		const line = lines.at(-1);
		if (line?.[0] !== undefined && near(line[0].y, item.y, 0.05 * size)) {
			line.push(item);
		} else {
			lines.push([item]);
		}
	}
	const [left, top] = [
		Math.min(...upright.map(({ x }) => x)),
		lines[0]?.[0]?.y ?? 0,
	];
	const leading = LINE_HEIGHT * size;
	const rows: BlockRow[] = [];
	let text = "";
	for (const line of lines) {
		line.sort((a, b) => a.x - b.x);
		const [start] = line;
		const font = start?.record.textState.font;
		const down = (top - (start?.y ?? 0)) / leading;
		const index = Math.round(down);
		if (
			start === undefined ||
			font == null ||
			!near(start.x, left, 0.05 * size) ||
			!near(down, index, 0.02) ||
			line.some(({ record }) => record.textState.font !== font)
		) {
			return null;
		}
		const letters = lettersOf(line.map(({ record }) => record));
		const written = letters.map((letter) => letter.text).join("");
		const last = rows.at(-1);
		text += "\n".repeat(index - (last?.index ?? 0));
		rows.push({
			index,
			text: written,
			font,
			from: text.length,
			y: -index * leading,
			edges: [
				...letters.flatMap(({ text: { length }, x, end }) =>
					Array.from({ length }, (_, i) => x - left + (i * (end - x)) / length),
				),
				(letters.at(-1)?.end ?? left) - left,
			],
		});
		text += written;
	}
	const [row, ...others] = rows;
	const font = fonts.get(row?.font ?? "") ?? null;
	return row === undefined || font === null
		? null
		: {
				text,
				rows: [row, ...others],
				space: multiply([1, 0, 0, 1, left, top], direction),
				size,
				font,
				record: first,
				underline,
				fonts,
			};
}

/**
 * Is the text edited as a whole? A single line is edited as any other line
 * (006), unless it is turned: such a line can't be edited that way.
 */
export const isEditedWhole = ({ rows, space }: AddedTextBlock): boolean =>
	rows.length > 1 || !isUpright(space);

/** Height of a line above and below its baseline, in font sizes. */
const [ABOVE, BELOW] = [0.85, 0.25];

/** Rectangle on the page around `count` lines, the longest `width` long. */
export function areaOf(
	{ space, size }: Pick<AddedTextBlock, "space" | "size">,
	width: number,
	count: number,
): Box {
	const bottom = -((count - 1) * LINE_HEIGHT + BELOW) * size;
	const corners = [0, width].flatMap((x) => [
		apply(space, x, ABOVE * size),
		apply(space, x, bottom),
	]);
	return boxAround(corners);
}

/** The line nearest to the point on the page: a click may be between two. */
export function rowAt(block: AddedTextBlock, x: number, y: number): BlockRow {
	const [, down] = inBlock(block, x, y);
	const middle = ((ABOVE - BELOW) / 2) * block.size;
	const away = (row: BlockRow): number => Math.abs(row.y + middle - down);
	return block.rows.reduce((best, row) =>
		away(row) < away(best) ? row : best,
	);
}

/** One line as a text of its own, to edit just that one. */
export function onlyRow(block: AddedTextBlock, row: BlockRow): AddedTextBlock {
	return {
		...block,
		text: row.text,
		rows: [{ ...row, index: 0, from: 0, y: 0 }],
		space: multiply([1, 0, 0, 1, 0, row.y], block.space),
	};
}

/** The whole text with one line changed. */
export const withRow = (
	{ text }: AddedTextBlock,
	{ index }: BlockRow,
	newText: string,
): string =>
	text
		.split("\n")
		.map((line, i) => (i === index ? newText : line))
		.join("\n");

/** Length of the longest line. */
export const widthOf = ({ rows }: AddedTextBlock): number =>
	Math.max(...rows.map(({ edges }) => edges.at(-1) ?? 0));

/** The place on the page in the space of the text. */
export function inBlock(
	{ space }: AddedTextBlock,
	x: number,
	y: number,
): [number, number] {
	const toBlock = invert(space);
	return toBlock === null ? [0, 0] : apply(toBlock, x, y);
}
