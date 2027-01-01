// Editing an added text (020) as a whole: all its lines at once. The lines are
// divided where the user presses Enter, as when the text was added; its place,
// font, colour and underline stay.
import fontkit from "@cantoo/fontkit";
import { joinMessages, type Message, message } from "../i18n/index.ts";
import { visibleArea } from "../page-attributes.ts";
import { fail, ok, type Result } from "../result.ts";
import {
	type AddedLine,
	addedContent,
	documentWriter,
	embeddedWriter,
	LINE_HEIGHT,
	type LineWriter,
	placementNotice,
	placementOf,
	textLines,
} from "./add-text.ts";
import { areaOf, type ReadBlock, readBlock } from "./added-text-block.ts";
import {
	boxOf,
	type ChangedText,
	findMarked,
	load,
	removeAddedText,
	rewrite,
} from "./added-texts.ts";
import { readPageText } from "./content-units.ts";
import { charactersOf, type FontCharacters } from "./font-characters.ts";
import type { FontInfo } from "./fonts.ts";
import { invert, multiply, overflow } from "./geometry.ts";
import { encodeWithFont } from "./line-rewrite.ts";
import type { FallbackFontLoader, TextEditError } from "./text-edit.ts";

/** The text the user edited: which one and what was in it. */
export interface EditedAddedText {
	readonly id: string;
	readonly text: string;
}

export interface ReplacedAddedText extends ChangedText {
	/** Some lines look a little different: their font lacked a character. */
	readonly usedFallbackFont: boolean;
}

/** The fonts Noto the program adds texts with. */
const isNoto = ({ name }: FontInfo): boolean => /^Noto ?S(ans|erif)/.test(name);

/**
 * The font a line is written in: the one the same line had, otherwise the
 * first of the fonts of the text that has all its characters. null = none.
 */
function fontFor(
	line: string,
	index: number,
	{ rows, fonts }: ReadBlock,
): string | null {
	const same = rows.filter(({ text }) => text === line);
	const near = [...rows].sort(
		(a, b) => Math.abs(a.index - index) - Math.abs(b.index - index),
	);
	for (const { font: name } of [...same, ...near]) {
		const font = fonts.get(name);
		if (font != null && encodeWithFont(font, line) !== null) {
			return name;
		}
	}
	return null;
}

/**
 * Characters of a line that can't be written, when neither a font of the text
 * nor the fallback one has the whole of it. Those no font has come first:
 * without them the line may fit into the font it had.
 */
function missingIn(
	line: string,
	{ fonts }: ReadBlock,
	fallback: FontCharacters,
): string[] {
	const missing = fallback.missing(line);
	const nowhere = missing.filter((char) =>
		[...fonts.values()].every(
			(font) => font === null || encodeWithFont(font, char) === null,
		),
	);
	return nowhere.length > 0 ? nowhere : missing;
}

/**
 * Replaces the whole text. Text without any letter removes it, also from the
 * list of added texts. On error the document doesn't change.
 */
export async function replaceAddedText(
	bytes: Uint8Array,
	pageIndex: number,
	edited: EditedAddedText,
	newText: string,
	loadFont: FallbackFontLoader,
): Promise<Result<ReplacedAddedText, TextEditError>> {
	const lines = textLines(newText.replace(/\t/g, " "));
	if (lines.every((line) => line.trim() === "")) {
		const removed = await removeAddedText(bytes, pageIndex, edited.id);
		return removed.ok
			? ok({ ...removed.value, usedFallbackFont: false })
			: removed;
	}
	const loaded = await load(bytes, pageIndex);
	if (loaded === null) {
		return fail({ kind: "load-failed" });
	}
	const { doc, page } = loaded;
	const pageText = readPageText(doc, page);
	const marked = findMarked(doc, page).find(({ id }) => id === edited.id);
	const block =
		pageText === null || marked === undefined
			? null
			: readBlock(pageText, marked);
	const oldBox = marked === undefined ? null : boxOf(pageText, marked);
	const toContent = block === null ? null : invert(block.record.ctm);
	if (
		marked === undefined ||
		block === null ||
		oldBox === null ||
		toContent === null ||
		block.text !== edited.text
	) {
		return fail({ kind: "no-such-line" });
	}
	const { size, space, record, underline } = block;
	const leading = LINE_HEIGHT * size;
	try {
		let usedFallbackFont = false;
		let fallback: (LineWriter & FontCharacters) | null = null;
		const missing = new Set<string>();
		const writers = new Map<string, LineWriter>();
		const written: AddedLine[] = [];
		for (const [index, text] of lines.entries()) {
			const name = fontFor(text, index, block);
			const font = name === null ? null : (block.fonts.get(name) ?? null);
			let writer: LineWriter;
			if (name !== null && font !== null) {
				writer = writers.get(name) ?? documentWriter(name, font, size);
				writers.set(name, writer);
			} else {
				if (fallback === null) {
					doc.registerFontkit(fontkit);
					const noto = await doc.embedFont(await loadFont(block.font.style), {
						subset: true,
					});
					fallback = {
						...embeddedWriter(page, noto, size),
						...charactersOf(noto),
					};
				}
				writer = fallback;
				for (const char of missingIn(text, block, fallback)) {
					missing.add(char);
				}
				// A Noto that lacked a character looks the same with it.
				usedFallbackFont ||= !isNoto(block.font);
			}
			const place = multiply([1, 0, 0, 1, 0, -index * leading], space);
			written.push({ text, matrix: multiply(place, toContent), writer });
		}
		if (missing.size > 0) {
			return fail({ kind: "missing-characters", characters: [...missing] });
		}
		const first = marked.operations[marked.begin];
		const move = marked.operations[marked.begin + 1];
		const end = marked.operations[marked.end];
		const start = move?.operator === "cm" ? move : first;
		if (start === undefined || end === undefined) {
			return fail({ kind: "no-such-line" });
		}
		const color = record.fillColor.length === 0 ? ["0 g"] : record.fillColor;
		const content = addedContent(written, { color, size, underline });
		rewrite(doc, marked, [
			{ start: start.end, end: end.start, text: `\n${content.join("\n")}\n` },
		]);
		const width = Math.max(
			...written.map(({ text, writer }) => writer.width(text.trimEnd())),
		);
		const newBox = areaOf(block, width, lines.length);
		const [before, after] = [oldBox, newBox].map((box) =>
			placementOf(page, box),
		);
		const area = visibleArea(page);
		return ok({
			bytes: await doc.save(),
			oldBox,
			newBox,
			usedFallbackFont,
			placement: {
				// Only what the edit made worse is worth a notice.
				offPage:
					after?.offPage === true &&
					area !== null &&
					overflow(newBox, area) > overflow(oldBox, area) + 0.01,
				underField: after?.underField === true && before?.underField !== true,
			},
		});
	} catch {
		return fail({ kind: "load-failed" });
	}
}

/** A warning about the edit made (null = nothing to report). */
export function addedTextNotice({
	usedFallbackFont,
	placement,
}: Pick<ReplacedAddedText, "usedFallbackFont" | "placement">): Message | null {
	const place = placement === null ? null : placementNotice(placement);
	const notices = [
		...(usedFallbackFont ? [message("textEdit.fallbackWords")] : []),
		...(place === null ? [] : [place]),
	];
	return notices.length === 0 ? null : joinMessages(notices);
}
