// Format of added text (spec 020, batch 2): which fonts of the page can write
// the text, the default format by the nearest text on the page, and the
// choices in the format bar. No DOM — the UI only shows the choices.
import { PDFDocument, PDFName } from "@cantoo/pdf-lib";
import { fail, ok, type Result } from "../result.ts";
import type { UnitLine } from "./content-units.ts";
import { readPageText } from "./content-units.ts";
import {
	dictIn,
	type FontInfo,
	type FontStyle,
	pageResources,
} from "./fonts.ts";
import type { Box } from "./geometry.ts";
import { encodeWithFont } from "./line-rewrite.ts";
import type { TextEditError } from "./text-edit.ts";

/** Colour as red, green, blue in 0–1. */
export type Rgb = readonly [number, number, number];

export interface TextFormat {
	/** Font size in points. */
	readonly size: number;
	readonly color: Rgb;
	/** Style of the Noto font (bold, italic, serif); ignored for a document font. */
	readonly style: FontStyle;
	/** Name of a font in the page resources; null = Noto Sans / Noto Serif. */
	readonly documentFont: string | null;
	/**
	 * A line under the text (owner's decision 2026-12-20). PDF fonts have no
	 * underline: it is drawn as a thin rectangle in the text colour, so it works
	 * with document fonts too.
	 */
	readonly underline: boolean;
}

/** On an empty page: Noto Sans 11 pt black (020). */
export const DEFAULT_TEXT_FORMAT: TextFormat = {
	size: 11,
	color: [0, 0, 0],
	style: { serif: false, bold: false, italic: false },
	documentFont: null,
	underline: false,
};

/** Sizes offered in the format bar; any other value can be typed. */
export const SIZE_CHOICES: readonly number[] = [
	6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72,
];

/** A typed size is accepted within these limits (points). */
export const MIN_SIZE = 1;
export const MAX_SIZE = 500;

/** Preset colours of the format bar: black, dark blue, blue, red, green. */
export const PRESET_COLORS: readonly Rgb[] = [
	[0, 0, 0],
	[0, 0.2, 0.5],
	[0, 0.4, 0.85],
	[0.8, 0, 0],
	[0, 0.5, 0.15],
];

/** Characters a document font must have to be the default (Czech text). */
export const CZECH_CHARACTERS = "ěščřžýáíéůúňťďĚŠČŘŽÝÁÍÉŮÚŇŤĎ";

/** A typed font size; null = not a number in the allowed range. */
export function parseSize(text: string): number | null {
	const value = Number(text.trim().replace(",", "."));
	return Number.isFinite(value) && value >= MIN_SIZE && value <= MAX_SIZE
		? Math.round(value * 10) / 10
		: null;
}

/** A font of the page the text can be written with. */
export interface PageFont {
	/** Name in the page resources. */
	readonly name: string;
	/** Name for people ("ABCDEF+Calibri-Bold" → "Calibri Bold"). */
	readonly label: string;
	readonly style: FontStyle;
	/** The font has all characters of the text (and their shapes in the document). */
	supports(text: string): boolean;
}

export interface FormatOptions {
	readonly fonts: readonly PageFont[];
	/** By the text nearest to the clicked point. */
	readonly defaultFormat: TextFormat;
}

/** "ABCDEF+Calibri-Bold" → "Calibri Bold". */
export function fontLabel(baseFont: string): string {
	return baseFont
		.replace(/^[A-Z]{6}\+/, "")
		.replace(/[-,_]+/g, " ")
		.trim();
}

const clamp = (value: number): number =>
	Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

/**
 * Fill colour from the operations valid for the text ("0 0 1 rg", "0.5 g",
 * "0 0 0 1 k", "/CS0 cs 1 0 0 sc"…); unknown = black.
 */
export function parseFillColor(operations: readonly string[]): Rgb {
	const last = operations.at(-1) ?? "";
	const match = /((?:[-+]?[\d.]+\s+){1,4})(rg|g|k|sc|scn)\s*$/.exec(last);
	if (match === null) {
		return [0, 0, 0];
	}
	const values = (match[1] ?? "").trim().split(/\s+/).map(Number).map(clamp);
	const [a = 0, b = 0, c = 0, d = 0] = values;
	switch (values.length) {
		case 1:
			return [a, a, a];
		case 3:
			return [a, b, c];
		case 4:
			// CMYK → RGB (simple conversion, enough for a default colour).
			return [(1 - a) * (1 - d), (1 - b) * (1 - d), (1 - c) * (1 - d)];
		default:
			return [0, 0, 0];
	}
}

/**
 * Distance of a point from a line of text (0 inside). Up and down counts
 * double: next to a text people expect the format of that text, not of a
 * heading above it that happens to be a bit closer.
 */
function distance(box: Box, x: number, y: number): number {
	const dx = Math.max(box[0] - x, 0, x - box[2]);
	const dy = Math.max(box[1] - y, 0, y - box[3]);
	return Math.hypot(dx, 2 * dy);
}

function pageFont(name: string, baseFont: string, font: FontInfo): PageFont {
	return {
		name,
		label: fontLabel(baseFont) || name,
		style: font.style,
		supports: (text) => encodeWithFont(font, text.replace(/\n/g, "")) !== null,
	};
}

/** Fonts of the page content itself (not nested objects) usable for writing. */
function pageFonts(
	lines: readonly UnitLine[],
	baseFontOf: (name: string) => string,
): PageFont[] {
	const fonts = new Map<string, PageFont>();
	for (const { unit } of lines) {
		if (unit.form !== null) {
			continue;
		}
		for (const [name, font] of unit.fonts) {
			if (font !== null && font.unsupported === null && !fonts.has(name)) {
				fonts.set(name, pageFont(name, baseFontOf(name), font));
			}
		}
	}
	return [...fonts.values()];
}

/**
 * Fonts of the page and the default format for text added at `point`: size,
 * colour and style of the nearest text; its font only when it lies in the
 * page content and has Czech characters, otherwise Noto Sans / Noto Serif by
 * whether it is a serif font. Without text on the page: Noto Sans 11 pt black.
 */
export async function formatOptions(
	bytes: Uint8Array,
	pageIndex: number,
	point: readonly [number, number],
): Promise<Result<FormatOptions, TextEditError>> {
	let doc: PDFDocument;
	try {
		doc = await PDFDocument.load(bytes, { updateMetadata: false });
	} catch {
		return fail({ kind: "load-failed" });
	}
	if (pageIndex < 0 || pageIndex >= doc.getPageCount()) {
		return fail({ kind: "load-failed" });
	}
	const page = doc.getPage(pageIndex);
	const pageText = readPageText(doc, page);
	if (pageText === null) {
		return ok({ fonts: [], defaultFormat: DEFAULT_TEXT_FORMAT });
	}
	const fontDicts = dictIn(pageResources(page), "Font");
	const baseFontOf = (name: string): string => {
		const baseFont = doc.context.lookup(
			dictIn(fontDicts, name)?.get(PDFName.of("BaseFont")),
		);
		return baseFont instanceof PDFName ? baseFont.decodeText() : name;
	};
	const fonts = pageFonts(pageText.lines, baseFontOf);
	const usable = pageText.lines.filter(
		({ line }) => line.text.trim() !== "" && line.records.length > 0,
	);
	const nearest = usable
		.map((entry) => ({
			entry,
			distance: distance(entry.line.bbox, point[0], point[1]),
		}))
		.sort((a, b) => a.distance - b.distance)[0]?.entry;
	if (nearest === undefined) {
		return ok({ fonts, defaultFormat: DEFAULT_TEXT_FORMAT });
	}
	const { line, unit } = nearest;
	const first = line.records[0];
	const fontName = first?.textState.font ?? null;
	const documentFont =
		unit.form === null &&
		fontName !== null &&
		(fonts.find((font) => font.name === fontName)?.supports(CZECH_CHARACTERS) ??
			false)
			? fontName
			: null;
	return ok({
		fonts,
		defaultFormat: {
			size: Math.round(line.fontSize * 10) / 10 || DEFAULT_TEXT_FORMAT.size,
			color: parseFillColor(first?.fillColor ?? []),
			style: line.style,
			documentFont,
			underline: false,
		},
	});
}
