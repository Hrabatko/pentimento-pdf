// Fields of the shown document and the values filled into them since it was
// loaded (spec 026). pdf.js draws the page without the fields that have a new
// value; the app paints them itself, the way they will be saved. It also paints
// empty fields the file has no picture of. It holds for the pages and the
// thumbnails alike.
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { FieldValue, FieldValues } from "../../core/forms/field-values.ts";
import {
	contentWith,
	isBare,
	isOnWith,
	originalValue,
	type ShownField,
	shownField,
} from "../../core/forms/shown-field.ts";

interface Form {
	/** By the page index; `known` holds those already read. */
	readonly pages: Map<number, Promise<readonly ShownField[]>>;
	readonly known: Map<number, readonly ShownField[]>;
	readonly values: Map<string, FieldValue>;
}

const forms = new WeakMap<PDFDocumentProxy, Form>();

function formOf(pdf: PDFDocumentProxy): Form {
	const known = forms.get(pdf);
	if (known !== undefined) {
		return known;
	}
	const form: Form = { pages: new Map(), known: new Map(), values: new Map() };
	forms.set(pdf, form);
	return form;
}

/** Tells pdf.js what to draw for a field that isn't as in the file. */
function store(
	pdf: PDFDocumentProxy,
	field: ShownField,
	value: FieldValue,
): void {
	if (contentWith(field, value) !== null) {
		pdf.annotationStorage.setValue(field.id, { noView: true });
	} else if (value.kind === "button") {
		pdf.annotationStorage.setValue(field.id, { value: isOnWith(field, value) });
	}
}

/** Fields of the page; those the app paints aren't drawn by pdf.js. */
export function fieldsOn(
	pdf: PDFDocumentProxy,
	pageIndex: number,
): Promise<readonly ShownField[]> {
	const { pages, known, values } = formOf(pdf);
	const cached = pages.get(pageIndex);
	if (cached !== undefined) {
		return cached;
	}
	const pending = pdf
		.getPage(pageIndex + 1)
		.then((page) => page.getAnnotations())
		.then((annotations: readonly unknown[]) => {
			const fields = annotations
				.map(shownField)
				.filter((field) => field !== null);
			known.set(pageIndex, fields);
			for (const field of fields) {
				const value = values.get(field.name);
				if (value !== undefined) {
					store(pdf, field, value);
				} else if (isBare(field)) {
					// In some forms pdf.js would draw it too, a list a bit elsewhere.
					store(pdf, field, originalValue(field));
				}
			}
			return fields;
		});
	pages.set(pageIndex, pending);
	pending.catch(() => pages.delete(pageIndex));
	return pending;
}

/** The values the document is to be shown with, before anything is drawn. */
export function startWith(pdf: PDFDocumentProxy, values: FieldValues): void {
	const form = formOf(pdf);
	for (const [name, value] of values) {
		form.values.set(name, value);
	}
}

/** The value filled in since the document was loaded. */
export const filledValue = (
	pdf: PDFDocumentProxy,
	field: ShownField,
): FieldValue | undefined => formOf(pdf).values.get(field.name);

/** The value the app paints itself; undefined = pdf.js draws the field. */
export const paintedValue = (
	pdf: PDFDocumentProxy,
	field: ShownField,
): FieldValue | undefined =>
	filledValue(pdf, field) ?? (isBare(field) ? originalValue(field) : undefined);

/** Pages with a field of the name, as far as they have been read. */
export function fill(
	pdf: PDFDocumentProxy,
	name: string,
	value: FieldValue,
): number[] {
	const { known, values } = formOf(pdf);
	values.set(name, value);
	return [...known].flatMap(([pageIndex, fields]) => {
		const same = fields.filter((field) => field.name === name);
		for (const field of same) {
			store(pdf, field, value);
		}
		return same.length > 0 ? [pageIndex] : [];
	});
}
