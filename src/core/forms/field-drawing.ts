// Draws the picture of a field into the document (spec 026), the same one the
// screen shows. It is drawn here, because pdf-lib cuts text off and readers
// without the font of the form would show nothing for Czech letters.
import fontkit from "@cantoo/fontkit";
import {
	PDFArray,
	PDFBool,
	PDFDict,
	type PDFDocument,
	type PDFFont,
	PDFName,
	PDFNumber,
	type PDFRef,
} from "@cantoo/pdf-lib";
import { formatNumber } from "../text/content-stream.ts";
import { dictIn, type FontStyle } from "../text/fonts.ts";
import type { FallbackFontLoader } from "../text/text-edit.ts";
import { numberFormatOf } from "./field-actions.ts";
import { appearanceOf, fieldValue, numberOf, textIn } from "./field-dicts.ts";
import { fieldFont } from "./field-font.ts";
import { lookOf, turnOf } from "./field-look.ts";
import {
	BAND_COLOR,
	type FieldContent,
	type FieldFont,
	type FieldLook,
	type FieldPicture,
	firstItem,
	markPicture,
	type Point,
	pictureOf,
	type Rgb,
	textContent,
	turnedInto,
} from "./field-picture.ts";
import { FIELD_FLAGS } from "./field-values.ts";

const name = (text: string): PDFName => PDFName.of(text);
export const OFF = name("Off");

const numbers = (values: readonly number[]): string =>
	values.map(formatNumber).join(" ");

const path = (points: readonly Point[]): string =>
	points
		.map((point, i) => `${numbers(point)} ${i === 0 ? "m" : "l"}`)
		.join(" ");

function contentOf(picture: FieldPicture, font: PDFFont | null): string {
	const { clip, rows, bands } = picture;
	const fill = (color: Rgb): string => `${numbers(color)} rg`;
	const parts = [
		"q",
		...picture.areas.map(
			({ color, points }) => `${fill(color)} ${path(points)} h f`,
		),
		...picture.lines.map(
			({ color, width, dash, points, closed }) =>
				`${numbers(color)} RG ${formatNumber(width)} w [${numbers(dash)}] 0 d ${path(points)} ${closed ? "s" : "S"}`,
		),
		"Q",
	];
	const box = numbers([clip[0], clip[1], clip[2] - clip[0], clip[3] - clip[1]]);
	// Readers look for the value between these marks (12.7.3.3).
	parts.push("/Tx BMC", "q", `${box} re W n`);
	for (const [x0, y0, x1, y1] of bands) {
		parts.push(
			`${fill(BAND_COLOR)} ${numbers([x0, y0, x1 - x0, y1 - y0])} re f`,
		);
	}
	if (font !== null && rows.length > 0) {
		parts.push(
			"BT",
			fill(picture.color),
			`/F ${formatNumber(picture.size)} Tf`,
			...rows.map(
				({ text, x, y }) =>
					`1 0 0 1 ${numbers([x, y])} Tm ${font.encodeText(text)} Tj`,
			),
			"ET",
		);
	}
	parts.push("Q", "EMC");
	return parts.join("\n");
}

function register(
	widget: PDFDict,
	picture: FieldPicture,
	font: PDFFont | null,
): PDFRef {
	const { context } = widget;
	const { width: w, height: h } = picture;
	const turn = turnOf(widget);
	return context.register(
		context.flateStream(contentOf(picture, font), {
			Type: "XObject",
			Subtype: "Form",
			BBox: [0, 0, w, h],
			...(turn === 0
				? {}
				: { Matrix: [...turnedInto(turn, picture, [0, 0, 0, 0])] }),
			Resources: font === null ? {} : { Font: { F: font.ref } },
		}),
	);
}

/** Items of a list: what is saved and what is shown (12.7.4.4). */
export function optionsOf(widget: PDFDict): { value: string; label: string }[] {
	const list = fieldValue(widget, "Opt");
	return list instanceof PDFArray
		? list.asArray().map((entry) => {
				const item = widget.context.lookup(entry);
				const [value, label] =
					item instanceof PDFArray
						? [item.lookup(0), item.lookup(1)]
						: [item, item];
				return { value: textIn(value), label: textIn(label) };
			})
		: [];
}

const flagsOf = (widget: PDFDict): number => numberOf(fieldValue(widget, "Ff"));

const isType = (widget: PDFDict, ...types: readonly string[]): boolean =>
	types.some((type) => fieldValue(widget, "FT") === name(type));

const isPushButton = (widget: PDFDict): boolean =>
	isType(widget, "Btn") && (flagsOf(widget) & FIELD_FLAGS.pushButton) !== 0;

/** What the field shows with the value it has in the document. */
function shownContent(widget: PDFDict): FieldContent {
	const value = fieldValue(widget, "V");
	if (isType(widget, "Tx")) {
		// A password is never shown.
		return (flagsOf(widget) & FIELD_FLAGS.password) !== 0
			? { kind: "text", text: "" }
			: textContent(textIn(value), numberFormatOf(widget));
	}
	if (!isType(widget, "Ch")) {
		return {
			kind: "text",
			text: isPushButton(widget)
				? textIn(dictIn(widget, "MK")?.lookup(name("CA")))
				: "",
		};
	}
	const values = (
		value instanceof PDFArray
			? value.asArray().map((item) => widget.context.lookup(item))
			: value === undefined
				? []
				: [value]
	).map(textIn);
	const options = optionsOf(widget);
	return (flagsOf(widget) & FIELD_FLAGS.combo) === 0
		? {
				kind: "items",
				items: options.map((option) => ({
					text: option.label,
					chosen: values.includes(option.value),
				})),
			}
		: {
				kind: "text",
				text: values
					.map(
						(item) =>
							options.find((option) => option.value === item)?.label ?? item,
					)
					.join(", "),
			};
}

const states = (widget: PDFDict): PDFDict | undefined => {
	const normal = dictIn(widget, "AP")?.lookup(name("N"));
	return normal instanceof PDFDict ? normal : undefined;
};

/** The name of the state "on", if the file has a picture of it. */
export const namedState = (widget: PDFDict): PDFName | undefined =>
	states(widget)
		?.keys()
		.find((key) => key !== OFF);

/** Pictures of a box to tick; `on` = the name of the state. */
export function drawMark(
	widget: PDFDict,
	form: PDFDict | undefined,
	on: PDFName,
): void {
	const look = lookOf(widget, form);
	if (look === null || states(widget)?.has(on) === true) {
		return;
	}
	const mark = (flagsOf(widget) & FIELD_FLAGS.radio) !== 0 ? "dot" : "tick";
	const normal = widget.context.obj({});
	for (const state of [on, OFF]) {
		const picture = markPicture(look, mark, state === on);
		normal.set(state, register(widget, picture, null));
	}
	widget.set(name("AP"), widget.context.obj({ N: normal }));
}

interface LoadedFont {
	readonly measures: FieldFont;
	readonly font: PDFFont;
}

/** Draws fields in the bundled fonts, each embedded once and only when needed. */
export class FieldDrawing {
	readonly #doc: PDFDocument;
	readonly #load: FallbackFontLoader;
	readonly #form: PDFDict | undefined;
	readonly #fonts = new Map<string, Promise<LoadedFont>>();

	constructor(doc: PDFDocument, load: FallbackFontLoader) {
		this.#doc = doc;
		this.#load = load;
		this.#form = dictIn(doc.catalog, "AcroForm");
		doc.registerFontkit(fontkit);
	}

	/** The picture of the value the field has in the document. */
	async drawValue(widget: PDFDict): Promise<void> {
		const look = lookOf(widget, this.#form);
		if (look === null) {
			return;
		}
		const content = shownContent(widget);
		const { measures, font } = await this.#font(look.style);
		const picture = pictureOf(
			isType(widget, "Tx", "Ch") ? look : { ...look, align: "center" },
			content,
			measures,
		);
		const ref = register(widget, picture, font);
		widget.set(name("AP"), widget.context.obj({ N: ref }));
		if (content.kind === "items") {
			this.#scrollTo(widget, look, picture, content.items);
		}
	}

	/**
	 * Pictures of the fields the document only describes. A form may also leave
	 * drawing of the values to the reader; its own pictures don't count then.
	 */
	async drawMissing(widgets: readonly PDFDict[]): Promise<void> {
		const leavesValues =
			this.#form?.lookup(name("NeedAppearances")) === PDFBool.True;
		for (const widget of widgets) {
			const isMissing = appearanceOf(widget) === null;
			if (isType(widget, "Btn") && !isPushButton(widget)) {
				// A file often has no picture of a box that is off: nothing is there.
				if (isMissing && namedState(widget) === undefined) {
					const state = widget.lookup(name("AS")) ?? fieldValue(widget, "V");
					const isOn = state instanceof PDFName && state !== OFF;
					widget.set(name("AS"), isOn ? state : OFF);
					drawMark(widget, this.#form, isOn ? state : name("Yes"));
				}
			} else if (isMissing || (leavesValues && isType(widget, "Tx", "Ch"))) {
				await this.drawValue(widget);
			}
		}
	}

	#font(style: FontStyle): Promise<LoadedFont> {
		const key = JSON.stringify([style.serif, style.bold, style.italic]);
		const known = this.#fonts.get(key);
		if (known !== undefined) {
			return known;
		}
		const pending = this.#load(style).then(async (file) => ({
			measures: fieldFont(file),
			font: await this.#doc.embedFont(file, {
				subset: true,
				// One character, one glyph: the widths are counted like that.
				features: { liga: false },
			}),
		}));
		this.#fonts.set(key, pending);
		return pending;
	}

	/** The item a reader is to show as the first one. */
	#scrollTo(
		widget: PDFDict,
		look: FieldLook,
		{ size }: FieldPicture,
		items: readonly { chosen: boolean }[],
	): void {
		widget.set(name("TI"), PDFNumber.of(firstItem(look, size, items)));
	}
}
