// Text recognition in scans (spec 008) — the part without the browser: which
// pages are scans to recognise, and writing the recognised words as an
// invisible text layer. The recognition itself (image → words) is done by the
// UI with tesseract.js; only words with their positions come here.
import fontkit from "@cantoo/fontkit";
import { PDFDocument, type PDFFont } from "@cantoo/pdf-lib";
import type { PageBox } from "../change-place.ts";
import { type Message, message } from "../i18n/index.ts";
import { isolatePageContent } from "../page-isolation.ts";
import { fail, ok, type Result } from "../result.ts";
import {
	normalizeRotation,
	type Rotation,
} from "../signature/signature-pdf.ts";
import { formatNumber } from "../text/content-stream.ts";
import { ReadingLimit, readPageText } from "../text/content-units.ts";

/** A recognised word: text and rectangle on the page (PDF coordinates). */
export interface OcrWord {
	readonly text: string;
	readonly box: PageBox;
}

export interface OcrPage {
	readonly pageIndex: number;
	readonly words: readonly OcrWord[];
}

export type OcrError = "load-failed" | "nothing-recognized";

const LOAD_OPTIONS = { updateMetadata: false } as const;

async function load(bytes: Uint8Array): Promise<PDFDocument | null> {
	try {
		return await PDFDocument.load(bytes, LOAD_OPTIONS);
	} catch {
		return null;
	}
}

/**
 * Called before each page, so that the window can react in between (finding
 * Z-046: a long document froze it for a second or two after every edit).
 * false = the result isn't needed any more.
 */
export type BetweenPages = () => Promise<boolean>;

/**
 * Pages to recognise: without text and with an image (a scan). Empty pages
 * and pages with only graphics don't count (owner's decision 2026-11-12).
 * A page whose content the app can't read is better left unrecognised.
 */
export async function findScanPages(
	bytes: Uint8Array,
	betweenPages: BetweenPages = async () => true,
): Promise<Result<number[], "load-failed" | "stopped">> {
	const doc = await load(bytes);
	if (doc === null) {
		return fail("load-failed");
	}
	const pages: number[] = [];
	const limit = new ReadingLimit();
	for (const [index, page] of doc.getPages().entries()) {
		if (!(await betweenPages())) {
			return fail("stopped");
		}
		const text = readPageText(doc, page, limit);
		// Text that can't be read (Type3) doesn't count: recognition can still
		// make such a page searchable.
		if (
			text?.lines.every(({ line }) => line.text.trim() === "") &&
			text.nestedAreas.length === 0 &&
			text.imageAreas.length > 0
		) {
			pages.push(index);
		}
	}
	return ok(pages);
}

/**
 * Font height relative to the height of the word rectangle: the rectangle from
 * recognition spans from the lowest to the highest point of the letters; for
 * Noto Sans this is roughly a font of size 0.95 × height, with the baseline
 * 20 % above the bottom.
 */
export const SIZE_RATIO = 0.95;
const BASELINE_RATIO = 0.2;

type Vector = readonly [number, number];

/**
 * Directions of a word in PDF coordinates on a page turned by /Rotate: the
 * reading direction (left to right on screen) and "up" on screen. A turned
 * scan (by the scanner, or rotated in the app, 003) shows its words upright,
 * but in the page's own coordinates they are turned — written without
 * turning, the invisible words lay across the real ones (code review
 * 2026-12-21).
 */
const DIRECTIONS: Readonly<Record<Rotation, { along: Vector; up: Vector }>> = {
	0: { along: [1, 0], up: [0, 1] },
	90: { along: [0, 1], up: [-1, 0] },
	180: { along: [-1, 0], up: [0, -1] },
	270: { along: [0, -1], up: [1, 0] },
};

interface WordPlacement {
	/** Length of the word along the reading direction. */
	readonly length: number;
	readonly height: number;
	/** Text matrix: at the start of the baseline, turned with the page. */
	readonly matrix: readonly [number, number, number, number, number, number];
}

/** Where and how a word is written on a page with the given rotation. */
export function wordPlacement(box: PageBox, rotation: Rotation): WordPlacement {
	const [x0, y0, x1, y1] = box;
	const { along, up } = DIRECTIONS[rotation];
	const turned = rotation === 90 || rotation === 270;
	const length = turned ? y1 - y0 : x1 - x0;
	const height = turned ? x1 - x0 : y1 - y0;
	// The corner at the start of the word and at its bottom (as seen on screen).
	const first = (axis: 0 | 1, low: number, high: number): number => {
		const direction = along[axis] !== 0 ? along[axis] : up[axis];
		return direction > 0 ? low : high;
	};
	const rise = height * BASELINE_RATIO;
	return {
		length,
		height,
		matrix: [
			along[0],
			along[1],
			up[0],
			up[1],
			first(0, x0, x1) + up[0] * rise,
			first(1, y0, y1) + up[1] * rise,
		],
	};
}

/**
 * Operations writing one invisible word: stretched (Tz) to the length it has in
 * the picture, so that selection matches; `ending` = what comes after it.
 * "" = there is nothing to write.
 */
export function wordOperations(
	fontName: string,
	font: PDFFont,
	word: string,
	size: number,
	length: number,
	matrix: readonly number[],
	ending = " ",
): string {
	const text = word.trim();
	const natural = text === "" ? 0 : font.widthOfTextAtSize(text, size);
	if (natural <= 0) {
		return "";
	}
	const scale = (100 * Math.max(length, 1)) / natural;
	return [
		`/${fontName} ${formatNumber(size)} Tf ${formatNumber(scale)} Tz`,
		`${matrix.map(formatNumber).join(" ")} Tm`,
		`${font.encodeText(text + ending).toString()} Tj`,
	].join("\n");
}

/**
 * Adds an invisible text layer to the recognised pages (text rendering mode 3
 * — the text is not drawn but can be searched and selected; ISO 32000-1
 * section 9.3.6). Every word sits in its place and is stretched (Tz) to the
 * width of the word in the scan so that selection matches. The original page
 * content stays unchanged; the layer is added as additional page content.
 */
export async function addTextLayer(
	bytes: Uint8Array,
	pages: readonly OcrPage[],
	fontBytes: Uint8Array,
): Promise<Result<Uint8Array, OcrError>> {
	const recognized = pages.filter((page) =>
		page.words.some((word) => word.text.trim() !== ""),
	);
	if (recognized.length === 0) {
		return fail("nothing-recognized");
	}
	const doc = await load(bytes);
	if (doc === null) {
		return fail("load-failed");
	}
	doc.registerFontkit(fontkit);
	const font = await doc.embedFont(fontBytes, { subset: true });
	for (const { pageIndex, words } of recognized) {
		if (pageIndex < 0 || pageIndex >= doc.getPageCount()) {
			return fail("load-failed");
		}
		const page = doc.getPage(pageIndex);
		const rotation = normalizeRotation(page.getRotation().angle);
		// A transformation the scan leaves set (e.g. "cm" without q … Q) must not
		// apply to the words.
		isolatePageContent(page);
		const name = page.node.newFontDictionary("OCR", font.ref).decodeText();
		const operations: string[] = ["q", "BT", "3 Tr"];
		for (const word of words) {
			const { length, height, matrix } = wordPlacement(word.box, rotation);
			operations.push(
				wordOperations(
					name,
					font,
					word.text,
					Math.max(height * SIZE_RATIO, 1),
					length,
					matrix,
				),
			);
		}
		operations.push("ET", "Q");
		page.node.addContentStream(
			doc.context.register(doc.context.flateStream(operations.join("\n"))),
		);
	}
	try {
		return ok(await doc.save());
	} catch {
		return fail("load-failed");
	}
}

/** Why the "Recognise text" button is not active (008). */
export const NO_SCAN_MESSAGE: Message = message("ocr.noScans");

/** Message after successful recognition. */
export function ocrDoneMessage(pagesDescription: string): Message {
	return message("ocr.done", { pages: pagesDescription });
}

/** Message for a recognition error. */
export function ocrErrorMessage(error: OcrError): Message {
	switch (error) {
		case "nothing-recognized":
			return message("ocr.nothingRecognized");
		case "load-failed":
			return message("ocr.writeFailed");
	}
}
