// Takes out what lies under the black places of one page (spec 027), except for
// the text: pictures get the black directly in them, drawings go away.
import type { PDFDocument, PDFObject } from "@cantoo/pdf-lib";
import type { Layers } from "../page-layers.ts";
import type { DrawnUnit, PageUnits } from "../text/content-units.ts";
import type { Box } from "../text/geometry.ts";
import { drawingsUnder } from "./drawings.ts";
import {
	blacken,
	isBlack,
	isStencil,
	type PictureTool,
	readPicture,
	writePicture,
} from "./pictures.ts";

/** What changes in one content. */
export interface BlackedOut {
	/** Operations to be left out. */
	readonly left: ReadonlySet<number>;
	/** What to draw instead of the pictures; null = nothing. */
	readonly pictures: ReadonlyMap<number, PDFObject | null>;
}

/** null = the page can't be cleaned part by part. */
export async function blackOut(
	doc: PDFDocument,
	units: PageUnits,
	boxes: readonly Box[],
	layers: Layers,
	tool: PictureTool,
): Promise<ReadonlyMap<DrawnUnit, BlackedOut> | null> {
	const found = drawingsUnder(units, boxes, layers);
	if (found === null) {
		return null;
	}
	const pictures = new Map<DrawnUnit, Map<number, PDFObject | null>>();
	for (const { drawn, index, picture, isWhole } of found.pictures) {
		const inUnit = pictures.get(drawn) ?? new Map();
		pictures.set(drawn, inUnit);
		if (isWhole) {
			inUnit.set(index, null);
			continue;
		}
		const { image, ctm } = picture;
		const stencil = isStencil(image);
		const pixels = await readPicture(image, tool);
		if (pixels === null) {
			return null;
		}
		if (blacken(pixels, ctm, boxes, stencil)) {
			inUnit.set(index, await writePicture(doc, pixels, stencil, tool));
		}
	}
	return new Map(
		units.units.map((drawn) => [
			drawn,
			{
				left: found.left.get(drawn) ?? new Set(),
				pictures: pictures.get(drawn) ?? new Map(),
			},
		]),
	);
}

const CURVES = new Set(["c", "v", "y"]);

/** Reads a finished page again: is there really nothing but black? */
export async function isBlackedOut(
	units: PageUnits,
	boxes: readonly Box[],
	layers: Layers,
	tool: PictureTool,
): Promise<boolean> {
	const found = drawingsUnder(units, boxes, layers);
	if (
		found === null ||
		// The black itself is drawn as rectangles.
		[...found.left].some(([{ unit }, left]) =>
			[...left].some((index) =>
				CURVES.has(unit.operations[index]?.operator ?? ""),
			),
		)
	) {
		return false;
	}
	for (const { picture } of found.pictures) {
		const pixels = await readPicture(picture.image, tool);
		if (
			pixels === null ||
			!isBlack(pixels, picture.ctm, boxes, isStencil(picture.image))
		) {
			return false;
		}
	}
	return true;
}
