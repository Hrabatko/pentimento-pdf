// Walks through page content like a PDF reader (graphics and text state,
// ISO 32000-1 sections 8.4 and 9.3–9.4) and finds lines of text: contiguous
// pieces of text on one baseline that look the same and belong together — the
// same font, size, colour and clip, with no line of a table between them.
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
import { type LineBetween, lineBetween, PathReader } from "./page-shapes.ts";

/**
 * A shift at least this wide (in font sizes) is a space between words. Some
 * programs (LaTeX) write no space characters at all. The narrowest space they
 * make is about 0.19; adjusting the distance of two letters stays under 0.11.
 */
const WORD_GAP = 0.15;

/** A usual space, written when the line has none to measure (in font sizes). */
const USUAL_SPACE = 0.25;

/** A gap wider than this (in font sizes) starts another line (a column). */
const COLUMN_GAP = 2;

/** Fewer characters don't show whether the letters are spaced out. */
const SPACED_OUT_MIN = 5;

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
	/** The area outside which a reader draws nothing, on the page; null = all. */
	readonly clip: Box | null;
	readonly ctm: Matrix;
	/** Text line matrix (moved by Td, T*…) and how far this part ends from it. */
	readonly lineTm: Matrix;
	readonly advance: number;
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
	readonly records: readonly ShowRecord[];
	/**
	 * The same text drawn again over the first one (imitated bold, a shadow):
	 * every copy with the same number of records. They change together.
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

/** Text pieces of the content and the vertical lines drawn in it. */
export interface PageRecords {
	readonly records: readonly ShowRecord[];
	readonly verticals: readonly Box[];
}

const shifted = (matrix: Matrix, x: number): Matrix =>
	multiply([1, 0, 0, 1, x, 0], matrix);

/** The place of the text matrix on the page. */
const origin = (tm: Matrix, ctm: Matrix): [number, number] =>
	apply(multiply(tm, ctm), 0, 0);

function sizeOnPage(tm: Matrix, ctm: Matrix, size: number): number {
	const m = multiply(tm, ctm);
	return size * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
}

/**
 * Puts the characters of a line together; a wide shift between them is a
 * space. In a spaced-out text ("T I T L E") the shift is between all of them,
 * so only a wider one is a space.
 */
function readText(
	chars: readonly ReadChar[],
): Pick<TextLine, "text" | "letterSpacing" | "spaceWidth"> {
	const narrowest = chars
		.slice(1)
		.reduce((least, { gap }) => Math.min(least, gap), Infinity);
	const spacing =
		chars.length >= SPACED_OUT_MIN && narrowest > 0 && narrowest < USUAL_SPACE
			? narrowest
			: 0;
	const gaps: number[] = [];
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
		}
		text += char ?? "";
	}
	// A gap wider than a letter isn't a usual space.
	const usual = gaps.filter((gap) => gap <= 1);
	return {
		text,
		letterSpacing: spacing,
		spaceWidth:
			usual.length === 0
				? USUAL_SPACE
				: usual.reduce((sum, gap) => sum + gap, 0) / usual.length,
	};
}

/**
 * Finds text drawing records. `source` is the page content as latin1 text
 * (for repeating colour operations), `fonts` returns the font description by
 * name in the page resources. `onXObject` receives every drawing of a nested
 * object (the Do operator) with the operation index and the valid
 * transformation. `initialCtm` is the transformation the content is drawn
 * with: identity for a page, for a nested object (007) its /Matrix × the
 * transformation at the drawing place — line positions are then always in
 * page coordinates.
 */
export function collectShowRecords(
	operations: readonly Operation[],
	source: string,
	fonts: (name: string) => FontInfo | null,
	onXObject?: (name: string, ctm: Matrix, operationIndex: number) => void,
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
		text: INITIAL_TEXT,
	};
	let tlm: Matrix = IDENTITY;
	// Every drawn character moves the text matrix along the line, so the text
	// matrix = the line matrix moved by this.
	let advance = 0;
	let beginIndex = -1;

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
		const font = textState.font === null ? null : fonts(textState.font);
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
			records.push({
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
				clip: state.clip,
				ctm,
				lineTm: tlm,
				advance: after,
				startTm: shifted(tlm, start),
				endTm: shifted(tlm, end),
				chars,
				text: chars.map(({ char }) => char ?? "").join(""),
				undecodable:
					font === null ||
					font.unsupported !== null ||
					chars.some(({ char }) => char === undefined),
			});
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
				start ??= advance;
				chars.push({
					code,
					char: font?.decode(code),
					gap: gap === 0 ? 0 : gap / (size * horizontal),
				});
				if (font !== null) {
					const space = length === 1 && code === 32 ? wordSpacing : 0;
					advance +=
						((font.width(code) / 1000) * size + charSpacing + space) *
						horizontal;
				}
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
			case "k": {
				const [gray] = n;
				state = {
					...state,
					fillSpace: null,
					fillColor: opText(operation, source),
					colorKey: (operator === "g" ? [gray, gray, gray] : n).join(" "),
				};
				break;
			}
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
				if (name?.kind === "name") {
					onXObject?.(name.value, state.ctm, index);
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
				const clip = paths.read(operator, n, state.ctm);
				if (clip !== null) {
					state = { ...state, clip: intersect(state.clip, clip) };
				}
				break;
			}
		}
	});
	return { records, verticals: paths.verticals };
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
	const near = 0.2 * original.size;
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

/** Puts texts drawn more than once together. */
function joinCopies(records: readonly ShowRecord[]): DrawnText[] {
	const drawn: DrawnText[] = [];
	const byText = new Map<string, DrawnText[]>();
	for (const record of records) {
		const start = origin(record.startTm, record.ctm);
		const [endX, endY] = origin(record.endTm, record.ctm);
		const text: DrawnText = {
			record,
			copies: [],
			start,
			size: effectiveSize(record),
			width: Math.hypot(endX - start[0], endY - start[1]),
		};
		const key = record.text.trimEnd();
		const same = byText.get(key) ?? [];
		const original = record.undecodable
			? undefined
			: same.find((other) => isCopy(other, text));
		if (original !== undefined) {
			original.copies.push(record);
			continue;
		}
		drawn.push(text);
		same.push(text);
		byText.set(key, same);
	}
	return drawn;
}

/** Groups drawing records into lines. */
export function groupLines(
	{ records, verticals }: PageRecords,
	fonts: (name: string) => FontInfo | null,
): TextLine[] {
	const crossed = lineBetween(verticals);
	const groups: DrawnText[][] = [];
	for (const drawn of joinCopies(records)) {
		const current = groups.at(-1);
		const last = current?.at(-1);
		if (
			current !== undefined &&
			last !== undefined &&
			last.copies.length === drawn.copies.length &&
			continues(last.record, drawn.record, crossed)
		) {
			current.push(drawn);
		} else {
			groups.push([drawn]);
		}
	}
	// Lines with only spaces are dropped. Text that is drawn but can't be
	// read (a Type3 font — letters as drawings — or unknown codes) stays as a
	// line that can't be edited, so that the user learns why (2026-12-20).
	return groups
		.map((group, index) => toLine(group, index, fonts))
		.filter(
			(line) =>
				line.text.trim() !== "" ||
				(line.notEditable !== null &&
					line.notEditable !== FONT_MISSING &&
					line.records.some((record) => record.undecodable)),
		);
}

/**
 * Do both texts lie in the same clip? Cells of a table often have their own:
 * a line written into one of them would be cut off. Different clips don't
 * matter when neither cuts anything off (one is the whole page).
 */
function sharesClip(previous: ShowRecord, next: ShowRecord): boolean {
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
	// word separately), so the transformation must match. A different colour or
	// way of drawing would be lost, so that part of the line is edited
	// separately, the same as a part in another font.
	if (
		previous.operationIndex === next.operationIndex ||
		!sameMatrix(previous.ctm, next.ctm) ||
		previous.textState.font !== next.textState.font ||
		previous.textState.size !== next.textState.size ||
		previous.textState.render !== next.textState.render ||
		previous.colorKey !== next.colorKey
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
	const chars = records.flatMap((record, i): readonly ReadChar[] => {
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
	const first = records[0];
	const fontName = first?.textState.font ?? null;
	const font = fontName === null ? null : fonts(fontName);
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
		...readText(chars),
		notEditable,
		bbox: bboxOf(records),
		fontSize: first === undefined ? 0 : effectiveSize(first),
		style: font?.style ?? { serif: false, bold: false, italic: false },
		records,
		copies: (drawn[0]?.copies ?? []).map((_, i) =>
			drawn.flatMap(({ copies }) => copies[i] ?? []),
		),
	};
}
