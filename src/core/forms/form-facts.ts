// What the app needs to know about the whole form (spec 026): the order of its
// fields, its calculations and what only Adobe Reader can do. Read once with
// the document; the fields of the shown pages come from pdf.js (shown-field.ts).
import { PDFArray, PDFDict, type PDFDocument, PDFName } from "@cantoo/pdf-lib";
import { annotationRefs } from "../form-fields.ts";
import { dictIn } from "../text/fonts.ts";
import type { Box } from "../text/geometry.ts";
import { stateNumber } from "./calculations.ts";
import { type FieldEvent, fieldScripts, scriptsOf } from "./field-actions.ts";
import {
	boxIn,
	fieldName,
	fieldValue,
	isWidget,
	numberOf,
	pdfJsId,
	textIn,
} from "./field-dicts.ts";
import {
	type Calculation,
	calculationIn,
	isNumberCheck,
	numberFormatIn,
} from "./field-script.ts";
import { FIELD_FLAGS } from "./field-values.ts";
import { inTabOrder, structureOrder, type TabStop } from "./tab-order.ts";

/** A field with the result and the fields it is calculated from. */
export interface CalculatedField extends Calculation {
	readonly name: string;
}

export interface FormFacts {
	/** Boxes of fields on each page, as pdf.js names them, in the Tab order. */
	readonly order: readonly (readonly string[])[];
	/** Texts on the buttons that have one. */
	readonly captions: ReadonlyMap<string, string>;
	/** In the order in which they are to be calculated. */
	readonly calculations: readonly CalculatedField[];
	/** Values in the file by the names of fields; empty without calculations. */
	readonly values: ReadonlyMap<string, string>;
	/** Some fields are calculated or checked by a script the app doesn't know. */
	readonly hasOtherScripts: boolean;
}

export const NO_FORM: FormFacts = {
	order: [],
	captions: new Map(),
	calculations: [],
	values: new Map(),
	hasOtherScripts: false,
};

interface Widget extends TabStop {
	readonly dict: PDFDict;
	readonly name: string;
}

const name = (text: string): PDFName => PDFName.of(text);

const typeOf = (widget: PDFDict): string => {
	const type = fieldValue(widget, "FT");
	return type instanceof PDFName ? type.decodeText() : "";
};

const isPushButton = (widget: PDFDict): boolean =>
	typeOf(widget) === "Btn" &&
	(numberOf(fieldValue(widget, "Ff")) & FIELD_FLAGS.pushButton) !== 0;

/** The value for calculations: of a check box the one it stands for. */
function numberTextOf(widget: PDFDict): string {
	const value = fieldValue(widget, "V") ?? fieldValue(widget, "DV");
	if (value instanceof PDFName) {
		const state = value.decodeText();
		const options = fieldValue(widget, "Opt");
		const given =
			options instanceof PDFArray && /^\d+$/u.test(state)
				? textIn(options.lookup(Number(state)))
				: "";
		return stateNumber(given || state);
	}
	return textIn(value instanceof PDFArray ? value.lookup(0) : value);
}

function widgetsOf(doc: PDFDocument): Widget[][] {
	return doc.getPages().map((page) =>
		annotationRefs(page).flatMap((ref) => {
			const dict = doc.context.lookup(ref);
			const box: Box | null =
				dict instanceof PDFDict && isWidget(dict)
					? boxIn(dict.lookup(name("Rect")))
					: null;
			return dict instanceof PDFDict && box !== null
				? [{ id: pdfJsId(ref), ref, dict, box, name: fieldName(dict) }]
				: [];
		}),
	);
}

/** Events with scripts, and what the app does instead of them. */
const EVENTS: readonly [FieldEvent, (script: string) => boolean][] = [
	["C", (script) => calculationIn(script) !== null],
	["F", (script) => numberFormatIn(script) !== null],
	["K", isNumberCheck],
	["V", () => false],
	["Bl", () => false],
	["D", () => false],
	["U", () => false],
];

const hasUnknownScript = (widget: PDFDict): boolean =>
	scriptsOf(widget.lookup(name("A"))).length > 0 ||
	EVENTS.some(([event, isKnown]) => {
		const scripts = fieldScripts(widget, event);
		return scripts.length > 1 || !scripts.every(isKnown);
	});

/** Names of the calculated fields in the order the form gives (/CO). */
function givenOrder(form: PDFDict): string[] {
	const list = form.lookup(name("CO"));
	return list instanceof PDFArray
		? list
				.asArray()
				.map((item) => form.context.lookup(item))
				.filter((item) => item instanceof PDFDict)
				.map(fieldName)
		: [];
}

function calculationsOf(
	form: PDFDict,
	fields: ReadonlyMap<string, Widget>,
): { calculations: CalculatedField[]; areAllKnown: boolean } {
	const calculations: CalculatedField[] = [];
	let areAllKnown = true;
	for (const field of new Set([...givenOrder(form), ...fields.keys()])) {
		const widget = fields.get(field);
		const [script, ...others] =
			widget === undefined ? [] : fieldScripts(widget.dict, "C");
		const found =
			script === undefined || others.length > 0 ? null : calculationIn(script);
		if (found !== null) {
			// The name of a group stands for all fields in it.
			const sources = found.sources.map((source) =>
				fields.has(source)
					? [source]
					: [...fields.keys()].filter((each) => each.startsWith(`${source}.`)),
			);
			if (sources.every((names) => names.length > 0)) {
				calculations.push({
					name: field,
					operation: found.operation,
					sources: sources.flat(),
				});
			} else {
				// Better no result than one without the missing number.
				areAllKnown = false;
			}
		}
	}
	return { calculations, areAllKnown };
}

export function formFactsOf(doc: PDFDocument): FormFacts {
	const form = dictIn(doc.catalog, "AcroForm");
	if (form === undefined) {
		return NO_FORM;
	}
	const pages = widgetsOf(doc);
	const widgets = pages.flat();
	let structure: ReadonlyMap<string, number> | null = null;
	const order = pages.map((stops, index) => {
		const page = doc.getPage(index);
		return inTabOrder(
			stops,
			page.node.lookup(name("Tabs")),
			((page.getRotation().angle % 360) + 360) % 360,
			() => {
				structure ??= structureOrder(doc.catalog);
				return structure;
			},
		).map(({ id }) => id);
	});
	const buttons = widgets.filter(({ dict }) => isPushButton(dict));
	const fields = new Map<string, Widget>();
	for (const widget of widgets) {
		if (!isPushButton(widget.dict) && !fields.has(widget.name)) {
			fields.set(widget.name, widget);
		}
	}
	const { calculations, areAllKnown } = calculationsOf(form, fields);
	return {
		order,
		captions: new Map(
			buttons.flatMap(({ id, dict }) => {
				const caption = textIn(dictIn(dict, "MK")?.lookup(name("CA")));
				return caption === "" ? [] : [[id, caption]];
			}),
		),
		calculations,
		values:
			calculations.length === 0
				? new Map()
				: new Map(
						[...fields].map(([field, { dict }]) => [field, numberTextOf(dict)]),
					),
		hasOtherScripts:
			!areAllKnown ||
			widgets.some(({ dict }) => !isPushButton(dict) && hasUnknownScript(dict)),
	};
}
