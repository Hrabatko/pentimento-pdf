// Rewriting a line of text (spec 006, stage 1; 007 for nested objects).
// The old text is really removed from the content and the new one is written
// in its place — with the same font, or a fallback one (Noto) when the font
// lacks a needed character. A line lies either directly in the page content or
// in a nested page object; it is always written into the content it is in.
import fontkit from "@cantoo/fontkit";
import { PDFDocument, type PDFPage } from "@cantoo/pdf-lib";
import { joinMessages, type Message, message } from "../i18n/index.ts";
import {
	type AnnotationArea,
	annotationAreas,
	annotationAt,
} from "../page-annotations.ts";
import { visibleArea } from "../page-attributes.ts";
import { fail, ok, type Result } from "../result.ts";
import { type PageText, readPageText } from "./content-units.ts";
import { prepareWrite } from "./content-writer.ts";
import type { FontStyle } from "./fonts.ts";
import {
	apply,
	type Box,
	boxAround,
	type Matrix,
	multiply,
	overflow,
} from "./geometry.ts";
import {
	drawingState,
	encodeLine,
	type NewText,
	rewriteLine,
	startMatrix,
} from "./line-rewrite.ts";
import { type ParagraphInfo, paragraphInfos } from "./paragraph-info.ts";
import { removeOldDescriptions } from "./text-descriptions.ts";
import type { TextState } from "./text-lines.ts";

export type TextEditError =
	| { kind: "load-failed" }
	| { kind: "no-such-line" }
	| { kind: "not-editable"; reason: Message }
	| { kind: "nested-object" }
	| { kind: "image" }
	/** A form field or a comment: only shown, not edited (023). */
	| { kind: "field" }
	| { kind: "comment" }
	| { kind: "page-not-readable" }
	/** Adding text (020): there is nothing to add. */
	| { kind: "empty-text" };

/** A line as the UI needs it (without internal details). */
export interface LineInfo {
	readonly index: number;
	readonly text: string;
	readonly notEditable: Message | null;
	readonly bbox: readonly [number, number, number, number];
	readonly fontSize: number;
	readonly style: FontStyle;
}

/** Loads the bytes of a fallback font (TTF) by style; supplied by the UI or a test. */
export type FallbackFontLoader = (style: FontStyle) => Promise<Uint8Array>;

export interface ReplaceResult {
	readonly bytes: Uint8Array;
	/** The line was written with a fallback font (the document's font lacked a character). */
	readonly usedFallbackFont: boolean;
	/**
	 * The new text extends beyond the nested object's boundary (/BBox), or
	 * further out of its clip (a table cell) than the old one, so a reader may
	 * partly cut it off (007). The boundary is not changed — hidden content
	 * could appear.
	 */
	readonly mayBeClipped: boolean;
	/**
	 * The new text runs off the visible part of the page further than the old
	 * one, so its end can't be seen (Z-049). A single line doesn't wrap.
	 */
	readonly offPage: boolean;
	/** Rectangle of the original line on the page (for Undo, 009). */
	readonly oldBox: Box;
	/** Rectangle of the new line; null = the line was deleted (009). */
	readonly newBox: Box | null;
}

/** Line rectangle on the page (the same height estimate as when reading lines). */
function textBox(matrix: Matrix, advance: number, ts: TextState): Box {
	const [low, high] = [ts.rise - 0.25 * ts.size, ts.rise + 0.85 * ts.size];
	return boxAround([
		apply(matrix, 0, low),
		apply(matrix, advance, low),
		apply(matrix, 0, high),
		apply(matrix, advance, high),
	]);
}

/** Does the new text stick out of the clip (more than half a point) more than the old one? */
function isCutOff(newBox: Box, oldBox: Box, clip: Box | null): boolean {
	return (
		clip !== null &&
		overflow(newBox, clip) > Math.max(0.5, overflow(oldBox, clip) + 0.01)
	);
}

/** Page text for the UI. */
export interface PageLines {
	readonly lines: readonly LineInfo[];
	/** Paragraphs with more rows, edited as a whole (018). */
	readonly paragraphs: readonly ParagraphInfo[];
	/** Areas of nested objects with text that the app can't read. */
	readonly nestedAreas: readonly Box[];
	/** Image areas; double-clicking them explains why text can't be edited. */
	readonly imageAreas: readonly Box[];
	/** Form fields and comments above the page content (023). */
	readonly annotations: readonly AnnotationArea[];
}

export const NO_LINES: PageLines = {
	lines: [],
	paragraphs: [],
	nestedAreas: [],
	imageAreas: [],
	annotations: [],
};

const LOAD_OPTIONS = { updateMetadata: false } as const;

/**
 * Reads a page. Without page.node.normalize(): it changes the page structure
 * (content into an array, added q/Q), and an edit in a nested object should
 * leave the page unchanged.
 */
function readPage(doc: PDFDocument, page: PDFPage): PageText | null {
	return readPageText(doc, page);
}

async function load(bytes: Uint8Array): Promise<PDFDocument | null> {
	try {
		return await PDFDocument.load(bytes, LOAD_OPTIONS);
	} catch {
		return null;
	}
}

/** Lines of text on the page (for the UI: outlines and the edit field). */
export async function listTextLines(
	bytes: Uint8Array,
	pageIndex: number,
): Promise<Result<PageLines, TextEditError>> {
	const doc = await load(bytes);
	if (doc === null || pageIndex < 0 || pageIndex >= doc.getPageCount()) {
		return fail({ kind: "load-failed" });
	}
	const page = doc.getPage(pageIndex);
	const text = readPage(doc, page);
	if (text === null) {
		return fail({ kind: "page-not-readable" });
	}
	return ok({
		lines: text.lines.map(({ line }) => ({
			index: line.index,
			text: line.text,
			notEditable: line.notEditable,
			bbox: line.bbox,
			fontSize: line.fontSize,
			style: line.style,
		})),
		paragraphs: paragraphInfos(text),
		nestedAreas: text.nestedAreas,
		imageAreas: text.imageAreas,
		annotations: annotationAreas(page),
	});
}

/** Is the point (PDF page coordinates) in one of the areas? */
export function areaAt(areas: readonly Box[], x: number, y: number): boolean {
	return areas.some(
		([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1,
	);
}

/**
 * The form field or the text of a comment at the point. It lies above the page
 * content, so it takes precedence over a line under it (023).
 */
export function textAbovePage(
	page: PageLines,
	x: number,
	y: number,
): AnnotationArea | null {
	return annotationAt(
		page.annotations.filter(({ hasText }) => hasText),
		x,
		y,
	);
}

/**
 * Why there is no line to edit at the place — so that the app says so
 * honestly. Text in a nested object takes precedence over an image (that is
 * often the background).
 */
export function noLineReason(
	page: PageLines,
	x: number,
	y: number,
): TextEditError {
	const above = annotationAt(page.annotations, x, y);
	if (above !== null) {
		return { kind: above.kind };
	}
	if (areaAt(page.nestedAreas, x, y)) {
		return { kind: "nested-object" };
	}
	if (areaAt(page.imageAreas, x, y)) {
		return { kind: "image" };
	}
	return { kind: "no-such-line" };
}

/** The line under the point (PDF page coordinates), or null. */
export function lineAt(
	lines: readonly LineInfo[],
	x: number,
	y: number,
): LineInfo | null {
	return (
		lines.find(
			({ bbox: [x0, y0, x1, y1] }) => x >= x0 && x <= x1 && y >= y0 && y <= y1,
		) ?? null
	);
}

/**
 * The paragraph under the point, or null. The line there decides: one lying
 * in the paragraph may not belong to it.
 */
export function paragraphAt(
	{ lines, paragraphs }: Pick<PageLines, "lines" | "paragraphs">,
	x: number,
	y: number,
): ParagraphInfo | null {
	const line = lineAt(lines, x, y);
	return (
		paragraphs.find((paragraph) =>
			line === null
				? areaAt([paragraph.box], x, y)
				: paragraph.lines.includes(line.index),
		) ?? null
	);
}

/**
 * Replaces the text of line `lineIndex` on page `pageIndex`. Empty text
 * removes the line. On error the document doesn't change.
 */
export async function replaceTextLine(
	bytes: Uint8Array,
	pageIndex: number,
	lineIndex: number,
	newText: string,
	loadFallbackFont: FallbackFontLoader,
): Promise<Result<ReplaceResult, TextEditError>> {
	const doc = await load(bytes);
	if (doc === null || pageIndex < 0 || pageIndex >= doc.getPageCount()) {
		return fail({ kind: "load-failed" });
	}
	const page = doc.getPage(pageIndex);
	const pageText = readPage(doc, page);
	if (pageText === null) {
		return fail({ kind: "page-not-readable" });
	}
	const found = pageText.lines.find(({ line }) => line.index === lineIndex);
	if (found === undefined) {
		return fail({ kind: "no-such-line" });
	}
	const { line, unit } = found;
	if (line.notEditable !== null) {
		return fail({ kind: "not-editable", reason: line.notEditable });
	}
	const { operations, fonts } = unit;
	const target = prepareWrite(doc, page, unit);
	if (target === null) {
		return fail({
			kind: "not-editable",
			reason: message("reason.nestedCopy"),
		});
	}
	const [first, ...rest] = line.records;
	const last = line.records.at(-1);
	if (first === undefined || last === undefined) {
		return fail({ kind: "no-such-line" });
	}
	if (
		!operations.some((op, i) => i > last.operationIndex && op.operator === "ET")
	) {
		return fail({
			kind: "not-editable",
			reason: message("reason.unterminated"),
		});
	}

	const descriptions = removeOldDescriptions(doc, page, unit, [line]);
	let usedFallbackFont = false;
	let mayBeClipped = false;
	let offPage = false;
	let newBox: Box | null = null;
	let written: NewText | null = null;
	const text = newText.replace(/[\r\n]+/g, " ");
	if (text !== "") {
		const ts = drawingState([first, ...rest], line);
		const fontName = ts.font ?? "";
		const font = fonts.get(fontName) ?? null;
		const encoded = font === null ? null : encodeLine(font, text, line);
		let advance = 0;
		if (encoded !== null) {
			written = { font: fontName, items: encoded.items };
			advance = encoded.advance;
		} else {
			usedFallbackFont = true;
			doc.registerFontkit(fontkit);
			const fallback = await doc.embedFont(await loadFallbackFont(line.style), {
				subset: true,
			});
			const bytes = hexToBytes(fallback.encodeText(text).toString());
			written = {
				font: target.addFont(fallback.ref),
				items: [{ kind: "string", bytes }],
			};
			advance =
				(fallback.widthOfTextAtSize(text, ts.size) +
					[...text].length * ts.charSpacing) *
				(ts.scale / 100);
		}
		newBox = textBox(
			multiply(startMatrix([first, ...rest]), first.ctm),
			advance,
			ts,
		);
		const boundary = unit.form?.clip ?? null;
		mayBeClipped =
			(boundary !== null && overflow(newBox, boundary) > 0.5) ||
			isCutOff(newBox, line.bbox, first.clip);
		offPage = isCutOff(newBox, line.bbox, visibleArea(page));
	}

	target.commit(
		new Map(descriptions).set(unit, [
			...rewriteLine(operations, line, written),
			...(descriptions.get(unit) ?? []),
		]),
	);
	try {
		return ok({
			bytes: await doc.save(),
			usedFallbackFont,
			mayBeClipped,
			offPage,
			oldBox: line.bbox,
			newBox,
		});
	} catch {
		return fail({ kind: "load-failed" });
	}
}

export function hexToBytes(hex: string): Uint8Array {
	const digits = hex.replace(/[<>\s]/g, "");
	const out = new Uint8Array(digits.length / 2);
	for (let i = 0; i < out.length; i++) {
		out[i] = Number.parseInt(digits.slice(2 * i, 2 * i + 2), 16);
	}
	return out;
}

/** A warning about the edit made (null = nothing to report). */
export function replaceNotice(
	result: Pick<ReplaceResult, "usedFallbackFont" | "mayBeClipped" | "offPage">,
): Message | null {
	const notices: Message[] = [];
	if (result.usedFallbackFont) {
		notices.push(message("textEdit.fallbackFont"));
	}
	// Both say that the end isn't seen; the page edge says it more exactly.
	if (result.offPage) {
		notices.push(message("textEdit.offPage"));
	} else if (result.mayBeClipped) {
		notices.push(message("textEdit.mayBeClipped"));
	}
	return notices.length === 0 ? null : joinMessages(notices);
}

/** Message for a text editing error. */
export function textEditErrorMessage(error: TextEditError): Message {
	switch (error.kind) {
		case "not-editable":
			return message("textEdit.notEditable", { reason: error.reason });
		case "page-not-readable":
			return message("textEdit.pageNotReadable");
		case "no-such-line":
			return message("textEdit.noSuchLine");
		case "nested-object":
			return message("textEdit.nestedObject");
		case "image":
			return message("textEdit.image");
		case "field":
			return message("textEdit.field");
		case "comment":
			return message("textEdit.comment");
		case "empty-text":
			return message("addText.empty");
		case "load-failed":
			return message("textEdit.failed");
	}
}
