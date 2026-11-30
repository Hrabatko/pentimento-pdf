// Adding new text to a page (spec 020, batch 1): the text is written into the
// page content as ordinary document text (not an annotation), with an
// embedded subset of a Noto font. It is wrapped in a marked-content sequence
// /PentimentoText (ISO 32000-1, section 14.6), so that the program can find
// it again (moving and deleting, later batches); other readers ignore the tag.
import fontkit from "@cantoo/fontkit";
import { PDFDocument } from "@cantoo/pdf-lib";
import { fail, ok, type Result } from "../result.ts";
import {
	normalizeRotation,
	type Rotation,
	wrapOnce,
} from "../signature/signature-pdf.ts";
import { formatNumber, hexString } from "./content-stream.ts";
import type { Box } from "./content-units.ts";
import type { FontStyle } from "./fonts.ts";
import type { FallbackFontLoader, TextEditError } from "./text-edit.ts";

/** Colour as red, green, blue in 0–1. */
export type Rgb = readonly [number, number, number];

export interface TextFormat {
	readonly size: number;
	readonly color: Rgb;
	readonly style: FontStyle;
}

/** Format of new text until the format bar exists (batch 2): Noto Sans 11 pt black. */
export const DEFAULT_TEXT_FORMAT: TextFormat = {
	size: 11,
	color: [0, 0, 0],
	style: { serif: false, bold: false, italic: false },
};

/** Distance between baselines of lines, as a multiple of the font size. */
export const LINE_HEIGHT = 1.2;

/**
 * Height above the baseline the first line takes, as a multiple of the font
 * size: the clicked point is the top of the first line (where capitals start).
 */
export const ASCENT = 0.8;

/** Descent below the baseline (for the text rectangle). */
const DESCENT = 0.25;

/** Marked-content tag of added text. */
export const ADDED_TEXT_TAG = "PentimentoText";

export interface NewText {
	readonly pageIndex: number;
	/** Where the user clicked (page coordinates): top left of the first line as seen. */
	readonly at: readonly [number, number];
	/** Lines separated by a line break. */
	readonly text: string;
	readonly format: TextFormat;
	/** Unique identification of the added text (in the marker). */
	readonly id: string;
}

export interface AddedText {
	readonly bytes: Uint8Array;
	/** Rectangle of the text on the page (for Undo/Redo, 009). */
	readonly box: Box;
}

/** Lines of the text to add; trailing empty lines are dropped. */
export function textLines(text: string): string[] {
	const lines = text.replace(/\r\n?/g, "\n").split("\n");
	while (lines.length > 0 && (lines.at(-1) ?? "").trim() === "") {
		lines.pop();
	}
	return lines;
}

/**
 * Direction of text that reads horizontally for the user on a page rotated by
 * `rotation` (clockwise when displayed): the text is turned the same angle the
 * other way (counterclockwise in PDF space).
 */
function directions(rotation: Rotation): {
	along: readonly [number, number];
	down: readonly [number, number];
} {
	switch (rotation) {
		case 0:
			return { along: [1, 0], down: [0, -1] };
		case 90:
			return { along: [0, 1], down: [1, 0] };
		case 180:
			return { along: [-1, 0], down: [0, 1] };
		case 270:
			return { along: [0, -1], down: [-1, 0] };
	}
}

/** Start of line `index` (baseline, page coordinates). */
export function lineOrigin(
	at: readonly [number, number],
	size: number,
	rotation: Rotation,
	index: number,
): [number, number] {
	const { down } = directions(rotation);
	const distance = (ASCENT + index * LINE_HEIGHT) * size;
	return [at[0] + down[0] * distance, at[1] + down[1] * distance];
}

/** Text matrix of a line starting at `origin`. */
export function lineMatrix(
	origin: readonly [number, number],
	rotation: Rotation,
): [number, number, number, number, number, number] {
	const { along } = directions(rotation);
	// Columns: the text's x axis along the line, its y axis "up" for the user.
	return [along[0], along[1], -along[1], along[0], origin[0], origin[1]];
}

/** Rectangle of the whole text on the page (from the clicked point). */
export function addedTextBox(
	at: readonly [number, number],
	size: number,
	rotation: Rotation,
	widths: readonly number[],
): Box {
	const { along, down } = directions(rotation);
	const width = Math.max(0, ...widths);
	const height = (ASCENT + (widths.length - 1) * LINE_HEIGHT + DESCENT) * size;
	const corners = [
		at,
		[at[0] + along[0] * width, at[1] + along[1] * width],
		[at[0] + down[0] * height, at[1] + down[1] * height],
		[
			at[0] + along[0] * width + down[0] * height,
			at[1] + along[1] * width + down[1] * height,
		],
	] as const;
	const xs = corners.map(([x]) => x);
	const ys = corners.map(([, y]) => y);
	return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** A PDF literal string with only safe characters (the marker's id). */
function markerId(id: string): string {
	return id.replace(/[^A-Za-z0-9-]/g, "");
}

function hexToBytes(hex: string): Uint8Array {
	const digits = hex.replace(/[<>\s]/g, "");
	const out = new Uint8Array(digits.length / 2);
	for (let i = 0; i < out.length; i++) {
		out[i] = Number.parseInt(digits.slice(2 * i, 2 * i + 2), 16);
	}
	return out;
}

/**
 * Writes new text onto a page. Empty text (or only spaces) is not added. On
 * error the document doesn't change.
 */
export async function addText(
	bytes: Uint8Array,
	added: NewText,
	loadFont: FallbackFontLoader,
): Promise<Result<AddedText, TextEditError>> {
	const lines = textLines(added.text);
	if (lines.every((line) => line.trim() === "")) {
		return fail({ kind: "empty-text" });
	}
	let doc: PDFDocument;
	try {
		doc = await PDFDocument.load(bytes, { updateMetadata: false });
	} catch {
		return fail({ kind: "load-failed" });
	}
	if (added.pageIndex < 0 || added.pageIndex >= doc.getPageCount()) {
		return fail({ kind: "load-failed" });
	}
	const { size, color, style } = added.format;
	if (!(size > 0) || !color.every((c) => c >= 0 && c <= 1)) {
		return fail({ kind: "load-failed" });
	}
	try {
		const page = doc.getPage(added.pageIndex);
		const rotation = normalizeRotation(page.getRotation().angle);
		doc.registerFontkit(fontkit);
		const font = await doc.embedFont(await loadFont(style), { subset: true });
		const fontName = page.node.newFontDictionary("Noto", font.ref).decodeText();
		const widths = lines.map((line) => font.widthOfTextAtSize(line, size));
		const shown = lines.flatMap((line, index) =>
			line === ""
				? []
				: [
						`${lineMatrix(lineOrigin(added.at, size, rotation, index), rotation)
							.map(formatNumber)
							.join(" ")} Tm`,
						`${hexString(hexToBytes(font.encodeText(line).toString()))} Tj`,
					],
		);
		const content = [
			"q",
			`/${ADDED_TEXT_TAG} <</Id (${markerId(added.id)})>> BDC`,
			`${color.map(formatNumber).join(" ")} rg`,
			"BT",
			`/${fontName} ${formatNumber(size)} Tf`,
			...shown,
			"ET",
			"EMC",
			"Q",
		].join("\n");
		// The page's own content may leave a transformation set: wrap it once.
		wrapOnce(page);
		page.node.addContentStream(
			doc.context.register(doc.context.flateStream(content)),
		);
		return ok({
			bytes: await doc.save(),
			box: addedTextBox(added.at, size, rotation, widths),
		});
	} catch {
		return fail({ kind: "load-failed" });
	}
}
