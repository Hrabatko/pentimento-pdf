// What is really drawn on a page, read by pdf.js: every character with its
// place, colour and clip. An independent check of the text rewriting (006):
// it shares no code with the app, so a mistake in reading a line doesn't hide
// a mistake in writing it.
import { join } from "node:path";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { root } from "./helpers.ts";

export interface DrawnChar {
	readonly char: string;
	readonly x: number;
	readonly y: number;
	/** Where the next character continues. */
	readonly end: number;
	readonly size: number;
	readonly color: string;
	readonly render: number;
	/** The area outside which a reader draws nothing (rectangles only). */
	readonly clip: readonly [number, number, number, number] | null;
}

type Matrix = readonly number[];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function times(m: Matrix, n: Matrix): Matrix {
	const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = m;
	const [g = 0, h = 0, i = 0, j = 0, k = 0, l = 0] = n;
	return [
		a * g + b * i,
		a * h + b * j,
		c * g + d * i,
		c * h + d * j,
		e * g + f * i + k,
		e * h + f * j + l,
	];
}

interface State {
	ctm: Matrix;
	color: string;
	clip: DrawnChar["clip"];
	size: number;
	charSpacing: number;
	wordSpacing: number;
	scale: number;
	leading: number;
	rise: number;
	render: number;
}

const START: State = {
	ctm: IDENTITY,
	color: "#000000",
	clip: null,
	size: 0,
	charSpacing: 0,
	wordSpacing: 0,
	scale: 1,
	leading: 0,
	rise: 0,
	render: 0,
};

interface Glyph {
	readonly unicode: string;
	readonly width: number;
	readonly isSpace: boolean;
}

const isGlyph = (item: unknown): item is Glyph =>
	typeof item === "object" && item !== null && "unicode" in item;

/** Numbers of an operation; pdf.js sometimes wraps them in one more array. */
function numbersOf(args: unknown): number[] {
	const flat: number[] = [];
	const add = (item: unknown): void => {
		if (typeof item === "number") {
			flat.push(item);
		} else if (typeof item === "object" && item !== null) {
			Object.values(item).forEach(add);
		}
	};
	add(args);
	return flat;
}

function clipped(state: State, box: readonly number[]): DrawnChar["clip"] {
	const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = box;
	const corners = [
		times([1, 0, 0, 1, x0, y0], state.ctm),
		times([1, 0, 0, 1, x1, y1], state.ctm),
	];
	const xs = corners.map((m) => m[4] ?? 0);
	const ys = corners.map((m) => m[5] ?? 0);
	const old = state.clip ?? [-1e9, -1e9, 1e9, 1e9];
	return [
		Math.max(old[0], Math.min(...xs)),
		Math.max(old[1], Math.min(...ys)),
		Math.min(old[2], Math.max(...xs)),
		Math.min(old[3], Math.max(...ys)),
	];
}

/** Follows the drawing operations of pdf.js (its own reading of the page). */
function follow(fns: readonly number[], args: readonly unknown[]): DrawnChar[] {
	const chars: DrawnChar[] = [];
	const stack: State[] = [];
	let state = START;
	let line = IDENTITY;
	let text = IDENTITY;
	let clipNext = false;
	const set = (change: Partial<State>): void => {
		state = { ...state, ...change };
	};
	const move = (x: number, y: number): void => {
		line = times([1, 0, 0, 1, x, y], line);
		text = line;
	};
	const show = (items: unknown): void => {
		for (const item of Array.isArray(items) ? items : []) {
			if (typeof item === "number") {
				const dx = (-item / 1000) * state.size * state.scale;
				text = times([1, 0, 0, 1, dx, 0], text);
			} else if (isGlyph(item)) {
				const space =
					state.charSpacing + (item.isSpace ? state.wordSpacing : 0);
				const dx = ((item.width / 1000) * state.size + space) * state.scale;
				const at = times([1, 0, 0, 1, 0, state.rise], times(text, state.ctm));
				text = times([1, 0, 0, 1, dx, 0], text);
				chars.push({
					char: item.unicode,
					x: at[4] ?? 0,
					y: at[5] ?? 0,
					end: times(text, state.ctm)[4] ?? 0,
					size: state.size * Math.abs(at[3] ?? 1),
					color: state.color,
					render: state.render,
					clip: state.clip,
				});
			}
		}
	};
	fns.forEach((fn, i) => {
		const given = args[i];
		const list: readonly unknown[] = Array.isArray(given) ? given : [];
		const n = numbersOf(given);
		const [a = 0, b = 0] = n;
		switch (fn) {
			case OPS.save:
				stack.push(state);
				break;
			case OPS.restore:
				state = stack.pop() ?? state;
				break;
			case OPS.transform:
				set({ ctm: times(n, state.ctm) });
				break;
			case OPS.paintFormXObjectBegin:
				stack.push(state);
				set({ ctm: times(numbersOf(list[0]), state.ctm) });
				set({ clip: clipped(state, numbersOf(list[1])) });
				break;
			case OPS.paintFormXObjectEnd:
				state = stack.pop() ?? state;
				break;
			case OPS.clip:
			case OPS.eoClip:
				clipNext = true;
				break;
			case OPS.constructPath:
				if (clipNext) {
					set({ clip: clipped(state, numbersOf(list[2])) });
					clipNext = false;
				}
				break;
			case OPS.setFillRGBColor:
				set({ color: String(list[0]) });
				break;
			case OPS.beginText:
				line = IDENTITY;
				text = IDENTITY;
				break;
			case OPS.setFont:
				set({ size: Number(list[1]) });
				break;
			case OPS.setCharSpacing:
				set({ charSpacing: a });
				break;
			case OPS.setWordSpacing:
				set({ wordSpacing: a });
				break;
			case OPS.setHScale:
				set({ scale: a / 100 });
				break;
			case OPS.setLeading:
				set({ leading: a });
				break;
			case OPS.setTextRise:
				set({ rise: a });
				break;
			case OPS.setTextRenderingMode:
				set({ render: a });
				break;
			case OPS.moveText:
				move(a, b);
				break;
			case OPS.setLeadingMoveText:
				set({ leading: -b });
				move(a, b);
				break;
			case OPS.setTextMatrix:
				line = n;
				text = n;
				break;
			case OPS.nextLine:
				move(0, -state.leading);
				break;
			case OPS.showText:
				show(list[0]);
				break;
			default:
				break;
		}
	});
	return chars;
}

/** Characters drawn on the page, in drawing order. */
export async function drawnChars(
	bytes: Uint8Array,
	pageNumber = 1,
): Promise<DrawnChar[]> {
	const task = getDocument({
		data: new Uint8Array(bytes),
		standardFontDataUrl: `${join(root, "node_modules", "pdfjs-dist", "standard_fonts")}/`,
	});
	try {
		const page = await (await task.promise).getPage(pageNumber);
		const list = await page.getOperatorList();
		return follow(list.fnArray, list.argsArray);
	} finally {
		await task.destroy();
	}
}

/** The place of a text among the drawn characters: its first and last one. */
export function placeOf(
	chars: readonly DrawnChar[],
	text: string,
): { start: DrawnChar; end: DrawnChar } | null {
	const at = chars
		.map(({ char }) => char)
		.join("")
		.indexOf(text);
	const start = chars[at];
	const end = chars[at + text.length - 1];
	return at === -1 || start === undefined || end === undefined
		? null
		: { start, end };
}
