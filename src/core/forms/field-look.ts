// How a field wants to look, read from the document (spec 026; ISO 32000-1,
// 12.5.6.19 and 12.7.3.3). The screen reads the same facts from pdf.js
// (src/ui/forms/shown-fields.ts).

import type { PDFDict, PDFObject } from "@cantoo/pdf-lib";
import { PDFArray, PDFHexString, PDFName, PDFString } from "@cantoo/pdf-lib";
import { parseContentStream } from "../text/content-stream.ts";
import { dictIn } from "../text/fonts.ts";
import { boxIn, fieldValue, numberOf, numbersIn } from "./field-dicts.ts";
import {
	type FieldBorder,
	type FieldLayout,
	type FieldLook,
	type Rgb,
	styleByName,
} from "./field-picture.ts";
import { FIELD_FLAGS, isComb } from "./field-values.ts";

const name = (text: string): PDFName => PDFName.of(text);

export const BLACK: Rgb = [0, 0, 0];

/** A colour of one (grey), three (RGB) or four (CMYK) numbers. */
export function rgbOf(numbers: readonly number[] | null): Rgb | null {
	const [a = 0, b = 0, c = 0, k = 0] = (numbers ?? []).map((value) =>
		Math.max(0, Math.min(value, 1)),
	);
	switch (numbers?.length) {
		case 1:
			return [a, a, a];
		case 3:
			return [a, b, c];
		case 4:
			return [(1 - a) * (1 - k), (1 - b) * (1 - k), (1 - c) * (1 - k)];
		default:
			return null;
	}
}

const COLOR_OPERATORS: ReadonlySet<string> = new Set(["g", "rg", "k"]);

/** The font, its size and colour the form sets for values (/DA). */
export function defaultAppearance(text: string): {
	fontName: string;
	size: number;
	color: Rgb;
} {
	const found = { fontName: "", size: 0, color: BLACK };
	try {
		const bytes = Uint8Array.from(text, (char) => char.charCodeAt(0) & 0xff);
		for (const { operator, operands } of parseContentStream(bytes)) {
			if (operator === "Tf") {
				const [font, size] = operands;
				found.fontName = font?.kind === "name" ? font.value : "";
				found.size = size?.kind === "number" ? Math.max(size.value, 0) : 0;
			} else if (COLOR_OPERATORS.has(operator)) {
				const numbers = operands.map((operand) =>
					operand.kind === "number" ? operand.value : 0,
				);
				found.color = rgbOf(numbers) ?? BLACK;
			}
		}
	} catch {
		// Damaged: what was read so far, or the default.
	}
	return found;
}

const textIn = (value: PDFObject | undefined): string =>
	value instanceof PDFString || value instanceof PDFHexString
		? value.decodeText()
		: "";

/** The turn of the field on the page: 0, 90, 180 or 270 (anticlockwise). */
export const turnOf = (widget: PDFDict): number =>
	(((Math.round(numberOf(dictIn(widget, "MK")?.lookup(name("R"))) / 90) * 90) %
		360) +
		360) %
	360;

const BORDER_STYLES: Readonly<Record<string, FieldBorder["style"]>> = {
	D: "dashed",
	B: "beveled",
	I: "inset",
	U: "underline",
};

function borderOf(widget: PDFDict): FieldBorder | null {
	const color = rgbOf(numbersIn(dictIn(widget, "MK")?.lookup(name("BC"))));
	const described = dictIn(widget, "BS");
	const older = widget.lookup(name("Border"));
	const widthEntry =
		described?.lookup(name("W")) ??
		(described === undefined && older instanceof PDFArray
			? older.lookup(2)
			: undefined);
	const width = widthEntry === undefined ? 1 : numberOf(widthEntry);
	if (color === null || !(width > 0)) {
		return null;
	}
	const style = described?.lookup(name("S"));
	return {
		color,
		width,
		style:
			(style instanceof PDFName
				? BORDER_STYLES[style.decodeText()]
				: undefined) ?? "solid",
		dash: numbersIn(described?.lookup(name("D"))) ?? [3],
	};
}

const ALIGNMENTS = ["left", "center", "right"] as const;

/** Null when the field has no place on the page. */
export function lookOf(
	widget: PDFDict,
	form: PDFDict | undefined,
): FieldLook | null {
	const box = boxIn(widget.lookup(name("Rect")));
	if (box === null || box[2] - box[0] <= 0 || box[3] - box[1] <= 0) {
		return null;
	}
	const sides: [number, number] = [box[2] - box[0], box[3] - box[1]];
	const [width, height] =
		turnOf(widget) % 180 === 0 ? sides : [sides[1], sides[0]];
	const inherited = (key: string): PDFObject | undefined =>
		fieldValue(widget, key) ?? form?.lookup(name(key));
	const { fontName, size, color } = defaultAppearance(textIn(inherited("DA")));
	const flags = numberOf(fieldValue(widget, "Ff"));
	const maxLength = numberOf(fieldValue(widget, "MaxLen"));
	const isChoice = fieldValue(widget, "FT") === name("Ch");
	let layout: FieldLayout = { kind: "line" };
	if (isChoice) {
		if ((flags & FIELD_FLAGS.combo) === 0) {
			layout = { kind: "list" };
		}
	} else if (isComb(flags, maxLength)) {
		layout = { kind: "comb", cells: maxLength };
	} else if ((flags & FIELD_FLAGS.multiline) !== 0) {
		layout = { kind: "multiline" };
	}
	return {
		width,
		height,
		layout,
		background: rgbOf(numbersIn(dictIn(widget, "MK")?.lookup(name("BG")))),
		border: borderOf(widget),
		style: styleByName(fontName),
		size,
		color,
		align: ALIGNMENTS[numberOf(inherited("Q"))] ?? "left",
	};
}
