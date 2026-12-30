// The field for a whole paragraph (spec 018): it lies exactly over it and
// divides the text into rows like the finished document will. Enter = a new
// line, Ctrl+Enter or a click elsewhere confirms, Esc cancels. The text itself
// is written by the core (src/core/text/paragraph-edit.ts).
import { caretAt, type ParagraphInfo } from "../core/text/paragraph-info.ts";
import type { TypingField } from "./add-text-field.ts";
import { tr } from "./i18n.ts";
import { keyName } from "./keys.ts";
import type { PagePoint } from "./page-point.ts";

export interface ParagraphFieldOptions {
	/** Where the user clicked: the caret goes there. */
	readonly target: PagePoint;
	readonly paragraph: ParagraphInfo;
	/** text = null: cancelled (Esc). */
	onFinish(text: string | null): void;
}

export interface ParagraphField extends TypingField {
	readonly input: HTMLTextAreaElement;
}

/** The baseline is this far below the middle of a row (in font sizes). */
const BASELINE = 0.34;
/** Letters aren't moved closer or further apart more than this. */
const MAX_SPACING = 0.15;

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

	const input = document.createElement("textarea");
	input.className = "text-paragraph-editor";
	input.value = text;
	input.spellcheck = false;
	input.setAttribute("aria-label", tr("textEdit.paragraphInput"));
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
		} else if (keyName(event) === "enter" && event.ctrlKey) {
			event.preventDefault();
			finish(true);
		}
	});
	// Not right away: the field also loses the focus when pdf.js removes it
	// while redrawing the page, and it must not find it gone.
	input.addEventListener("blur", () => queueMicrotask(() => finish(true)));

	// The place was clicked, so it can be seen: nothing needs to scroll.
	input.focus({ preventScroll: true });
	const caret = caretAt(paragraph, pdfX, pdfY, paragraph.fontSize);
	input.setSelectionRange(caret, caret);
	return {
		input,
		cancel: () => finish(false),
		confirm: () => finish(true),
		hasText: () => !finished && input.value !== text,
	};
}
