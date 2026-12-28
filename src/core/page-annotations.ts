// Form fields and comments on a page (spec 023). They lie above the page
// content and the app only shows them: a double click on them must say so, and
// new text placed under a field may not be seen.
import {
	PDFArray,
	type PDFDict,
	PDFName,
	PDFNumber,
	type PDFPage,
} from "@cantoo/pdf-lib";
import { annotationsOf, fieldValue, numbersIn } from "./forms/field-dicts.ts";
import { dictIn } from "./text/fonts.ts";
import { type Box, boxAround } from "./text/geometry.ts";

export interface AnnotationArea {
	readonly kind: "field" | "comment";
	readonly box: Box;
	/**
	 * It shows its own text, so a double click means it. The others (a stamp, a
	 * note icon) may lie over a line of the page that can be edited.
	 */
	readonly hasText: boolean;
}

/** Flags of an annotation nobody sees: Hidden, NoView (ISO 32000-1, 12.5.3). */
const HIDDEN = 0x02 | 0x20;

/** Comments with something to click on; the others only mark the text. */
const COMMENTS: ReadonlyMap<string, { hasText: boolean }> = new Map([
	["FreeText", { hasText: true }],
	["Stamp", { hasText: false }],
	["Text", { hasText: false }],
]);

/** Overlap that isn't worth a warning (points): the space around letters. */
const TOLERANCE = 2;

const name = (text: string): PDFName => PDFName.of(text);

function boxOf(dict: PDFDict): Box | null {
	const rect = dict.lookup(name("Rect"));
	const numbers = (rect instanceof PDFArray ? rect.asArray() : [])
		.map((item) => dict.context.lookup(item))
		.map((item) => (item instanceof PDFNumber ? item.asNumber() : Number.NaN));
	const [x0, y0, x1, y1] = numbers;
	if (
		x0 === undefined ||
		y0 === undefined ||
		x1 === undefined ||
		y1 === undefined ||
		!numbers.every(Number.isFinite)
	) {
		return null;
	}
	// The corners may be given in any order.
	const box = boxAround([
		[x0, y0],
		[x1, y1],
	]);
	return box[2] > box[0] && box[3] > box[1] ? box : null;
}

function areaOf(dict: PDFDict): AnnotationArea | null {
	const flags = dict.lookup(name("F"));
	const box = boxOf(dict);
	const subtype = dict.lookup(name("Subtype"));
	if (
		box === null ||
		!(subtype instanceof PDFName) ||
		(flags instanceof PDFNumber && (flags.asNumber() & HIDDEN) !== 0)
	) {
		return null;
	}
	if (subtype === name("Widget")) {
		return { kind: "field", box, hasText: true };
	}
	const comment = COMMENTS.get(subtype.decodeText());
	return comment === undefined ? null : { kind: "comment", box, ...comment };
}

/** Visible form fields and comments of the page, the topmost first. */
export function annotationAreas(page: PDFPage): AnnotationArea[] {
	return annotationsOf(page)
		.map(areaOf)
		.filter((area) => area !== null)
		.reverse();
}

/** The field or comment at the point (page coordinates), or null. */
export function annotationAt(
	areas: readonly AnnotationArea[],
	x: number,
	y: number,
): AnnotationArea | null {
	return (
		areas.find(
			({ box: [x0, y0, x1, y1] }) => x >= x0 && x <= x1 && y >= y0 && y <= y1,
		) ?? null
	);
}

/**
 * An empty place to sign with a certificate is where a picture of the signature
 * belongs (026); without a background it covers nothing.
 */
const isPlaceToSign = (dict: PDFDict): boolean =>
	fieldValue(dict, "FT") === name("Sig") &&
	fieldValue(dict, "V") === undefined &&
	(numbersIn(dictIn(dict, "MK")?.lookup(name("BG"))) ?? []).length === 0;

/**
 * Does the box lie under a form field? The field is drawn above the page
 * content, so with its own background it covers what is written there.
 */
export function isUnderField(page: PDFPage, [x0, y0, x1, y1]: Box): boolean {
	return annotationsOf(page)
		.filter((dict) => !isPlaceToSign(dict))
		.map(areaOf)
		.filter((area) => area !== null)
		.some(
			({ kind, box }) =>
				kind === "field" &&
				Math.min(x1, box[2]) - Math.max(x0, box[0]) > TOLERANCE &&
				Math.min(y1, box[3]) - Math.max(y0, box[1]) > TOLERANCE,
		);
}
