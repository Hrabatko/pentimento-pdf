// A field on the shown page, by the facts pdf.js gives about it (spec 026). The
// library gives them without types, so they are checked here instead of
// trusted. Its look is the same field-look.ts reads from the file.
import type { Box } from "../text/geometry.ts";
import {
	type FieldBorder,
	type FieldContent,
	type FieldLayout,
	type FieldLook,
	type Rgb,
	styleByName,
} from "./field-picture.ts";
import { FIELD_FLAGS, type FieldValue, isComb } from "./field-values.ts";

export interface FieldOption {
	/** What the file holds. */
	readonly value: string;
	readonly label: string;
}

interface ShownBase {
	/** As pdf.js names it. */
	readonly id: string;
	readonly name: string;
	/** What the form says about the field to people; empty = nothing. */
	readonly hint: string;
	/** The hint, or at least the name. */
	readonly label: string;
	readonly box: Box;
	/** The turn of the field on the page (anticlockwise). */
	readonly turn: number;
	readonly look: FieldLook;
	readonly isReadOnly: boolean;
	readonly isRequired: boolean;
	/** The file has a picture of the field, or pdf.js makes one. */
	readonly hasPicture: boolean;
}

export type ShownField = ShownBase &
	(
		| {
				readonly kind: "text";
				readonly text: string;
				/** 0 = no limit. */
				readonly maxLength: number;
				readonly isPassword: boolean;
		  }
		| {
				readonly kind: "choice";
				readonly values: readonly string[];
				readonly options: readonly FieldOption[];
				readonly isList: boolean;
				readonly allowsOwnText: boolean;
				readonly allowsMore: boolean;
		  }
		| {
				readonly kind: "check" | "radio";
				readonly isOn: boolean;
				/** Boxes of the field with the same one are on together… */
				readonly state: string;
				/** …if the field allows it. */
				readonly isShared: boolean;
				/** A click on the chosen radio button turns it off. */
				readonly canTurnOff: boolean;
		  }
	);

/** Hidden and NoView (12.5.3), and a value nobody may change. */
const HIDDEN_FLAGS = 0x02 | 0x20;
const LOCKED_CONTENTS = 0x200;
/** Radio buttons: exactly one is always on (12.7.4.2.4). */
const NO_TOGGLE_TO_OFF = 1 << 14;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

const textIn = (value: unknown): string =>
	typeof value === "string" ? value : "";

const numberIn = (value: unknown, otherwise = 0): number =>
	typeof value === "number" && Number.isFinite(value) ? value : otherwise;

function rgb(value: unknown): Rgb | null {
	if (!(value instanceof Uint8ClampedArray) || value.length < 3) {
		return null;
	}
	const [r = 0, g = 0, b = 0] = value;
	return [r / 255, g / 255, b / 255];
}

const BORDER_STYLES: readonly FieldBorder["style"][] = [
	"solid",
	"solid",
	"dashed",
	"beveled",
	"inset",
	"underline",
];

function borderIn(data: Record<string, unknown>): FieldBorder | null {
	const color = rgb(data["borderColor"]);
	const described = isRecord(data["borderStyle"]) ? data["borderStyle"] : {};
	const width = numberIn(described["width"], 1);
	const dash = described["dashArray"];
	return color === null || !(width > 0)
		? null
		: {
				color,
				width,
				style: BORDER_STYLES[numberIn(described["style"])] ?? "solid",
				dash: Array.isArray(dash) ? dash.map((part) => numberIn(part)) : [3],
			};
}

const ALIGNMENTS = ["left", "center", "right"] as const;

function lookIn(
	data: Record<string, unknown>,
	[x0, y0, x1, y1]: Box,
	turn: number,
	layout: FieldLayout,
): FieldLook {
	const given = data["defaultAppearanceData"];
	const appearance = isRecord(given) ? given : {};
	const sides: [number, number] = [x1 - x0, y1 - y0];
	const [width, height] = turn % 180 === 0 ? sides : [sides[1], sides[0]];
	return {
		width,
		height,
		layout,
		background: rgb(data["backgroundColor"]),
		border: borderIn(data),
		style: styleByName(textIn(appearance["fontName"])),
		size: numberIn(appearance["fontSize"]),
		color: rgb(appearance["fontColor"]) ?? [0, 0, 0],
		align: ALIGNMENTS[numberIn(data["textAlignment"])] ?? "left",
	};
}

function boxIn(value: unknown): Box | null {
	const [x0, y0, x1, y1] = Array.isArray(value) ? value.map(Number) : [];
	return x0 === undefined ||
		y0 === undefined ||
		x1 === undefined ||
		y1 === undefined ||
		!(x1 > x0 && y1 > y0)
		? null
		: [x0, y0, x1, y1];
}

function optionsIn(value: unknown): FieldOption[] {
	return (Array.isArray(value) ? value : []).filter(isRecord).map((option) => ({
		value: textIn(option["exportValue"]),
		label: textIn(option["displayValue"]),
	}));
}

/** Null = not a field with a value, or one nobody is meant to see. */
export function shownField(data: unknown): ShownField | null {
	if (!isRecord(data)) {
		return null;
	}
	const { id, fieldName, fieldType, alternativeText } = data;
	const box = boxIn(data["rect"]);
	const annotationFlags = numberIn(data["annotationFlags"]);
	if (
		// A box that isn't an object of its own can't be found in the file again.
		typeof id !== "string" ||
		!/^\d+R\d*$/u.test(id) ||
		typeof fieldName !== "string" ||
		fieldName === "" ||
		box === null ||
		(annotationFlags & HIDDEN_FLAGS) !== 0 ||
		data["hidden"] === true
	) {
		return null;
	}
	const flags = numberIn(data["fieldFlags"]);
	const maxLength = numberIn(data["maxLen"]);
	const turn = numberIn(data["rotation"]);
	const base = {
		id,
		name: fieldName,
		hint: textIn(alternativeText),
		label: textIn(alternativeText) || fieldName,
		box,
		turn,
		isReadOnly:
			(flags & FIELD_FLAGS.readOnly) !== 0 ||
			(annotationFlags & LOCKED_CONTENTS) !== 0,
		isRequired: (flags & FIELD_FLAGS.required) !== 0,
		hasPicture: data["hasAppearance"] === true,
	};
	const look = (layout: FieldLayout): FieldLook =>
		lookIn(data, box, turn, layout);
	const { fieldValue } = data;
	if (fieldType === "Tx") {
		const layout: FieldLayout = isComb(flags, maxLength)
			? { kind: "comb", cells: maxLength }
			: { kind: (flags & FIELD_FLAGS.multiline) !== 0 ? "multiline" : "line" };
		return {
			...base,
			kind: "text",
			// A file to attach is chosen by its name; that is up to Adobe Reader.
			isReadOnly: base.isReadOnly || (flags & FIELD_FLAGS.fileSelect) !== 0,
			look: look(layout),
			text: textIn(fieldValue).replace(/\r\n?/gu, "\n"),
			maxLength,
			isPassword: (flags & FIELD_FLAGS.password) !== 0,
		};
	}
	if (fieldType === "Ch") {
		const isList = (flags & FIELD_FLAGS.combo) === 0;
		return {
			...base,
			kind: "choice",
			look: look({ kind: isList ? "list" : "line" }),
			values: (Array.isArray(fieldValue) ? fieldValue : []).filter(
				(value) => typeof value === "string",
			),
			options: optionsIn(data["options"]),
			isList,
			allowsOwnText: !isList && (flags & FIELD_FLAGS.edit) !== 0,
			allowsMore: isList && (flags & FIELD_FLAGS.multiSelect) !== 0,
		};
	}
	if (data["checkBox"] !== true && data["radioButton"] !== true) {
		return null;
	}
	const isRadio = data["radioButton"] === true;
	const state = textIn(data[isRadio ? "buttonValue" : "exportValue"]);
	return {
		...base,
		// All buttons of a group have one name.
		label: isRadio && state !== "" ? `${base.label}: ${state}` : base.label,
		kind: isRadio ? "radio" : "check",
		look: look({ kind: "line" }),
		isOn: state !== "" && fieldValue === state,
		state,
		isShared: !isRadio || (flags & FIELD_FLAGS.unison) !== 0,
		canTurnOff: !isRadio || (flags & NO_TOGGLE_TO_OFF) === 0,
	};
}

/** The value the field has in the file. */
export function originalValue(field: ShownField): FieldValue {
	switch (field.kind) {
		case "text":
			return { kind: "text", text: field.text };
		case "choice":
			return { kind: "choice", values: field.values };
		case "check":
		case "radio":
			return {
				kind: "button",
				chosen: field.isOn ? { id: field.id, state: field.state } : null,
			};
	}
}

/**
 * An empty field the file only describes: nobody else draws its frame (a value
 * without a picture is drawn by pdf.js, see annotation-data.ts).
 */
export function isBare(field: ShownField): boolean {
	if (field.hasPicture) {
		return false;
	}
	switch (field.kind) {
		case "text":
			return field.text === "";
		case "choice":
			return field.values.length === 0;
		case "check":
		case "radio":
			return field.state === "";
	}
}

/** Is the box on when the field has the value? */
export function isOnWith(field: ShownField, value: FieldValue): boolean {
	return (
		(field.kind === "check" || field.kind === "radio") &&
		value.kind === "button" &&
		value.chosen !== null &&
		(field.id === value.chosen.id ||
			(field.isShared && field.state === value.chosen.state))
	);
}

/** What the picture of the field shows; null = pdf.js draws it from the file. */
export function contentWith(
	field: ShownField,
	value: FieldValue,
): FieldContent | null {
	if (field.kind === "text" && value.kind === "text") {
		return { kind: "text", text: value.text };
	}
	// pdf.js has a mark of its own for a check box without a picture in the file,
	// but not for a radio button.
	if (field.kind === "radio" && field.state === "" && value.kind === "button") {
		return { kind: "mark", mark: "dot", isOn: isOnWith(field, value) };
	}
	if (field.kind !== "choice" || value.kind !== "choice") {
		return null;
	}
	if (field.isList) {
		return {
			kind: "items",
			items: field.options.map((option) => ({
				text: option.label,
				chosen: value.values.includes(option.value),
			})),
		};
	}
	return {
		kind: "text",
		text: value.values
			.map(
				(each) =>
					field.options.find((option) => option.value === each)?.label ?? each,
			)
			.join(", "),
	};
}
