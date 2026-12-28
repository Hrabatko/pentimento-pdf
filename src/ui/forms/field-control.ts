// The control of one form field on the page (spec 026): a real input, so that
// the keyboard and screen readers work the usual way. It is seen only while the
// user is in it; otherwise the page shows the value.
import {
	type FieldFont,
	firstItem,
	itemsSeen,
	LINE_HEIGHT,
	padding,
	textSize,
} from "../../core/forms/field-picture.ts";
import type { FieldValue } from "../../core/forms/field-values.ts";
import { editedNumber } from "../../core/forms/number-format.ts";
import {
	isOnWith,
	type ShownAction,
	type ShownField,
} from "../../core/forms/shown-field.ts";
import { createCombo } from "../combo.ts";
import { tr } from "../i18n.ts";
import { cssFont } from "./field-paint.ts";

export interface ControlEvents {
	/** The user has confirmed a value; `again` = still in the same field. */
	onValue(value: FieldValue, again: boolean): void;
	/** The user is done with the field. */
	onLeave(): void;
}

export interface FieldControl {
	/** What the box holds. */
	readonly element: HTMLElement;
	/** Shows a value filled in elsewhere or returned. */
	show(value: FieldValue): void;
	/** The size of the text depends on the font. */
	useFont(font: FieldFont): void;
	/** Something is typed that isn't confirmed yet. */
	hasChange(): boolean;
	confirm(): void;
}

type FieldOf<Kind extends ShownField["kind"]> = Extract<
	ShownField,
	{ kind: Kind }
>;

/** Enter confirms and leaves the field, Esc returns what was in it. */
function listenForEnd(
	element: HTMLElement,
	{
		confirm,
		restore,
		leave,
		enterEnds,
	}: {
		confirm(): void;
		restore(): void;
		leave(): void;
		enterEnds: boolean;
	},
): void {
	element.addEventListener("keydown", (event) => {
		if (event.isComposing || event.defaultPrevented) {
			return;
		}
		if (event.key === "Escape") {
			restore();
		} else if (event.key === "Enter" && enterEnds) {
			confirm();
		} else {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		leave();
	});
}

/** Calls `confirm` when the field loses the focus, not when the window does. */
function confirmOnBlur(
	element: HTMLElement,
	isInside: (target: Element | null) => boolean,
	confirm: () => void,
): void {
	element.addEventListener("focusout", () => {
		if (!isInside(document.activeElement)) {
			confirm();
		}
	});
}

/** The look of the typed text is that of the value on the page. */
function dress(
	element: HTMLElement,
	{ look }: ShownField,
	lineHeight: string,
): void {
	const color = look.color.map((part) => Math.round(part * 255)).join(" ");
	const ground = look.background?.map((part) => Math.round(part * 255));
	Object.assign(element.style, {
		font: cssFont(look.style, "1px"),
		lineHeight,
		color: `rgb(${color})`,
		backgroundColor: ground === undefined ? "#fff" : `rgb(${ground.join(" ")})`,
		textAlign: look.align,
		padding:
			look.layout.kind === "multiline" || look.layout.kind === "list"
				? `calc(var(--unit) * ${padding(look)}px)`
				: `0 calc(var(--unit) * ${padding(look)}px)`,
	});
}

const setSize = (element: HTMLElement, size: number): void => {
	element.style.fontSize = `calc(var(--unit) * ${size}px)`;
};

/** Boxes for one character each: digits are all as wide as "0". */
function spread(
	element: HTMLElement,
	{ look }: ShownField,
	size: number,
	font: FieldFont,
): void {
	if (look.layout.kind === "comb") {
		const free = look.width / look.layout.cells - font.width("0") * size;
		element.style.letterSpacing = `calc(var(--unit) * ${free}px)`;
		element.style.padding = `0 0 0 calc(var(--unit) * ${free / 2}px)`;
		// The space after the last character would scroll the first one away.
		element.style.setProperty(
			"--extra",
			`calc(var(--unit) * ${free / 2}px + 2px)`,
		);
		element.style.clipPath = "inset(0 var(--extra) 0 0)";
	}
}

function textControl(
	field: FieldOf<"text">,
	events: ControlEvents,
): FieldControl {
	const isLong = field.look.layout.kind === "multiline";
	const element = document.createElement(isLong ? "textarea" : "input");
	if (element instanceof HTMLInputElement) {
		element.type = field.isPassword ? "password" : "text";
		// Browsers offer to remember what is typed.
		element.autocomplete = field.isPassword ? "new-password" : "off";
	}
	element.spellcheck = false;
	if (field.maxLength > 0) {
		element.maxLength = field.maxLength;
	}
	dress(element, field, isLong ? String(LINE_HEIGHT) : "normal");
	let font: FieldFont | null = null;
	const fit = (): void => {
		if (font !== null) {
			const size = textSize(field.look, element.value, font);
			setSize(element, size);
			spread(element, field, size, font);
		}
	};
	/** A number is typed with the decimal mark the form shows. */
	const typed = (text: string): string =>
		field.format === null ? text : editedNumber(text, field.format);
	let confirmed = typed(field.text);
	let isAgain = false;
	element.value = confirmed;
	const confirm = (): void => {
		if (element.value !== confirmed) {
			confirmed = element.value;
			events.onValue({ kind: "text", text: confirmed }, isAgain);
			isAgain = true;
		}
	};
	element.addEventListener("input", fit);
	listenForEnd(element, {
		confirm,
		restore: () => {
			element.value = confirmed;
			fit();
		},
		leave: events.onLeave,
		enterEnds: !isLong,
	});
	confirmOnBlur(
		element,
		(target) => target === element,
		() => {
			confirm();
			isAgain = false;
			element.scrollTop = 0;
			element.scrollLeft = 0;
		},
	);
	return {
		element,
		show: (value) => {
			if (value.kind === "text") {
				confirmed = typed(value.text);
				element.value = confirmed;
				fit();
			}
		},
		useFont: (loaded) => {
			font = loaded;
			fit();
		},
		hasChange: () => element.value !== confirmed,
		confirm,
	};
}

/** A drop-down box or a list that only offers its items. */
function selectControl(
	field: FieldOf<"choice">,
	events: ControlEvents,
): FieldControl {
	const element = document.createElement("select");
	element.multiple = field.allowsMore;
	if (field.isList) {
		// At least two rows: one would make a drop-down box of it.
		element.size = Math.max(2, field.options.length);
		element.classList.add("form-list");
	}
	dress(element, field, String(LINE_HEIGHT));
	if (field.isList) {
		// The colour of a chosen item reaches from side to side.
		const side = `calc(var(--unit) * ${padding(field.look)}px)`;
		element.style.setProperty("--side", side);
		element.style.setProperty("--row", `${LINE_HEIGHT}em`);
		element.style.setProperty("--ink", element.style.color);
		element.style.padding = `${side} 0`;
	}
	const values = new Set(field.values);
	const add = (value: string, label: string): void => {
		const option = document.createElement("option");
		option.value = value;
		option.textContent = label;
		element.append(option);
	};
	const offered = field.options.map(({ value }) => value);
	if (!field.isList && !offered.includes("")) {
		// Nothing chosen; it also takes a choice back.
		add("", "");
	}
	for (const { value, label } of field.options) {
		add(value, label);
	}
	for (const value of values) {
		if (!offered.includes(value)) {
			add(value, value);
		}
	}
	const show = (chosen: readonly string[]): void => {
		for (const option of element.options) {
			option.selected = chosen.includes(option.value);
		}
		if (chosen.length === 0 && !field.isList) {
			element.value = "";
		}
	};
	show(field.values);
	let size = 0;
	/** Shows the items the page shows, so that a click hits the one seen. */
	const align = (): void => {
		if (field.isList && size > 0) {
			const items = [...element.options].map((o) => ({ chosen: o.selected }));
			const pixels = Number.parseFloat(getComputedStyle(element).fontSize);
			element.scrollTop =
				firstItem(field.look, size, items) * LINE_HEIGHT * pixels;
		}
	};
	element.addEventListener("pointerenter", () => {
		if (document.activeElement !== element) {
			align();
		}
	});
	element.addEventListener("focus", () => {
		// The mouse may have scrolled it before the click.
		if (!element.matches(":hover")) {
			align();
		}
	});
	element.addEventListener("scroll", () => {
		if (size > 0 && element.length <= itemsSeen(field.look, size)) {
			// The browser would move the list to show the gap below the last item.
			element.scrollTop = 0;
		}
	});
	let isAgain = false;
	element.addEventListener("change", () => {
		const chosen = [...element.selectedOptions]
			.map((option) => option.value)
			.filter((value) => value !== "" || offered.includes(""));
		events.onValue({ kind: "choice", values: chosen }, isAgain);
		isAgain = true;
	});
	listenForEnd(element, {
		confirm: () => undefined,
		restore: () => undefined,
		leave: events.onLeave,
		enterEnds: true,
	});
	confirmOnBlur(
		element,
		(target) => target === element,
		() => {
			isAgain = false;
		},
	);
	return {
		element,
		show: (value) => {
			if (value.kind === "choice") {
				show(value.values);
			}
		},
		useFont: (font) => {
			size = textSize(field.look, "", font);
			setSize(element, size);
		},
		hasChange: () => false,
		confirm: () => undefined,
	};
}

/** A drop-down box the user may also type into. */
function comboControl(
	field: FieldOf<"choice">,
	events: ControlEvents,
): FieldControl {
	const labelOf = (value: string): string =>
		field.options.find((option) => option.value === value)?.label ?? value;
	let confirmed = field.values[0] ?? "";
	let isAgain = false;
	const combo = createCombo({
		label: field.label,
		listLabel: tr("form.openList"),
		className: "form-combo",
		items: field.options,
		parse: (text) =>
			field.options.find((option) => option.label === text)?.value ?? text,
		display: labelOf,
		onChange: (value) => {
			if (value !== confirmed) {
				confirmed = value;
				events.onValue(
					{ kind: "choice", values: value === "" ? [] : [value] },
					isAgain,
				);
				isAgain = true;
			}
		},
		onChosen: events.onLeave,
	});
	combo.input.inputMode = "text";
	const show = (value: string): void => {
		confirmed = value;
		combo.show(value);
		// The combo keeps what is being typed.
		combo.input.value = labelOf(value);
	};
	show(confirmed);
	dress(combo.input, field, "normal");
	const isChanged = (): boolean => combo.input.value !== labelOf(confirmed);
	listenForEnd(combo.element, {
		confirm: combo.applyTyped,
		restore: () => show(confirmed),
		leave: events.onLeave,
		enterEnds: true,
	});
	const confirm = (): void => {
		if (isChanged()) {
			combo.applyTyped();
		}
	};
	confirmOnBlur(
		combo.element,
		(target) => combo.element.contains(target),
		() => {
			confirm();
			isAgain = false;
		},
	);
	let font: FieldFont | null = null;
	const fit = (): void => {
		if (font !== null) {
			setSize(combo.input, textSize(field.look, combo.input.value, font));
		}
	};
	combo.input.addEventListener("input", fit);
	return {
		element: combo.element,
		show: (value) => {
			if (value.kind === "choice") {
				show(value.values[0] ?? "");
				fit();
			}
		},
		useFont: (loaded) => {
			font = loaded;
			fit();
		},
		hasChange: isChanged,
		confirm,
	};
}

function buttonControl(
	field: FieldOf<"check" | "radio">,
	events: ControlEvents,
): FieldControl {
	const element = document.createElement("input");
	element.type = field.kind === "check" ? "checkbox" : "radio";
	if (!field.isShared) {
		// The arrow keys go through the buttons of one group.
		element.name = `form-field ${field.name}`;
	}
	let isOn = field.isOn;
	element.checked = isOn;
	element.addEventListener("click", () => {
		// The browser doesn't turn off a radio button, some forms allow it.
		const wanted = !isOn || !field.canTurnOff;
		element.checked = wanted;
		if (wanted !== isOn) {
			isOn = wanted;
			events.onValue(
				{
					kind: "button",
					chosen: isOn ? { id: field.id, state: field.state } : null,
				},
				false,
			);
		}
	});
	listenForEnd(element, {
		confirm: () => undefined,
		restore: () => undefined,
		leave: events.onLeave,
		enterEnds: false,
	});
	return {
		element,
		show: (value) => {
			isOn = isOnWith(field, value);
			element.checked = isOn;
		},
		useFont: () => undefined,
		hasChange: () => false,
		confirm: () => undefined,
	};
}

/** A button of the form, or a place to sign; a click only says why not. */
export function actionControl(
	{ label }: ShownAction,
	onPress: (event: MouseEvent) => void,
): HTMLButtonElement {
	const element = document.createElement("button");
	element.type = "button";
	element.className = "form-control";
	element.setAttribute("aria-label", label);
	element.addEventListener("click", onPress);
	return element;
}

export function fieldControl(
	field: ShownField,
	events: ControlEvents,
): FieldControl {
	switch (field.kind) {
		case "text":
			return textControl(field, events);
		case "choice":
			return field.allowsOwnText
				? comboControl(field, events)
				: selectControl(field, events);
		case "check":
		case "radio":
			return buttonControl(field, events);
	}
}
