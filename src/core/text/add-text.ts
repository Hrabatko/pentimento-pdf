// Adding new text to a page (spec 020, batch 1): the text is written into the
// page content as ordinary document text (not an annotation), with an
// embedded subset of a Noto font. It is wrapped in a marked-content sequence
// /PentimentoText (ISO 32000-1, section 14.6), so that the program can find
// it again (moving and deleting, later batches); other readers ignore the tag.
import fontkit from "@cantoo/fontkit";
import { PDFDocument, type PDFFont, type PDFPage } from "@cantoo/pdf-lib";
import { joinMessages, type Message, message } from "../i18n/index.ts";
import { isUnderField } from "../page-annotations.ts";
import { visibleArea } from "../page-attributes.ts";
import { isolatePageContent } from "../page-isolation.ts";
import { fail, ok, type Result } from "../result.ts";
import {
	normalizeRotation,
	type Rotation,
} from "../signature/signature-pdf.ts";
import { formatNumber, hexString } from "./content-stream.ts";
import { readPageText } from "./content-units.ts";
import { charactersOf, codesIn } from "./font-characters.ts";
import type { FontInfo } from "./fonts.ts";
import { type Box, type Matrix, overflow, SEEN_OVERFLOW } from "./geometry.ts";
import { encodeWithFont, setFont } from "./line-rewrite.ts";
import type { FallbackFontLoader, TextEditError } from "./text-edit.ts";
import type { TextFormat } from "./text-format.ts";

export { DEFAULT_TEXT_FORMAT, type TextFormat } from "./text-format.ts";

/** Distance between baselines of lines, as a multiple of the font size. */
export const LINE_HEIGHT = 1.2;

/**
 * Height above the baseline the first line takes, as a multiple of the font
 * size: the clicked point is the top of the first line (where capitals start).
 */
export const ASCENT = 0.8;

/** Descent below the baseline (for the text rectangle). */
const DESCENT = 0.25;

/**
 * Underline below the baseline and its thickness, as multiples of the font
 * size (close to what common fonts declare in their own metrics).
 */
export const UNDERLINE_OFFSET = 0.1;
export const UNDERLINE_THICKNESS = 0.05;

/** Marked-content tag of added text. */
export const ADDED_TEXT_TAG = "PentimentoText";

/** Marked-content tag of the underline of one line (inside added text). */
export const UNDERLINE_TAG = "PentimentoUnderline";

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
	readonly placement: Placement;
}

/** What may make an added text hard to see. */
export interface Placement {
	/** A part of the text is outside the page, where nobody can see it (Z-040). */
	readonly offPage: boolean;
	/** A form field lies above the text and may cover it (023). */
	readonly underField: boolean;
}

export function placementOf(page: PDFPage, box: Box): Placement {
	return {
		offPage: isOffPage(page, box),
		underField: isUnderField(page, box),
	};
}

/** Notice that an added text may not be seen; null = nothing to report. */
export function placementNotice(placement: Placement): Message | null {
	const notices = [
		...(placement.offPage ? [message("addText.offPage")] : []),
		...(placement.underField ? [message("addText.underField")] : []),
	];
	return notices.length === 0 ? null : joinMessages(notices);
}

/** Does a part of the text lie outside the visible part of the page? */
export function isOffPage(page: PDFPage, box: Box): boolean {
	const area = visibleArea(page);
	return area !== null && overflow(box, area) > SEEN_OVERFLOW;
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
): Matrix {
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

/**
 * Rectangle (x, y, width, height for the "re" operator) of an underline in
 * the space of its line: x along the line from its start, y up from the
 * baseline.
 */
export function underlineRect(
	width: number,
	size: number,
): [number, number, number, number] {
	const thickness = UNDERLINE_THICKNESS * size;
	return [0, -(UNDERLINE_OFFSET * size + thickness), width, thickness];
}

/**
 * Operations drawing the underline of one line. It is drawn in the space of
 * the line (the line's text matrix as "cm"), so it lies right on any rotated
 * page, and it has its own tag: after the line is edited (006) the program
 * finds the underline by the same matrix and fits it to the new text
 * (owner's test 2026-12-20: the line stayed after the text was edited).
 */
export function underlineOperations(
	matrix: readonly number[],
	width: number,
	size: number,
): string[] {
	return [
		`/${UNDERLINE_TAG} BMC`,
		"q",
		`${matrix.map(formatNumber).join(" ")} cm`,
		`${underlineRect(width, size).map(formatNumber).join(" ")} re f`,
		"Q",
		"EMC",
	];
}

/** A PDF literal string with only safe characters (the marker's id). */
function markerId(id: string): string {
	return id.replace(/[^A-Za-z0-9-]/g, "");
}

/** How the lines are written in the chosen font. */
export interface LineWriter {
	/** Name of the font in the resources of the page. */
	readonly fontName: string;
	encode(line: string): Uint8Array;
	/** Width of the line in points. */
	width(line: string): number;
}

/** Writing with a Noto font embedded into the document. */
export function embeddedWriter(
	page: PDFPage,
	font: PDFFont,
	size: number,
): LineWriter {
	const { writable } = charactersOf(font);
	return {
		fontName: page.node.newFontDictionary("Noto", font.ref).decodeText(),
		encode: (line) => codesIn(font, writable(line)),
		width: (line) => font.widthOfTextAtSize(writable(line), size),
	};
}

/** Writing with a font the page already has. */
export function documentWriter(
	fontName: string,
	font: FontInfo,
	size: number,
): LineWriter {
	return {
		fontName,
		encode: (line) => encodeWithFont(font, line) ?? new Uint8Array(),
		width: (line) => advance(font, encodeWithFont(font, line), size),
	};
}

/** A line of an added text and where it starts. */
export interface AddedLine {
	readonly text: string;
	readonly matrix: Matrix;
	readonly writer: LineWriter;
}

/** What is written between the marks of an added text. */
export function addedContent(
	lines: readonly AddedLine[],
	look: {
		/** Operations setting the colour. */
		readonly color: readonly string[];
		readonly size: number;
		readonly underline: boolean;
	},
): string[] {
	let font: string | null = null;
	const shown: string[] = [];
	for (const { text, matrix, writer } of lines) {
		if (text === "") {
			continue;
		}
		if (writer.fontName !== font) {
			font = writer.fontName;
			shown.push(setFont(font, look.size));
		}
		shown.push(
			`${matrix.map(formatNumber).join(" ")} Tm`,
			`${hexString(writer.encode(text))} Tj`,
		);
	}
	// Underlines go after the text object, in the same fill colour and inside
	// the marker: moving and deleting the text takes them along.
	const underlines = look.underline
		? lines.flatMap(({ text, matrix, writer }) =>
				text.trim() === ""
					? []
					: underlineOperations(matrix, writer.width(text), look.size),
			)
		: [];
	return [...look.color, "BT", ...shown, "ET", ...underlines];
}

/** A font of the page content by its resource name (null = not usable). */
function documentFontOf(
	doc: PDFDocument,
	pageIndex: number,
	name: string,
): FontInfo | null {
	const pageText = readPageText(doc, doc.getPage(pageIndex));
	for (const { unit } of pageText?.lines ?? []) {
		const font = unit.form === null ? unit.fonts.get(name) : undefined;
		if (font != null && font.unsupported === null) {
			return font;
		}
	}
	return null;
}

/** Width of encoded text in a document font (points). */
function advance(
	font: FontInfo,
	encoded: Uint8Array | null,
	size: number,
): number {
	if (encoded === null) {
		return 0;
	}
	let width = 0;
	for (let i = 0; i + font.codeLength <= encoded.length; i += font.codeLength) {
		const code =
			font.codeLength === 2
				? ((encoded[i] ?? 0) << 8) | (encoded[i + 1] ?? 0)
				: (encoded[i] ?? 0);
		width += (font.width(code) / 1000) * size;
	}
	return width;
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
	const { size, color, style, documentFont } = added.format;
	if (!(size > 0) || !color.every((c) => c >= 0 && c <= 1)) {
		return fail({ kind: "load-failed" });
	}
	try {
		const page = doc.getPage(added.pageIndex);
		const rotation = normalizeRotation(page.getRotation().angle);
		let writer: LineWriter;
		if (documentFont === null) {
			doc.registerFontkit(fontkit);
			const font = await doc.embedFont(await loadFont(style), {
				subset: true,
			});
			const characters = charactersOf(font).missing(lines.join(""));
			if (characters.length > 0) {
				return fail({ kind: "missing-characters", characters });
			}
			writer = embeddedWriter(page, font, size);
		} else {
			// Read before the page is changed (wrapping normalises its resources).
			const font = documentFontOf(doc, added.pageIndex, documentFont);
			const encoded =
				font === null ? null : lines.map((line) => encodeWithFont(font, line));
			if (font === null || encoded === null || encoded.includes(null)) {
				return fail({
					kind: "not-editable",
					reason: message("addText.fontLacksCharacters"),
				});
			}
			writer = documentWriter(documentFont, font, size);
		}
		const widths = lines.map(writer.width);
		const written = lines.map((text, index) => ({
			text,
			matrix: lineMatrix(lineOrigin(added.at, size, rotation, index), rotation),
			writer,
		}));
		const content = [
			"q",
			`/${ADDED_TEXT_TAG} <</Id (${markerId(added.id)})>> BDC`,
			...addedContent(written, {
				color: [`${color.map(formatNumber).join(" ")} rg`],
				size,
				underline: added.format.underline,
			}),
			"EMC",
			"Q",
		].join("\n");
		isolatePageContent(page);
		page.node.addContentStream(
			doc.context.register(doc.context.flateStream(content)),
		);
		const seen = lines.map((line) => writer.width(line.trimEnd()));
		return ok({
			bytes: await doc.save(),
			box: addedTextBox(added.at, size, rotation, widths),
			placement: placementOf(
				page,
				addedTextBox(added.at, size, rotation, seen),
			),
		});
	} catch {
		return fail({ kind: "load-failed" });
	}
}
