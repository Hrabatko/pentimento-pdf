// Reading form fields straight from the document (ISO 32000-1, 12.7): their boxes
// on pages, inherited values and pictures. pdf-lib's own form is not used, because
// opening it changes the document (it throws the XFA description away).
import {
	PDFArray,
	PDFContentStream,
	PDFDict,
	PDFHexString,
	PDFName,
	PDFNumber,
	type PDFObject,
	type PDFPage,
	PDFRawStream,
	PDFRef,
	PDFString,
} from "@cantoo/pdf-lib";
import { dictIn } from "../text/fonts.ts";
import { type Box, boxAround } from "../text/geometry.ts";

const name = (text: string): PDFName => PDFName.of(text);

/** The page's annotations, whatever is wrong in the list. */
export function annotationsOf(page: PDFPage): PDFDict[] {
	const list = page.node.lookup(name("Annots"));
	return list instanceof PDFArray
		? list
				.asArray()
				.map((item) => page.node.context.lookup(item))
				.filter((item) => item instanceof PDFDict)
		: [];
}

export const isWidget = (annotation: PDFDict): boolean =>
	annotation.lookup(name("Subtype")) === name("Widget");

/** The value of the field, which its box may take over from the fields above. */
export function fieldValue(field: PDFDict, key: string): PDFObject | undefined {
	const visited = new Set<PDFDict>();
	let current: PDFObject | undefined = field;
	while (current instanceof PDFDict && !visited.has(current)) {
		const value = current.lookup(name(key));
		if (value !== undefined) {
			return value;
		}
		visited.add(current);
		current = current.lookup(name("Parent"));
	}
	return undefined;
}

/** The text of a string; empty when it isn't one. */
export const textIn = (value: PDFObject | undefined): string =>
	value instanceof PDFString || value instanceof PDFHexString
		? value.decodeText()
		: "";

/** The full name of a field: names from the top one joined by dots (12.7.3.2). */
export function fieldName(widget: PDFDict): string {
	const parts: string[] = [];
	const visited = new Set<PDFDict>();
	let current: PDFObject | undefined = widget;
	while (current instanceof PDFDict && !visited.has(current)) {
		const part = current.lookup(name("T"));
		if (part instanceof PDFString || part instanceof PDFHexString) {
			parts.unshift(part.decodeText());
		}
		visited.add(current);
		current = current.lookup(name("Parent"));
	}
	return parts.join(".");
}

/** How pdf.js names the object. */
export const pdfJsId = (ref: PDFRef): string =>
	ref.generationNumber === 0
		? `${ref.objectNumber}R`
		: `${ref.objectNumber}R${ref.generationNumber}`;

export const numberOf = (value: PDFObject | undefined): number =>
	value instanceof PDFNumber ? value.asNumber() : 0;

export function numbersIn(value: PDFObject | undefined): number[] | null {
	if (!(value instanceof PDFArray)) {
		return null;
	}
	const numbers = Array.from({ length: value.size() }, (_, i) => {
		const item = value.lookup(i);
		return item instanceof PDFNumber ? item.asNumber() : Number.NaN;
	});
	return numbers.every(Number.isFinite) ? numbers : null;
}

export function boxIn(value: PDFObject | undefined): Box | null {
	const [x0, y0, x1, y1] = numbersIn(value) ?? [];
	return x0 === undefined ||
		y0 === undefined ||
		x1 === undefined ||
		y1 === undefined
		? null
		: boxAround([
				[x0, y0],
				[x1, y1],
			]);
}

/** The picture of the field in its present state; null = there is none. */
export function appearanceOf(widget: PDFDict): PDFRef | null {
	const normal = dictIn(widget, "AP")?.get(name("N"));
	const object = widget.context.lookup(normal);
	if (!(object instanceof PDFDict)) {
		return normal instanceof PDFRef && isStream(object) ? normal : null;
	}
	const state = widget.lookup(name("AS"));
	const picture = state instanceof PDFName ? object.get(state) : undefined;
	return picture instanceof PDFRef && isStream(widget.context.lookup(picture))
		? picture
		: null;
}

export const isStream = (value: PDFObject | undefined): boolean =>
	value instanceof PDFRawStream || value instanceof PDFContentStream;
