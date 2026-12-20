// Drop-down boxes of the format bar (spec 020): a field with an arrow that
// opens a list — the font size box (any size can be typed, as in Word) and
// the font box (choose only). Both look and work the same (owner's decision
// 2026-12-20). The list is drawn by the app itself: a suggestion list of the
// field (datalist) doesn't open in the program (owner's test 2026-12-20).
import { keyName } from "./keys.ts";

export interface ComboItem {
	readonly value: string;
	readonly label: string;
}

export interface ComboOptions {
	/** Name of the field (also its tooltip). */
	readonly label: string;
	/** Name of the arrow button and of the list. */
	readonly listLabel: string;
	/** Class of the field (its width). */
	readonly className: string;
	readonly items: readonly ComboItem[];
	/**
	 * Typed text → value (null = invalid). Without it the field can't be typed
	 * into: the value is only chosen from the list.
	 */
	readonly parse?: (text: string) => string | null;
	/** Text of the field for a value (default: the item's label or the value). */
	readonly display?: (value: string) => string;
	/** A valid value was typed or chosen. */
	onChange(value: string): void;
	/** A value was chosen: the text field may take the focus back. */
	onChosen(): void;
}

export interface Combo {
	readonly element: HTMLElement;
	readonly input: HTMLInputElement;
	/** Shows the current value (unless the user is typing into the field). */
	show(value: string): void;
	/** Uses what was typed; an invalid value returns the last valid one. */
	applyTyped(): void;
	/** An item that can't be chosen now, with the reason as its tooltip. */
	setDisabled(value: string, disabled: boolean, reason: string): void;
}

let lastId = 0;

export function createCombo(options: ComboOptions): Combo {
	const id = `text-add-combo-${++lastId}`;
	const editable = options.parse !== undefined;
	const display =
		options.display ??
		((value: string) =>
			options.items.find((item) => item.value === value)?.label ?? value);
	let current: string | null = null;
	let active = -1;

	const element = document.createElement("span");
	element.className = "text-add-combo";

	const input = document.createElement("input");
	input.type = "text";
	input.className = options.className;
	input.readOnly = !editable;
	if (editable) {
		input.inputMode = "decimal";
	}
	input.setAttribute("aria-label", options.label);
	input.title = options.label;
	input.setAttribute("role", "combobox");
	input.setAttribute("aria-autocomplete", "none");
	input.setAttribute("aria-controls", `${id}-list`);
	input.setAttribute("aria-expanded", "false");

	const arrow = document.createElement("button");
	arrow.type = "button";
	arrow.className = "text-add-combo-arrow";
	arrow.setAttribute("aria-label", options.listLabel);
	arrow.title = options.listLabel;
	arrow.tabIndex = -1;
	arrow.textContent = "▾";

	const list = document.createElement("div");
	list.className = "text-add-combo-list";
	list.id = `${id}-list`;
	list.setAttribute("role", "listbox");
	list.setAttribute("aria-label", options.listLabel);
	list.hidden = true;
	const items = options.items.map((entry, index) => {
		const item = document.createElement("div");
		item.id = `${id}-${index}`;
		item.className = "text-add-combo-option";
		item.setAttribute("role", "option");
		item.textContent = entry.label;
		// The press must not take the focus from the field (the bar would close).
		item.addEventListener("mousedown", (event) => event.preventDefault());
		item.addEventListener("click", () => choose(index));
		return item;
	});
	list.append(...items);
	element.append(input, arrow, list);

	const usable = (index: number): boolean =>
		items[index]?.getAttribute("aria-disabled") !== "true";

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
		highlight(options.items.findIndex((item) => item.value === current));
	}

	function close(): void {
		list.hidden = true;
		input.setAttribute("aria-expanded", "false");
		highlight(-1);
	}

	function toggle(): void {
		if (list.hidden) {
			open();
			input.focus();
		} else {
			close();
		}
	}

	function choose(index: number): void {
		const entry = options.items[index];
		if (entry === undefined || !usable(index)) {
			return;
		}
		close();
		current = entry.value;
		input.value = display(entry.value);
		options.onChange(entry.value);
		options.onChosen();
	}

	/** Next usable item from `start` in direction `step` (stays at the end). */
	function next(start: number, step: number): number {
		for (let i = start + step; i >= 0 && i < items.length; i += step) {
			if (usable(i)) {
				return i;
			}
		}
		return active;
	}

	function applyTyped(): void {
		if (options.parse === undefined) {
			return;
		}
		const value = options.parse(input.value);
		if (value === null) {
			input.value = current === null ? "" : display(current);
			return;
		}
		current = value;
		input.value = display(value);
		options.onChange(value);
	}

	arrow.addEventListener("mousedown", (event) => event.preventDefault());
	arrow.addEventListener("click", toggle);
	if (editable) {
		// A new size replaces the old one (as in the font size box of Word).
		input.addEventListener("focus", () => input.select());
		input.addEventListener("change", applyTyped);
	} else {
		// A field that can't be typed into opens its list on a click.
		input.addEventListener("mousedown", (event) => {
			event.preventDefault();
			toggle();
		});
	}
	input.addEventListener("blur", close);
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
			highlight(next(start, step));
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
		show(value) {
			current = value;
			if (!editable || document.activeElement !== input) {
				input.value = display(value);
			}
		},
		applyTyped,
		setDisabled(value, disabled, reason) {
			const index = options.items.findIndex((item) => item.value === value);
			const item = items[index];
			if (item === undefined) {
				return;
			}
			if (disabled) {
				item.setAttribute("aria-disabled", "true");
				item.title = reason;
			} else {
				item.removeAttribute("aria-disabled");
				item.removeAttribute("title");
			}
		},
	};
}
