// Edits of page content that replace the text of a line (006). Everything
// else drawn there must stay as it is: in PDF a text often continues where the
// previous one ended, with the colour and spacing set before it. So the new
// text is drawn at the place of the old one — nothing around it changes the
// colour, clip or order of drawing — and then the position and spacing go back
// to what they were after the old text (independent review 2026-12-23).
import {
	formatExact,
	formatOperation,
	type Operand,
	type Operation,
} from "./content-stream.ts";
import type { Edit } from "./content-writer.ts";
import type { FontInfo } from "./fonts.ts";
import type { Matrix } from "./geometry.ts";
import {
	firstWithLetters,
	type ShowRecord,
	type TextLine,
	type TextState,
} from "./text-lines.ts";

/** The new text: characters in the codes of one font, spaces as shifts. */
export interface NewText {
	/** Name of the font in the page resources. */
	readonly font: string;
	readonly items: readonly Operand[];
}

/**
 * How the new text of a line is drawn: like its first piece with letters.
 * Spaced-out letters are often written as shifts between them; the new text
 * gets them as spacing. `records` = the line, or its copy drawn over it.
 */
export function drawingState(
	records: readonly [ShowRecord, ...ShowRecord[]],
	line: TextLine,
): TextState {
	const ts = (firstWithLetters(records) ?? records[0]).textState;
	return {
		...ts,
		charSpacing: ts.charSpacing + line.letterSpacing * ts.size,
	};
}

/**
 * Text in the font's codes; null = the font lacks a character. `own` = codes
 * that take precedence (those of the edited line).
 */
export function encodeWithFont(
	font: FontInfo,
	text: string,
	own?: ReadonlyMap<string, number>,
): Uint8Array | null {
	const codes: number[] = [];
	for (const char of text) {
		const code = own?.get(char) ?? font.encode(char);
		if (code === undefined) {
			return null;
		}
		codes.push(code);
	}
	const out = new Uint8Array(codes.length * font.codeLength);
	codes.forEach((code, i) => {
		if (font.codeLength === 2) {
			out[2 * i] = code >> 8;
			out[2 * i + 1] = code & 0xff;
		} else {
			out[i] = code;
		}
	});
	return out;
}

/**
 * New text of a line in the font's codes. A font without a space (LaTeX writes
 * none, subsets often leave it out) isn't a reason for a fallback font: the
 * spaces are written as shifts, as wide as elsewhere in the line.
 */
export function encodeLine(
	font: FontInfo,
	text: string,
	line: TextLine,
): Operand[] | null {
	const own = new Map<string, number>();
	for (const { char, code } of line.records.flatMap(({ chars }) => chars)) {
		if (char !== undefined && !own.has(char)) {
			own.set(char, code);
		}
	}
	const whole = encodeWithFont(font, text, own);
	if (whole !== null) {
		return [{ kind: "string", bytes: whole }];
	}
	const items: Operand[] = [];
	for (const [i, word] of text.split(" ").entries()) {
		const bytes = encodeWithFont(font, word, own);
		if (bytes === null) {
			return null;
		}
		if (i > 0) {
			items.push({ kind: "number", value: -1000 * line.spaceWidth });
		}
		if (bytes.length > 0) {
			items.push({ kind: "string", bytes });
		}
	}
	return items;
}

/** Width of the encoded text (in text units). */
export function advanceOf(
	font: FontInfo,
	items: readonly Operand[],
	ts: TextState,
): number {
	let advance = 0;
	const step = font.codeLength;
	for (const item of items) {
		if (item.kind === "number") {
			advance -= (item.value / 1000) * ts.size;
		}
		if (item.kind !== "string") {
			continue;
		}
		for (let i = 0; i + step <= item.bytes.length; i += step) {
			const code =
				step === 2
					? ((item.bytes[i] ?? 0) << 8) | (item.bytes[i + 1] ?? 0)
					: (item.bytes[i] ?? 0);
			const space = step === 1 && code === 32 ? ts.wordSpacing : 0;
			advance += (font.width(code) / 1000) * ts.size + ts.charSpacing + space;
		}
	}
	return advance * (ts.scale / 100);
}

export const setMatrix = (matrix: Matrix): string =>
	`${matrix.map(formatExact).join(" ")} Tm`;

const setFont = (name: string, size: number): string =>
	formatOperation("Tf", [
		{ kind: "name", value: name },
		{ kind: "number", value: size },
	]);

export function draw(items: readonly Operand[]): string {
	const [only] = items;
	return items.length === 1 && only?.kind === "string"
		? formatOperation("Tj", items)
		: formatOperation("TJ", [{ kind: "array", items: [...items] }]);
}

/** Operations changing the spacing and way of drawing from one state to another. */
function stateChange(from: TextState, to: TextState): string[] {
	const change = (operator: string, old: number, value: number): string[] =>
		old === value ? [] : [`${formatExact(value)} ${operator}`];
	return [
		...change("Tc", from.charSpacing, to.charSpacing),
		...change("Tw", from.wordSpacing, to.wordSpacing),
		...change("Tz", from.scale, to.scale),
		...change("Ts", from.rise, to.rise),
		...change("Tr", from.render, to.render),
	];
}

/** What ' and " do before drawing: spacing and the move to the next line. */
export function leadIn({ operator, operands }: Operation): string[] {
	if (operator === "'") {
		return ["T*"];
	}
	if (operator !== '"') {
		return [];
	}
	const [wordSpacing, charSpacing] = operands.map((operand) =>
		operand.kind === "number" ? formatExact(operand.value) : "0",
	);
	return [`${wordSpacing ?? "0"} Tw ${charSpacing ?? "0"} Tc T*`];
}

/** What of the text position the operations after this one still need. */
type Needed = "nothing" | "line" | "text";

function neededAfter(
	operations: readonly Operation[],
	index: number,
	rewritten: ReadonlySet<number>,
): Needed {
	for (let i = index + 1; i < operations.length; i++) {
		switch (operations[i]?.operator) {
			case "Tj":
			case "TJ":
				// A removed text needs nothing, a new one sets its own place — but
				// the line may go on from there.
				if (!rewritten.has(i)) {
					return "text";
				}
				break;
			case "Td":
			case "TD":
			case "T*":
			case "'":
			case '"':
				return "line";
			case "Tm":
			case "BT":
			case "ET":
				return "nothing";
			default:
				break;
		}
	}
	return "nothing";
}

/** Sets the text position back to the place where the old text ended. */
function restorePosition(record: ShowRecord, needed: Needed): string[] {
	if (needed === "nothing") {
		return [];
	}
	const line = setMatrix(record.lineTm);
	const { size, scale } = record.textState;
	const unit = (size * scale) / 100;
	if (needed === "line" || record.advance === 0 || unit === 0) {
		return [line];
	}
	const shift = `[${formatExact((-1000 * record.advance) / unit)}] TJ`;
	return [line, shift];
}

/**
 * Edits replacing the line's text (and its copies drawn over it) with the new
 * one; null = the text is only removed.
 */
export function rewriteLine(
	operations: readonly Operation[],
	line: TextLine,
	newText: NewText | null,
): Edit[] {
	const layers = [line.records, ...line.copies];
	const rewritten = new Set(layers.flat().map((r) => r.operationIndex));

	const write = (
		records: readonly [ShowRecord, ...ShowRecord[]],
		last: ShowRecord,
	): string[] => {
		if (newText === null) {
			return [];
		}
		const [first] = records;
		const state = drawingState(records, line);
		const { font, size } = state;
		const other = font !== null && newText.font !== font;
		return [
			...stateChange(last.textState, state),
			setMatrix(first.startTm),
			...(other ? [setFont(newText.font, size)] : []),
			draw(newText.items),
			...(other ? [setFont(font, size)] : []),
			...stateChange(state, last.textState),
		];
	};

	return layers.flatMap((records) =>
		records.map((record, i): Edit => {
			const { operation, operationIndex, before, after } = record;
			const [first, ...rest] = records;
			// The new text goes to the place of the last piece: shapes drawn
			// between the pieces (a highlight) would otherwise cover it.
			const written =
				i === records.length - 1 && first !== undefined
					? write([first, ...rest], record)
					: [];
			const needed =
				after.length > 0
					? "text"
					: neededAfter(operations, operationIndex, rewritten);
			const moved = written.length > 0 || before.length > 0;
			return {
				start: operation.start,
				end: operation.end,
				text: [
					...leadIn(operation),
					...(before.length > 0 ? [draw(before)] : []),
					...written,
					...(needed === "line" && !moved
						? []
						: restorePosition(record, needed)),
					...(after.length > 0 ? [draw(after)] : []),
				].join("\n"),
			};
		}),
	);
}
