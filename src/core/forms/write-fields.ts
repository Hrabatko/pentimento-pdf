// Writes the values the user has filled in into the document (spec 026): the
// value itself and its picture in every box of the field. The picture is drawn
// here, because pdf-lib cuts text off and readers without the font of the form
// would show nothing for Czech letters. The font and the look the form sets
// (/DA) stay as they are, so that a value can be changed in Adobe Reader.
import fontkit from "@cantoo/fontkit";
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	type PDFFont,
	PDFHexString,
	PDFName,
	PDFNumber,
	type PDFObject,
	type PDFRef,
	PDFString,
} from "@cantoo/pdf-lib";
import { annotationRefs, removeXfa } from "../form-fields.ts";
import { fail, ok, type Result } from "../result.ts";
import { formatNumber } from "../text/content-stream.ts";
import { dictIn, type FontStyle } from "../text/fonts.ts";
import type { FallbackFontLoader } from "../text/text-edit.ts";
import { fieldValue, isWidget, numberOf } from "./field-dicts.ts";
import { fieldFont } from "./field-font.ts";
import { BLACK, lookOf, turnOf } from "./field-look.ts";
import {
	BAND_COLOR,
	type FieldContent,
	type FieldPicture,
	firstItem,
	type Point,
	pictureOf,
	type Rgb,
	turnedInto,
} from "./field-picture.ts";
import {
	FIELD_FLAGS,
	type FieldValue,
	type FieldValues,
} from "./field-values.ts";

const name = (text: string): PDFName => PDFName.of(text);
const OFF = name("Off");

interface Widget {
	readonly ref: PDFRef;
	readonly dict: PDFDict;
}

const textIn = (value: PDFObject | undefined): string | null =>
	value instanceof PDFString || value instanceof PDFHexString
		? value.decodeText()
		: null;

/** The full name of a field: names from the top one joined by dots (12.7.3.2). */
export function fieldName(widget: PDFDict): string {
	const parts: string[] = [];
	const visited = new Set<PDFDict>();
	let current: PDFObject | undefined = widget;
	while (current instanceof PDFDict && !visited.has(current)) {
		const part = textIn(current.lookup(name("T")));
		if (part !== null) {
			parts.unshift(part);
		}
		visited.add(current);
		current = current.lookup(name("Parent"));
	}
	return parts.join(".");
}

/** The field the box belongs to: the value is written there. */
function fieldOf(widget: PDFDict): PDFDict {
	const parent = widget.lookup(name("Parent"));
	return widget.has(name("T")) || !(parent instanceof PDFDict)
		? widget
		: parent;
}

function widgetsByName(
	doc: PDFDocument,
	wanted: FieldValues,
): Map<string, Widget[]> {
	const found = new Map<string, Widget[]>();
	for (const page of doc.getPages()) {
		for (const ref of annotationRefs(page)) {
			const dict = doc.context.lookup(ref);
			if (dict instanceof PDFDict && isWidget(dict)) {
				const key = fieldName(dict);
				if (wanted.has(key)) {
					found.set(key, [...(found.get(key) ?? []), { ref, dict }]);
				}
			}
		}
	}
	return found;
}

function setValue(widgets: readonly Widget[], value: PDFObject): void {
	for (const { dict } of widgets) {
		const field = fieldOf(dict);
		field.set(name("V"), value);
		// The same value with formatting (12.7.3.4) would be the old one.
		field.delete(name("RV"));
		if (field !== dict) {
			dict.delete(name("V"));
			dict.delete(name("RV"));
		}
	}
}

// --- Drawing -----------------------------------------------------------------

const numbers = (values: readonly number[]): string =>
	values.map(formatNumber).join(" ");

const path = (points: readonly Point[]): string =>
	points
		.map((point, i) => `${numbers(point)} ${i === 0 ? "m" : "l"}`)
		.join(" ");

/** Font of the picture: its name in the resources and the coding of text. */
interface PictureFont {
	readonly font: PDFFont;
}

function contentOf(picture: FieldPicture, use: PictureFont | null): string {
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
	if (use !== null && rows.length > 0) {
		parts.push(
			"BT",
			fill(picture.color),
			`/F ${formatNumber(picture.size)} Tf`,
			...rows.map(
				({ text, x, y }) =>
					`1 0 0 1 ${numbers([x, y])} Tm ${use.font.encodeText(text)} Tj`,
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
	use: PictureFont | null,
): PDFRef {
	const { context } = widget;
	const { width: w, height: h } = picture;
	const turn = turnOf(widget);
	return context.register(
		context.flateStream(contentOf(picture, use), {
			Type: "XObject",
			Subtype: "Form",
			BBox: [0, 0, w, h],
			...(turn === 0
				? {}
				: { Matrix: [...turnedInto(turn, picture, [0, 0, 0, 0])] }),
			Resources: use === null ? {} : { Font: { F: use.font.ref } },
		}),
	);
}

/** Bundled fonts for the pictures, each embedded once and only when needed. */
class Fonts {
	readonly #doc: PDFDocument;
	readonly #load: FallbackFontLoader;
	readonly #embedded = new Map<string, Promise<PDFFont>>();

	constructor(doc: PDFDocument, load: FallbackFontLoader) {
		this.#doc = doc;
		this.#load = load;
		doc.registerFontkit(fontkit);
	}

	metrics = async (style: FontStyle) => fieldFont(await this.#load(style));

	embedded(style: FontStyle): Promise<PDFFont> {
		const key = JSON.stringify([style.serif, style.bold, style.italic]);
		const known = this.#embedded.get(key);
		if (known !== undefined) {
			return known;
		}
		const pending = this.#load(style).then((file) =>
			this.#doc.embedFont(file, {
				subset: true,
				// One character, one glyph: the widths are counted like that.
				features: { liga: false },
			}),
		);
		this.#embedded.set(key, pending);
		return pending;
	}
}

async function drawValue(
	{ dict }: Widget,
	form: PDFDict | undefined,
	content: FieldContent,
	fonts: Fonts,
): Promise<void> {
	const look = lookOf(dict, form);
	if (look === null) {
		return;
	}
	const picture = pictureOf(look, content, await fonts.metrics(look.style));
	const font = await fonts.embedded(look.style);
	const ref = register(dict, picture, { font });
	dict.set(name("AP"), dict.context.obj({ N: ref }));
	if (content.kind === "items") {
		dict.set(
			name("TI"),
			PDFNumber.of(firstItem(look, picture.size, content.items)),
		);
	}
}

// --- Kinds of fields -----------------------------------------------------------

/** Items of a list: what is saved and what is shown (12.7.4.4). */
function optionsOf(widget: PDFDict): { value: string; label: string }[] {
	const list = fieldValue(widget, "Opt");
	return list instanceof PDFArray
		? list.asArray().map((entry) => {
				const item = widget.context.lookup(entry);
				const [value, label] =
					item instanceof PDFArray
						? [item.lookup(0), item.lookup(1)]
						: [item, item];
				return { value: textIn(value) ?? "", label: textIn(label) ?? "" };
			})
		: [];
}

async function writeChoice(
	widgets: readonly Widget[],
	form: PDFDict | undefined,
	values: readonly string[],
	fonts: Fonts,
): Promise<void> {
	const [first] = widgets;
	if (first === undefined) {
		return;
	}
	const { context } = first.dict;
	const options = optionsOf(first.dict);
	const strings = values.map((value) => PDFHexString.fromText(value));
	const [only] = strings;
	setValue(
		widgets,
		strings.length === 1 && only !== undefined ? only : context.obj(strings),
	);
	const chosen = options.flatMap(({ value }, i) =>
		values.includes(value) ? [i] : [],
	);
	for (const { dict } of widgets) {
		const field = fieldOf(dict);
		dict.delete(name("I"));
		if (chosen.length > 0) {
			field.set(name("I"), context.obj(chosen));
		} else {
			field.delete(name("I"));
		}
	}
	const isList =
		(numberOf(fieldValue(first.dict, "Ff")) & FIELD_FLAGS.combo) === 0;
	const labels = values.map(
		(value) => options.find((option) => option.value === value)?.label ?? value,
	);
	const content: FieldContent = isList
		? {
				kind: "items",
				items: options.map(({ value, label }) => ({
					text: label,
					chosen: values.includes(value),
				})),
			}
		: { kind: "text", text: labels.join(", ") };
	for (const widget of widgets) {
		await drawValue(widget, form, content, fonts);
	}
}

const states = (widget: PDFDict): PDFDict | undefined => {
	const normal = dictIn(widget, "AP")?.lookup(name("N"));
	return normal instanceof PDFDict ? normal : undefined;
};

/** The name of the state "on" of a check box or a radio button. */
function onState(widget: PDFDict): PDFName {
	const named = states(widget)
		?.keys()
		.find((key) => key !== OFF);
	return named ?? name("Yes");
}

/** A mark for a box whose file has no picture of the state "on". */
function markPicture(
	widget: PDFDict,
	form: PDFDict | undefined,
	isRadio: boolean,
	isOn: boolean,
): FieldPicture | null {
	const look = lookOf(widget, form);
	if (look === null) {
		return null;
	}
	const picture = pictureOf(
		{ ...look, layout: { kind: "line" }, size: 1 },
		{ kind: "text", text: "" },
		{ has: () => true, width: () => 0 },
	);
	const { width: w, height: h } = look;
	const size = Math.min(w, h);
	const at = (x: number, y: number): Point => [
		w / 2 + x * size,
		h / 2 + y * size,
	];
	if (!isOn) {
		return picture;
	}
	const color = look.color ?? BLACK;
	return isRadio
		? {
				...picture,
				areas: [
					...picture.areas,
					{
						color,
						points: Array.from({ length: 24 }, (_, i) =>
							at(
								0.25 * Math.cos((i * Math.PI) / 12),
								0.25 * Math.sin((i * Math.PI) / 12),
							),
						),
					},
				],
			}
		: {
				...picture,
				lines: [
					...picture.lines,
					{
						color,
						width: size / 10,
						dash: [],
						points: [at(-0.28, -0.02), at(-0.08, -0.24), at(0.3, 0.26)],
						closed: false,
					},
				],
			};
}

function writeButton(
	widgets: readonly Widget[],
	form: PDFDict | undefined,
	chosen: string | null,
): void {
	const box = widgets.find(({ ref }) => pdfJsId(ref) === chosen);
	const [first] = widgets;
	if (first === undefined || (chosen !== null && box === undefined)) {
		return;
	}
	const flags = numberOf(fieldValue(first.dict, "Ff"));
	const isRadio = (flags & FIELD_FLAGS.radio) !== 0;
	const together = !isRadio || (flags & FIELD_FLAGS.unison) !== 0;
	const state = box === undefined ? OFF : onState(box.dict);
	setValue(widgets, state);
	for (const { ref, dict } of widgets) {
		const own = onState(dict);
		const isOn =
			box !== undefined && (ref === box.ref || (together && own === state));
		dict.set(name("AS"), isOn ? own : OFF);
		if (isOn && states(dict)?.has(own) !== true) {
			const pictures = [true, false].map((on) =>
				markPicture(dict, form, isRadio, on),
			);
			const [on, off] = pictures;
			if (on != null && off != null) {
				const normal = dict.context.obj({});
				normal.set(own, register(dict, on, null));
				normal.set(OFF, register(dict, off, null));
				dict.set(name("AP"), dict.context.obj({ N: normal }));
			}
		}
	}
}

/** How pdf.js names the object. */
const pdfJsId = (ref: PDFRef): string =>
	ref.generationNumber === 0
		? `${ref.objectNumber}R`
		: `${ref.objectNumber}R${ref.generationNumber}`;

async function writeValue(
	widgets: readonly Widget[],
	form: PDFDict | undefined,
	value: FieldValue,
	fonts: Fonts,
): Promise<void> {
	switch (value.kind) {
		case "text": {
			const text = value.text.normalize("NFC").replace(/\r\n?|\n/gu, "\r");
			setValue(widgets, PDFHexString.fromText(text));
			for (const widget of widgets) {
				await drawValue(widget, form, { kind: "text", text }, fonts);
			}
			return;
		}
		case "choice":
			return writeChoice(widgets, form, value.values, fonts);
		case "button":
			return writeButton(widgets, form, value.chosen?.id ?? null);
	}
}

/**
 * The document with the filled-in values. A value of a field that isn't on any
 * page is left out: nobody could have filled it in.
 */
export async function writeFields(
	bytes: Uint8Array,
	values: FieldValues,
	loadFont: FallbackFontLoader,
): Promise<Result<Uint8Array, "load-failed" | "save-failed">> {
	let doc: PDFDocument;
	try {
		doc = await PDFDocument.load(bytes, { updateMetadata: false });
	} catch {
		return fail("load-failed");
	}
	try {
		// The older description holds the values too and Reader would prefer it.
		removeXfa(doc);
		const form = dictIn(doc.catalog, "AcroForm");
		const fonts = new Fonts(doc, loadFont);
		const widgets = widgetsByName(doc, values);
		for (const [key, value] of values) {
			await writeValue(widgets.get(key) ?? [], form, value, fonts);
		}
		return ok(await doc.save({ updateFieldAppearances: false }));
	} catch {
		return fail("save-failed");
	}
}
