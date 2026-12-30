// Pages with paragraphs for the tests of 018: the text is divided into rows by
// its width, the way a text editor does it.
import {
	PDFDocument,
	type PDFFont,
	type PDFPage,
	StandardFonts,
} from "@cantoo/pdf-lib";
import {
	type PageText,
	readPageText,
} from "../../../src/core/text/content-units.ts";
import {
	findParagraphs,
	type Paragraph,
} from "../../../src/core/text/paragraphs.ts";
import { pageWithFonts } from "./helpers.ts";

/** F1 is ordinary, F2 bold. */
export const FONTS = {
	F1: StandardFonts.Helvetica,
	F2: StandardFonts.HelveticaBold,
} as const;

const measured = await PDFDocument.create();
const metrics: Readonly<Record<keyof typeof FONTS, PDFFont>> = {
	F1: measured.embedStandardFont(FONTS.F1),
	F2: measured.embedStandardFont(FONTS.F2),
};

export const widthOf = (
	text: string,
	size: number,
	font: keyof typeof FONTS = "F1",
): number =>
	// Letter by letter: pairs of letters aren't moved closer when drawn.
	[...text].reduce(
		(sum, char) => sum + metrics[font].widthOfTextAtSize(char, size),
		0,
	);

export interface Style {
	readonly x: number;
	/** Baseline of the first row. */
	readonly y: number;
	readonly width: number;
	readonly size?: number;
	readonly leading?: number;
	/** The first row starts further to the right. */
	readonly indent?: number;
	readonly align?: "left" | "right" | "center" | "justify";
	readonly font?: keyof typeof FONTS;
}

/** Rows of the text as an editor would divide it. */
export function rowsOfText(
	text: string,
	{ width, size = 10, indent = 0, font = "F1" }: Style,
): string[] {
	const rows: string[] = [];
	for (const word of text.split(" ")) {
		const last = rows.at(-1);
		const room = width - (rows.length <= 1 ? indent : 0);
		if (last !== undefined && widthOf(`${last} ${word}`, size, font) <= room) {
			rows[rows.length - 1] = `${last} ${word}`;
		} else {
			rows.push(word);
		}
	}
	return rows;
}

const escaped = (text: string): string => text.replace(/[()\\]/g, "\\$&");

/** One text at a place, with its own BT … ET. */
export const textAt = (
	text: string,
	x: number,
	y: number,
	size = 10,
	font: keyof typeof FONTS = "F1",
): string =>
	`BT /${font} ${size} Tf ${x.toFixed(3)} ${y.toFixed(3)} Td (${escaped(text)}) Tj ET`;

/** Content with a paragraph; every row is a text of its own. */
export function typeset(text: string, style: Style): string {
	const { x, y, width, size = 10, indent = 0, align = "left" } = style;
	const { leading = 1.2 * size, font = "F1" } = style;
	const rows = rowsOfText(text, style);
	return rows
		.map((row, i) => {
			const start = i === 0 ? indent : 0;
			const spare = width - start - widthOf(row, size, font);
			const at =
				x +
				start +
				(align === "right" ? spare : align === "center" ? spare / 2 : 0);
			const gaps = row.split(" ").length - 1;
			const spacing =
				align === "justify" && i < rows.length - 1 && gaps > 0
					? spare / gaps
					: 0;
			const drawn = textAt(row, at, y - i * leading, size, font);
			return spacing === 0 ? drawn : `${spacing.toFixed(3)} Tw ${drawn} 0 Tw`;
		})
		.join("\n");
}

export async function pageOf(...parts: readonly string[]): Promise<Uint8Array> {
	return pageWithFonts(FONTS, parts.join("\n"));
}

/** Text of the page with everything the recognition works with. */
export async function readPage(
	bytes: Uint8Array,
	pageIndex = 0,
): Promise<PageText> {
	const doc = await PDFDocument.load(bytes);
	const page: PDFPage = doc.getPage(pageIndex);
	const text = readPageText(doc, page);
	if (text === null) {
		throw new Error("Stránku nejde přečíst");
	}
	return text;
}

export async function paragraphsOf(
	...parts: readonly string[]
): Promise<Paragraph[]> {
	return findParagraphs(await readPage(await pageOf(...parts)));
}

/** Rows of a paragraph as texts. */
export const textsOf = ({ rows }: Paragraph): string[] =>
	rows.map(({ text }) => text.trim());
