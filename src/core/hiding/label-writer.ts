// Draws over the hidden places (spec 027): the characters are taken out of the
// content and a box with a label is drawn instead of them, light in the colour
// of what was there (028). When the letters are in a picture, the box is black
// and goes over the finished page: the picture may be drawn after the text.
import { type PDFFont, PDFName, type PDFRef } from "@cantoo/pdf-lib";
import type { Layers } from "../page-layers.ts";
import { ADDED_TEXT_TAG } from "../text/add-text.ts";
import {
	formatOperation,
	isKnownOperator,
	type Operand,
	type Operation,
} from "../text/content-stream.ts";
import type { DrawnUnit } from "../text/content-units.ts";
import type { Edit } from "../text/content-writer.ts";
import { dictIn } from "../text/fonts.ts";
import {
	apply,
	type Box,
	boxAround,
	invert,
	type Matrix,
	multiply,
} from "../text/geometry.ts";
import type { ShowRecord } from "../text/text-lines.ts";
import type { BlackedOut } from "./black-out.ts";
import { ADDED_IN_COPY, LABEL_TAG } from "./marks.ts";
import { type CharSource, charPlaces, type SourcedFlow } from "./page-flow.ts";
import type { Range } from "./places.ts";
import type { AddedResources, Overlay, UnitChange } from "./rebuild.ts";
import { numbersText, showWithout } from "./show-text.ts";
import { LABEL_COLORS, type Rgb, type Tone } from "./tones.ts";

/** From the baseline down and up (in font sizes) the box covers the letters. */
const BELOW = 0.22;
const ABOVE = 0.82;
/** How much of the label's own font size its letters with accents take. */
const LABEL_BELOW = 0.25;
const LABEL_ABOVE = 0.95;
/** The label stays in the row of the text (font sizes of the hidden text). */
const MAX_SHIFT = 0.1;
/** Free space beside the label (in font sizes of the hidden text). */
const PADDING = 0.1;
/** How round the corners of the box are (parts of its shorter side). */
const ROUND = 0.24;

/** The font and state the labels are drawn with, in every content. */
export interface LabelStyle {
	readonly font: PDFFont;
	/** A graphics state without transparency. */
	readonly opaque: PDFRef;
}

/** What stands in the copy instead of the hidden data. */
export interface Label {
	readonly text: string;
	readonly tone: Tone;
}

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];

const FONT_NAME = "LabelFont";
const STATE_NAME = "LabelState";

/** What changes in one content. */
interface Changes {
	/** Hidden characters by the operation, by their order in it. */
	readonly hidden: Map<number, Set<number>>;
	/** Boxes and labels to draw, by the operation and character. */
	readonly labels: Map<number, Map<number, string>>;
}

export class LabelWriter {
	readonly #flow: SourcedFlow;
	readonly #style: LabelStyle;
	readonly #changes = new Map<DrawnUnit, Changes>();
	/** The order of a record's first character in its operation. */
	readonly #orders = new Map<ShowRecord, number>();
	/** Labels drawn over the finished page. */
	readonly #over: string[] = [];

	constructor(flow: SourcedFlow, style: LabelStyle) {
		this.#flow = flow;
		this.#style = style;
	}

	/** Takes the characters out. */
	remove(ranges: readonly Range[]): void {
		for (const { from, to } of ranges) {
			for (const source of this.#flow.sources.slice(from, to)) {
				const { hidden } = this.#changesOf(source.drawn);
				const { operationIndex } = source.record;
				const indexes = hidden.get(operationIndex) ?? new Set();
				hidden.set(operationIndex, indexes);
				indexes.add(this.#orderOf(source));
			}
		}
	}

	/**
	 * Covers the place with boxes; the widest one gets the label. `isOver` =
	 * they are black and drawn over the finished page.
	 */
	cover(ranges: readonly Range[], label: Label, isOver: boolean): void {
		const boxes = ranges.flatMap((range) => {
			const box = this.#frameBox(range);
			return box === null ? [] : [box];
		});
		const widest = boxes.toSorted((a, b) => b.length - a.length)[0];
		for (const box of boxes) {
			const text = box === widest ? label.text : "";
			if (isOver) {
				const { lineTm, ctm } = box.source.record;
				const drawn = this.#draw(box, text, null, multiply(lineTm, ctm));
				this.#over.push(`/${ADDED_IN_COPY} BMC ${drawn} EMC`);
				continue;
			}
			const { labels } = this.#changesOf(box.source.drawn);
			const { operationIndex } = box.source.record;
			const inOperation = labels.get(operationIndex) ?? new Map();
			labels.set(operationIndex, inOperation);
			inOperation.set(
				this.#orderOf(box.source),
				this.#draw(box, text, label.tone, box.source.record.lineTm),
			);
		}
	}

	/**
	 * What to draw over the finished page: black under the labels (the letters
	 * in the picture reach further than the recognised ones), the labels, and
	 * black over everything. null = nothing.
	 */
	overlay(under: readonly Box[], over: readonly Box[]): Overlay | null {
		const operations = [
			...blackBoxes(under),
			...this.#over,
			...blackBoxes(over),
		];
		return operations.length === 0
			? null
			: { operations: operations.join("\n"), resources: this.#resources };
	}

	get #resources(): AddedResources {
		return new Map([
			["Font", new Map([[FONT_NAME, this.#style.font.ref]])],
			["ExtGState", new Map([[STATE_NAME, this.#style.opaque]])],
		]);
	}

	#changesOf(drawn: DrawnUnit): Changes {
		const changes = this.#changes.get(drawn) ?? {
			hidden: new Map(),
			labels: new Map(),
		};
		this.#changes.set(drawn, changes);
		return changes;
	}

	#orderOf({ drawn, record, index }: CharSource): number {
		if (!this.#orders.has(record)) {
			const counts = new Map<number, number>();
			for (const each of drawn.records) {
				const before = counts.get(each.operationIndex) ?? 0;
				this.#orders.set(each, before);
				counts.set(each.operationIndex, before + each.chars.length);
			}
		}
		return (this.#orders.get(record) ?? 0) + index;
	}

	/** The box of the characters in the coordinates of the first one's line. */
	#frameBox({ from, to }: Range): FrameBox | null {
		const source = this.#flow.sources[from];
		if (source === undefined) {
			return null;
		}
		const { lineTm, ctm } = source.record;
		const frame = multiply(lineTm, ctm);
		const back = invert(frame);
		if (back === null) {
			return null;
		}
		const points: Array<readonly [number, number]> = [];
		for (const { drawn, record, index } of this.#flow.sources.slice(from, to)) {
			const place = charPlaces(drawn.unit, record)[index];
			const { size, rise } = record.textState;
			const matrix = multiply(multiply(record.lineTm, record.ctm), back);
			for (const x of place === undefined ? [] : [place.from, place.to]) {
				points.push(
					apply(matrix, x, rise - BELOW * size),
					apply(matrix, x, rise + ABOVE * size),
				);
			}
		}
		const box = boxAround(points);
		return box[2] > box[0] && box[3] > box[1]
			? {
					source,
					box,
					length: (box[2] - box[0]) * Math.hypot(frame[0], frame[1]),
				}
			: null;
	}

	/**
	 * Operations drawing the box, with the label if there is one; no tone =
	 * black, `frame` = the coordinates of the line.
	 */
	#draw(
		{ source: { record }, box }: FrameBox,
		label: string,
		tone: Tone | null,
		frame: Matrix,
	): string {
		const [x0, y0, x1, y1] = box;
		const { field, letters } =
			tone === null ? { field: BLACK, letters: WHITE } : LABEL_COLORS[tone];
		const { size, rise } = record.textState;
		const { font } = this.#style;
		const lines = [
			`/${LABEL_TAG} BMC q /${STATE_NAME} gs ${colorText(field)} rg`,
			`${numbersText(...frame)} cm`,
			tone === null
				? `${numbersText(x0, y0, x1 - x0, y1 - y0)} re f`
				: roundedBox(box, field),
		];
		if (label !== "") {
			const height = y1 - y0;
			const free = x1 - x0 - 2 * PADDING * Math.min(height, x1 - x0);
			const width = font.widthOfTextAtSize(label, 1);
			const labelSize = Math.min(
				height / (LABEL_BELOW + LABEL_ABOVE),
				free / width,
			);
			// In the middle of the height, but not much higher than the row.
			const middle =
				(height + (LABEL_BELOW - LABEL_ABOVE) * labelSize) / 2 -
				BELOW * Math.abs(size);
			// The text may be written upside down in a turned coordinate system.
			const up = Math.sign(size);
			const x = (x0 + x1 - width * up * labelSize) / 2;
			const y = rise + up * Math.min(middle, MAX_SHIFT * Math.abs(size));
			lines.push(
				`BT /${FONT_NAME} ${numbersText(up * labelSize)} Tf 0 Tr 0 Tc 0 Tw 100 Tz 0 Ts ${colorText(letters)} rg`,
				`1 0 0 1 ${numbersText(x, y)} Tm ${font.encodeText(label)} Tj ET`,
			);
		}
		return [...lines, "Q EMC"].join("\n");
	}

	/**
	 * Changes of a content for the copy, together with cleaning it. `black` =
	 * what goes away besides the text.
	 */
	changeOf(
		drawn: DrawnUnit,
		layers: Layers,
		black: BlackedOut | undefined,
	): UnitChange {
		const { unit } = drawn;
		const changes = this.#changes.get(drawn);
		const first = firstRecords(drawn.records);
		const touched = new Set([
			...(changes?.hidden.keys() ?? []),
			...(changes?.labels.keys() ?? []),
		]);
		const left = black?.left ?? new Set();
		const edits = cleaningEdits(drawn, layers, new Set([...touched, ...left]));
		for (const index of left) {
			const { start = 0, end = 0 } = unit.operations[index] ?? {};
			edits.push({ start, end, text: "" });
		}
		for (const index of touched) {
			const operation = unit.operations[index];
			const record = first.get(index);
			if (operation === undefined || record === undefined) {
				continue;
			}
			const { render, font } = record.textState;
			const hidden = changes?.hidden.get(index);
			let labels = changes?.labels.get(index) ?? new Map<number, string>();
			const begin = unit.operations[record.beginIndex];
			if (render >= 4 && begin !== undefined && labels.size > 0) {
				// The letters of this text object cut out what is drawn after it, so
				// the box goes before it.
				edits.push({
					start: begin.start,
					end: begin.start,
					text: `${[...labels.values()].join("\n")}\n`,
				});
				labels = new Map();
			}
			edits.push({
				start: operation.start,
				end: operation.end,
				text: showWithout(
					operation,
					record,
					font === null ? null : (unit.fonts.get(font) ?? null),
					{ isHidden: (i) => hidden?.has(i) === true, labels },
				),
			});
		}
		const pictures = black?.pictures ?? new Map();
		return (changes?.labels.size ?? 0) === 0
			? { edits, pictures }
			: { edits, pictures, resources: this.#resources };
	}
}

const colorText = (color: Rgb): string =>
	numbersText(...color.map((part) => Math.round((1000 * part) / 255) / 1000));

/**
 * The outline of a smaller box, so wide that it reaches where the box should,
 * has round corners. Without curves: under a black place they could be a
 * signature, and the check of the copy would refuse it.
 */
function roundedBox([x0, y0, x1, y1]: Box, color: Rgb): string {
	const [width, height] = [x1 - x0, y1 - y0];
	const round = ROUND * Math.min(width, height);
	return [
		`${colorText(color)} RG ${numbersText(2 * round)} w 1 j [] 0 d`,
		`${numbersText(x0 + round, y0 + round, width - 2 * round, height - 2 * round)} re B`,
	].join("\n");
}

const blackBoxes = (boxes: readonly Box[]): string[] =>
	boxes.map(
		([x0, y0, x1, y1]) =>
			`q /${STATE_NAME} gs 0 g ${numbersText(x0, y0, x1 - x0, y1 - y0)} re f Q`,
	);

interface FrameBox {
	/** The first character. */
	readonly source: CharSource;
	/** In the coordinates of its line. */
	readonly box: Box;
	/** How long it is on the page. */
	readonly length: number;
}

/** The first record of each operation. */
function firstRecords(records: readonly ShowRecord[]): Map<number, ShowRecord> {
	const first = new Map<number, ShowRecord>();
	for (const record of records) {
		if (!first.has(record.operationIndex)) {
			first.set(record.operationIndex, record);
		}
	}
	return first;
}

/** Building a path, and what it ends with. */
const PATH = new Set(["m", "l", "c", "v", "y", "h", "re"]);
const PATH_END = new Set("f F f* B B* b b* S s n".split(" "));
const CLIP = new Set(["W", "W*"]);
const SHOWING = new Set(["Tj", "TJ", "'", '"']);
const PERCENT = 0x25;

const hasComment = (bytes: Uint8Array): boolean => bytes.includes(PERCENT);

const hasPercent = (operand: Operand): boolean =>
	operand.kind === "string"
		? operand.bytes.includes(PERCENT)
		: operand.kind === "array"
			? operand.items.some(hasPercent)
			: operand.kind === "dict"
				? [...operand.entries.values()].some(hasPercent)
				: false;

/**
 * Leaves in the content only what draws something: no marks with other texts of
 * the page (14.6), no comments of the program that wrote it, nothing in layers
 * that are switched off. Operations in `others` are changed elsewhere.
 */
function cleaningEdits(
	{ unit, hiddenRecords }: DrawnUnit,
	layers: Layers,
	others: ReadonlySet<number>,
): Edit[] {
	const { content, operations, resources, fonts } = unit;
	const properties = dictIn(resources, "Properties");
	const invisible = firstRecords(hiddenRecords);
	const edits: Edit[] = [];
	const open: Array<{ hidden: boolean; kept: boolean }> = [];
	/** What stays of the operation; null = all of it. */
	const rest = (operation: Operation, index: number): string | null => {
		const { operator, operands } = operation;
		switch (operator) {
			case "BMC":
			case "BDC": {
				const [tag, layer] = operands;
				const kept =
					tag?.kind === "name" &&
					(tag.value === ADDED_TEXT_TAG || tag.value === ADDED_IN_COPY);
				open.push({
					kept,
					hidden:
						tag?.kind === "name" &&
						tag.value === "OC" &&
						layer?.kind === "name" &&
						layers.isHidden(properties?.get(PDFName.of(layer.value))),
				});
				return kept ? `/${ADDED_IN_COPY} BMC` : "";
			}
			case "EMC":
				return open.pop()?.kept === true ? null : "";
			case "MP":
			case "DP":
				return "";
			case "BI":
			case "sh":
				return isHidden() ? "" : null;
			default:
				break;
		}
		if (!isKnownOperator(operator)) {
			return "";
		}
		if (!isHidden()) {
			return null;
		}
		if (PATH_END.has(operator)) {
			return clips(index) ? "n" : "";
		}
		if (PATH.has(operator)) {
			return clips(index) ? null : "";
		}
		if (!SHOWING.has(operator)) {
			return null;
		}
		const record = invisible.get(index);
		const name = record?.textState.font ?? null;
		return showWithout(
			operation,
			record,
			name === null ? null : (fonts.get(name) ?? null),
			{ isHidden: () => true, labels: new Map() },
		);
	};
	const isHidden = (): boolean => open.some(({ hidden }) => hidden);
	/** Is the path with this operation also used to cut off what is drawn later? */
	const clips = (index: number): boolean => {
		for (let i = index; i >= 0; i--) {
			const operator = operations[i]?.operator ?? "";
			if (CLIP.has(operator)) {
				return true;
			}
			if (i < index && !PATH.has(operator)) {
				break;
			}
		}
		for (let i = index; i < operations.length; i++) {
			const operator = operations[i]?.operator ?? "";
			if (CLIP.has(operator)) {
				return true;
			}
			if (PATH_END.has(operator)) {
				break;
			}
		}
		return false;
	};
	let end = 0;
	for (const [index, operation] of operations.entries()) {
		if (hasComment(content.subarray(end, operation.start))) {
			edits.push({ start: end, end: operation.start, text: "\n" });
		}
		end = operation.end;
		const { operator, operands, start } = operation;
		if (others.has(index) || operator === "Do") {
			continue;
		}
		const text = rest(operation, index);
		if (text !== null) {
			edits.push({ start, end, text });
		} else if (
			operator !== "BI" &&
			hasComment(content.subarray(start, end)) &&
			!operands.some(hasPercent)
		) {
			edits.push({ start, end, text: formatOperation(operator, operands) });
		}
	}
	if (end < content.length) {
		edits.push({ start: end, end: content.length, text: "\n" });
	}
	return edits;
}
