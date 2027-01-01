// The panel with the data to be hidden (spec 027, its look 028): only shows the
// list and passes on what the user wants; the list itself is in the core. Every
// item is one row; at most one of them is open and shows everything about it.
import type {
	ListedArea,
	ListedItem,
	ListedPlace,
} from "../../core/hiding/hiding-list.ts";
import { placesText, totalOf } from "../../core/hiding/hiding-texts.ts";
import {
	type HiddenKind,
	MARKED_KINDS,
	type MarkedKind,
} from "../../core/hiding/patterns.ts";
import { toneOf } from "../../core/hiding/tones.ts";
import type { Message } from "../../core/i18n/index.ts";
import { describePages } from "../../core/page-order.ts";
import { elementIn, findIn } from "../elements.ts";
import { tr, trm } from "../i18n.ts";
import { insertIcons } from "../icons.ts";

export interface PanelActions {
	add(kind: MarkedKind, text: string): void;
	remove(id: string): void;
	/** Returns the label as it will be. */
	rename(id: string, label: string): string;
	setItemHidden(id: string, hidden: boolean): void;
	setFormHidden(id: string, form: string, hidden: boolean): void;
	setPlaceHidden(id: string, place: string, hidden: boolean): void;
	/** Goes to the place in the document; null = no place is marked any more. */
	goTo(place: ListedPlace | null): void;
	/** Is the place in the part of the document the user sees? */
	isSeen(place: ListedPlace): boolean;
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

const ICONS: Readonly<Record<HiddenKind, string>> = {
	person: "user",
	company: "building",
	address: "map-pin",
	other: "hash",
	"birth-number": "id",
	"company-id": "hash",
	"tax-id": "hash",
	account: "credit-card",
	phone: "phone",
	email: "mail",
};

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

function createButton(className = "", text = ""): HTMLButtonElement {
	const button = create("button", className, text);
	button.type = "button";
	return button;
}

/** An element that is only an icon. */
function icon(name: string, className: string): HTMLSpanElement {
	const created = create("span", className);
	created.dataset["icon"] = name;
	return created;
}

function checkbox(
	id: string,
	checked: boolean,
	name: string,
	onChange: (checked: boolean) => void,
): HTMLInputElement {
	const box = create("input");
	box.type = "checkbox";
	box.id = id;
	box.checked = checked;
	if (name !== "") {
		box.setAttribute("aria-label", name);
	}
	box.addEventListener("change", () => onChange(box.checked));
	return box;
}

/** A checkbox that looks like an eye: crossed out = it will be hidden. */
function eye(box: HTMLInputElement): HTMLSpanElement {
	if (!box.disabled) {
		box.title = tr(box.checked ? "hide.item.willHide" : "hide.item.willStay");
	}
	const shown = create("span", "hiding-eye");
	shown.append(box, icon("eye-off", "is-hidden"), icon("eye", "is-seen"));
	return shown;
}

/** "[JMÉNO 1]" → "JMÉNO 1": the row is short. */
const withoutBrackets = (label: string): string =>
	label.replace(/^\[(.+)\]$/, "$1");

/** What the row says under the text. */
const describe = (item: ListedItem): string =>
	`${withoutBrackets(item.label)} · ${trm(placesText(item))}`;

const goId = (item: string, index: number): string =>
	`hiding-go-${item}-${index}`;

export class HidingPanel {
	readonly #actions: PanelActions;
	/** #hiding-panel of the document's own tab (015). */
	readonly #panel: HTMLElement;
	readonly #total: HTMLElement;
	readonly #text: HTMLInputElement;
	readonly #kinds: HTMLElement;
	readonly #error: HTMLElement;
	readonly #status: HTMLElement;
	readonly #search: HTMLButtonElement;
	readonly #empty: HTMLElement;
	readonly #added: HTMLElement;
	readonly #list: HTMLUListElement;
	readonly #suggested: HTMLElement;
	readonly #suggestedList: HTMLUListElement;
	readonly #none: HTMLElement;
	readonly #area: HTMLButtonElement;
	readonly #areaHint: HTMLElement;
	readonly #areas: HTMLElement;
	readonly #areaList: HTMLUListElement;
	readonly #scans: HTMLElement;
	readonly #scansText: HTMLElement;
	readonly #result: HTMLElement;
	readonly #save: HTMLButtonElement;
	readonly #copy: HTMLButtonElement;
	/** The item that is open. */
	#open: string | null = null;
	/** How many of its places are listed. */
	#shownPlaces = PLACES_AT_ONCE;
	/** The place the user went to. */
	#at: Pick<ListedPlace, "item" | "key"> | null = null;
	#content = NOTHING;
	#marking: AreaMarking = null;
	#resultMessage: Message | null = null;
	/** How many of the proposed items are listed. */
	#shownSuggested = SUGGESTED_AT_ONCE;
	/** null = no document has been searched yet. */
	#state: SearchState | null = null;

	constructor(panel: HTMLElement, actions: PanelActions) {
		this.#panel = panel;
		this.#actions = actions;
		const element = <T extends HTMLElement>(id: string, type: new () => T): T =>
			elementIn(panel, id, type);
		this.#total = element("hiding-total", HTMLElement);
		this.#text = element("hiding-text", HTMLInputElement);
		this.#kinds = element("hiding-kinds", HTMLElement);
		this.#error = element("hiding-error", HTMLElement);
		this.#status = element("hiding-status", HTMLElement);
		this.#search = element("hiding-search", HTMLButtonElement);
		this.#empty = element("hiding-empty", HTMLElement);
		this.#added = element("hiding-added", HTMLElement);
		this.#list = element("hiding-list", HTMLUListElement);
		this.#suggested = element("hiding-suggested", HTMLElement);
		this.#suggestedList = element("hiding-suggested-list", HTMLUListElement);
		this.#none = element("hiding-none", HTMLElement);
		this.#area = element("hiding-area", HTMLButtonElement);
		this.#areaHint = element("hiding-area-hint", HTMLElement);
		this.#areas = element("hiding-areas", HTMLElement);
		this.#areaList = element("hiding-area-list", HTMLUListElement);
		this.#scans = element("hiding-scans", HTMLElement);
		this.#scansText = element("hiding-scans-text", HTMLElement);
		this.#result = element("hiding-result", HTMLElement);
		this.#save = element("hiding-save", HTMLButtonElement);
		this.#copy = element("hiding-copy", HTMLButtonElement);
		element("hiding-form", HTMLFormElement).addEventListener(
			"submit",
			(event) => {
				event.preventDefault();
				actions.add(this.#chosenKind(), this.#text.value);
			},
		);
		this.#text.addEventListener("input", () => {
			this.showError("");
			this.#showKinds();
		});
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
		this.setOpen(false);
	}

	get isOpen(): boolean {
		// `hidden` can also be "until-found".
		return this.#panel.hidden === false;
	}

	setOpen(open: boolean): void {
		this.#panel.hidden = !open;
		if (!open) {
			this.#open = null;
			this.#at = null;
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
		findIn(this.#panel, `hiding-area-${id}`)?.focus();
	}

	/** The button that turns marking a rectangle on. */
	focusMarking(): void {
		this.#area.focus();
	}

	showMarking(marking: AreaMarking): void {
		this.#marking = marking;
		this.#area.setAttribute("aria-pressed", String(marking !== null));
		this.#areaHint.textContent =
			marking === null
				? ""
				: tr(marking === "mouse" ? "hide.area.mouse" : "hide.area.keyboard");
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
		for (const choice of this.#kindChoices) {
			choice.checked = choice.value === kind;
		}
		this.showError("");
		this.#showKinds();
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
		this.show(this.#content);
	}

	show(content: PanelContent): void {
		const { items, areas, scans, hidesAnything } = content;
		this.#content = content;
		// The list is made anew, but the user stays where they were in it.
		const { activeElement } = document;
		const focused = [this.#list, this.#areaList, this.#suggestedList].some(
			(list) => list.contains(activeElement),
		)
			? (activeElement?.id ?? "")
			: "";
		const added = items.filter(({ isSuggested }) => !isSuggested);
		this.#added.hidden = added.length === 0;
		this.#empty.hidden = added.length > 0;
		this.#list.replaceChildren(...added.map((item) => this.#item(item)));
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
		if (focused !== "") {
			(findIn(this.#panel, focused) ?? this.#text).focus();
		}
		this.#save.disabled = !hidesAnything;
		this.#copy.disabled = !hidesAnything;
		this.#updateStatus();
	}

	/**
	 * After renaming a label, without making the list anew: the user may be
	 * clicking elsewhere in it.
	 */
	showLabels(items: readonly ListedItem[]): void {
		this.#content = { ...this.#content, items };
		for (const item of items) {
			const { id, hasRepeatedLabel } = item;
			const about = findIn(this.#panel, `hiding-about-${id}`);
			const note = findIn(this.#panel, `hiding-repeated-${id}`);
			if (about !== null) {
				about.textContent = describe(item);
			}
			if (note !== null) {
				note.textContent = hasRepeatedLabel ? tr("hide.item.repeated") : "";
			}
			findIn(this.#panel, `hiding-label-${id}`)?.setAttribute(
				"aria-invalid",
				String(hasRepeatedLabel),
			);
		}
	}

	/** Similar forms of what the user has just added must not be overlooked. */
	showAdded(id: string): void {
		const { forms = [] } = this.#itemOf(id) ?? {};
		this.#leavePlace();
		this.#setOpen(forms.length > 0 ? id : null);
		this.#bringIntoView(id);
	}

	/** The user has clicked on the place in the document. */
	showPlace(place: ListedPlace): void {
		const suggested = this.#content.items.filter(
			({ isSuggested }) => isSuggested,
		);
		const index = suggested.findIndex(({ id }) => id === place.item);
		while (this.#shownSuggested <= index) {
			this.#shownSuggested += SUGGESTED_AT_ONCE;
		}
		this.#setOpen(place.item);
		const { places = [] } = this.#itemOf(place.item) ?? {};
		const at = places.findIndex(({ key }) => key === place.key);
		if (this.#shownPlaces <= at) {
			this.#shownPlaces = at + 1;
			this.show(this.#content);
		}
		this.#goTo(place);
		this.#bringIntoView(place.item);
		findIn(this.#panel, goId(place.item, at))?.scrollIntoView({
			block: "nearest",
		});
	}

	showArea(id: string): void {
		findIn(this.#panel, `hiding-area-go-${id}`)?.scrollIntoView({
			block: "nearest",
		});
	}

	#itemOf(id: string): ListedItem | undefined {
		return this.#content.items.find((item) => item.id === id);
	}

	#setOpen(id: string | null): void {
		if (this.#open !== id) {
			this.#open = id;
			this.#shownPlaces = PLACES_AT_ONCE;
			this.show(this.#content);
		}
	}

	/** The whole item, or its beginning when it is longer than the list. */
	#bringIntoView(id: string): void {
		const row = findIn(this.#panel, `hiding-open-${id}`)?.closest<HTMLElement>(
			".hiding-item",
		);
		const height = row?.closest<HTMLElement>(".hiding-items")?.clientHeight;
		row?.scrollIntoView({
			block: row.offsetHeight > (height ?? 0) ? "start" : "nearest",
		});
	}

	/** What the program proposed, not all of a long list at once. */
	#showSuggested(): void {
		const suggested = this.#content.items.filter(
			({ isSuggested }) => isSuggested,
		);
		const count = this.#shownSuggested;
		const rows = suggested.slice(0, count).map((item) => this.#item(item));
		if (count < suggested.length) {
			const more = createButton("", tr("hide.suggested.more"));
			more.addEventListener("click", () => {
				this.#shownSuggested += SUGGESTED_AT_ONCE;
				this.#showSuggested();
				findIn(this.#panel, `hiding-open-${suggested[count]?.id}`)?.focus();
			});
			const row = create("li", "hiding-next");
			row.append(more);
			rows.push(row);
		}
		this.#suggested.hidden = suggested.length === 0;
		this.#suggestedList.replaceChildren(...rows);
		insertIcons(this.#suggestedList);
	}

	get #kindChoices(): HTMLInputElement[] {
		return [...this.#kinds.querySelectorAll("input")];
	}

	#chosenKind(): MarkedKind {
		const chosen = this.#kindChoices.find(({ checked }) => checked)?.value;
		return MARKED_KINDS.find((kind) => kind === chosen) ?? "other";
	}

	/** What it is can be chosen only when there is something to add. */
	#showKinds(): void {
		this.#kinds.hidden = this.#text.value.trim() === "";
	}

	#updateStatus(): void {
		const state = this.#state;
		const { items, areas } = this.#content;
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
		// Nothing is known before the end of the first search.
		this.#total.textContent =
			state === "done" || items.length + areas.length > 0
				? trm(totalOf(items, areas))
				: "";
		this.#none.textContent =
			state === "done" && !items.some(({ isSuggested }) => isSuggested)
				? tr("hide.suggested.none")
				: "";
	}

	#areaRow(area: ListedArea): HTMLLIElement {
		const { id, number, page, hidden } = area;
		const item = create("li", "hiding-item tone-area");
		item.classList.toggle("is-visible", !hidden);
		const go = this.#rowButton(
			`hiding-area-go-${id}`,
			"marquee",
			tr("hide.area.name", { number }),
			tr("hide.place.page", { page: page + 1 }),
		);
		go.addEventListener("click", () => this.#goToArea(area));
		const remove = createButton("icon-button");
		remove.dataset["icon"] = "trash";
		remove.title = tr("hide.item.remove.title");
		remove.setAttribute("aria-label", tr("hide.area.remove", { number }));
		remove.addEventListener("click", () => {
			this.#actions.removeArea(id);
			this.focusMarking();
		});
		const row = create("div", "hiding-row");
		row.append(
			go,
			eye(
				checkbox(
					`hiding-area-${id}`,
					hidden,
					tr("hide.area.hidden", { number, page: page + 1 }),
					(checked) => {
						this.#actions.setAreaHidden(id, checked);
						this.#goToArea(area);
					},
				),
			),
			remove,
		);
		item.append(row);
		return item;
	}

	/** The part of a row with its icon and texts; it can be clicked anywhere. */
	#rowButton(
		id: string,
		iconName: string,
		text: string,
		about: string,
	): HTMLButtonElement {
		const button = createButton("hiding-open");
		button.id = id;
		// A long text is cut off in the row.
		button.title = text;
		const texts = create("span", "hiding-texts");
		texts.append(create("b", "", text), create("small", "", about));
		button.append(icon(iconName, "hiding-tile"), texts);
		return button;
	}

	#item(item: ListedItem): HTMLLIElement {
		const { id, kind, text, hidden, forms, hasRepeatedLabel } = item;
		const isOpen = this.#open === id;
		const listed = create("li", `hiding-item tone-${toneOf(kind)}`);
		listed.classList.toggle("is-visible", !hidden);
		listed.classList.toggle("is-open", isOpen);
		const open = this.#rowButton(
			`hiding-open-${id}`,
			ICONS[kind],
			text,
			describe(item),
		);
		const about = open.querySelector("small");
		if (about !== null) {
			about.id = `hiding-about-${id}`;
		}
		open.setAttribute("aria-expanded", String(isOpen));
		if (forms.length > 0 && hidden && !isOpen) {
			open.append(
				create(
					"span",
					"hiding-check",
					tr("hide.item.check", { count: forms.length }),
				),
			);
		}
		open.addEventListener("click", () => this.#toggle(id));
		const row = create("div", "hiding-row");
		row.append(
			open,
			eye(
				checkbox(
					`hiding-item-${id}`,
					hidden,
					tr("hide.item.hidden", { text }),
					(checked) =>
						this.#change(id, () => this.#actions.setItemHidden(id, checked)),
				),
			),
			icon("chevron-down", "hiding-chevron"),
		);
		const repeated = create(
			"p",
			"hiding-repeated",
			hasRepeatedLabel ? tr("hide.item.repeated") : "",
		);
		repeated.id = `hiding-repeated-${id}`;
		listed.append(row, repeated);
		if (isOpen) {
			open.setAttribute("aria-controls", `hiding-more-${id}`);
			listed.append(this.#details(item));
		}
		return listed;
	}

	#toggle(id: string): void {
		if (this.#open === id) {
			this.#setOpen(null);
			this.#leavePlace();
			return;
		}
		this.#setOpen(id);
		const first = this.#itemOf(id)?.places[0];
		if (first === undefined) {
			this.#leavePlace();
		} else {
			this.#goTo(first);
		}
		this.#bringIntoView(id);
	}

	#goTo(place: ListedPlace): void {
		this.#forgetPlace();
		this.#at = { item: place.item, key: place.key };
		const { places = [] } = this.#itemOf(place.item) ?? {};
		const index = places.findIndex(({ key }) => key === place.key);
		findIn(this.#panel, goId(place.item, index))?.setAttribute(
			"aria-current",
			"true",
		);
		this.#actions.goTo(place);
	}

	#goToArea(area: ListedArea): void {
		this.#forgetPlace();
		this.#actions.goToArea(area);
	}

	/**
	 * Hides or leaves visible more places at once. When the user sees none of
	 * them, the document goes to the first one.
	 */
	#change(id: string, run: () => void): void {
		const placesNow = (): readonly ListedPlace[] =>
			this.#itemOf(id)?.places ?? [];
		const before = new Map(placesNow().map(({ key, hidden }) => [key, hidden]));
		run();
		const changed = placesNow().filter(
			({ key, hidden }) => before.get(key) !== hidden,
		);
		const [first] = changed;
		if (
			first !== undefined &&
			!changed.some((place) => this.#actions.isSeen(place))
		) {
			this.#goTo(first);
		}
	}

	#leavePlace(): void {
		this.#forgetPlace();
		this.#actions.goTo(null);
	}

	#forgetPlace(): void {
		this.#at = null;
		this.#panel
			.querySelector(".hiding-go[aria-current]")
			?.removeAttribute("aria-current");
	}

	/** Everything about the open item. */
	#details(item: ListedItem): HTMLElement {
		const { id, text, label, hasRepeatedLabel, forms, places } = item;
		const details = create("div", "hiding-more");
		details.id = `hiding-more-${id}`;
		if (forms.length > 0) {
			details.append(this.#forms(item));
		}
		const name = create("input", "hiding-label");
		name.type = "text";
		name.id = `hiding-label-${id}`;
		name.value = label;
		name.autocomplete = "off";
		name.setAttribute("aria-label", tr("hide.item.label", { text }));
		name.setAttribute("aria-describedby", `hiding-repeated-${id}`);
		name.setAttribute("aria-invalid", String(hasRepeatedLabel));
		name.addEventListener("change", () => {
			name.value = this.#actions.rename(id, name.value);
		});
		details.append(
			create("p", "hiding-caption", tr("hide.item.label.title")),
			name,
		);
		if (places.length > 0) {
			details.append(
				create("p", "hiding-caption", tr("hide.item.places.title")),
				this.#places(item),
			);
		}
		const remove = createButton("hiding-remove", tr("hide.item.remove.title"));
		remove.dataset["icon"] = "trash";
		remove.setAttribute("aria-label", tr("hide.item.remove", { text }));
		remove.addEventListener("click", () => {
			this.#open = null;
			this.#leavePlace();
			this.#actions.remove(id);
			this.#text.focus();
		});
		details.append(remove);
		return details;
	}

	#forms({ id, forms }: ListedItem): HTMLElement {
		const group = create("fieldset", "hiding-forms");
		group.append(create("legend", "hiding-caption", tr("hide.item.similar")));
		forms.forEach(({ key, text, count, hidden }, i) => {
			const chip = create("label", "hiding-form-chip");
			chip.append(
				checkbox(`hiding-form-${id}-${i}`, hidden, "", (checked) =>
					this.#change(id, () => this.#actions.setFormHidden(id, key, checked)),
				),
				icon("check", "is-hidden"),
				icon("x", "is-seen"),
				create(
					"span",
					"",
					count === 1 ? text : tr("hide.form", { text, count }),
				),
			);
			group.append(chip);
		});
		return group;
	}

	#places({ id, places }: ListedItem): HTMLElement {
		const list = create("ul", "hiding-places");
		const count = this.#shownPlaces;
		list.append(
			...places.slice(0, count).map((place, i) => this.#place(place, i)),
		);
		if (count < places.length) {
			const more = createButton("", tr("hide.place.more"));
			more.addEventListener("click", () => {
				this.#shownPlaces += PLACES_AT_ONCE;
				this.show(this.#content);
				findIn(this.#panel, `hiding-place-${id}-${count}`)?.focus();
			});
			const row = create("li", "hiding-next");
			row.append(more);
			list.append(row);
		}
		return list;
	}

	#place(place: ListedPlace, index: number): HTMLLIElement {
		const { item, key, page, text, before, after, isSimilar, hidden } = place;
		const row = create("li", "hiding-place");
		row.classList.toggle("is-visible", !hidden);
		const box = checkbox(
			`hiding-place-${item}-${index}`,
			hidden,
			tr("hide.place.hidden", { page: page + 1, text }),
			(checked) => {
				this.#actions.setPlaceHidden(item, key, checked);
				this.#goTo(place);
			},
		);
		box.disabled = !place.canChange;
		const button = createButton("hiding-go");
		button.id = goId(item, index);
		if (this.#at?.item === item && this.#at.key === key) {
			button.setAttribute("aria-current", "true");
		}
		button.append(
			create("small", "", `${tr("hide.place.page", { page: page + 1 })} · `),
			before,
			create("mark", isSimilar ? "is-similar" : "", text),
			after,
		);
		button.addEventListener("click", () => this.#goTo(place));
		row.append(button, eye(box));
		return row;
	}
}
