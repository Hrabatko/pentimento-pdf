// The field for new text with its format bar (spec 020): font, size, colour,
// bold and italic. The field shows the text roughly as it will look (the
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
import { tr } from "./i18n.ts";
import { keyName } from "./keys.ts";

export interface AddTextFieldOptions {
	readonly pageElement: HTMLElement;
	readonly viewport: PageViewport;
	/** The clicked point in page coordinates. */
	readonly at: readonly [number, number];
	readonly options: FormatOptions;
	/** text = null: cancelled (Esc). */
	onFinish(text: string | null, format: TextFormat): void;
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
export function openAddTextField(field: AddTextFieldOptions): () => void {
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

	const font = document.createElement("select");
	font.setAttribute("aria-label", tr("addText.font"));
	font.title = tr("addText.font");
	const sansOption = new Option(tr("addText.fontSans"), SANS);
	const serifOption = new Option(tr("addText.fontSerif"), SERIF);
	font.append(sansOption, serifOption);
	const documentOptions = options.fonts.map((pageFont) => {
		const option = new Option(pageFont.label, DOCUMENT + pageFont.name);
		font.append(option);
		return { option, pageFont };
	});

	const size = document.createElement("input");
	size.type = "text";
	size.inputMode = "decimal";
	size.className = "text-add-size";
	size.setAttribute("aria-label", tr("addText.size"));
	size.title = tr("addText.size");
	// The list of sizes is its own drop-down: a suggestion list (datalist)
	// of the field doesn't open in the program (owner's test 2026-12-20).
	const sizes = document.createElement("select");
	sizes.className = "text-add-sizes";
	sizes.setAttribute("aria-label", tr("addText.sizeList"));
	sizes.title = tr("addText.sizeList");
	sizes.append(new Option("", ""));
	for (const choice of SIZE_CHOICES) {
		sizes.append(new Option(String(choice), String(choice)));
	}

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

	bar.append(
		font,
		size,
		sizes,
		...swatches.map(({ swatch }) => swatch),
		custom,
		bold,
		italic,
	);

	const input = document.createElement("textarea");
	input.className = "text-add-editor";
	input.rows = 1;
	input.wrap = "off";
	input.spellcheck = false;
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
		font.value =
			format.documentFont !== null
				? DOCUMENT + format.documentFont
				: format.style.serif
					? SERIF
					: SANS;
		if (document.activeElement !== size) {
			size.value = String(format.size).replace(".", ",");
		}
		sizes.value = SIZE_CHOICES.includes(format.size) ? String(format.size) : "";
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
		for (const { option, pageFont } of documentOptions) {
			const usable = pageFont.supports(input.value);
			option.disabled = !usable;
			option.title = usable ? "" : tr("addText.fontUnavailable");
		}
		const chosen = documentOptions.find(
			({ pageFont }) => pageFont.name === format.documentFont,
		);
		if (chosen?.option.disabled === true) {
			// The chosen font can't write what was just typed: the matching Noto.
			setFormat({
				documentFont: null,
				style: { ...format.style, serif: chosen.pageFont.style.serif },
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

	font.addEventListener("change", () => {
		const value = font.value;
		if (value.startsWith(DOCUMENT)) {
			setFormat({ documentFont: value.slice(DOCUMENT.length) });
		} else {
			setFormat({
				documentFont: null,
				style: { ...format.style, serif: value === SERIF },
			});
		}
		input.focus();
	});
	const applySize = (): void => {
		const value = parseSize(size.value);
		if (value !== null) {
			setFormat({ size: value });
		} else {
			size.value = String(format.size).replace(".", ",");
		}
	};
	size.addEventListener("change", applySize);
	sizes.addEventListener("change", () => {
		const value = parseSize(sizes.value);
		if (value !== null) {
			setFormat({ size: value });
		}
		input.focus();
	});
	// A new size replaces the old one (as in a font size box of Word).
	size.addEventListener("focus", () => size.select());
	size.addEventListener("keydown", (event) => {
		if (event.key === "Enter") {
			event.preventDefault();
			applySize();
			input.focus();
		}
	});
	custom.addEventListener("input", () => {
		const color = parseCssColor(custom.value);
		if (color !== null) {
			setFormat({ color });
		}
	});
	bold.addEventListener("click", () => toggleStyle("bold"));
	italic.addEventListener("click", () => toggleStyle("italic"));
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
			if (event.target === size) {
				applySize();
			}
			event.preventDefault();
			finish(true);
		} else if (event.ctrlKey && (key === "b" || key === "i")) {
			event.preventDefault();
			toggleStyle(key === "b" ? "bold" : "italic");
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
	return () => finish(false);
}
