// Font size box of the format bar (spec 020): one field to type any size into
// and an arrow that opens a list of sizes — as the font size box in Word.
// The list is drawn by the app itself: a suggestion list of the field
// (datalist) doesn't open in the program (owner's test 2026-12-20).
import { parseSize, SIZE_CHOICES } from "../core/text/text-format.ts";
import { keyName } from "./keys.ts";

export interface SizeComboOptions {
	/** Name of the field (also its tooltip). */
	readonly label: string;
	/** Name of the arrow button and of the list. */
	readonly listLabel: string;
	/** A valid size was typed or chosen. */
	onChange(size: number): void;
	/** A size was chosen from the list: the text field may take the focus back. */
	onChosen(): void;
}

export interface SizeCombo {
	readonly element: HTMLElement;
	readonly input: HTMLInputElement;
	/** Shows the current size (unless the user is typing into the field). */
	show(size: number): void;
	/** Uses what was typed; an invalid value returns the last valid one. */
	applyTyped(): void;
}

const format = (size: number): string => String(size).replace(".", ",");

let lastId = 0;

export function createSizeCombo(options: SizeComboOptions): SizeCombo {
	const id = `text-add-size-${++lastId}`;
	let current: number | null = null;
	let active = -1;

	const element = document.createElement("span");
	element.className = "text-add-size-combo";

	const input = document.createElement("input");
	input.type = "text";
	input.inputMode = "decimal";
	input.className = "text-add-size";
	input.setAttribute("aria-label", options.label);
	input.title = options.label;
	input.setAttribute("role", "combobox");
	input.setAttribute("aria-autocomplete", "none");
	input.setAttribute("aria-controls", `${id}-list`);
	input.setAttribute("aria-expanded", "false");

	const arrow = document.createElement("button");
	arrow.type = "button";
	arrow.className = "text-add-size-arrow";
	arrow.setAttribute("aria-label", options.listLabel);
	arrow.title = options.listLabel;
	arrow.tabIndex = -1;
	arrow.textContent = "▾";

	const list = document.createElement("div");
	list.className = "text-add-size-list";
	list.id = `${id}-list`;
	list.setAttribute("role", "listbox");
	list.setAttribute("aria-label", options.listLabel);
	list.hidden = true;
	const items = SIZE_CHOICES.map((size, index) => {
		const item = document.createElement("div");
		item.id = `${id}-${index}`;
		item.className = "text-add-size-option";
		item.setAttribute("role", "option");
		item.textContent = String(size);
		// The press must not take the focus from the field (the bar would close).
		item.addEventListener("mousedown", (event) => event.preventDefault());
		item.addEventListener("click", () => choose(index));
		return item;
	});
	list.append(...items);
	element.append(input, arrow, list);

	function highlight(index: number): void {
		active = index;
		items.forEach((item, i) => {
			item.setAttribute("aria-selected", String(i === index));
		});
		const item = items[index];
		if (item === undefined) {
			input.removeAttribute("aria-activedescendant");
		} else {
			input.setAttribute("aria-activedescendant", item.id);
			item.scrollIntoView({ block: "nearest" });
		}
	}

	function open(): void {
		list.hidden = false;
		input.setAttribute("aria-expanded", "true");
		highlight(current === null ? -1 : SIZE_CHOICES.indexOf(current));
	}

	function close(): void {
		list.hidden = true;
		input.setAttribute("aria-expanded", "false");
		highlight(-1);
	}

	function choose(index: number): void {
		const size = SIZE_CHOICES[index];
		close();
		if (size !== undefined) {
			current = size;
			input.value = format(size);
			options.onChange(size);
			options.onChosen();
		}
	}

	function applyTyped(): void {
		const size = parseSize(input.value);
		if (size === null) {
			input.value = current === null ? "" : format(current);
			return;
		}
		current = size;
		input.value = format(size);
		options.onChange(size);
	}

	arrow.addEventListener("mousedown", (event) => event.preventDefault());
	arrow.addEventListener("click", () => {
		if (list.hidden) {
			open();
			input.focus();
		} else {
			close();
		}
	});
	// A new size replaces the old one (as in the font size box of Word).
	input.addEventListener("focus", () => input.select());
	input.addEventListener("blur", close);
	input.addEventListener("change", applyTyped);
	input.addEventListener("keydown", (event) => {
		const key = keyName(event);
		if (key === "arrowdown" || key === "arrowup") {
			event.preventDefault();
			if (list.hidden) {
				open();
				return;
			}
			const step = key === "arrowdown" ? 1 : -1;
			const start = active === -1 ? (step === 1 ? -1 : items.length) : active;
			highlight(Math.min(items.length - 1, Math.max(0, start + step)));
		} else if (key === "enter" && !event.ctrlKey) {
			event.preventDefault();
			if (!list.hidden && active !== -1) {
				choose(active);
			} else {
				close();
				applyTyped();
				options.onChosen();
			}
		} else if (key === "escape" && !list.hidden) {
			// Esc closes only the list, not the whole new text.
			event.preventDefault();
			event.stopPropagation();
			close();
		}
	});

	return {
		element,
		input,
		show(size) {
			current = size;
			if (document.activeElement !== input) {
				input.value = format(size);
			}
		},
		applyTyped,
	};
}
