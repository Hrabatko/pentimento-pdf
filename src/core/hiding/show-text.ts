// Rewrites an operation that draws a text without some of its characters (spec
// 027). A shift of the same width stays instead of them, so the text around
// doesn't move. A label can be drawn right at the place of a character: readers
// then find it in the text where the hidden data were.
import {
	formatExact,
	type Operand,
	type Operation,
} from "../text/content-stream.ts";
import type { FontInfo } from "../text/fonts.ts";
import { draw, leadIn, setMatrix } from "../text/line-rewrite.ts";
import type { ShowRecord } from "../text/text-lines.ts";

/** The operands with the text and shifts. */
export function shownItems({
	operator,
	operands,
}: Operation): readonly Operand[] {
	if (operator === "TJ") {
		const [array] = operands;
		return array?.kind === "array" ? array.items : [];
	}
	return operator === '"' ? operands.slice(2) : operands;
}

export interface ShowChange {
	/** Is the character (by its order in the operation) left out? */
	isHidden(index: number): boolean;
	/** Operations to draw at the place of a character, by its order. */
	readonly labels: ReadonlyMap<number, string>;
}

/** The new operations; `first` = the first record the operation makes. */
export function showWithout(
	operation: Operation,
	first: ShowRecord | undefined,
	font: FontInfo | null,
	{ isHidden, labels }: ShowChange,
): string {
	const start = leadIn(operation);
	if (first === undefined) {
		return start.join("\n");
	}
	const { size, scale, charSpacing, wordSpacing } = first.textState;
	const unit = (size * scale) / 100;
	if (font === null || unit === 0) {
		// Nobody can tell the characters apart, or see them.
		return [...start, ...labels.values()].join("\n");
	}
	const lines = [...start];
	let items: Operand[] = [];
	/** The shift from the start of the line, in thousandths of the font size. */
	let place = 0;
	const move = (value: number): void => {
		const last = items.at(-1);
		if (last?.kind === "number") {
			items[items.length - 1] = { kind: "number", value: last.value + value };
		} else if (value !== 0) {
			items.push({ kind: "number", value });
		}
	};
	const flush = (): void => {
		if (items.length > 0) {
			lines.push(draw(items));
		}
		items = [];
	};
	const list = shownItems(operation);
	const firstText = list.findIndex(
		(item) => item.kind === "string" && item.bytes.length >= font.codeLength,
	);
	for (const item of list.slice(0, firstText)) {
		place -= item.kind === "number" ? item.value : 0;
	}
	// Now `place` is how far the first character is from the start of the
	// operation; the operation itself may start further in the line.
	place = (1000 * first.offset) / unit - place;
	let index = 0;
	for (const item of list) {
		if (item.kind === "number") {
			move(item.value);
			place -= item.value;
		}
		if (item.kind !== "string") {
			continue;
		}
		let kept: number[] = [];
		const keep = (): void => {
			if (kept.length > 0) {
				items.push({ kind: "string", bytes: Uint8Array.from(kept) });
			}
			kept = [];
		};
		for (
			let i = 0;
			i + font.codeLength <= item.bytes.length;
			i += font.codeLength
		) {
			const label = labels.get(index);
			if (label !== undefined) {
				keep();
				flush();
				lines.push("ET", label, "BT", setMatrix(first.lineTm));
				move(-place);
			}
			const bytes = [...item.bytes.subarray(i, i + font.codeLength)];
			const code = bytes.reduce((sum, byte) => 256 * sum + byte, 0);
			const space = font.codeLength === 1 && code === 32 ? wordSpacing : 0;
			const width = font.width(code) + (1000 * (charSpacing + space)) / size;
			if (isHidden(index)) {
				keep();
				move(-width);
			} else {
				kept.push(...bytes);
			}
			place += width;
			index++;
		}
		keep();
	}
	flush();
	return lines.join("\n");
}

/** Numbers of an operation: a matrix, a rectangle… */
export const numbersText = (...values: readonly number[]): string =>
	values.map(formatExact).join(" ");
