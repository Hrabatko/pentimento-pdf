// Attributes a page may inherit from the group it lies in (ISO 32000-1,
// 7.7.3.4): size, rotation and resources such as fonts. A page moved into
// another group would take over the values of that group, so its own ones are
// written into the page itself (code review 2026-12-23).
import {
	PDFName,
	PDFNumber,
	type PDFObject,
	type PDFPage,
	type PDFPageLeaf,
} from "@cantoo/pdf-lib";
import { type Box, boxAround, intersect } from "./text/geometry.ts";

const RESOURCES = PDFName.of("Resources");
const MEDIA_BOX = PDFName.of("MediaBox");
const CROP_BOX = PDFName.of("CropBox");
const ROTATE = PDFName.of("Rotate");

/** Letter size, which viewers use for a page without any size. */
const DEFAULT_MEDIA_BOX = [0, 0, 612, 792];

/** The part of the page a reader shows; null = it can't be read. */
export function visibleArea(page: PDFPage): Box | null {
	try {
		const [media, crop] = [page.getMediaBox(), page.getCropBox()].map(
			// The corners may be given in any order.
			({ x, y, width, height }) =>
				boxAround([
					[x, y],
					[x + width, y + height],
				]),
		);
		return intersect(media ?? null, crop ?? null);
	} catch {
		return null;
	}
}

/** Writes inherited attributes into the page (before it leaves its group). */
export function keepInherited(page: PDFPageLeaf): void {
	for (const key of [RESOURCES, MEDIA_BOX, CROP_BOX, ROTATE]) {
		const value = page.getInheritableAttribute(key);
		if (value !== undefined) {
			page.set(key, value);
		}
	}
}

/**
 * Attributes a page placed into a group doesn't have itself get their default
 * values, so that it takes nothing over from the group.
 */
export function stopInheriting(page: PDFPageLeaf): void {
	const defaults: ReadonlyArray<readonly [PDFName, () => PDFObject]> = [
		[RESOURCES, () => page.context.obj({})],
		[MEDIA_BOX, () => page.context.obj(DEFAULT_MEDIA_BOX)],
		// The visible part of the page is the whole page.
		[
			CROP_BOX,
			() =>
				page.lookup(MEDIA_BOX)?.clone(page.context) ??
				page.context.obj(DEFAULT_MEDIA_BOX),
		],
		[ROTATE, () => PDFNumber.of(0)],
	];
	for (const [key, value] of defaults) {
		if (!page.has(key) && page.getInheritableAttribute(key) !== undefined) {
			page.set(key, value());
		}
	}
}
