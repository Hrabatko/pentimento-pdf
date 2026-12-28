// Writes the values the user has filled in into the document (spec 026): the
// value itself and its picture in every box of the field. The font and the look
// the form sets (/DA) stay as they are, so that a value can be changed in Adobe
// Reader.
import {
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	type PDFObject,
	type PDFRef,
} from "@cantoo/pdf-lib";
import { annotationRefs, removeXfa } from "../form-fields.ts";
import { fail, ok, type Result } from "../result.ts";
import { dictIn } from "../text/fonts.ts";
import type { FallbackFontLoader } from "../text/text-edit.ts";
import {
	fieldName,
	fieldValue,
	isWidget,
	numberOf,
	pdfJsId,
} from "./field-dicts.ts";
import {
	drawMark,
	FieldDrawing,
	namedState,
	OFF,
	optionsOf,
} from "./field-drawing.ts";
import {
	FIELD_FLAGS,
	type FieldValue,
	type FieldValues,
} from "./field-values.ts";

const name = (text: string): PDFName => PDFName.of(text);

interface Widget {
	readonly ref: PDFRef;
	readonly dict: PDFDict;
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

function writeChoice(
	widgets: readonly Widget[],
	values: readonly string[],
): void {
	const [first] = widgets;
	if (first === undefined) {
		return;
	}
	const { context } = first.dict;
	const strings = values.map((value) => PDFHexString.fromText(value));
	const [only] = strings;
	setValue(
		widgets,
		strings.length === 1 && only !== undefined ? only : context.obj(strings),
	);
	const chosen = optionsOf(first.dict).flatMap(({ value }, i) =>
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
	const boxes = widgets.map(({ ref, dict }, index) => ({
		ref,
		dict,
		// Each radio button needs its own, or all would be on after reopening.
		own: namedState(dict) ?? name(isRadio ? `Choice${index + 1}` : "Yes"),
	}));
	const state = boxes.find(({ ref }) => ref === box?.ref)?.own ?? OFF;
	setValue(widgets, state);
	for (const { ref, dict, own } of boxes) {
		const isOn =
			box !== undefined && (ref === box.ref || (together && own === state));
		dict.set(name("AS"), isOn ? own : OFF);
		if (isOn) {
			drawMark(dict, form, own);
		}
	}
}

async function writeValue(
	widgets: readonly Widget[],
	form: PDFDict | undefined,
	value: FieldValue,
	drawing: FieldDrawing,
): Promise<void> {
	if (value.kind === "button") {
		writeButton(widgets, form, value.chosen?.id ?? null);
		return;
	}
	if (value.kind === "text") {
		const text = value.text.normalize("NFC").replace(/\r\n?|\n/gu, "\r");
		setValue(widgets, PDFHexString.fromText(text));
	} else {
		writeChoice(widgets, value.values);
	}
	for (const { dict } of widgets) {
		await drawing.drawValue(dict);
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
		const drawing = new FieldDrawing(doc, loadFont);
		const widgets = widgetsByName(doc, values);
		for (const [key, value] of values) {
			await writeValue(widgets.get(key) ?? [], form, value, drawing);
		}
		return ok(await doc.save({ updateFieldAppearances: false }));
	} catch {
		return fail("save-failed");
	}
}
