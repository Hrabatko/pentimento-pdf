// Walks through page content like a PDF reader (graphics and text state,
// ISO 32000-1 sections 8.4 and 9.3–9.4) and finds lines of text: contiguous
// pieces of text on one baseline that look the same and belong together — the
// same font, size, colour, transparency and clip, with no line of a table
// between them. Text in a layer that is switched off isn't there for the user.
import { type Message, message } from "../i18n/index.ts";
import type { Operand, Operation } from "./content-stream.ts";
import type { FontInfo, FontStyle } from "./fonts.ts";
import {
	apply,
	type Box,
	boxAround,
	IDENTITY,
	intersect,
	type Matrix,
	multiply,
	overflow,
	sameBox,
	sameMatrix,
	toMatrix,
} from "./geometry.ts";
import { type LineBetween, PathReader } from "./page-shapes.ts";
import { OPAQUE, type Transparency } from "./transparency.ts";

/**
 * A shift at least this wide (in font sizes) is a space between words. Some
 * programs (LaTeX) write no space characters at all. The narrowest space they
 * make is about 0.19; adjusting the distance of two letters stays under 0.11.
 */
export const WORD_GAP = 0.15;

/** A usual space, written when the line has none to measure (in font sizes). */
const USUAL_SPACE = 0.25;

/** A gap wider than this (in font sizes) starts another line (a column). */
export const COLUMN_GAP = 2;

/** Fewer characters don't show whether the letters are spaced out. */
const SPACED_OUT_MIN = 5;

/**
 * Differences between two pieces of a line the eye doesn't see; bigger ones
 * would be lost when the line is written as a whole (finding Z-042). Programs
 * change the spacing and width a little also within a usual line, to make it as
 * long as the others. Size and width are ratios, the rest is in font sizes.
 */
const SAME_SIZE = 0.02;
const SAME_WIDTH = 0.15;
const SAME_SPACING = 0.05;
const SAME_RISE = 0.05;

/** A clip nothing is drawn in. */
const NOWHERE: Box = [Infinity, Infinity, -Infinity, -Infinity];

export interface TextState {
	readonly font: string | null;
	readonly size: number;
	readonly charSpacing: number;
	readonly wordSpacing: number;
	readonly scale: number;
	readonly leading: number;
	readonly render: number;
	readonly rise: number;
}

/**
 * Text drawn by one operation (Tj, TJ, ', "). An operation with a wide gap in
 * it (two columns) makes more records, each with its part of the operation.
 */
export interface ShowRecord {
	readonly operationIndex: number;
	readonly operation: Operation;
	/** What the operation draws before and after this part. */
	readonly before: readonly Operand[];
	readonly after: readonly Operand[];
	/** Index of the BT operation the text is in. */
	readonly beginIndex: number;
	readonly textState: TextState;
	/** Operations setting the fill colour valid at that moment. */
	readonly fillColor: readonly string[];
	/** The fill colour, the same for the same colour written differently. */
	readonly colorKey: string;
	/**
	 * What else gives the text its look and would change with its place in the
	 * content: transparency, the colour of outlines, the layer it is in.
	 */
	readonly look: string;
	/** The area outside which a reader draws nothing, on the page; null = all. */
	readonly clip: Box | null;
	readonly ctm: Matrix;
	/** Text line matrix (moved by Td, T*…) and how far this part ends from it. */
	readonly lineTm: Matrix;
	readonly advance: number;
	/** How far from it the first character is. */
	readonly offset: number;
	/** Text matrix at the first character and after the last one. */
	readonly startTm: Matrix;
	readonly endTm: Matrix;
	readonly chars: readonly ReadChar[];
	/** The characters as written (without spaces made by shifts). */
	readonly text: string;
	readonly undecodable: boolean;
}

/** A character and the shift before it (in font sizes; 0 for the first one). */
export interface ReadChar {
	readonly code: number;
	/** undefined = the font doesn't tell what character it is. */
	readonly char: string | undefined;
	readonly gap: number;
	/** How far from the text line matrix the character starts and ends. */
	readonly start: number;
	readonly end: number;
}

/**
 * A piece of the text of a line: a drawn character, or a space made by a shift
 * (code = null). Their texts put together are the text of the line.
 */
export interface Letter {
	/** Usually one character; some (a ligature "fi") stand for more. */
	readonly text: string;
	readonly code: number | null;
	/** Index of the record that draws it. */
	readonly record: number;
	/** Where it starts and ends on the page. */
	readonly x: number;
	readonly end: number;
}

export interface TextLine {
	readonly index: number;
	readonly text: string;
	/** Why the line can't be edited; null = it can. */
	readonly notEditable: Message | null;
	/** Rectangle in page (PDF) coordinates: [x0, y0, x1, y1]. */
	readonly bbox: readonly [number, number, number, number];
	/** Actual font size on the page (in points). */
	readonly fontSize: number;
	readonly style: FontStyle;
	/** Name of the font without the mark of a subset ("" = unknown). */
	readonly fontName: string;
	readonly records: readonly ShowRecord[];
	/**
	 * The same text drawn again over the first one (imitated bold, a shadow).
	 * They change together.
	 */
	readonly copies: readonly (readonly ShowRecord[])[];
	/** Width of a space in the line when the font has none (in font sizes). */
	readonly spaceWidth: number;
	/** Shift between all letters of a spaced-out line (in font sizes). */
	readonly letterSpacing: number;
}

interface GraphicsState {
	ctm: Matrix;
	clip: Box | null;
	colorKey: string;
	fillSpace: string | null;
	fillColor: string | null;
	strokeSpace: string | null;
	/** The colour of outlines, like `colorKey`. */
	strokeKey: string;
	transparency: Transparency;
	text: TextState;
}

const INITIAL_TEXT: TextState = {
	font: null,
	size: 0,
	charSpacing: 0,
	wordSpacing: 0,
	scale: 100,
	leading: 0,
	render: 0,
	rise: 0,
};

function numbers(operands: readonly Operand[]): number[] {
	return operands.map((operand) =>
		operand.kind === "number" ? operand.value : Number.NaN,
	);
}

function opText(operation: Operation, source: string): string {
	return source.slice(operation.start, operation.end);
}

/** What the names in the content mean, and who wants to know what it draws. */
export interface ContentNames {
	/** The font with this name in the resources of the content. */
	font(name: string): FontInfo | null;
	/** What the gs operator with this name changes. */
	transparency?(name: string): Partial<Transparency>;
	/** Is the content marked with this layer (/OC) switched off? */
	isHidden?(name: string): boolean;
	/**
	 * Receives every drawing of a nested object (the Do operator) with the valid
	 * transformation and the operation index.
	 */
	onXObject?(name: string, ctm: Matrix, operationIndex: number): void;
	/** Receives text in a layer switched off; it isn't among the records. */
	onHiddenText?(record: ShowRecord): void;
}

/** Text pieces of the content and the lines drawn in it. */
export interface PageRecords {
	readonly records: readonly ShowRecord[];
	readonly verticals: readonly Box[];
	readonly horizontals: readonly Box[];
	/** Small filled shapes that may be bullets of lists. */
	readonly dots: readonly Box[];
}

const shifted = (matrix: Matrix, x: number): Matrix =>
	multiply([1, 0, 0, 1, x, 0], matrix);

/** The place of the text matrix on the page. */
export const origin = (tm: Matrix, ctm: Matrix): [number, number] =>
	apply(multiply(tm, ctm), 0, 0);

function sizeOnPage(tm: Matrix, ctm: Matrix, size: number): number {
	const m = multiply(tm, ctm);
	return size * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
}

interface ReadText
	extends Pick<TextLine, "text" | "letterSpacing" | "spaceWidth"> {
	/** Characters with a space made by the shift before them. */
	readonly spaced: ReadonlySet<number>;
}

/**
 * Puts the characters of a line together; a wide shift between them is a
 * space. In a spaced-out text ("T I T L E") the shift is between all of them,
 * so only a wider one is a space.
 */
function readText(chars: readonly ReadChar[]): ReadText {
	const narrowest = chars
		.slice(1)
		.reduce((least, { gap }) => Math.min(least, gap), Infinity);
	const spacing =
		chars.length >= SPACED_OUT_MIN && narrowest > 0 && narrowest < USUAL_SPACE
			? narrowest
			: 0;
	const gaps: number[] = [];
	const spaced = new Set<number>();
	let text = "";
	for (const [i, { char, gap }] of chars.entries()) {
		const extra = gap - spacing;
		if (
			i > 0 &&
			extra >= WORD_GAP &&
			!/\s$/.test(text) &&
			char?.trim() !== ""
		) {
			text += " ";
			gaps.push(extra);
			spaced.add(i);
		}
		text += char ?? "";
	}
	// A gap wider than a letter isn't a usual space.
	const usual = gaps.filter((gap) => gap <= 1);
	return {
		text,
		spaced,
		letterSpacing: spacing,
		spaceWidth:
			usual.length === 0
				? USUAL_SPACE
				: usual.reduce((sum, gap) => sum + gap, 0) / usual.length,
	};
}

/** Characters of a line; the shifts between its pieces are measured too. */
function charsOf(records: readonly ShowRecord[]): ReadChar[] {
	return records.flatMap((record, i): readonly ReadChar[] => {
		const previous = records[i - 1];
		const [firstChar, ...rest] = record.chars;
		if (previous === undefined || firstChar === undefined) {
			return record.chars;
		}
		const [endX] = origin(previous.endTm, previous.ctm);
		const [startX] = origin(record.startTm, record.ctm);
		const unit = (effectiveSize(record) * record.textState.scale) / 100;
		return [
			{ ...firstChar, gap: unit === 0 ? 0 : (startX - endX) / unit },
			...rest,
		];
	});
}

/** The pieces the text of a line consists of, with their places. */
export function lettersOf(records: readonly ShowRecord[]): Letter[] {
	const { spaced } = readText(charsOf(records));
	const letters: Letter[] = [];
	let index = 0;
	for (const [i, { chars, lineTm, ctm }] of records.entries()) {
		const at = (shift: number): number =>
			origin(shifted(lineTm, shift), ctm)[0];
		for (const { char = "", code, start, end } of chars) {
			const x = at(start);
			if (spaced.has(index)) {
				const from = letters.at(-1)?.end ?? x;
				letters.push({ text: " ", code: null, record: i, x: from, end: x });
			}
			letters.push({ text: char, code, record: i, x, end: at(end) });
			index++;
		}
	}
	return letters;
}

/** The same colour written as gray and as RGB is the same. */
const deviceColor = (operator: string, n: readonly number[]): string =>
	(operator.toLowerCase() === "g" ? [n[0], n[0], n[0]] : n).join(" ");

/** Does the rendering mode draw outlines of the letters (9.3.6)? */
const drawsOutlines = (render: number): boolean =>
	render === 1 || render === 2 || render === 5 || render === 6;

/**
 * Finds text drawing records. `source` is the page content as latin1 text
 * (for repeating colour operations). What is in a layer switched off is left
 * out. `initialCtm` is the transformation the content is drawn with: identity for a page, for a nested object (007) its /Matrix × the
 * transformation at the drawing place — line positions are then always in
 * page coordinates.
 */
export function collectShowRecords(
	operations: readonly Operation[],
	source: string,
	names: ContentNames,
	initialCtm: Matrix = IDENTITY,
): PageRecords {
	const records: ShowRecord[] = [];
	const paths = new PathReader();
	const stack: GraphicsState[] = [];
	let state: GraphicsState = {
		ctm: initialCtm,
		clip: null,
		fillSpace: null,
		fillColor: null,
		// Black by default.
		colorKey: "0 0 0",
		strokeSpace: null,
		strokeKey: "0 0 0",
		transparency: OPAQUE,
		text: INITIAL_TEXT,
	};
	let tlm: Matrix = IDENTITY;
	// Every drawn character moves the text matrix along the line, so the text
	// matrix = the line matrix moved by this.
	let advance = 0;
	let beginIndex = -1;
	/** Marked parts of the content that are open: their layer, or null. */
	const marks: Array<{
		readonly layer: string;
		readonly hidden: boolean;
	} | null> = [];
	const isHidden = (): boolean => marks.some((mark) => mark?.hidden === true);
	const look = (): string => {
		const { transparency: t, strokeKey, text } = state;
		return [
			t.fill,
			t.blend,
			t.mask,
			...(drawsOutlines(text.render) ? [t.stroke, strokeKey] : []),
			...marks.map((mark) => mark?.layer ?? ""),
		]
			.filter((part) => part !== "")
			.join("|");
	};

	const setText = (change: Partial<TextState>): void => {
		state = { ...state, text: { ...state.text, ...change } };
	};
	const setLine = (matrix: Matrix): void => {
		tlm = matrix;
		advance = 0;
	};
	const nextLine = (tx: number, ty: number): void => {
		setLine(multiply([1, 0, 0, 1, tx, ty], tlm));
	};

	const show = (
		index: number,
		operation: Operation,
		items: readonly Operand[],
	): void => {
		const { ctm, text: textState } = state;
		const { size, charSpacing, wordSpacing } = textState;
		const font = textState.font === null ? null : names.font(textState.font);
		const hidden = isHidden();
		const horizontal = textState.scale / 100;
		// The part of the operation being read.
		let from = 0;
		let start: number | null = null;
		let end = 0;
		let endItem = 0;
		let chars: ReadChar[] = [];

		const finish = (to: number, after: number): void => {
			if (start === null) {
				return;
			}
			const record: ShowRecord = {
				operationIndex: index,
				operation,
				before: items.slice(0, from),
				after: items.slice(to),
				beginIndex,
				textState,
				fillColor: [state.fillSpace, state.fillColor].filter(
					(op): op is string => op !== null,
				),
				colorKey: state.colorKey,
				look: look(),
				clip: state.clip,
				ctm,
				lineTm: tlm,
				advance: after,
				offset: start,
				startTm: shifted(tlm, start),
				endTm: shifted(tlm, end),
				chars,
				text: chars.map(({ char }) => char ?? "").join(""),
				undecodable:
					font === null ||
					font.unsupported !== null ||
					chars.some(({ char }) => char === undefined),
			};
			if (hidden) {
				names.onHiddenText?.(record);
			} else {
				records.push(record);
			}
			from = to;
			start = null;
			chars = [];
		};

		/** Is the shift after the last character so wide that a column starts? */
		const startsColumn = (): boolean => {
			const [endX] = origin(shifted(tlm, end), ctm);
			const [startX] = origin(shifted(tlm, advance), ctm);
			return startX - endX >= COLUMN_GAP * sizeOnPage(tlm, ctm, size);
		};

		items.forEach((item, itemIndex) => {
			if (item.kind === "number") {
				advance -= (item.value / 1000) * size * horizontal;
				return;
			}
			if (item.kind !== "string" || item.bytes.length === 0) {
				return;
			}
			const length = font?.codeLength ?? item.bytes.length;
			for (let i = 0; i + length <= item.bytes.length; i += length) {
				const code =
					length === 2
						? ((item.bytes[i] ?? 0) << 8) | (item.bytes[i + 1] ?? 0)
						: (item.bytes[i] ?? 0);
				// A used code has a glyph in the font — it may also be used in the new version of the line.
				font?.markUsed(code);
				if (start !== null && advance !== end && startsColumn()) {
					finish(endItem, end);
				}
				const gap = start === null ? 0 : advance - end;
				const from = advance;
				start ??= advance;
				if (font !== null) {
					const space = length === 1 && code === 32 ? wordSpacing : 0;
					advance +=
						((font.width(code) / 1000) * size + charSpacing + space) *
						horizontal;
				}
				chars.push({
					code,
					char: font?.decode(code),
					gap: gap === 0 ? 0 : gap / (size * horizontal),
					start: from,
					end: advance,
				});
				end = advance;
				endItem = itemIndex + 1;
			}
		});
		finish(items.length, advance);
	};

	operations.forEach((operation, index) => {
		const { operator, operands } = operation;
		const n = numbers(operands);
		switch (operator) {
			case "q":
				stack.push(state);
				break;
			case "Q":
				state = stack.pop() ?? state;
				break;
			case "cm":
				if (n.length === 6 && n.every(Number.isFinite)) {
					state = {
						...state,
						ctm: multiply(toMatrix(n), state.ctm),
					};
				}
				break;
			case "g":
			case "rg":
			case "k":
				state = {
					...state,
					fillSpace: null,
					fillColor: opText(operation, source),
					colorKey: deviceColor(operator, n),
				};
				break;
			case "G":
			case "RG":
			case "K":
				state = {
					...state,
					strokeSpace: null,
					strokeKey: deviceColor(operator, n),
				};
				break;
			case "CS": {
				const space = opText(operation, source);
				state = { ...state, strokeSpace: space, strokeKey: space };
				break;
			}
			case "SC":
			case "SCN":
				state = {
					...state,
					strokeKey: `${state.strokeSpace} ${opText(operation, source)}`,
				};
				break;
			case "gs": {
				const name = operands[0];
				if (name?.kind === "name") {
					const change = names.transparency?.(name.value);
					state = {
						...state,
						transparency: { ...state.transparency, ...change },
					};
				}
				break;
			}
			case "BMC":
			case "BDC": {
				const [tag, layer] = operands;
				marks.push(
					tag?.kind === "name" && tag.value === "OC" && layer?.kind === "name"
						? {
								layer: layer.value,
								hidden: names.isHidden?.(layer.value) ?? false,
							}
						: null,
				);
				break;
			}
			case "EMC":
				marks.pop();
				break;
			case "cs": {
				const space = opText(operation, source);
				state = {
					...state,
					fillSpace: space,
					fillColor: null,
					colorKey: space,
				};
				break;
			}
			case "sc":
			case "scn": {
				const color = opText(operation, source);
				state = {
					...state,
					fillColor: color,
					colorKey: `${state.fillSpace} ${color}`,
				};
				break;
			}
			case "BT":
				setLine(IDENTITY);
				beginIndex = index;
				break;
			case "Do": {
				const name = operands[0];
				if (name?.kind === "name" && !isHidden()) {
					names.onXObject?.(name.value, state.ctm, index);
				}
				break;
			}
			case "ET":
				beginIndex = -1;
				break;
			case "Tf": {
				const name = operands[0];
				setText({
					font: name?.kind === "name" ? name.value : null,
					size: n[1] ?? 0,
				});
				break;
			}
			case "Tc":
				setText({ charSpacing: n[0] ?? 0 });
				break;
			case "Tw":
				setText({ wordSpacing: n[0] ?? 0 });
				break;
			case "Tz":
				setText({ scale: n[0] ?? 100 });
				break;
			case "TL":
				setText({ leading: n[0] ?? 0 });
				break;
			case "Tr":
				setText({ render: n[0] ?? 0 });
				break;
			case "Ts":
				setText({ rise: n[0] ?? 0 });
				break;
			case "Td":
				nextLine(n[0] ?? 0, n[1] ?? 0);
				break;
			case "TD":
				setText({ leading: -(n[1] ?? 0) });
				nextLine(n[0] ?? 0, n[1] ?? 0);
				break;
			case "Tm":
				if (n.length === 6 && n.every(Number.isFinite)) {
					setLine(toMatrix(n));
				}
				break;
			case "T*":
				nextLine(0, -state.text.leading);
				break;
			case "Tj":
				show(index, operation, operands);
				break;
			case "'":
				nextLine(0, -state.text.leading);
				show(index, operation, operands);
				break;
			case '"':
				setText({ wordSpacing: n[0] ?? 0, charSpacing: n[1] ?? 0 });
				nextLine(0, -state.text.leading);
				show(index, operation, operands.slice(2));
				break;
			case "TJ": {
				const array = operands[0];
				show(index, operation, array?.kind === "array" ? array.items : []);
				break;
			}
			default: {
				const clip = paths.read(
					operator,
					n,
					state.ctm,
					isHidden() ? NOWHERE : state.clip,
				);
				if (clip !== null) {
					state = { ...state, clip: intersect(state.clip, clip) };
				}
				break;
			}
		}
	});
	const { verticals, horizontals, dots } = paths;
	return { records, verticals, horizontals, dots };
}

/**
 * Why invisible text can't be edited (008): typically recognised text of a
 * scan. The edit would change only the searchable text, not what is visible
 * on the page.
 */
export const INVISIBLE_TEXT: Message = message("reason.invisible");

/**
 * Invisible text: rendering mode 3 (don't draw) or 7 (clip only),
 * ISO 32000-1 section 9.3.6. This is how this app, Acrobat and other programs
 * store the recognised text of a scan.
 */
function isInvisible(record: ShowRecord): boolean {
	return record.textState.render === 3 || record.textState.render === 7;
}

function effectiveSize(record: ShowRecord): number {
	return sizeOnPage(record.startTm, record.ctm, record.textState.size);
}

function isSkewedOrRotated(record: ShowRecord): boolean {
	const m = multiply(record.startTm, record.ctm);
	const scale = Math.max(Math.abs(m[0]), Math.abs(m[3]), 1e-9);
	return (
		Math.abs(m[1]) / scale > 1e-3 || Math.abs(m[2]) / scale > 1e-3 || m[0] <= 0
	);
}

function bboxOf(records: readonly ShowRecord[]): Box {
	return boxAround(
		records.flatMap(({ startTm, endTm, ctm, textState: { size, rise } }) =>
			[multiply(startTm, ctm), multiply(endTm, ctm)].flatMap((matrix) => [
				apply(matrix, 0, rise - 0.25 * size),
				apply(matrix, 0, rise + 0.85 * size),
			]),
		),
	);
}

/**
 * Text in a font missing from the resources stays hidden (the reader can't
 * draw it either); only text in a font that is there but can't be read is
 * offered as a line that can't be edited.
 */
const FONT_MISSING: Message = message("reason.fontMissing");

/** Text this small can't be seen, let alone twice (finding Z-055). */
const NO_SIZE = 1e-6;

/** Copies of a text are less than this apart (in font sizes). */
const COPY_SHIFT = 0.2;

/** The square itself and those around it. */
const NEIGHBOURS = [-1, 0, 1].flatMap((dx) =>
	[-1, 0, 1].map((dy): readonly [number, number] => [dx, dy]),
);

/** A piece of text with its copies drawn over it. */
interface DrawnText {
	readonly record: ShowRecord;
	readonly copies: ShowRecord[];
	readonly start: readonly [number, number];
	readonly size: number;
	readonly width: number;
}

/**
 * Is the record the same text drawn again at (almost) the same place? Two
 * equal letters next to each other are at least their own width apart.
 */
function isCopy(original: DrawnText, copy: DrawnText): boolean {
	const { record } = original;
	const near = COPY_SHIFT * original.size;
	const dx = Math.abs(copy.start[0] - original.start[0]);
	const dy = Math.abs(copy.start[1] - original.start[1]);
	return (
		dx < near &&
		dx < original.width / 2 &&
		dy < near &&
		record.operationIndex !== copy.record.operationIndex &&
		record.textState.font === copy.record.textState.font &&
		Math.abs(original.size - copy.size) < 0.01 * original.size &&
		isInvisible(record) === isInvisible(copy.record)
	);
}

/** The text the records draw from the first to the last one. */
function drawnText(first: ShowRecord, last: ShowRecord): DrawnText {
	const start = origin(first.startTm, first.ctm);
	const [endX, endY] = origin(last.endTm, last.ctm);
	return {
		record: first,
		copies: [],
		start,
		size: effectiveSize(first),
		width: Math.hypot(endX - start[0], endY - start[1]),
	};
}

/**
 * Texts by what they say and where they are, to find copies fast: a table may
 * have thousands of cells with the same text (finding Z-046). The page is
 * divided into squares at least as big as copies can be apart.
 */
class DrawnTexts<T extends { readonly drawn: DrawnText }> {
	readonly #byText = new Map<string, Map<string, T[]>>();

	/** The text already there that `drawn` is a copy of. */
	original(text: string, drawn: DrawnText): T | undefined {
		const squares = this.#byText.get(text);
		if (squares === undefined) {
			return undefined;
		}
		// The sizes of copies may differ a little and the squares with them.
		const levels = new Set([0.98, 1.02].map((r) => this.#level(drawn, r)));
		for (const level of levels) {
			for (const [dx, dy] of NEIGHBOURS) {
				const found = squares
					.get(this.#key(drawn, level, dx, dy))
					?.find((item) => isCopy(item.drawn, drawn));
				if (found !== undefined) {
					return found;
				}
			}
		}
		return undefined;
	}

	add(text: string, item: T): void {
		const squares = this.#byText.get(text) ?? new Map<string, T[]>();
		this.#byText.set(text, squares);
		const key = this.#key(item.drawn, this.#level(item.drawn, 1), 0, 0);
		const items = squares.get(key);
		if (items === undefined) {
			squares.set(key, [item]);
		} else {
			items.push(item);
		}
	}

	/** The side of the squares is two to this power. */
	#level({ size }: DrawnText, ratio: number): number {
		return Math.ceil(Math.log2(COPY_SHIFT * size * ratio));
	}

	#key(
		{ start: [x, y] }: DrawnText,
		level: number,
		dx: number,
		dy: number,
	): string {
		const side = 2 ** level;
		return `${level} ${Math.floor(x / side) + dx} ${Math.floor(y / side) + dy}`;
	}
}

/** Puts texts drawn more than once together. */
function joinCopies(records: readonly ShowRecord[]): DrawnText[] {
	const texts = new DrawnTexts<{ readonly drawn: DrawnText }>();
	const result: DrawnText[] = [];
	for (const record of records) {
		const drawn = drawnText(record, record);
		const text = record.text.trimEnd();
		if (record.undecodable || drawn.size < NO_SIZE) {
			result.push(drawn);
			continue;
		}
		const original = texts.original(text, drawn);
		if (original !== undefined) {
			original.drawn.copies.push(record);
			continue;
		}
		result.push(drawn);
		texts.add(text, { drawn });
	}
	return result;
}

/**
 * The same for whole lines: every copy may be divided into pieces differently
 * (finding Z-044).
 */
function joinLineCopies(lines: readonly TextLine[]): TextLine[] {
	interface Found {
		readonly drawn: DrawnText;
		readonly place: number;
	}
	const texts = new DrawnTexts<Found>();
	const result: TextLine[] = [];
	for (const line of lines) {
		const [first] = line.records;
		const last = line.records.at(-1);
		if (first === undefined || last === undefined) {
			continue;
		}
		const drawn = drawnText(first, last);
		if (drawn.size < NO_SIZE) {
			result.push(line);
			continue;
		}
		const text = line.text.replace(/\s+/g, "");
		const found = line.records.some((record) => record.undecodable)
			? undefined
			: texts.original(text, drawn);
		const original = found === undefined ? undefined : result[found.place];
		if (found !== undefined && original !== undefined) {
			result[found.place] = {
				...original,
				copies: [...original.copies, line.records, ...line.copies],
			};
			continue;
		}
		texts.add(text, { drawn, place: result.length });
		result.push(line);
	}
	return result;
}

/**
 * Groups drawing records into lines. `crossed` finds vertical lines between
 * them.
 */
export function groupLines(
	records: readonly ShowRecord[],
	crossed: LineBetween,
	fonts: (name: string) => FontInfo | null,
): TextLine[] {
	const groups: DrawnText[][] = [];
	/** The last piece of the line that isn't only spaces: they have no look. */
	let written: DrawnText | undefined;
	for (const drawn of joinCopies(records)) {
		const current = groups.at(-1);
		const last = current?.at(-1);
		if (
			current !== undefined &&
			last !== undefined &&
			last.copies.length === drawn.copies.length &&
			continues(last.record, drawn.record, crossed) &&
			(written === undefined || sameWriting(written.record, drawn.record))
		) {
			current.push(drawn);
		} else {
			groups.push([drawn]);
			written = undefined;
		}
		if (!isBlank(drawn.record)) {
			written = drawn;
		}
	}
	// Lines with only spaces are dropped. Text that is drawn but can't be
	// read (a Type3 font — letters as drawings — or unknown codes) stays as a
	// line that can't be edited, so that the user learns why (2026-12-20).
	return joinLineCopies(
		groups
			.map((group, index) => toLine(group, index, fonts))
			.filter(
				(line) =>
					line.text.trim() !== "" ||
					(line.notEditable !== null &&
						line.notEditable !== FONT_MISSING &&
						line.records.some((record) => record.undecodable)),
			),
	);
}

const isBlank = (record: ShowRecord): boolean =>
	!record.undecodable && record.text.trim() === "";

/** The first piece that isn't only spaces: the new text is written like it. */
export function firstWithLetters(
	records: readonly ShowRecord[],
): ShowRecord | undefined {
	return records.find((record) => !isBlank(record)) ?? records[0];
}

/** How much wider than usual the letters are drawn. */
function stretchOf({ startTm: [a, b, c, d], textState }: ShowRecord): number {
	return (textState.scale / 100) * (Math.hypot(a, b) / Math.hypot(c, d));
}

/**
 * Are both pieces written in (almost) the same way? The new text of a line gets
 * the size, width, spacing and height above the line of its first piece, so a
 * piece written differently is a line of its own (finding Z-042).
 */
function sameWriting(previous: ShowRecord, next: ShowRecord): boolean {
	// Recognised words of a scan are each stretched to its picture; spaces have
	// no look.
	if (isInvisible(next) || isBlank(next)) {
		return true;
	}
	const [a, b] = [previous.textState, next.textState];
	const unit = Math.abs(b.size) || 1;
	const ratio = (x: number, y: number): number => Math.abs(x / y - 1);
	return !(
		ratio(effectiveSize(previous), effectiveSize(next)) > SAME_SIZE ||
		ratio(stretchOf(previous), stretchOf(next)) > SAME_WIDTH ||
		Math.abs(a.charSpacing - b.charSpacing) > SAME_SPACING * unit ||
		Math.abs(a.rise - b.rise) > SAME_RISE * unit
	);
}

/**
 * Do both texts lie in the same clip? Cells of a table often have their own:
 * a line written into one of them would be cut off. Different clips don't
 * matter when neither cuts anything off (one is the whole page).
 */
export function sharesClip(previous: ShowRecord, next: ShowRecord): boolean {
	const [a, b] = [previous.clip, next.clip];
	if (a === b || (a !== null && b !== null && sameBox(a, b))) {
		return true;
	}
	const both = bboxOf([previous, next]);
	return [a, b].every((clip) => clip === null || overflow(both, clip) <= 0);
}

function continues(
	previous: ShowRecord,
	next: ShowRecord,
	crossed: LineBetween,
): boolean {
	// The new text is written with the matrix of the first piece at the place of
	// the last one, possibly in another text object (PowerPoint writes every
	// word separately), so the transformation must match. A different colour,
	// transparency or way of drawing would be lost, so that part of the line is
	// edited separately, the same as a part in another font.
	if (
		previous.operationIndex === next.operationIndex ||
		!sameMatrix(previous.ctm, next.ctm) ||
		previous.textState.font !== next.textState.font ||
		previous.textState.size !== next.textState.size ||
		previous.textState.render !== next.textState.render ||
		previous.colorKey !== next.colorKey ||
		previous.look !== next.look
	) {
		return false;
	}
	const size = effectiveSize(next);
	const [endX, endY] = origin(previous.endTm, previous.ctm);
	const [startX, startY] = origin(next.startTm, next.ctm);
	// The same baseline and an adjacent position (not another column).
	return (
		Math.abs(startY - endY) < 0.2 * size &&
		startX > endX - 0.5 * size &&
		startX < endX + COLUMN_GAP * size &&
		sharesClip(previous, next) &&
		!crossed(
			endX - 0.1 * size,
			startX + 0.1 * size,
			startY + 0.1 * size,
			startY + 0.4 * size,
		)
	);
}

function toLine(
	drawn: readonly DrawnText[],
	index: number,
	fonts: (name: string) => FontInfo | null,
): TextLine {
	const records = drawn.map(({ record }) => record);
	const { text, letterSpacing, spaceWidth } = readText(charsOf(records));
	// Spaces before the text may be of another size (finding Z-052).
	const first = firstWithLetters(records);
	const written = records.filter((record) => !isBlank(record));
	const box = bboxOf(records);
	const height = written.length === 0 ? box : bboxOf(written);
	const resource = first?.textState.font ?? null;
	const font = resource === null ? null : fonts(resource);
	let notEditable: Message | null = null;
	if (records.every(isInvisible)) {
		notEditable = INVISIBLE_TEXT;
	} else if (font === null) {
		notEditable = FONT_MISSING;
	} else if (font.unsupported !== null) {
		notEditable = font.unsupported;
	} else if (records.some((r) => r.undecodable)) {
		notEditable = message("reason.undecodable");
	} else if (first !== undefined && isSkewedOrRotated(first)) {
		notEditable = message("reason.skewed");
	}
	return {
		index,
		text,
		letterSpacing,
		spaceWidth,
		notEditable,
		bbox: [box[0], height[1], box[2], height[3]],
		fontSize: first === undefined ? 0 : effectiveSize(first),
		style: font?.style ?? { serif: false, bold: false, italic: false },
		fontName: font?.name ?? "",
		records,
		copies: (drawn[0]?.copies ?? []).map((_, i) =>
			drawn.flatMap(({ copies }) => copies[i] ?? []),
		),
	};
}
