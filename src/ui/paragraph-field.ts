// The field for a whole paragraph (spec 018): it lies exactly over it and
// divides the text into rows like the finished document will. A text added in
// the program (020) has the same field, only its lines are divided just where
// the user pressed Enter. Enter = a new line, Ctrl+Enter or a click elsewhere
// confirms, Esc cancels. The text itself is written by the core
// (src/core/text/paragraph-edit.ts, added-text-edit.ts).

import { LINE_HEIGHT } from "../core/text/add-text.ts";
import {
	type AddedTextBlock,
	inBlock,
	widthOf,
} from "../core/text/added-text-block.ts";
import { apply } from "../core/text/geometry.ts";
import { caretAt, type ParagraphInfo } from "../core/text/paragraph-info.ts";
import type { TypingField } from "./add-text-field.ts";
import { tr } from "./i18n.ts";
import { keyName } from "./keys.ts";
import type { PagePoint } from "./page-point.ts";

interface FieldOptions {
	/** Where the user clicked: the caret goes there. */
	readonly target: PagePoint;
	/** text = null: cancelled (Esc). */
	onFinish(text: string | null): void;
}

export interface ParagraphFieldOptions extends FieldOptions {
	readonly paragraph: ParagraphInfo;
}

export interface AddedTextFieldOptions extends FieldOptions {
	readonly block: AddedTextBlock;
	/** Only a single line is edited: Enter confirms it. */
	readonly onlyLine: boolean;
}

export interface ParagraphField extends TypingField {
	readonly input: HTMLTextAreaElement;
}

/** The baseline is this far below the middle of a row (in font sizes). */
const BASELINE = 0.34;
/** Letters aren't moved closer or further apart more than this. */
const MAX_SPACING = 0.15;
/** Room for the caret behind the longest line (in font sizes). */
const CARET_ROOM = 0.2;

/**
 * Fonts to show the text in. The font of the document is often installed in
 * Windows too ("TimesNewRomanPSMT" is Times New Roman), otherwise a similar
 * one is used.
 */
export function fontFamilyOf(name: string, serif: boolean): string {
	const family = name
		.replace(/[-,].*$/, "")
		.replace(/(?:PS)?MT$/, "")
		.replace(/[^A-Za-z0-9 ]/g, "")
		.replace(/([a-z])([A-Z])/g, "$1 $2");
	const similar = serif
		? '"Times New Roman", "Noto Serif", serif'
		: 'Arial, "Noto Sans", sans-serif';
	return family === "" ? similar : `"${family}", ${similar}`;
}

/**
 * How far apart the letters must be for the rows to be as long as in the
 * document and to end with the same words: the font is often only a similar
 * one and bold words aren't bold in the field.
 */
function letterSpacing(
	{ rows, text, shape }: ParagraphInfo,
	font: string,
	scale: number,
	fontSize: number,
): number {
	const context = document.createElement("canvas").getContext("2d");
	if (context === null || rows.length === 0) {
		return 0;
	}
	context.font = font;
	const room = (shape.right - shape.left) * scale;
	let missing = 0;
	let letters = 0;
	// Between these the rows end where they do in the document.
	let least = -Infinity;
	let most = Infinity;
	for (const [i, { from, edges, width }] of rows.entries()) {
		const row = text.slice(from, from + edges.length - 1);
		const drawn = context.measureText(row).width;
		missing += width * scale - drawn;
		letters += row.length;
		const free = room - (i === 0 ? Math.max(0, shape.indent) * scale : 0);
		most = Math.min(most, (free - drawn) / Math.max(1, row.length));
		const next = rows[i + 1];
		const [word = ""] =
			next === undefined ? [] : text.slice(next.from).split(/\s/, 1);
		if (word !== "") {
			const longer = `${row} ${word}`;
			least = Math.max(
				least,
				(free - context.measureText(longer).width) / longer.length + 0.01,
			);
		}
	}
	const limit = MAX_SPACING * fontSize;
	const spacing = Math.min(
		most,
		Math.max(least, missing / Math.max(1, letters)),
	);
	return Math.min(limit, Math.max(-limit, spacing));
}

export function openParagraphField({
	target,
	paragraph,
	onFinish,
}: ParagraphFieldOptions): ParagraphField {
	const { viewport, pageElement, pdfX, pdfY } = target;
	const { shape, style, text } = paragraph;
	const { scale } = viewport;
	const fontSize = paragraph.fontSize * scale;
	const rowHeight = shape.leading * scale;
	const top =
		(paragraph.rows[0]?.y ?? 0) +
		BASELINE * paragraph.fontSize +
		shape.leading / 2;
	const [x = 0, y = 0] = viewport.convertToViewportPoint(shape.left, top);
	const family = fontFamilyOf(paragraph.fontName, style.serif);
	const [weight, slant] = [
		style.bold ? "700" : "400",
		style.italic ? "italic" : "normal",
	];

	const input = createInput(text, tr("textEdit.paragraphInput"));
	Object.assign(input.style, {
		left: `${x}px`,
		top: `${y}px`,
		width: `${(shape.right - shape.left) * scale + 1}px`,
		fontFamily: family,
		fontSize: `${fontSize}px`,
		fontWeight: weight,
		fontStyle: slant,
		lineHeight: `${rowHeight}px`,
		letterSpacing: `${letterSpacing(paragraph, `${slant} ${weight} ${fontSize}px ${family}`, scale, fontSize)}px`,
		textAlign: shape.alignment,
		textIndent: `${shape.indent * scale}px`,
		transform: `rotate(${viewport.rotation}deg)`,
	});
	const least = paragraph.rows.length * rowHeight;
	const grow = (): void => {
		input.style.height = "0px";
		input.style.height = `${Math.max(least, input.scrollHeight)}px`;
	};
	pageElement.append(input);
	const caret = caretAt(paragraph, pdfX, pdfY, paragraph.fontSize);
	return startField(input, grow, caret, onFinish);
}

/**
 * The field for all lines of an added text. It is as wide as its longest line
 * and lies in the direction of the text, whichever way the page is turned.
 */
export function openAddedTextField({
	target,
	block,
	onlyLine,
	onFinish,
}: AddedTextFieldOptions): ParagraphField {
	const { viewport, pageElement, pdfX, pdfY } = target;
	const { space, size, text } = block;
	const { style, name } = block.font;
	const { scale } = viewport;
	const fontSize = size * scale;
	const rowHeight = LINE_HEIGHT * fontSize;
	const top = BASELINE * size + (LINE_HEIGHT * size) / 2;
	const onScreen = (x: number, y: number): readonly number[] =>
		viewport.convertToViewportPoint(...apply(space, x, y));
	const [left = 0, above = 0] = onScreen(0, top);
	const [right = 0, below = 0] = onScreen(1, top);
	const angle = (Math.atan2(below - above, right - left) * 180) / Math.PI;

	const label = tr(onlyLine ? "textEdit.input" : "addText.editInput");
	const input = createInput(text, label);
	input.classList.add("unwrapped");
	input.wrap = "off";
	Object.assign(input.style, {
		left: `${left}px`,
		top: `${above}px`,
		fontFamily: fontFamilyOf(name, style.serif),
		fontSize: `${fontSize}px`,
		fontWeight: style.bold ? "700" : "400",
		fontStyle: style.italic ? "italic" : "normal",
		lineHeight: `${rowHeight}px`,
		transform: `rotate(${angle}deg)`,
	});
	// The original text must not be seen beside a shorter one.
	const least = widthOf(block) * scale;
	const count = text.split("\n").length;
	const grow = (): void => {
		if (onlyLine && input.value.includes("\n")) {
			// Pasted lines are put on this one.
			input.value = input.value.replace(/\n/g, " ");
		}
		const lines = Math.max(count, input.value.split("\n").length);
		input.style.height = `${lines * rowHeight}px`;
		input.style.width = "0px";
		const width = Math.max(least, input.scrollWidth);
		input.style.width = `${width + CARET_ROOM * fontSize}px`;
	};
	pageElement.append(input);
	const caret = caretAt(block, ...inBlock(block, pdfX, pdfY), size);
	return startField(input, grow, caret, onFinish, onlyLine);
}

function createInput(text: string, label: string): HTMLTextAreaElement {
	const input = document.createElement("textarea");
	input.className = "text-paragraph-editor";
	input.value = text;
	input.spellcheck = false;
	input.setAttribute("aria-label", label);
	return input;
}

/** What both fields have in common: growing, keys and finishing. */
function startField(
	input: HTMLTextAreaElement,
	grow: () => void,
	caret: number,
	onFinish: (text: string | null) => void,
	enterConfirms = false,
): ParagraphField {
	const text = input.value;
	grow();

	let finished = false;
	const finish = (save: boolean): void => {
		if (finished) {
			return;
		}
		finished = true;
		const typed = input.value;
		input.remove();
		onFinish(save ? typed : null);
	};
	input.addEventListener("input", grow);
	input.addEventListener("keydown", (event) => {
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			finish(false);
		} else if (keyName(event) === "enter" && (event.ctrlKey || enterConfirms)) {
			event.preventDefault();
			finish(true);
		}
	});
	// Not right away: the field also loses the focus when pdf.js removes it
	// while redrawing the page, and it must not find it gone.
	input.addEventListener("blur", () => queueMicrotask(() => finish(true)));

	// The place was clicked, so it can be seen: nothing needs to scroll.
	input.focus({ preventScroll: true });
	input.setSelectionRange(caret, caret);
	return {
		input,
		cancel: () => finish(false),
		confirm: () => finish(true),
		hasText: () => !finished && input.value !== text,
	};
}
