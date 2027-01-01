// What the interface needs to know about the paragraphs of a page (018): where
// they are, their text and how the field over them should look.
import type { Message } from "../i18n/index.ts";
import type { PageText } from "./content-units.ts";
import type { FontStyle } from "./fonts.ts";
import type { Box } from "./geometry.ts";
import { Letters } from "./paragraph-letters.ts";
import {
	type ParagraphText,
	type Shape,
	shapeOf,
	textOfParagraph,
} from "./paragraph-text.ts";
import { findParagraphs, type Paragraph } from "./paragraphs.ts";

/** A row of the paragraph, to find the letter under the mouse. */
export interface InfoRow {
	/** Where its text starts in the text of the paragraph. */
	readonly from: number;
	readonly y: number;
	/** Edges of its letters on the page, one more than there are letters. */
	readonly edges: readonly number[];
	/** Its width with spaces of the usual size. */
	readonly width: number;
}

export interface ParagraphInfo {
	/** Its place among the paragraphs of the page. */
	readonly index: number;
	/** Why it can't be edited as a whole; null = it can. */
	readonly notEditable: Message | null;
	readonly box: Box;
	/** Indexes of its lines (parts of rows). */
	readonly lines: readonly number[];
	/** What the user edits; empty when the paragraph can't be edited. */
	readonly text: string;
	readonly rows: readonly InfoRow[];
	readonly shape: Pick<
		Shape,
		"alignment" | "left" | "right" | "indent" | "leading"
	>;
	readonly fontSize: number;
	readonly fontName: string;
	readonly style: FontStyle;
}

/** The text and shape of a paragraph that can be edited. */
export function readParagraph(paragraph: Paragraph): {
	readonly text: ParagraphText;
	readonly letters: Letters;
	readonly shape: Shape;
} {
	const text = textOfParagraph(paragraph);
	const letters = new Letters(text, paragraph.rows, paragraph.unit.fonts);
	const space = letters.spaceWidth(letters.formatOf(paragraph.rows[0].base));
	return { text, letters, shape: shapeOf(paragraph, text, space) };
}

function infoRows({ rows }: ParagraphText, { space }: Shape): InfoRow[] {
	return rows.map(({ from, y, x0, x1, pieces }) => {
		const edges = pieces.flatMap(({ text, letters }) => {
			const start = letters[0].x;
			const step =
				((letters.at(-1)?.end ?? start) - start) / Math.max(1, text.length);
			return Array.from(text, (_, i) => start + i * step);
		});
		const stretched = pieces
			.filter(({ text }) => text === " ")
			.reduce(
				(sum, { letters: [{ x, end }] }) => sum + Math.max(0, end - x - space),
				0,
			);
		return { from, y, edges: [...edges, x1], width: x1 - x0 - stretched };
	});
}

export function paragraphInfos(page: PageText): ParagraphInfo[] {
	return findParagraphs(page).map((paragraph, index): ParagraphInfo => {
		const { rows, from, box, notEditable } = paragraph;
		const [{ base, size }] = rows;
		const read = notEditable === null ? readParagraph(paragraph) : null;
		const lines = rows.flatMap(({ letters }, i) =>
			letters.slice(i === 0 ? from : 0).map(({ part }) => part.index),
		);
		return {
			index,
			notEditable,
			box,
			lines: [...new Set(lines)],
			text: read?.text.text ?? "",
			rows: read === null ? [] : infoRows(read.text, read.shape),
			shape: read?.shape ?? {
				alignment: "left",
				left: box[0],
				right: box[2],
				indent: 0,
				leading: size,
			},
			fontSize: size,
			fontName: base.fontName,
			style: base.style,
		};
	});
}

/** The place in the text between two letters nearest to the point. */
export function caretAt(
	{
		rows,
		text,
	}: {
		readonly rows: readonly Omit<InfoRow, "width">[];
		readonly text: string;
	},
	x: number,
	y: number,
	size: number,
): number {
	const [first, ...others] = rows;
	if (first === undefined) {
		return text.length;
	}
	// A letter reaches from its baseline up, so its middle decides.
	const away = (row: Pick<InfoRow, "y">): number =>
		Math.abs(row.y + 0.3 * size - y);
	const row = others.reduce((a, b) => (away(b) < away(a) ? b : a), first);
	const place = row.edges.reduce(
		(best, edge, i) =>
			Math.abs(edge - x) < Math.abs((row.edges[best] ?? edge) - x) ? i : best,
		0,
	);
	return row.from + place;
}
