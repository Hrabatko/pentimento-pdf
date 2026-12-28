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
	type ShownAction,
	type ShownField,
	shownAction,
	shownField,
} from "../../core/forms/shown-field.ts";

interface PageForm {
	readonly fields: readonly ShownField[];
	/** Buttons and places to sign. */
	readonly actions: readonly ShownAction[];
}

interface Form {
	/** By the page index; `known` holds those already read. */
	readonly pages: Map<number, Promise<PageForm>>;
	readonly known: Map<number, PageForm>;
	readonly values: Map<string, FieldValue>;
	/** Texts of the buttons by their ids; pdf.js doesn't give them. */
	captions: ReadonlyMap<string, string>;
}

const forms = new WeakMap<PDFDocumentProxy, Form>();

function formOf(pdf: PDFDocumentProxy): Form {
	const known = forms.get(pdf);
	if (known !== undefined) {
		return known;
	}
	const form: Form = {
		pages: new Map(),
		known: new Map(),
		values: new Map(),
		captions: new Map(),
	};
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

/** The form on the page; fields the app paints aren't drawn by pdf.js. */
export function formOn(
	pdf: PDFDocumentProxy,
	pageIndex: number,
): Promise<PageForm> {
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
			const form: PageForm = {
				fields,
				actions: annotations
					.map(shownAction)
					.filter((action) => action !== null),
			};
			known.set(pageIndex, form);
			for (const field of fields) {
				const value = values.get(field.name);
				if (value !== undefined) {
					store(pdf, field, value);
				} else if (isBare(field)) {
					// In some forms pdf.js would draw it too, a list a bit elsewhere.
					store(pdf, field, originalValue(field));
				}
			}
			return form;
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

export function setCaptions(
	pdf: PDFDocumentProxy,
	captions: ReadonlyMap<string, string>,
): void {
	formOf(pdf).captions = captions;
}

/** The text of a button the app paints; null = the file has a picture of it. */
export const paintedCaption = (
	pdf: PDFDocumentProxy,
	{ id, hasPicture }: ShownAction,
): string | null => (hasPicture ? null : (formOf(pdf).captions.get(id) ?? ""));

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
	return [...known].flatMap(([pageIndex, { fields }]) => {
		const same = fields.filter((field) => field.name === name);
		for (const field of same) {
			store(pdf, field, value);
		}
		return same.length > 0 ? [pageIndex] : [];
	});
}
