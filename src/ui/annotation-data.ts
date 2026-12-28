// Fields and comments of a page as pdf.js reads them (023). The library gives
// them without types, so they are checked here instead of trusted.
import {
	AnnotationType,
	type PDFDocumentProxy,
	type PDFPageProxy,
} from "pdfjs-dist";
import { isBare } from "../core/forms/shown-field.ts";
import { filledValue as filledSince, formOn } from "./forms/filled-fields.ts";

export interface AnnotationData {
	readonly id: string;
	readonly type: number;
	/** Rectangle on the page [x0, y0, x1, y1]. */
	readonly rect: readonly [number, number, number, number];
	/** Is there a ready-made picture of it in the file? */
	readonly hasAppearance: boolean;
	/** Nobody is meant to see it. */
	readonly hidden: boolean;
	readonly author: string;
	readonly text: string;
	/** Value of a text field or a list; null = something else. */
	readonly value: string | readonly string[] | null;
}

/** Bits of the /F entry: Hidden and NoView (ISO 32000-1, 12.5.3). */
const HIDDEN_FLAGS = 0x02 | 0x20;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function textOf(value: unknown): string {
	return isRecord(value) && typeof value["str"] === "string"
		? value["str"]
		: "";
}

function filledValue(data: Record<string, unknown>): AnnotationData["value"] {
	const { fieldType, fieldValue } = data;
	if (fieldType !== "Tx" && fieldType !== "Ch") {
		return null;
	}
	if (typeof fieldValue === "string") {
		return fieldValue === "" ? null : fieldValue;
	}
	const items = Array.isArray(fieldValue)
		? fieldValue.filter((item) => typeof item === "string")
		: [];
	return items.length === 0 ? null : items;
}

function annotationData(data: unknown): AnnotationData | null {
	if (!isRecord(data)) {
		return null;
	}
	const { id, annotationType, rect, annotationFlags } = data;
	if (
		typeof id !== "string" ||
		typeof annotationType !== "number" ||
		!Array.isArray(rect)
	) {
		return null;
	}
	const [x0, y0, x1, y1] = rect.map(Number);
	if (
		x0 === undefined ||
		y0 === undefined ||
		x1 === undefined ||
		y1 === undefined
	) {
		return null;
	}
	const flags = typeof annotationFlags === "number" ? annotationFlags : 0;
	return {
		id,
		type: annotationType,
		rect: [x0, y0, x1, y1],
		hasAppearance: data["hasAppearance"] === true,
		hidden: (flags & HIDDEN_FLAGS) !== 0,
		author: textOf(data["titleObj"]),
		text: textOf(data["contentsObj"]),
		value: filledValue(data),
	};
}

export async function annotationsOf(
	page: PDFPageProxy,
): Promise<AnnotationData[]> {
	const list: unknown[] = await page.getAnnotations();
	return list.map(annotationData).filter((data) => data !== null);
}

/** Prepared pages of a document (0-based) and those that are still waiting. */
const prepared = new WeakMap<PDFDocumentProxy, Map<number, Promise<boolean>>>();

async function infoOf(pdf: PDFDocumentProxy): Promise<Record<string, unknown>> {
	const { info } = await pdf.getMetadata();
	const facts: unknown = info;
	return isRecord(facts) ? facts : {};
}

/**
 * The pages have no fields and only say that the form (dynamic XFA, ISO
 * 32000-1, 12.7.8) is to be opened in Adobe Reader (026). Asked of pdf.js,
 * because such forms are often protected and the core can't read them.
 */
export async function needsAdobe(pdf: PDFDocumentProxy): Promise<boolean> {
	if ((await infoOf(pdf))["IsXFAPresent"] !== true) {
		return false;
	}
	for (let pageIndex = 0; pageIndex < pdf.numPages; pageIndex++) {
		if ((await formOn(pdf, pageIndex)).fields.length > 0) {
			return false;
		}
	}
	return true;
}

const forms = new WeakMap<PDFDocumentProxy, Promise<boolean>>();

/** Most documents have no form; nothing at all is prepared for them. */
export function hasForm(pdf: PDFDocumentProxy): Promise<boolean> {
	const known = forms.get(pdf);
	if (known !== undefined) {
		return known;
	}
	const pending = infoOf(pdf).then(
		(info) => info["IsAcroFormPresent"] === true,
	);
	forms.set(pdf, pending);
	return pending;
}

async function storeValues(
	pdf: PDFDocumentProxy,
	pageIndex: number,
): Promise<boolean> {
	if (!(await hasForm(pdf))) {
		return false;
	}
	const page = await pdf.getPage(pageIndex + 1);
	const missing = (await annotationsOf(page)).filter(
		({ type, hasAppearance, value }) =>
			type === AnnotationType.WIDGET && !hasAppearance && value !== null,
	);
	for (const { id, value } of missing) {
		pdf.annotationStorage.setValue(id, { value });
	}
	// Also the fields the app paints itself (026), but not empty frames: drawn by
	// both they look the same, so the page needn't be drawn again.
	const isPainted = (await formOn(pdf, pageIndex)).fields.some(
		(field) =>
			filledSince(pdf, field) !== undefined ||
			(isBare(field) &&
				((field.kind === "choice" && field.isList) ||
					(field.kind === "text" && field.text !== ""))),
	);
	return missing.length > 0 || isPainted;
}

/**
 * Some programs write only the value of a field into the file, without a
 * picture of it. pdf.js draws such a value (the page and the thumbnail) when it
 * is in the storage of field values. Nothing is written into the document.
 * Page by page: a long form would otherwise open slowly. Returns whether there
 * was such a value on the page.
 */
export function prepareValues(
	pdf: PDFDocumentProxy,
	pageIndex: number,
): Promise<boolean> {
	const pages = prepared.get(pdf) ?? new Map<number, Promise<boolean>>();
	prepared.set(pdf, pages);
	const known = pages.get(pageIndex);
	if (known !== undefined) {
		return known;
	}
	// A damaged field must not stop the page from being shown; it is then drawn
	// the way it is in the file. Also the document may be closed meanwhile.
	const pending = storeValues(pdf, pageIndex).catch(() => false);
	pages.set(pageIndex, pending);
	return pending;
}
