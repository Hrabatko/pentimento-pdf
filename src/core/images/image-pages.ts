// Images as PDF pages (spec 019): page size (A4 or by the image), placing the
// image, how much it may be scaled down, and writing the pages with
// @cantoo/pdf-lib. The UI only decodes and scales pixels (browser API).
import {
	concatTransformationMatrix,
	drawObject,
	PDFDocument,
	type PDFPage,
	popGraphicsState,
	pushGraphicsState,
} from "@cantoo/pdf-lib";
import { stopInheriting } from "../page-attributes.ts";
import { NO_LABEL, readPageLabels, writePageLabels } from "../page-labels.ts";
import type { EditError } from "../pdf-editing.ts";
import { fail, ok, type Result } from "../result.ts";
import {
	DEFAULT_DPI,
	displaySize,
	type ImageInfo,
	type ImageKind,
	type Orientation,
	swapsSides,
} from "./image-info.ts";

/** A4 (default) or a page exactly the size of the image. */
export type PageSizeMode = "a4" | "image";

export const PAGE_SIZE_MODES: readonly PageSizeMode[] = ["a4", "image"];

/** A saved setting is external input: unknown value = A4. */
export function parsePageSizeMode(value: unknown): PageSizeMode {
	return value === "image" ? "image" : "a4";
}

const POINTS_PER_INCH = 72;
const POINTS_PER_MM = POINTS_PER_INCH / 25.4;

/** A4 in points (portrait). */
export const A4 = { width: 210 * POINTS_PER_MM, height: 297 * POINTS_PER_MM };

/** Margin around the image on an A4 page. */
export const A4_MARGIN = 10 * POINTS_PER_MM;

/** Largest page side PDF readers accept (200 inches, PDF limit). */
const MAX_PAGE_SIDE = 14400;

/** Print quality: above this, images are scaled down (unless the user keeps the quality). */
export const PRINT_DPI = 300;

/**
 * A little above print quality is left as it is: re-encoding would cost
 * quality and time and save almost nothing.
 */
const SCALE_TOLERANCE = 1.1;

export interface Placement {
	readonly pageWidth: number;
	readonly pageHeight: number;
	/** Image rectangle on the page (points, origin bottom left). */
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

/** Natural size of the displayed image in points (by its DPI, otherwise 96 DPI). */
function naturalSize(info: ImageInfo): { width: number; height: number } {
	const { width, height } = displaySize(info);
	const dpi = info.dpi ?? { x: DEFAULT_DPI, y: DEFAULT_DPI };
	// The stated DPI belongs to the stored axes; after a 90° turn they swap.
	const [dpiX, dpiY] = swapsSides(info.orientation)
		? [dpi.y, dpi.x]
		: [dpi.x, dpi.y];
	return {
		width: (width / dpiX) * POINTS_PER_INCH,
		height: (height / dpiY) * POINTS_PER_INCH,
	};
}

/**
 * Page and image rectangle. A4: portrait or landscape by the image shape,
 * the image fits inside the margin, centred, never enlarged above its natural
 * size. By the image: the page is the natural size of the image (within the
 * PDF page size limit).
 */
export function placeImage(info: ImageInfo, mode: PageSizeMode): Placement {
	const natural = naturalSize(info);
	if (mode === "image") {
		const scale = Math.min(
			1,
			MAX_PAGE_SIDE / Math.max(natural.width, natural.height),
		);
		const width = natural.width * scale;
		const height = natural.height * scale;
		return { pageWidth: width, pageHeight: height, x: 0, y: 0, width, height };
	}
	const display = displaySize(info);
	const landscape = display.width > display.height;
	const pageWidth = landscape ? A4.height : A4.width;
	const pageHeight = landscape ? A4.width : A4.height;
	const scale = Math.min(
		1,
		(pageWidth - 2 * A4_MARGIN) / natural.width,
		(pageHeight - 2 * A4_MARGIN) / natural.height,
	);
	const width = natural.width * scale;
	const height = natural.height * scale;
	return {
		pageWidth,
		pageHeight,
		x: (pageWidth - width) / 2,
		y: (pageHeight - height) / 2,
		width,
		height,
	};
}

/**
 * Pixel size the displayed image should be scaled down to for print quality
 * (300 DPI on the page); null = it doesn't need scaling.
 */
export function printSize(
	info: ImageInfo,
	placement: Placement,
): { width: number; height: number } | null {
	const display = displaySize(info);
	const maxWidth = (placement.width / POINTS_PER_INCH) * PRINT_DPI;
	if (display.width <= maxWidth * SCALE_TOLERANCE) {
		return null;
	}
	const scale = maxWidth / display.width;
	return {
		width: Math.max(1, Math.round(display.width * scale)),
		height: Math.max(1, Math.round(display.height * scale)),
	};
}

/**
 * Few colours (e.g. a scanned text page or a diagram): such a PNG stays PNG
 * when scaled down — JPG would blur sharp edges and wouldn't be smaller.
 * Pixels are RGBA.
 */
export function hasFewColors(data: Uint8ClampedArray, limit = 256): boolean {
	const colors = new Set<number>();
	for (let i = 0; i + 3 < data.length; i += 4) {
		colors.add(
			((data[i] ?? 0) << 16) | ((data[i + 1] ?? 0) << 8) | (data[i + 2] ?? 0),
		);
		if (colors.size > limit) {
			return false;
		}
	}
	return true;
}

/**
 * Where a point of the stored image (u, v in 0–1, v upwards as in PDF image
 * space) ends up in the displayed image (s, t in 0–1, t upwards), by the EXIF
 * orientation.
 */
export function orientedPoint(
	orientation: Orientation,
	u: number,
	v: number,
): { s: number; t: number } {
	// In top-down coordinates (a, b) of the stored image.
	const a = u;
	const b = 1 - v;
	const [dx, dy] = (() => {
		switch (orientation) {
			case 1:
				return [a, b];
			case 2:
				return [1 - a, b];
			case 3:
				return [1 - a, 1 - b];
			case 4:
				return [a, 1 - b];
			case 5:
				return [b, a];
			case 6:
				return [1 - b, a];
			case 7:
				return [1 - b, 1 - a];
			case 8:
				return [b, 1 - a];
		}
	})();
	return { s: dx, t: 1 - dy };
}

/** PDF matrix (a b c d e f) drawing the stored image upright into `box`. */
export function imageMatrix(
	orientation: Orientation,
	box: Pick<Placement, "x" | "y" | "width" | "height">,
): [number, number, number, number, number, number] {
	const origin = orientedPoint(orientation, 0, 0);
	const alongU = orientedPoint(orientation, 1, 0);
	const alongV = orientedPoint(orientation, 0, 1);
	return [
		box.width * (alongU.s - origin.s),
		box.height * (alongU.t - origin.t),
		box.width * (alongV.s - origin.s),
		box.height * (alongV.t - origin.t),
		box.x + box.width * origin.s,
		box.y + box.height * origin.t,
	];
}

/** An image ready to be written as a page (already scaled down if it should be). */
export interface PageImage {
	readonly kind: ImageKind;
	readonly bytes: Uint8Array;
	readonly orientation: Orientation;
	readonly placement: Placement;
}

async function addImagePage(
	doc: PDFDocument,
	image: PageImage,
	at: number,
): Promise<PDFPage> {
	const embedded =
		image.kind === "jpeg"
			? await doc.embedJpg(image.bytes)
			: await doc.embedPng(image.bytes);
	const { placement } = image;
	const page = doc.insertPage(at, [placement.pageWidth, placement.pageHeight]);
	stopInheriting(page.node);
	const name = page.node.newXObject("Image", embedded.ref);
	page.pushOperators(
		pushGraphicsState(),
		concatTransformationMatrix(...imageMatrix(image.orientation, placement)),
		drawObject(name),
		popGraphicsState(),
	);
	return page;
}

async function saveDocument(
	doc: PDFDocument,
): Promise<Result<Uint8Array, EditError>> {
	try {
		return ok(await doc.save());
	} catch {
		return fail("save-failed");
	}
}

/** Inserts each image as a new page at `at` (in the given order). */
export async function insertImagePages(
	bytes: Uint8Array,
	images: readonly PageImage[],
	at: number,
): Promise<Result<Uint8Array, EditError>> {
	let doc: PDFDocument;
	try {
		doc = await PDFDocument.load(bytes, { updateMetadata: false });
	} catch {
		return fail("load-failed");
	}
	try {
		let position = Math.min(Math.max(at, 0), doc.getPageCount());
		const labels = readPageLabels(doc);
		for (const image of images) {
			await addImagePage(doc, image, position);
			labels?.splice(position, 0, NO_LABEL);
			position++;
		}
		writePageLabels(doc, labels);
	} catch {
		return fail("load-failed");
	}
	return saveDocument(doc);
}

/** A new document with one page per image. */
export async function createPdfFromImages(
	images: readonly PageImage[],
): Promise<Result<Uint8Array, EditError>> {
	if (images.length === 0) {
		return fail("no-pages");
	}
	try {
		// The program doesn't write itself into the document (Producer, dates).
		const doc = await PDFDocument.create({ updateMetadata: false });
		for (const [index, image] of images.entries()) {
			await addImagePage(doc, image, index);
		}
		return saveDocument(doc);
	} catch {
		return fail("load-failed");
	}
}

/** "photo.jpg" → "photo.pdf" (name of a new document from images). */
export function pdfNameForImage(imageName: string): string {
	const base = imageName.replace(/\.[^.\\/]*$/, "");
	return `${base === "" ? imageName : base}.pdf`;
}
