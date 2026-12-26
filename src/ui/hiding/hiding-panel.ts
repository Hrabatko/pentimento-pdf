// The panel with the data to be hidden (spec 027): only shows the list and
// passes on what the user wants; the list itself is in the core.
import type {
	ListedArea,
	ListedItem,
	ListedPlace,
} from "../../core/hiding/hiding-list.ts";
import { MARKED_KINDS, type MarkedKind } from "../../core/hiding/patterns.ts";
import type { Message } from "../../core/i18n/index.ts";
import { describePages } from "../../core/page-order.ts";
import { element } from "../dialogs.ts";
import { tp, tr, trm } from "../i18n.ts";
import { insertIcons } from "../icons.ts";

export interface PanelActions {
	add(kind: MarkedKind, text: string): void;
	remove(id: string): void;
	/** Returns the label as it will be. */
	rename(id: string, label: string): string;
	setItemHidden(id: string, hidden: boolean): void;
	setFormHidden(id: string, form: string, hidden: boolean): void;
	setPlaceHidden(id: string, place: string, hidden: boolean): void;
	goTo(place: ListedPlace): void;
	/** Turns marking a rectangle on, or off when it is on. */
	markArea(byKeyboard: boolean): void;
	removeArea(id: string): void;
	setAreaHidden(id: string, hidden: boolean): void;
	goToArea(area: ListedArea): void;
	/** Recognises the text of the scans in the document. */
	recognise(): void;
	/** Searches the document again after it was cancelled. */
	search(): void;
	cancelSearch(): void;
	save(): void;
	copyText(): void;
	close(): void;
}

/** So many places of one item, or proposed items, are listed at once. */
const PLACES_AT_ONCE = 100;
const SUGGESTED_AT_ONCE = 100;

export type SearchState = "reading" | "cancelled" | "done";

/** How the rectangle is being marked; null = it isn't. */
export type AreaMarking = "mouse" | "keyboard" | null;

/** What the panel shows. */
export interface PanelContent {
	readonly items: readonly ListedItem[];
	readonly areas: readonly ListedArea[];
	/** Pages whose text can be recognised first (from 0). */
	readonly scans: readonly number[];
	/** Will anything be hidden? */
	readonly hidesAnything: boolean;
}

const NOTHING: PanelContent = {
	items: [],
	areas: [],
	scans: [],
	hidesAnything: false,
};

function create<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className = "",
	text = "",
): HTMLElementTagNameMap[K] {
	const created = document.createElement(tag);
	created.className = className;
	created.textContent = text;
	return created;
}

function checkbox(
	id: string,
	checked: boolean,
	onChange: (checked: boolean) => void,
): HTMLInputElement {
	const box = create("input");
	box.type = "checkbox";
	box.id = id;
	box.checked = checked;
	box.addEventListener("change", () => onChange(box.checked));
	return box;
}

export class HidingPanel {
	readonly #actions: PanelActions;
	readonly #panel = element("hiding-panel", HTMLElement);
	readonly #text = element("hiding-text", HTMLInputElement);
	readonly #kind = element("hiding-kind", HTMLSelectElement);
	readonly #error = element("hiding-error", HTMLElement);
	readonly #status = element("hiding-status", HTMLElement);
	readonly #search = element("hiding-search", HTMLButtonElement);
	readonly #empty = element("hiding-empty", HTMLElement);
	readonly #list = element("hiding-list", HTMLUListElement);
	readonly #suggested = element("hiding-suggested", HTMLElement);
	readonly #suggestedHint = element("hiding-suggested-hint", HTMLElement);
	readonly #suggestedList = element("hiding-suggested-list", HTMLUListElement);
	readonly #area = element("hiding-area", HTMLButtonElement);
	readonly #areaHint = element("hiding-area-hint", HTMLElement);
	readonly #areas = element("hiding-areas", HTMLElement);
	readonly #areaList = element("hiding-area-list", HTMLUListElement);
	readonly #scans = element("hiding-scans", HTMLElement);
	readonly #scansText = element("hiding-scans-text", HTMLElement);
	readonly #result = element("hiding-result", HTMLElement);
	readonly #save = element("hiding-save", HTMLButtonElement);
	readonly #copy = element("hiding-copy", HTMLButtonElement);
	/** Items with the list of places open, and how many of them are listed. */
	readonly #opened = new Map<string, number>();
	/** Which place of the item the user was at. */
	readonly #at = new Map<string, number>();
	#content = NOTHING;
	#items: readonly ListedItem[] = [];
	#marking: AreaMarking = null;
	#resultMessage: Message | null = null;
	/** How many of the proposed items are listed. */
	#shownSuggested = SUGGESTED_AT_ONCE;
	/** null = no document has been searched yet. */
	#state: SearchState | null = null;

	constructor(actions: PanelActions) {
		this.#actions = actions;
		element("hiding-form", HTMLFormElement).addEventListener(
			"submit",
			(event) => {
				event.preventDefault();
				actions.add(this.#chosenKind(), this.#text.value);
			},
		);
		this.#text.addEventListener("input", () => this.showError(""));
		this.#search.addEventListener("click", () => {
			if (this.#state === "reading") {
				actions.cancelSearch();
			} else {
				actions.search();
			}
		});
		// A click by Enter or the space bar has no place and no count.
		this.#area.addEventListener("click", ({ detail }) =>
			actions.markArea(detail === 0),
		);
		element("hiding-recognise", HTMLButtonElement).addEventListener(
			"click",
			() => actions.recognise(),
		);
		this.#save.addEventListener("click", () => actions.save());
		this.#copy.addEventListener("click", () => actions.copyText());
		element("hiding-close", HTMLButtonElement).addEventListener("click", () =>
			actions.close(),
		);
	}

	get isOpen(): boolean {
		// `hidden` can also be "until-found".
		return this.#panel.hidden === false;
	}

	setOpen(open: boolean): void {
		this.#panel.hidden = !open;
		element("document-area", HTMLElement).classList.toggle(
			"with-hiding-panel",
			open,
		);
		if (!open) {
			this.#opened.clear();
			this.#at.clear();
			this.#shownSuggested = SUGGESTED_AT_ONCE;
			this.#state = null;
			this.offer("", "person");
			this.showMarking(null);
			this.showResult(null);
			this.show(NOTHING);
		}
	}

	focus(): void {
		this.#text.focus();
		this.#text.select();
	}

	focusArea(id: string): void {
		document.getElementById(`hiding-area-${id}`)?.focus();
	}

	/** The button that turns marking a rectangle on. */
	focusMarking(): void {
		this.#area.focus();
	}

	showMarking(marking: AreaMarking): void {
		this.#marking = marking;
		this.#area.setAttribute("aria-pressed", String(marking !== null));
		this.#areaHint.textContent = tr(
			marking === null
				? "hide.area.hint"
				: marking === "mouse"
					? "hide.area.mouse"
					: "hide.area.keyboard",
		);
	}

	/** What to know about the saved copy; stays until the next change. */
	showResult(result: Message | null): void {
		this.#resultMessage = result;
		this.#result.hidden = result === null;
		this.#result.textContent = result === null ? "" : trm(result);
	}

	/** Fills in the text the user marked on the page. */
	offer(text: string, kind: MarkedKind): void {
		this.#text.value = text;
		this.#kind.value = kind;
		this.showError("");
	}

	showError(text: string): void {
		this.#error.textContent = text;
	}

	setSearch(state: SearchState): void {
		this.#state = state;
		this.#updateStatus();
	}

	/** After a change of the language; the list has composed texts. */
	updateTexts(): void {
		this.showError("");
		this.showMarking(this.#marking);
		this.showResult(this.#resultMessage);
		this.show({ ...this.#content, items: this.#items });
	}

	show(content: PanelContent): void {
		const { items, areas, scans, hidesAnything } = content;
		this.#content = content;
		this.#items = items;
		// The list is made anew, but the user stays where they were in it.
		const { activeElement } = document;
		const focused = [this.#list, this.#areaList, this.#suggestedList].some(
			(list) => list.contains(activeElement),
		)
			? (activeElement?.id ?? "")
			: "";
		this.#list.replaceChildren(
			...items
				.filter(({ isSuggested }) => !isSuggested)
				.map((item) => this.#item(item)),
		);
		insertIcons(this.#list);
		this.#areas.hidden = areas.length === 0;
		this.#areaList.replaceChildren(...areas.map((area) => this.#areaRow(area)));
		insertIcons(this.#areaList);
		this.#scans.hidden = scans.length === 0;
		this.#scansText.textContent =
			scans.length === 0
				? ""
				: tr("hide.scans", { pages: describePages(scans) });
		this.#showSuggested();
		this.showRepeatedLabels(items);
		if (focused !== "") {
			(document.getElementById(focused) ?? this.#text).focus();
		}
		this.#save.disabled = !hidesAnything;
		this.#copy.disabled = !hidesAnything;
		this.#updateStatus();
	}

	/** Without making the list anew: the user may be clicking elsewhere in it. */
	showRepeatedLabels(items: readonly ListedItem[]): void {
		this.#items = items;
		for (const { id, hasRepeatedLabel } of items) {
			const label = document.getElementById(`hiding-label-${id}`);
			const note = document.getElementById(`hiding-repeated-${id}`);
			label?.setAttribute("aria-invalid", String(hasRepeatedLabel));
			if (note !== null) {
				note.textContent = hasRepeatedLabel ? tr("hide.item.repeated") : "";
			}
		}
	}

	/** What the program proposed, not all of a long list at once. */
	#showSuggested(): void {
		const suggested = this.#items.filter(({ isSuggested }) => isSuggested);
		const count = this.#shownSuggested;
		const rows = suggested.slice(0, count).map((item) => this.#item(item));
		if (count < suggested.length) {
			const more = create("button", "", tr("hide.suggested.more"));
			more.type = "button";
			more.addEventListener("click", () => {
				this.#shownSuggested += SUGGESTED_AT_ONCE;
				this.#showSuggested();
				this.showRepeatedLabels(this.#items);
				const next = suggested[count];
				document.getElementById(`hiding-item-${next?.id}`)?.focus();
			});
			const row = create("li", "hiding-more");
			row.append(more);
			rows.push(row);
		}
		this.#suggestedList.replaceChildren(...rows);
		insertIcons(this.#suggestedList);
	}

	#chosenKind(): MarkedKind {
		return MARKED_KINDS.find((kind) => kind === this.#kind.value) ?? "other";
	}

	#updateStatus(): void {
		const state = this.#state;
		this.#status.textContent =
			state === "reading"
				? tr("hide.reading")
				: state === "cancelled"
					? tr("hide.reading.cancelled")
					: "";
		this.#search.hidden = state !== "reading" && state !== "cancelled";
		this.#search.textContent =
			state === "reading"
				? tr("hide.reading.cancel")
				: state === "cancelled"
					? tr("hide.reading.again")
					: "";
		const count = this.#items.filter(({ isSuggested }) => isSuggested).length;
		this.#empty.hidden = this.#items.length > count;
		this.#suggested.hidden = state !== "done" && count === 0;
		this.#suggestedHint.textContent =
			count > 0
				? tp("hide.suggested.count", count)
				: state === "done"
					? tr("hide.suggested.none")
					: "";
	}

	#areaRow(area: ListedArea): HTMLLIElement {
		const { id, number, page, hidden } = area;
		const row = create("li", "hiding-item hiding-item-head");
		row.classList.toggle("is-visible", !hidden);
		const box = checkbox(`hiding-area-${id}`, hidden, (checked) =>
			this.#actions.setAreaHidden(id, checked),
		);
		box.setAttribute(
			"aria-label",
			tr("hide.area.hidden", { number, page: page + 1 }),
		);
		const go = create("button", "hiding-go hiding-item-text");
		go.type = "button";
		go.id = `hiding-area-go-${id}`;
		go.append(
			tr("hide.area.name", { number }),
			create("small", "", tr("hide.place.page", { page: page + 1 })),
		);
		go.addEventListener("click", () => this.#actions.goToArea(area));
		const remove = create("button", "icon-button");
		remove.type = "button";
		remove.dataset["icon"] = "trash";
		remove.title = tr("hide.item.remove.title");
		remove.setAttribute("aria-label", tr("hide.area.remove", { number }));
		remove.addEventListener("click", () => {
			this.#actions.removeArea(id);
			this.focusMarking();
		});
		row.append(box, go, remove);
		return row;
	}

	#item(item: ListedItem): HTMLLIElement {
		const { id, text, label, hidden, places } = item;
		const row = create("li", "hiding-item");
		row.classList.toggle("is-visible", !hidden);
		const head = create("div", "hiding-item-head");
		const box = checkbox(`hiding-item-${id}`, hidden, (checked) =>
			this.#actions.setItemHidden(id, checked),
		);
		box.setAttribute("aria-label", tr("hide.item.hidden", { text }));
		const name = create("input", "hiding-label");
		name.type = "text";
		name.id = `hiding-label-${id}`;
		name.value = label;
		name.autocomplete = "off";
		name.setAttribute("aria-label", tr("hide.item.label", { text }));
		name.setAttribute("aria-describedby", `hiding-repeated-${id}`);
		name.addEventListener("change", () => {
			name.value = this.#actions.rename(id, name.value);
		});
		const remove = create("button", "icon-button");
		remove.type = "button";
		remove.dataset["icon"] = "trash";
		remove.title = tr("hide.item.remove.title");
		remove.setAttribute("aria-label", tr("hide.item.remove", { text }));
		remove.addEventListener("click", () => {
			this.#actions.remove(id);
			this.#text.focus();
		});
		head.append(box, name, remove);
		const repeated = create("p", "hiding-repeated");
		repeated.id = `hiding-repeated-${id}`;
		row.append(head, repeated, this.#textOf(item));
		if (item.forms.length > 0) {
			row.append(this.#forms(item));
		}
		if (places.length > 0) {
			row.append(this.#places(item));
		}
		return row;
	}

	/** The real text; a click goes to its next place in the document. */
	#textOf({ id, text, places }: ListedItem): HTMLElement {
		const button = create("button", "hiding-go hiding-item-text", text);
		button.type = "button";
		button.id = `hiding-text-${id}`;
		button.title = tr("hide.item.next");
		button.addEventListener("click", () => {
			const next = ((this.#at.get(id) ?? -1) + 1) % Math.max(places.length, 1);
			this.#goTo(places, next);
		});
		return button;
	}

	#goTo(places: readonly ListedPlace[], index: number): void {
		const place = places[index];
		if (place !== undefined) {
			this.#at.set(place.item, index);
			this.#actions.goTo(place);
		}
	}

	#forms({ id, forms }: ListedItem): HTMLElement {
		const group = create("fieldset", "hiding-forms");
		group.append(create("legend", "", tr("hide.item.similar")));
		forms.forEach(({ key, text, count, hidden }, i) => {
			const label = create("label");
			label.append(
				checkbox(`hiding-form-${id}-${i}`, hidden, (checked) =>
					this.#actions.setFormHidden(id, key, checked),
				),
				create("span", "", tr("hide.form", { text, count })),
			);
			group.append(label);
		});
		return group;
	}

	#places({ id, places }: ListedItem): HTMLElement {
		const details = create("details");
		const summary = create(
			"summary",
			"",
			tp("hide.item.places", places.length),
		);
		summary.id = `hiding-places-${id}`;
		const list = create("ul");
		const fill = (): void => {
			const count = this.#opened.get(id) ?? PLACES_AT_ONCE;
			this.#opened.set(id, count);
			const rows = places
				.slice(0, count)
				.map((place, i) => this.#place(places, place, i));
			if (count < places.length) {
				const more = create("button", "", tr("hide.place.more"));
				more.type = "button";
				more.addEventListener("click", () => {
					this.#opened.set(id, count + PLACES_AT_ONCE);
					fill();
					document.getElementById(`hiding-place-${id}-${count}`)?.focus();
				});
				const row = create("li");
				row.append(more);
				rows.push(row);
			}
			list.replaceChildren(...rows);
		};
		if (this.#opened.has(id)) {
			details.open = true;
			fill();
		}
		details.addEventListener("toggle", () => {
			if (!details.open) {
				this.#opened.delete(id);
			} else if (!this.#opened.has(id)) {
				fill();
			}
		});
		details.append(summary, list);
		return details;
	}

	#place(
		places: readonly ListedPlace[],
		place: ListedPlace,
		index: number,
	): HTMLLIElement {
		const { item, key, page, text, before, after, isSimilar } = place;
		const row = create("li", "hiding-place");
		const box = checkbox(
			`hiding-place-${item}-${index}`,
			place.hidden,
			(checked) => this.#actions.setPlaceHidden(item, key, checked),
		);
		box.disabled = !place.canChange;
		box.setAttribute(
			"aria-label",
			tr("hide.place.hidden", { page: page + 1, text }),
		);
		const button = create("button", "hiding-go");
		button.type = "button";
		button.id = `hiding-go-${item}-${index}`;
		const mark = create("mark", isSimilar ? "is-similar" : "", text);
		button.append(
			create("small", "", tr("hide.place.page", { page: page + 1 })),
			before,
			mark,
			after,
		);
		button.addEventListener("click", () => this.#goTo(places, index));
		row.append(box, button);
		return row;
	}
}
