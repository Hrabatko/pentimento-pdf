// Transparency of drawing, set by the gs operator from a named dictionary in
// the resources (ISO 32000-1, 8.4.5 and 11.6.4).
import { PDFArray, type PDFDict, PDFName, PDFNumber } from "@cantoo/pdf-lib";
import { dictIn } from "./fonts.ts";

export interface Transparency {
	/** Opacity of fills and of outlines, 0–1. */
	readonly fill: number;
	readonly stroke: number;
	readonly blend: string;
	/** Which mask the drawing goes through; "" = none. */
	readonly mask: string;
}

export const OPAQUE: Transparency = {
	fill: 1,
	stroke: 1,
	blend: "Normal",
	mask: "",
};

/** What the named graphics state changes; the rest stays as it was. */
export function readTransparency(
	resources: PDFDict | undefined,
	stateName: string,
): Partial<Transparency> {
	const state = dictIn(dictIn(resources, "ExtGState"), stateName);
	const change: { -readonly [K in keyof Transparency]?: Transparency[K] } = {};
	const fill = state?.lookup(PDFName.of("ca"));
	if (fill instanceof PDFNumber) {
		change.fill = fill.asNumber();
	}
	const stroke = state?.lookup(PDFName.of("CA"));
	if (stroke instanceof PDFNumber) {
		change.stroke = stroke.asNumber();
	}
	// More modes = the first one the reader knows.
	const given = state?.lookup(PDFName.of("BM"));
	const blend = given instanceof PDFArray ? given.lookup(0) : given;
	if (blend instanceof PDFName) {
		const mode = blend.decodeText();
		change.blend = mode === "Compatible" ? "Normal" : mode;
	}
	const mask = state?.get(PDFName.of("SMask"));
	if (mask !== undefined) {
		const none = state?.lookup(PDFName.of("SMask")) === PDFName.of("None");
		change.mask = none ? "" : mask.toString();
	}
	return change;
}
