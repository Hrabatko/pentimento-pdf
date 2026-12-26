// The text and the black places of a page (spec 027): which characters lie under
// a place the user blackened, and where the picture has to be black when the
// letters of a hidden text are in it.
import type { Box } from "../text/geometry.ts";
import type { PageFlow, Segment } from "./page-flow.ts";
import { boxOfRange, type Range } from "./places.ts";

/** A character goes away when so much of it is under the black. */
const ENOUGH = 1 / 3;
/**
 * Recognised text never lies exactly over the letters in the picture (font
 * sizes): around, at the ends of a word (the recognised place may miss the
 * tail of a "J"), and at the side where the word goes on – there the program
 * only guesses where one letter ends.
 */
const AROUND = 0.12;
const AT_END = 0.3;
const IN_WORD = 0.5;

/** The characters under the boxes, in one range for every run of them. */
export function rangesUnder(flow: PageFlow, boxes: readonly Box[]): Range[] {
	const ranges: Range[] = [];
	for (const { from, to } of boxes.length === 0 ? [] : flow.segments) {
		let start: number | null = null;
		for (let i = from; i <= to; i++) {
			if (i < to && isUnder(flow, i, boxes)) {
				start ??= i;
			} else if (start !== null) {
				ranges.push({ from: start, to: i });
				start = null;
			}
		}
	}
	return ranges;
}

function isUnder(flow: PageFlow, i: number, boxes: readonly Box[]): boolean {
	const [x0, y0, x1, y1] = boxOfRange(flow, { from: i, to: i + 1 });
	return boxes.some((box) => {
		// Also a character of no width.
		const part = (a0: number, a1: number, b0: number, b1: number): number =>
			a1 > a0
				? (Math.min(a1, b1) - Math.max(a0, b0)) / (a1 - a0)
				: Number(a0 >= b0 && a0 <= b1);
		const across = part(x0, x1, box[0], box[2]);
		const up = part(y0, y1, box[1], box[3]);
		return across > 0 && up > 0 && across * up >= ENOUGH;
	});
}

/** Where the letters of the text are in the picture under it. */
export const letterBoxes = (flow: PageFlow, ranges: readonly Range[]): Box[] =>
	ranges.map((range) => {
		const segment = flow.segments.find(
			({ from, to }) => range.from >= from && range.from < to,
		);
		const box = boxOfRange(flow, range);
		return segment === undefined ? box : widened(flow, range, segment, box);
	});

function widened(
	flow: PageFlow,
	{ from, to }: Range,
	{ size, angle, ...segment }: Segment,
	[x0, y0, x1, y1]: Box,
): Box {
	const isIn = (i: number): boolean => (flow.chars[i] ?? "").trim() !== "";
	const before =
		from > segment.from && flow.spaces[from] !== 1 && isIn(from - 1)
			? IN_WORD
			: AT_END;
	const after =
		to < segment.to && flow.spaces[to] !== 1 && isIn(to) ? IN_WORD : AT_END;
	const radians = (angle * Math.PI) / 180;
	const [cos, sin] = [Math.cos(radians), Math.sin(radians)];
	const around = AROUND * size;
	/** How much more on the side the direction leads to. */
	const more = (along: number): number =>
		Math.max(around, along * after * size, -along * before * size);
	return [x0 - more(-cos), y0 - more(-sin), x1 + more(cos), y1 + more(sin)];
}
