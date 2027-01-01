// Rewriting a whole paragraph (spec 018): the changed text is divided into rows
// again and only the rows that really changed are written into the document.
import fontkit from "@cantoo/fontkit";
import { PDFDocument, type PDFFont, type PDFPage } from "@cantoo/pdf-lib";
import { joinMessages, type Message, message } from "../i18n/index.ts";
import { annotationAreas } from "../page-annotations.ts";
import { visibleArea } from "../page-attributes.ts";
import { fail, ok, type Result } from "../result.ts";
import { type PageText, readPageText } from "./content-units.ts";
import { prepareWrite } from "./content-writer.ts";
import {
	charactersOf,
	codesIn,
	type MissingCharacters,
	missingCharactersMessage,
} from "./font-characters.ts";
import {
	type Box,
	boxAround,
	invert,
	type Matrix,
	multiply,
	overflow,
	SEEN_OVERFLOW,
} from "./geometry.ts";
import {
	draw,
	Pen,
	replaceRecords,
	setFont,
	setMatrix,
	stateChange,
} from "./line-rewrite.ts";
import { type ParagraphInfo, readParagraph } from "./paragraph-info.ts";
import { blocksOf, layOut, type NewRow } from "./paragraph-layout.ts";
import type { Glyph, Letters, NamedFont } from "./paragraph-letters.ts";
import type { ParagraphText, Shape } from "./paragraph-text.ts";
import { findParagraphs, type Paragraph } from "./paragraphs.ts";
import { removeOldDescriptions } from "./text-descriptions.ts";
import type { FallbackFontLoader } from "./text-edit.ts";
import type { ShowRecord, TextLine } from "./text-lines.ts";
import type { RowLetter } from "./text-rows.ts";

export type ParagraphEditError =
	| { kind: "load-failed" }
	| { kind: "page-not-readable" }
	/** The paragraph isn't there (the page changed meanwhile). */
	| { kind: "no-such-paragraph" }
	| { kind: "paragraph-not-editable"; reason: Message }
	| MissingCharacters;

export interface ReplacedParagraph {
	readonly bytes: Uint8Array;
	/** Some words were written with a fallback font. */
	readonly usedFallbackFont: boolean;
	/** The longer paragraph may lie over something else or off the page. */
	readonly mayOverlap: boolean;
	/** It sticks out of the area it is visible in (a cell, a nested object). */
	readonly mayBeClipped: boolean;
	/** Places of the change for Undo and Redo (009). */
	readonly oldBox: Box;
	readonly newBox: Box | null;
}

/** A row's height above and below its baseline, in font sizes. */
const [ABOVE, BELOW] = [0.85, 0.25];

/** The paragraph the user edited: its place on the page and its old text. */
export type EditedParagraph = Pick<ParagraphInfo, "index" | "text">;

/**
 * Replaces the text of a paragraph on the page. A new line starts a new
 * paragraph; empty text removes it. On error the document doesn't change.
 */
export async function replaceParagraph(
	bytes: Uint8Array,
	pageIndex: number,
	edited: EditedParagraph,
	newText: string,
	loadFallbackFont: FallbackFontLoader,
): Promise<Result<ReplacedParagraph, ParagraphEditError>> {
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
		return fail({ kind: "page-not-readable" });
	}
	const paragraph = findParagraphs(pageText)[edited.index];
	if (paragraph === undefined) {
		return fail({ kind: "no-such-paragraph" });
	}
	const refuse = (reason: Message): Result<never, ParagraphEditError> =>
		fail({ kind: "paragraph-not-editable", reason });
	if (paragraph.notEditable !== null) {
		return refuse(paragraph.notEditable);
	}
	const { unit } = paragraph;
	const old = readParagraph(paragraph);
	if (old.text.text !== edited.text) {
		return fail({ kind: "no-such-paragraph" });
	}
	const text = newText
		.replace(/\r\n?/g, "\n")
		.replace(/\t/g, " ")
		.replace(/\s+$/, "");
	const { letters } = old;
	const units = letters.unitsOf(text);

	const target = prepareWrite(doc, page, unit);
	if (target === null) {
		return refuse(message("reason.nestedCopy"));
	}
	const words = blocksOf(units).flatMap((block) =>
		block.map((item) => item.units),
	);
	const styles = letters.missingStyles(words);
	for (const style of styles) {
		doc.registerFontkit(fontkit);
		const font = await doc.embedFont(await loadFallbackFont(style), {
			subset: true,
		});
		letters.addFallback(style, fallbackFont(target.addFont(font.ref), font));
	}
	const characters = letters.missingCharacters(words);
	if (characters.length > 0) {
		return fail({ kind: "missing-characters", characters });
	}
	const rows = text === "" ? [] : layOut(old.text, old.shape, letters, units);

	// Rows that stay where they were aren't touched at all.
	const untouched = new Set(
		rows
			.filter(
				({ copyOf, y }) =>
					copyOf !== null &&
					Math.abs((old.text.rows[copyOf]?.y ?? Number.NaN) - y) < 1e-6,
			)
			.map(({ copyOf }) => copyOf),
	);
	const removed = removedLines(paragraph, untouched);
	const records = removed.flatMap((line) =>
		[line.records, ...line.copies].flat(),
	);
	const last = records.reduce<ShowRecord | null>(
		(latest, record) =>
			latest === null || record.operationIndex > latest.operationIndex
				? record
				: latest,
		null,
	);
	const written = rows.filter(
		({ copyOf }) => copyOf === null || !untouched.has(copyOf),
	);
	let content: readonly string[] | null = [];
	if (last !== null) {
		if (
			!unit.operations.some(
				({ operator }, i) => i > last.operationIndex && operator === "ET",
			)
		) {
			return refuse(message("reason.unterminated"));
		}
		const marker = untouched.has(0)
			? []
			: markerGlyphs(paragraph, removed, letters);
		const drawn = written.map((row) => ({
			y: row.y,
			glyphs:
				row.copyOf === null
					? row.glyphs
					: copiedGlyphs(old.text, row.copyOf, letters),
		}));
		content = drawRows(
			[{ y: paragraph.rows[0].y, glyphs: marker }, ...drawn],
			last,
		);
		if (content === null) {
			return refuse(message("reason.skewed"));
		}
		const descriptions = removeOldDescriptions(doc, page, unit, removed);
		target.commit(
			new Map(descriptions).set(unit, [
				...replaceRecords(unit.operations, records, new Map([[last, content]])),
				...(descriptions.get(unit) ?? []),
			]),
		);
	}

	const newBox = boxOfRows(rows, old.text, paragraph);
	const clips = [unit.form?.clip ?? null, last?.clip ?? null];
	const mayBeClipped =
		newBox !== null &&
		clips.some(
			(clip) =>
				clip !== null &&
				overflow(newBox, clip) >
					Math.max(SEEN_OVERFLOW, overflow(paragraph.box, clip) + 0.01),
		);
	try {
		return ok({
			bytes: last === null ? bytes : await doc.save(),
			usedFallbackFont: styles.length > 0,
			mayBeClipped,
			mayOverlap: reachesOver(rows, page, pageText, paragraph, old.shape),
			oldBox: paragraph.box,
			newBox,
		});
	} catch {
		return fail({ kind: "load-failed" });
	}
}

/** Characters of an embedded fallback font as codes with widths. */
function fallbackFont(name: string, font: PDFFont): NamedFont {
	const widths = new Map<number, number>();
	const { has } = charactersOf(font);
	return {
		name,
		codeLength: 2,
		width: (code) => widths.get(code) ?? 0,
		encode: (char) => {
			const [high, low] = has(char) ? codesIn(font, char) : [];
			if (high === undefined || low === undefined) {
				return undefined;
			}
			const code = (high << 8) | low;
			widths.set(code, font.widthOfTextAtSize(char, 1000));
			return code;
		},
	};
}

/** Lines of the rows that change; a bullet in a line of its own stays. */
function removedLines(
	{ rows, from }: Paragraph,
	untouched: ReadonlySet<number | null>,
): TextLine[] {
	return rows.flatMap((row, i) => {
		if (untouched.has(i)) {
			return [];
		}
		const letters = row.letters.slice(i === 0 ? from : 0);
		return [...new Set(letters.map(({ part }) => part))];
	});
}

const glyphOf = (letter: RowLetter, letters: Letters): Glyph[] => {
	if (letter.code === null) {
		return [];
	}
	const format = letters.formatOf(letter.part);
	const { code, x, end } = letter;
	return [{ code, x, end, format, font: format.font }];
};

/** A bullet written together with the first word is written again as it was. */
function markerGlyphs(
	{ rows: [first], from }: Paragraph,
	removed: readonly TextLine[],
	letters: Letters,
): Glyph[] {
	return first.letters
		.slice(0, from)
		.filter(({ part }) => removed.includes(part))
		.flatMap((letter) => glyphOf(letter, letters));
}

function copiedGlyphs(
	{ rows }: ParagraphText,
	index: number,
	letters: Letters,
): Glyph[] {
	const row = rows[index];
	return [
		...(row?.pieces ?? []),
		...(row?.hyphen == null ? [] : [row.hyphen]),
	].flatMap((piece) =>
		piece.letters.flatMap((letter) => glyphOf(letter, letters)),
	);
}

/** Can the letters be drawn by one operation? */
function sameFormat(a: Glyph, b: Glyph): boolean {
	if (a.font.name !== b.font.name) {
		return false;
	}
	if (a.format === b.format) {
		return true;
	}
	const [one, other] = [a.format, b.format];
	const [first, second] = [one.layers[0], other.layers[0]];
	const near = (x: number, y: number): boolean => Math.abs(x - y) < 1e-3;
	return (
		one.layers.length === 1 &&
		other.layers.length === 1 &&
		first.record.colorKey === second.record.colorKey &&
		first.state.render === second.state.render &&
		near(first.state.size, second.state.size) &&
		near(first.state.scale, second.state.scale) &&
		near(first.state.rise, second.state.rise) &&
		near(one.rise, other.rise) &&
		first.matrix.every((value, i) => near(value, second.matrix[i] ?? 0))
	);
}

function runsOf(glyphs: readonly Glyph[]): Array<[Glyph, ...Glyph[]]> {
	const runs: Array<[Glyph, ...Glyph[]]> = [];
	for (const glyph of glyphs) {
		const run = runs.at(-1);
		if (run !== undefined && sameFormat(run[0], glyph)) {
			run.push(glyph);
		} else {
			runs.push([glyph]);
		}
	}
	return runs;
}

/**
 * Operations drawing the rows at the place of the record `last`; afterwards
 * the font, colour and spacing are what they were there. null = the text
 * can't be placed (the transformation there has no opposite).
 */
function drawRows(
	rows: readonly { readonly y: number; readonly glyphs: readonly Glyph[] }[],
	last: ShowRecord,
): string[] | null {
	const toUser = invert(last.ctm);
	if (toUser === null) {
		return null;
	}
	const operations: string[] = [];
	let { textState: state, colorKey } = last;
	const setLook = (next: typeof state, record: ShowRecord): void => {
		operations.push(...stateChange(state, next));
		if (record.colorKey !== colorKey) {
			operations.push(...fillColorOf(record));
			colorKey = record.colorKey;
		}
		if (next.font !== state.font || next.size !== state.size) {
			operations.push(setFont(next.font ?? "", next.size));
		}
		state = next;
	};
	for (const { y, glyphs } of rows) {
		for (const run of runsOf(glyphs)) {
			const [{ x: start, font, format }] = run;
			for (const layer of format.layers) {
				setLook({ ...layer.state, font: font.name }, layer.record);
				const [a, b, c, d] = layer.matrix;
				const place: Matrix = [
					a,
					b,
					c,
					d,
					start + layer.dx,
					y + format.rise + layer.dy,
				];
				const unit = Math.hypot(a, b) || 1;
				const pen = new Pen(font, layer.state);
				for (const { code, x } of run) {
					pen.moveTo((x - start) / unit);
					pen.draw(code);
				}
				operations.push(setMatrix(multiply(place, toUser)), draw(pen.finish()));
			}
		}
	}
	setLook(last.textState, last);
	return operations;
}

/** Black is the colour of a text nobody set another one for. */
const fillColorOf = ({ fillColor }: ShowRecord): readonly string[] =>
	fillColor.length === 0 ? ["0 g"] : fillColor;

/** Where a row starts and ends on the page; null = there is nothing in it. */
function spanOf(row: NewRow, old: ParagraphText): [number, number] | null {
	const copied = row.copyOf === null ? undefined : old.rows[row.copyOf];
	if (copied !== undefined) {
		return [copied.x0, copied.x1];
	}
	const [first, last] = [row.glyphs[0], row.glyphs.at(-1)];
	return first === undefined || last === undefined ? null : [first.x, last.end];
}

function boxOfRows(
	rows: readonly NewRow[],
	old: ParagraphText,
	{ rows: [{ size }] }: Paragraph,
): Box | null {
	const points = rows.flatMap((row) => {
		const span = spanOf(row, old);
		return span === null
			? []
			: span.flatMap(
					(x): Array<[number, number]> => [
						[x, row.y - BELOW * size],
						[x, row.y + ABOVE * size],
					],
				);
	});
	return points.length === 0 ? null : boxAround(points);
}

/**
 * Do rows added below the old ones lie over another text, a picture, a line, a
 * field, or off the page? What is there doesn't move (as in Acrobat).
 */
function reachesOver(
	rows: readonly NewRow[],
	page: PDFPage,
	{ lines, imageAreas, horizontals, verticals }: PageText,
	{ rows: oldRows, unit }: Paragraph,
	{ left, right }: Shape,
): boolean {
	const { size } = oldRows[0];
	const lowest = Math.min(...oldRows.map(({ y }) => y));
	const added = rows.filter(
		({ y, copyOf, glyphs }) =>
			y < lowest - 0.1 * size && (copyOf !== null || glyphs.length > 0),
	);
	const bottom = Math.min(...added.map(({ y }) => y)) - 0.2 * size;
	const area: Box = [left, bottom, right, lowest - 0.3 * size];
	if (added.length === 0) {
		return false;
	}
	const own = new Set(oldRows.flatMap(({ parts }) => parts));
	const others: readonly Box[] = [
		...lines
			.filter((other) => other.unit !== unit || !own.has(other.line))
			// Only the letters themselves, not the space around them.
			.map(
				({ line: { bbox, fontSize } }): Box => [
					bbox[0],
					bbox[1] + 0.2 * fontSize,
					bbox[2],
					bbox[3] - 0.15 * fontSize,
				],
			),
		...imageAreas,
		...horizontals,
		...verticals,
		...annotationAreas(page).map(({ box }) => box),
	];
	// A picture or a frame around the whole text isn't under it.
	const isAround = (box: Box): boolean =>
		box[0] <= area[0] && box[2] >= area[2] && box[3] >= lowest + size;
	const visible = visibleArea(page);
	return (
		others.some(
			(box) =>
				!isAround(box) &&
				box[0] < area[2] &&
				box[2] > area[0] &&
				box[1] < area[3] &&
				box[3] > area[1],
		) ||
		(visible !== null && overflow(area, visible) > SEEN_OVERFLOW)
	);
}

/** A warning about the edit made (null = nothing to report). */
export function paragraphNotice({
	usedFallbackFont,
	mayOverlap,
	mayBeClipped,
}: Pick<
	ReplacedParagraph,
	"usedFallbackFont" | "mayOverlap" | "mayBeClipped"
>): Message | null {
	const notices = [
		...(usedFallbackFont ? [message("textEdit.fallbackWords")] : []),
		...(mayOverlap ? [message("textEdit.mayOverlap")] : []),
		...(mayBeClipped ? [message("textEdit.mayBeClipped")] : []),
	];
	return notices.length === 0 ? null : joinMessages(notices);
}

export function paragraphErrorMessage(error: ParagraphEditError): Message {
	switch (error.kind) {
		case "paragraph-not-editable":
			return message("textEdit.paragraphNotEditable", {
				reason: error.reason,
			});
		case "page-not-readable":
			return message("textEdit.pageNotReadable");
		case "no-such-paragraph":
			return message("textEdit.noSuchParagraph");
		case "missing-characters":
			return missingCharactersMessage(error.characters);
		case "load-failed":
			return message("textEdit.failed");
	}
}
