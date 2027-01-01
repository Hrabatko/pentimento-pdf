// The field for new text with its format bar (spec 020): font, size, colour,
// bold, italic and underline. The field shows the text roughly as it will look (the
// document's own fonts are only approximated by a serif or sans-serif font);
// the text itself is written by the core (src/core/text/add-text.ts).
import type { PageViewport } from "pdfjs-dist";
import {
	type FormatOptions,
	PRESET_COLORS,
	parseSize,
	type Rgb,
	SIZE_CHOICES,
	type TextFormat,
} from "../core/text/text-format.ts";
import { createCombo } from "./combo.ts";
import { tr } from "./i18n.ts";
import { keyName } from "./keys.ts";

export interface AddTextFieldOptions {
	readonly pageElement: HTMLElement;
	readonly viewport: PageViewport;
	/** The clicked point in page coordinates. */
	readonly at: readonly [number, number];
	readonly options: FormatOptions;
	/** What is in the field when it opens. */
	readonly text: string;
	/** text = null: cancelled (Esc). */
	onFinish(text: string | null, format: TextFormat): void;
}

/** An open field with typed text (a rewritten line or new text). */
export interface TypingField {
	/** Closes the field without using the text (Esc). */
	cancel(): void;
	/** Closes the field and uses the text (Enter, a click elsewhere). */
	confirm(): void;
	/** Text that closing the window would lose. */
	hasText(): boolean;
}

const COLOR_NAMES = [
	"addText.color.black",
	"addText.color.darkBlue",
	"addText.color.blue",
	"addText.color.red",
	"addText.color.green",
] as const;

const SANS = "sans";
const SERIF = "serif";
const DOCUMENT = "doc:";

function cssColor([r, g, b]: Rgb): string {
	const channel = (value: number) =>
		Math.round(value * 255)
			.toString(16)
			.padStart(2, "0");
	return `#${channel(r)}${channel(g)}${channel(b)}`;
}

function parseCssColor(value: string): Rgb | null {
	const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
	if (match === null) {
		return null;
	}
	const channel = (hex: string | undefined) =>
		Number.parseInt(hex ?? "0", 16) / 255;
	return [channel(match[1]), channel(match[2]), channel(match[3])];
}

function button(label: string, text: string): HTMLButtonElement {
	const element = document.createElement("button");
	element.type = "button";
	element.title = label;
	element.setAttribute("aria-label", label);
	element.textContent = text;
	return element;
}

/**
 * Opens the field at the clicked point with the bar above it. Enter = a new
 * line, Ctrl+Enter or focus leaving the field and the bar = add, Esc =
 * cancel. Returns a function that cancels the field.
 */
export function openAddTextField(field: AddTextFieldOptions): TypingField {
	const { pageElement, viewport, at, options } = field;
	let format = options.defaultFormat;
	const [left, top] = viewport.convertToViewportPoint(at[0], at[1]) as [
		number,
		number,
	];

	const box = document.createElement("div");
	box.className = "text-add-box";
	Object.assign(box.style, { left: `${left}px`, top: `${top}px` });

	const bar = document.createElement("div");
	bar.className = "text-add-bar";
	bar.setAttribute("role", "toolbar");
	bar.setAttribute("aria-label", tr("addText.bar"));

	const font = createCombo({
		label: tr("addText.font"),
		listLabel: tr("addText.fontList"),
		className: "text-add-font",
		items: [
			{ value: SANS, label: tr("addText.fontSans") },
			{ value: SERIF, label: tr("addText.fontSerif") },
			...options.fonts.map((pageFont) => ({
				value: DOCUMENT + pageFont.name,
				label: pageFont.label,
			})),
		],
		onChange: chooseFont,
		onChosen: () => input.focus(),
	});

	const sizeText = (value: string): string => value.replace(".", ",");
	const sizeCombo = createCombo({
		label: tr("addText.size"),
		listLabel: tr("addText.sizeList"),
		className: "text-add-size",
		items: SIZE_CHOICES.map((size) => ({
			value: String(size),
			label: String(size),
		})),
		parse: (text) => {
			const size = parseSize(text);
			return size === null ? null : String(size);
		},
		display: sizeText,
		onChange: (value) => setFormat({ size: Number(value) }),
		onChosen: () => input.focus(),
	});

	const swatches = PRESET_COLORS.map((color, index) => {
		const swatch = button(tr(COLOR_NAMES[index] ?? "addText.color.black"), "");
		swatch.className = "text-add-swatch";
		swatch.style.background = cssColor(color);
		swatch.addEventListener("click", () => setFormat({ color }));
		return { swatch, color };
	});
	const custom = document.createElement("input");
	custom.type = "color";
	custom.setAttribute("aria-label", tr("addText.colorCustom"));
	custom.title = tr("addText.colorCustom");

	const bold = button(tr("addText.bold"), "B");
	bold.className = "text-add-bold";
	const italic = button(tr("addText.italic"), "I");
	italic.className = "text-add-italic";
	const underline = button(tr("addText.underline"), "U");
	underline.className = "text-add-underline";

	bar.append(
		font.element,
		sizeCombo.element,
		...swatches.map(({ swatch }) => swatch),
		custom,
		bold,
		italic,
		underline,
	);

	const input = document.createElement("textarea");
	input.className = "text-add-editor";
	input.rows = 1;
	input.wrap = "off";
	input.spellcheck = false;
	input.value = field.text;
	input.setAttribute("aria-label", tr("addText.input"));

	box.append(bar, input);
	pageElement.append(box);

	/**
	 * The bar stays within the page and the visible part of the window: near
	 * the right edge it moves left, near the top it goes under the field
	 * (owner's test 2026-12-20: at the right edge it was hidden).
	 */
	function placeBar(): void {
		bar.style.left = "0px";
		bar.classList.remove("below");
		const visible = pageElement.closest(".viewer-container") ?? pageElement;
		const area = visible.getBoundingClientRect();
		const page = pageElement.getBoundingClientRect();
		const right = Math.min(area.right, page.right) - 4;
		const left = Math.max(area.left, page.left) + 4;
		const rect = bar.getBoundingClientRect();
		let shift = 0;
		if (rect.right > right) {
			shift = right - rect.right;
		}
		if (rect.left + shift < left) {
			shift = left - rect.left;
		}
		bar.style.left = `${shift}px`;
		if (rect.top < Math.max(area.top, page.top)) {
			bar.classList.add("below");
		}
	}

	const sameColor = (a: Rgb, b: Rgb) =>
		a.every((value, i) => Math.abs(value - (b[i] ?? 0)) < 0.01);

	/** Shows the format in the bar and in the field. */
	function render(): void {
		const scale = viewport.scale;
		const fontSize = format.size * scale;
		const documentFont = options.fonts.find(
			(pageFont) => pageFont.name === format.documentFont,
		);
		const style = documentFont?.style ?? format.style;
		font.show(
			format.documentFont !== null
				? DOCUMENT + format.documentFont
				: format.style.serif
					? SERIF
					: SANS,
		);
		sizeCombo.show(String(format.size));
		underline.setAttribute("aria-pressed", String(format.underline));
		for (const { swatch, color } of swatches) {
			swatch.setAttribute(
				"aria-pressed",
				String(sameColor(color, format.color)),
			);
		}
		custom.value = cssColor(format.color);
		const fromFont = documentFont !== undefined;
		for (const [toggle, on] of [
			[bold, format.style.bold],
			[italic, format.style.italic],
		] as const) {
			toggle.disabled = fromFont;
			toggle.setAttribute("aria-pressed", String(!fromFont && on));
			toggle.title = fromFont
				? tr("addText.styleFromFont")
				: toggle === bold
					? tr("addText.bold")
					: tr("addText.italic");
		}
		Object.assign(input.style, {
			// The line box is taller than the letters: the capitals start at the click.
			top: `${-fontSize * 0.18}px`,
			fontSize: `${fontSize}px`,
			color: cssColor(format.color),
			fontFamily: style.serif
				? '"Noto Serif", "Times New Roman", serif'
				: 'Arial, "Noto Sans", sans-serif',
			fontWeight: style.bold ? "700" : "400",
			fontStyle: style.italic ? "italic" : "normal",
			textDecoration: format.underline ? "underline" : "none",
		});
		grow();
	}

	function grow(): void {
		const lines = input.value.split("\n");
		input.rows = Math.max(1, lines.length);
		const longest = Math.max(1, ...lines.map((line) => line.length));
		input.style.width = `${(longest + 1) * format.size * viewport.scale * 0.62}px`;
	}

	/** Fonts of the document that lack a typed character can't be chosen. */
	function updateFonts(): void {
		for (const pageFont of options.fonts) {
			font.setDisabled(
				DOCUMENT + pageFont.name,
				!pageFont.supports(input.value),
				tr("addText.fontUnavailable"),
			);
		}
		const chosen = options.fonts.find(
			(pageFont) => pageFont.name === format.documentFont,
		);
		if (chosen !== undefined && !chosen.supports(input.value)) {
			// The chosen font can't write what was just typed: the matching Noto.
			setFormat({
				documentFont: null,
				style: { ...format.style, serif: chosen.style.serif },
			});
		}
	}

	function setFormat(change: Partial<TextFormat>): void {
		format = { ...format, ...change };
		render();
	}

	function toggleStyle(key: "bold" | "italic"): void {
		if (format.documentFont === null) {
			setFormat({ style: { ...format.style, [key]: !format.style[key] } });
		}
	}

	function chooseFont(value: string): void {
		if (value.startsWith(DOCUMENT)) {
			setFormat({ documentFont: value.slice(DOCUMENT.length) });
		} else {
			setFormat({
				documentFont: null,
				style: { ...format.style, serif: value === SERIF },
			});
		}
	}

	const toggleUnderline = (): void =>
		setFormat({ underline: !format.underline });

	custom.addEventListener("input", () => {
		const color = parseCssColor(custom.value);
		if (color !== null) {
			setFormat({ color });
		}
	});
	bold.addEventListener("click", () => toggleStyle("bold"));
	italic.addEventListener("click", () => toggleStyle("italic"));
	underline.addEventListener("click", toggleUnderline);
	// Buttons of the bar don't take the focus from the field.
	bar.addEventListener("mousedown", (event) => {
		if (event.target instanceof HTMLButtonElement) {
			event.preventDefault();
		}
	});

	let finished = false;
	const finish = (save: boolean): void => {
		if (finished) {
			return;
		}
		finished = true;
		box.remove();
		field.onFinish(save ? input.value : null, format);
	};
	const confirm = (): void => {
		if (document.activeElement === sizeCombo.input) {
			sizeCombo.applyTyped();
		}
		finish(true);
	};
	input.addEventListener("input", () => {
		grow();
		updateFonts();
	});
	box.addEventListener("keydown", (event) => {
		const key = keyName(event);
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			finish(false);
		} else if (key === "enter" && event.ctrlKey) {
			event.preventDefault();
			confirm();
		} else if (event.ctrlKey && (key === "b" || key === "i")) {
			event.preventDefault();
			toggleStyle(key === "b" ? "bold" : "italic");
		} else if (event.ctrlKey && key === "u") {
			event.preventDefault();
			toggleUnderline();
		}
	});
	// Focus leaving both the field and its bar adds the text (as Acrobat does).
	box.addEventListener("focusout", (event) => {
		const next = event.relatedTarget;
		if (next instanceof Node && box.contains(next)) {
			return;
		}
		// A colour picker or the list of fonts may take the focus for a moment.
		setTimeout(() => {
			if (!box.contains(document.activeElement)) {
				finish(true);
			}
		}, 0);
	});

	render();
	updateFonts();
	placeBar();
	input.focus();
	return {
		cancel: () => finish(false),
		confirm,
		hasText: () => !finished && input.value.trim() !== "",
	};
}
