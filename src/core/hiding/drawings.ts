// What a page draws besides text under the places to be blackened (spec 027):
// pictures, and signatures or logos drawn as lines. What lies whole under the
// black goes away. What only reaches there goes away only when it can hold
// nothing (a line, a frame); otherwise the page can't be cleaned part by part
// and has to become a picture.
import {
	PDFDict,
	PDFName,
	PDFNumber,
	type PDFObject,
	PDFStream,
} from "@cantoo/pdf-lib";
import { boxIn, numbersIn } from "../forms/field-dicts.ts";
import type { Layers } from "../page-layers.ts";
import type { Operation } from "../text/content-stream.ts";
import {
	type ContentUnit,
	type DrawnImage,
	type DrawnUnit,
	imageArea,
	isImage,
	type PageUnits,
} from "../text/content-units.ts";
import { dictIn } from "../text/fonts.ts";
import {
	apply,
	type Box,
	boxAround,
	boxOf,
	IDENTITY,
	type Matrix,
	multiply,
	toMatrix,
} from "../text/geometry.ts";
import type { ShowRecord } from "../text/text-lines.ts";

/** What sticks out of the black by less than this goes away whole (points). */
const STICKS_OUT = 2;
/** Boxes that share less than this only touch each other (points). */
const TOUCH = 0.05;
/** So few straight lines are a frame or an underline, never a signature. */
const FEW_LINES = 4;
/** A curve is looked at as this many straight lines. */
const CURVE_STEPS = 16;

type Point = readonly [number, number];

export const shareArea = (a: Box, b: Box): boolean =>
	Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > TOUCH &&
	Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > TOUCH;

export const isWithin = (inner: Box, outer: Box, sticksOut = 0): boolean =>
	inner[0] >= outer[0] - sticksOut &&
	inner[1] >= outer[1] - sticksOut &&
	inner[2] <= outer[2] + sticksOut &&
	inner[3] <= outer[3] + sticksOut;

/** Does the straight line go through the box (or lie in it)? */
function crosses([ax, ay]: Point, [bx, by]: Point, box: Box): boolean {
	const [x0, y0, x1, y1] = box;
	let from = 0;
	let to = 1;
	for (const [start, length, low, high] of [
		[ax, bx - ax, x0, x1],
		[ay, by - ay, y0, y1],
	] as const) {
		if (length === 0) {
			if (start < low || start > high) {
				return false;
			}
			continue;
		}
		const [a, b] = [(low - start) / length, (high - start) / length];
		from = Math.max(from, Math.min(a, b));
		to = Math.min(to, Math.max(a, b));
	}
	return from <= to;
}

/** A piece of a path drawn without lifting the pen. */
interface Subpath {
	/** Its first and last operation. */
	readonly from: number;
	to: number;
	/** Points of its lines; the curves are already divided into them. */
	readonly points: Point[];
	lines: number;
	hasCurves: boolean;
}

function curvePoints(a: Point, b: Point, c: Point, d: Point): Point[] {
	const points: Point[] = [];
	for (let step = 1; step <= CURVE_STEPS; step++) {
		const t = step / CURVE_STEPS;
		const s = 1 - t;
		const at = (i: 0 | 1): number =>
			s * s * s * a[i] +
			3 * s * s * t * b[i] +
			3 * s * t * t * c[i] +
			t * t * t * d[i];
		points.push([at(0), at(1)]);
	}
	return points;
}

const touches = ({ points }: Subpath, box: Box): boolean =>
	points.some((point, i) => crosses(points[i - 1] ?? point, point, box));

/** Can't hold any data: a line, a frame of a table. */
const isPlain = ({ hasCurves, lines }: Subpath): boolean =>
	!hasCurves && lines <= FEW_LINES;

const PAINTS = new Set("f F f* B B* b b* S s n".split(" "));
const STROKES = new Set("S s B B* b b*".split(" "));
const FILLS = new Set("f F f* B B* b b*".split(" "));
const SHOWS = new Set(["Tj", "TJ", "'", '"']);

/** A picture that reaches under the black. */
export interface CoveredPicture {
	readonly drawn: DrawnUnit;
	/** The operation that draws it. */
	readonly index: number;
	readonly picture: DrawnImage;
	/** Nothing of it is seen outside the black. */
	readonly isWhole: boolean;
}

export interface CoveredDrawings {
	/** Operations to be left out. */
	readonly left: ReadonlyMap<DrawnUnit, ReadonlySet<number>>;
	readonly pictures: readonly CoveredPicture[];
}

interface State {
	readonly ctm: Matrix;
	/** Painted by a pattern: another drawing may be in it. */
	readonly fillsByDrawing: boolean;
	readonly strokesByDrawing: boolean;
}

/** Something under the black can't be taken out by itself. */
class NotSeparable extends Error {
	override name = "NotSeparable";
}

/**
 * What to take out so that nothing stays under the boxes; null = it can't be
 * done part by part. Text isn't looked at here.
 */
export function drawingsUnder(
	{ units }: PageUnits,
	boxes: readonly Box[],
	layers: Layers,
): CoveredDrawings | null {
	const search = new Search(units, boxes, layers);
	try {
		return search.run();
	} catch (error) {
		if (error instanceof NotSeparable) {
			return null;
		}
		throw error;
	}
}

class Search {
	readonly #units: ReadonlyMap<ContentUnit, DrawnUnit>;
	readonly #top: DrawnUnit | undefined;
	readonly #boxes: readonly Box[];
	readonly #layers: Layers;
	readonly #left = new Map<DrawnUnit, Set<number>>();
	readonly #pictures: CoveredPicture[] = [];

	constructor(
		units: readonly DrawnUnit[],
		boxes: readonly Box[],
		layers: Layers,
	) {
		this.#units = new Map(units.map((drawn) => [drawn.unit, drawn]));
		this.#top = units[0];
		this.#boxes = boxes;
		this.#layers = layers;
	}

	run(): CoveredDrawings {
		if (this.#top !== undefined && this.#boxes.length > 0) {
			this.#read(this.#top, {
				ctm: IDENTITY,
				fillsByDrawing: false,
				strokesByDrawing: false,
			});
		}
		return { left: this.#left, pictures: this.#pictures };
	}

	#read(drawn: DrawnUnit, inherited: State): void {
		const { unit, ctm, records } = drawn;
		const { operations, resources } = unit;
		const properties = dictIn(resources, "Properties");
		const shown = Map.groupBy(records, ({ operationIndex }) => operationIndex);
		let state: State = { ...inherited, ctm };
		const stack: State[] = [];
		/** Marked parts that are open: is it a layer switched off? */
		const marks: boolean[] = [];
		const path = new PathReader();
		for (const [index, operation] of operations.entries()) {
			const { operator, operands } = operation;
			const [first] = operands;
			const last = operands.at(-1);
			const named = first?.kind === "name" ? first.value : "";
			const n = numbersOf(operation);
			switch (operator) {
				case "q":
					stack.push(state);
					break;
				case "Q":
					state = stack.pop() ?? state;
					break;
				case "cm":
					if (n.length === 6 && n.every(Number.isFinite)) {
						state = { ...state, ctm: multiply(toMatrix(n), state.ctm) };
					}
					break;
				case "g":
				case "rg":
				case "k":
				case "cs":
					state = { ...state, fillsByDrawing: false };
					break;
				case "G":
				case "RG":
				case "K":
				case "CS":
					state = { ...state, strokesByDrawing: false };
					break;
				case "scn":
				case "SCN": {
					const is =
						last?.kind === "name" && this.#hasDrawing(resources, last.value);
					state =
						operator === "scn"
							? { ...state, fillsByDrawing: is }
							: { ...state, strokesByDrawing: is };
					break;
				}
				case "gs":
					this.#checkMask(resources, named, state.ctm);
					break;
				case "BMC":
				case "BDC": {
					const [, layer] = operands;
					marks.push(
						named === "OC" &&
							layer?.kind === "name" &&
							this.#layers.isHidden(properties?.get(PDFName.of(layer.value))),
					);
					break;
				}
				case "EMC":
					marks.pop();
					break;
				case "Do":
					this.#draw(drawn, index, state);
					break;
				case "BI":
					if (!marks.includes(true)) {
						this.#inlinePicture(drawn, index, state.ctm);
					}
					break;
				case "sh":
					if (!marks.includes(true) && this.#hasMesh(resources, named)) {
						throw new NotSeparable();
					}
					break;
				default:
					if (SHOWS.has(operator)) {
						if (state.fillsByDrawing || state.strokesByDrawing) {
							this.#checkText(shown.get(index) ?? []);
						}
					} else if (!PAINTS.has(operator)) {
						path.read(operator, n, state.ctm, index);
					} else {
						const { subpaths, clips } = path.finish();
						if (!marks.includes(true)) {
							this.#paint(drawn, index, subpaths, clips, state);
						}
					}
					break;
			}
		}
	}

	#leaveOut(drawn: DrawnUnit, from: number, to: number): void {
		const left = this.#left.get(drawn) ?? new Set();
		this.#left.set(drawn, left);
		for (let index = from; index <= to; index++) {
			left.add(index);
		}
	}

	#paint(
		drawn: DrawnUnit,
		index: number,
		subpaths: readonly Subpath[],
		clips: boolean,
		state: State,
	): void {
		const operator = drawn.unit.operations[index]?.operator ?? "";
		const byDrawing =
			(FILLS.has(operator) && state.fillsByDrawing) ||
			(STROKES.has(operator) && state.strokesByDrawing);
		let kept = 0;
		for (const subpath of subpaths) {
			const area = boxAround(subpath.points);
			const near = this.#boxes.filter((box) => shareAreaOrLine(area, box));
			if (byDrawing && near.length > 0) {
				throw new NotSeparable();
			}
			const under = near.filter((box) => touches(subpath, box));
			if (under.length === 0) {
				kept++;
			} else if (clips) {
				// It also cuts off what is drawn later, so it can't go away.
				if (!isPlain(subpath)) {
					throw new NotSeparable();
				}
				kept++;
			} else if (
				operator === "n" ||
				under.some((box) => isWithin(area, box, STICKS_OUT))
			) {
				this.#leaveOut(drawn, subpath.from, subpath.to);
			} else if (isPlain(subpath)) {
				kept++;
			} else {
				throw new NotSeparable();
			}
		}
		if (kept === 0 && subpaths.length > 0) {
			this.#leaveOut(drawn, index, index);
		}
	}

	#draw(drawn: DrawnUnit, index: number, state: State): void {
		const target = drawn.drawn.get(index);
		if (target === undefined) {
			return;
		}
		if (!isImage(target)) {
			const inner = this.#units.get(target);
			if (inner !== undefined) {
				this.#read(inner, state);
			}
			return;
		}
		const area = imageArea(target);
		if (this.#boxes.some((box) => shareArea(area, box))) {
			this.#pictures.push({
				drawn,
				index,
				picture: target,
				isWhole: this.#boxes.some((box) => isWithin(area, box, STICKS_OUT)),
			});
		}
	}

	#inlinePicture(drawn: DrawnUnit, index: number, ctm: Matrix): void {
		const area = boxOf(ctm, [0, 0, 1, 1]);
		if (this.#boxes.some((box) => isWithin(area, box, STICKS_OUT))) {
			this.#leaveOut(drawn, index, index);
		} else if (this.#boxes.some((box) => shareArea(area, box))) {
			throw new NotSeparable();
		}
	}

	/** Text painted by a pattern: taking the letters out would leave the pattern. */
	#checkText(records: readonly ShowRecord[]): void {
		for (const { startTm, endTm, ctm } of records) {
			const start = apply(multiply(startTm, ctm), 0, 0);
			const end = apply(multiply(endTm, ctm), 0, 0);
			if (this.#boxes.some((box) => crosses(start, end, box))) {
				throw new NotSeparable();
			}
		}
	}

	/** A soft mask (11.6.5.2) is a drawing of its own. */
	#checkMask(resources: PDFDict | undefined, state: string, ctm: Matrix): void {
		const mask = dictIn(dictIn(dictIn(resources, "ExtGState"), state), "SMask");
		if (mask === undefined) {
			return;
		}
		const group = mask.lookup(name("G"));
		const dict = group instanceof PDFStream ? group.dict : undefined;
		const box = boxIn(dict?.lookup(name("BBox")));
		const matrix = numbersIn(dict?.lookup(name("Matrix"))) ?? IDENTITY;
		const area =
			box === null ? null : boxOf(multiply(toMatrix(matrix), ctm), box);
		if (area === null || this.#boxes.some((other) => shareArea(area, other))) {
			throw new NotSeparable();
		}
	}

	#hasDrawing(resources: PDFDict | undefined, pattern: string): boolean {
		const found = dictIn(resources, "Pattern")?.lookup(name(pattern));
		// Otherwise tiles drawn by a content of their own (8.7.3).
		return !(found instanceof PDFDict) || isMesh(found.lookup(name("Shading")));
	}

	#hasMesh(resources: PDFDict | undefined, shading: string): boolean {
		return isMesh(dictIn(resources, "Shading")?.lookup(name(shading)));
	}
}

/** Also a line, which has no height or no width. */
const shareAreaOrLine = (a: Box, b: Box): boolean =>
	Math.min(a[2], b[2]) >= Math.max(a[0], b[0]) &&
	Math.min(a[3], b[3]) >= Math.max(a[1], b[1]);

const name = (text: string): PDFName => PDFName.of(text);

const numbersOf = ({ operands }: Operation): number[] =>
	operands.map((operand) =>
		operand.kind === "number" ? operand.value : Number.NaN,
	);

/** Shadings 4–7 are made of any number of coloured pieces, like a picture. */
function isMesh(shading: PDFObject | undefined): boolean {
	const dict = shading instanceof PDFStream ? shading.dict : shading;
	const type =
		dict instanceof PDFDict ? dict.lookup(name("ShadingType")) : undefined;
	return !(type instanceof PDFNumber) || type.asNumber() > 3;
}

/** Puts the operations of a path together. */
class PathReader {
	#subpaths: Subpath[] = [];
	#current: Point = [0, 0];
	#start: Point = [0, 0];
	#clips = false;

	read(
		operator: string,
		n: readonly number[],
		ctm: Matrix,
		index: number,
	): void {
		const point = (at: number): Point =>
			apply(ctm, n[at] ?? Number.NaN, n[at + 1] ?? Number.NaN);
		switch (operator) {
			case "m":
				this.#current = point(0);
				this.#start = this.#current;
				this.#subpaths.push({
					from: index,
					to: index,
					points: [this.#current],
					lines: 0,
					hasCurves: false,
				});
				break;
			case "l":
				this.#add([point(0)], index);
				break;
			case "c":
				this.#curve(point(0), point(2), point(4), index);
				break;
			case "v":
				this.#curve(this.#current, point(0), point(2), index);
				break;
			case "y":
				this.#curve(point(0), point(2), point(2), index);
				break;
			case "h":
				this.#add([this.#start], index);
				break;
			case "re": {
				const [x = 0, y = 0, width = 0, height = 0] = n;
				const corners = (
					[
						[x, y],
						[x + width, y],
						[x + width, y + height],
						[x, y + height],
						[x, y],
					] as const
				).map(([px, py]) => apply(ctm, px, py));
				this.#start = corners[0] ?? this.#start;
				this.#current = this.#start;
				this.#subpaths.push({
					from: index,
					to: index,
					points: corners,
					lines: 4,
					hasCurves: false,
				});
				break;
			}
			case "W":
			case "W*":
				this.#clips = true;
				break;
			default:
				break;
		}
	}

	/** The finished path; the next one starts from nothing. */
	finish(): { subpaths: readonly Subpath[]; clips: boolean } {
		const finished = { subpaths: this.#subpaths, clips: this.#clips };
		this.#subpaths = [];
		this.#clips = false;
		return finished;
	}

	#curve(b: Point, c: Point, d: Point, index: number): void {
		this.#add(curvePoints(this.#current, b, c, d), index);
		const subpath = this.#subpaths.at(-1);
		if (subpath !== undefined) {
			subpath.hasCurves = true;
		}
	}

	#add(points: readonly Point[], index: number): void {
		const subpath = this.#subpaths.at(-1);
		const last = points.at(-1);
		if (subpath === undefined || last === undefined) {
			// A line from nowhere: readers draw nothing.
			return;
		}
		subpath.points.push(...points);
		subpath.lines++;
		subpath.to = index;
		this.#current = last;
	}
}
