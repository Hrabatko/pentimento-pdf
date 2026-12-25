// The list of data to be hidden (spec 027): what the user marked, its labels
// and what is left visible – whole data, similar forms or single places. Nothing
// here is ever stored; it is gone with the closed document.
import type { Box } from "../text/geometry.ts";
import type { PagePlan } from "./create-copy.ts";
import { guessKind } from "./guess-kind.ts";
import {
	type HiddenItem,
	placesOfForms,
	type SearchedDocument,
	withoutVisible,
} from "./hide-data.ts";
import { cleanLabel, nextLabel, repeatedLabels } from "./labels.ts";
import type { PageFlow } from "./page-flow.ts";
import { type HiddenKind, type Pattern, patternOf } from "./patterns.ts";
import {
	assignPlaces,
	boxOfRange,
	type Found,
	findPlaces,
	type Place,
	textAround,
} from "./places.ts";
import { comparable } from "./search-text.ts";
import { labelWithData } from "./text-cleaner.ts";

/** A similar text (another case, the surname alone…). */
export interface ListedForm {
	/** What is compared of it. */
	readonly key: string;
	readonly text: string;
	readonly count: number;
	readonly hidden: boolean;
}

export interface ListedPlace {
	readonly key: string;
	readonly item: string;
	/** The page from 0. */
	readonly page: number;
	readonly text: string;
	/** The rest of the row before and after it. */
	readonly before: string;
	readonly after: string;
	readonly isSimilar: boolean;
	readonly hidden: boolean;
	/** false = it is visible because its whole item or form is. */
	readonly canChange: boolean;
	/** One box for every row the text is in, on the page. */
	readonly boxes: readonly Box[];
}

export interface ListedItem {
	readonly id: string;
	readonly kind: HiddenKind;
	readonly text: string;
	readonly label: string;
	/** Another item has the same label. */
	readonly hasRepeatedLabel: boolean;
	/** false = the user leaves it visible. */
	readonly hidden: boolean;
	readonly forms: readonly ListedForm[];
	readonly places: readonly ListedPlace[];
}

export type AddError = "too-short" | "not-found";

interface Item {
	readonly id: string;
	readonly kind: HiddenKind;
	readonly text: string;
	readonly pattern: Pattern;
	label: string;
	hidden: boolean;
	readonly visibleForms: Set<string>;
	/** Places left visible, by their keys. */
	readonly visiblePlaces: Set<string>;
	/** All places on each page, also those of the forms left visible. */
	found: Found[][];
}

/** The places of one item on one page to be shown. */
type Shown = Array<{ readonly place: Found; readonly isTaken: boolean }>;

/** How much of the row around a place to show (characters). */
const AROUND = 32;

export class HidingList {
	#document: SearchedDocument;
	#items: Item[] = [];
	#lastId = 0;
	/** Places that would be hidden, page by page. */
	#assigned: Place<string>[][] = [];
	#listed: ListedItem[] | null = null;

	constructor(document: SearchedDocument) {
		this.#document = document;
	}

	get document(): SearchedDocument {
		return this.#document;
	}

	get isEmpty(): boolean {
		return this.#items.length === 0;
	}

	/** The document has changed: everything is looked up again. */
	setDocument(document: SearchedDocument): void {
		this.#document = document;
		for (const item of this.#items) {
			item.found = this.#find(item.pattern);
			const keys = new Set(
				item.found.flatMap((places, page) =>
					places.map((place) => this.#keyOf(page, place)),
				),
			);
			// A place that isn't the same any more is hidden again.
			for (const key of item.visiblePlaces) {
				if (!keys.has(key)) {
					item.visiblePlaces.delete(key);
				}
			}
		}
		this.#changed();
	}

	/** What the text marked in the document most likely is. */
	guess(text: string): HiddenKind {
		const pattern = patternOf("other", text);
		for (const { flow } of this.#document.pages) {
			const [first] =
				flow === null || pattern === null ? [] : findPlaces(flow, pattern);
			if (flow !== null && first !== undefined) {
				return guessKind(text, textAround(flow, first.ranges, AROUND).after);
			}
		}
		return guessKind(text);
	}

	/**
	 * Adds data to be hidden; `word` = the word for its label ("JMÉNO"). Gives
	 * the id of the item, also when the same text is in the list already.
	 */
	add(
		kind: HiddenKind,
		text: string,
		word: string,
	): { ok: true; id: string; isNew: boolean } | { ok: false; error: AddError } {
		const wanted = text.replace(/\s+/g, " ").trim();
		const same = this.#items.find(
			(item) => comparable(item.text) === comparable(wanted),
		);
		if (same?.kind === kind) {
			same.hidden = true;
			this.#changed();
			return { ok: true, id: same.id, isNew: false };
		}
		const pattern = patternOf(kind, wanted);
		if (pattern === null) {
			return { ok: false, error: "too-short" };
		}
		const found = this.#find(pattern);
		if (found.flat().length === 0) {
			return { ok: false, error: "not-found" };
		}
		if (same !== undefined) {
			// The user has changed their mind about what it is.
			this.#items = this.#items.filter((item) => item !== same);
		}
		const id = `u${++this.#lastId}`;
		this.#items.push({
			id,
			kind,
			text: wanted,
			pattern,
			label: nextLabel(
				word,
				this.#items.map(({ label }) => label),
			),
			hidden: true,
			visibleForms: new Set(),
			visiblePlaces: new Set(),
			found,
		});
		this.#changed();
		return { ok: true, id, isNew: true };
	}

	remove(id: string): void {
		this.#items = this.#items.filter((item) => item.id !== id);
		this.#changed();
	}

	/** Returns the label as it will be; a text that can't be a label is refused. */
	rename(id: string, label: string): string {
		const item = this.#item(id);
		item.label = cleanLabel(label) || item.label;
		this.#changed();
		return item.label;
	}

	setItemHidden(id: string, hidden: boolean): void {
		this.#item(id).hidden = hidden;
		this.#changed();
	}

	setFormHidden(id: string, form: string, hidden: boolean): void {
		const { visibleForms } = this.#item(id);
		if (hidden) {
			visibleForms.delete(form);
		} else {
			visibleForms.add(form);
		}
		this.#changed();
	}

	setPlaceHidden(id: string, place: string, hidden: boolean): void {
		const { visiblePlaces } = this.#item(id);
		if (hidden) {
			visiblePlaces.delete(place);
		} else {
			visiblePlaces.add(place);
		}
		this.#changed();
	}

	/** The items in the order they were added. */
	get items(): readonly ListedItem[] {
		this.#listed ??= this.#list();
		return this.#listed;
	}

	/** The first label that has some of the hidden data in it. */
	get labelWithData(): string | null {
		return labelWithData(this.hiddenItems);
	}

	/** What the copy is made with. */
	get hiddenItems(): HiddenItem[] {
		return this.#items
			.filter(({ hidden }) => hidden)
			.map(({ id, kind, text, label, visibleForms }) => ({
				id,
				kind,
				text,
				label,
				visibleForms: new Set(visibleForms),
			}));
	}

	get plans(): Map<number, PagePlan> {
		const visible = new Map(
			this.#items.map(({ id, visiblePlaces }) => [id, visiblePlaces]),
		);
		return new Map(
			this.#assigned.map((places, page): [number, PagePlan] => {
				const isLeft = (place: Place<string>): boolean =>
					visible.get(place.item)?.has(this.#keyOf(page, place)) === true;
				const hide = places.filter((place) => !isLeft(place));
				const forms = this.#items
					.filter(({ hidden }) => hidden)
					.flatMap(({ found, visibleForms }) =>
						placesOfForms(found[page] ?? [], visibleForms),
					)
					// Another item hides them.
					.filter((place) => !hide.some((other) => overlap(place, other)));
				return [page, { hide, leave: [...places.filter(isLeft), ...forms] }];
			}),
		);
	}

	#item(id: string): Item {
		const item = this.#items.find((each) => each.id === id);
		if (item === undefined) {
			throw new Error(`Údaj ${id} v seznamu není.`);
		}
		return item;
	}

	#flow(page: number): PageFlow | null {
		return this.#document.pages[page]?.flow ?? null;
	}

	#find(pattern: Pattern): Found[][] {
		return this.#document.pages.map(({ flow }) =>
			flow === null ? [] : findPlaces(flow, pattern),
		);
	}

	/** By the text and where it is, so that it lasts when the document is read again. */
	#keyOf(page: number, { ranges, text }: Found): string {
		const flow = this.#flow(page);
		const [first] = ranges;
		const [x, y] =
			flow === null || first === undefined
				? [0, 0]
				: boxOfRange(flow, first).map(Math.round);
		return `${page} ${x} ${y} ${text}`;
	}

	#changed(): void {
		this.#listed = null;
		const items = this.#items.filter(({ hidden }) => hidden);
		this.#assigned = this.#document.pages.map(({ flow }, page) =>
			flow === null
				? []
				: assignPlaces(
						flow,
						new Map(
							items.map(({ id, found, visibleForms }) => [
								id,
								withoutVisible(found[page] ?? [], visibleForms),
							]),
						),
					),
		);
	}

	#list(): ListedItem[] {
		const repeated = repeatedLabels(this.#items.map(({ label }) => label));
		const places = new Map(
			this.#items.map(({ id }): [string, ListedPlace[]] => [id, []]),
		);
		this.#document.pages.forEach(({ flow }, page) => {
			if (flow === null) {
				return;
			}
			for (const item of this.#items) {
				for (const { place, isTaken } of this.#placesOn(flow, page, item)) {
					const key = this.#keyOf(page, place);
					places.get(item.id)?.push({
						key,
						item: item.id,
						page,
						text: place.text,
						...textAround(flow, place.ranges, AROUND),
						isSimilar: place.rank !== "whole",
						hidden: isTaken && !item.visiblePlaces.has(key),
						canChange: isTaken,
						boxes: place.ranges.map((range) => boxOfRange(flow, range)),
					});
				}
			}
		});
		return this.#items.map((item) => {
			const own = places.get(item.id) ?? [];
			return {
				id: item.id,
				kind: item.kind,
				text: item.text,
				label: item.label,
				hasRepeatedLabel: repeated.has(item.label),
				hidden: item.hidden,
				forms: formsOf(own, item.visibleForms),
				places: own,
			};
		});
	}

	/** The assigned places of the item and the ones it leaves visible. */
	#placesOn(flow: PageFlow, page: number, item: Item): Shown {
		const assigned = (this.#assigned[page] ?? []).filter(
			(place) => place.item === item.id,
		);
		const found = item.found[page] ?? [];
		const visible = item.hidden
			? placesOfForms(found, item.visibleForms)
			: found;
		const shown = [
			...assigned.map((place) => ({ place, isTaken: true })),
			// Without the doubles: "Novák" inside "Jan Novák".
			...assignPlaces(flow, new Map([[item.id, visible]])).map((place) => ({
				place,
				isTaken: false,
			})),
		];
		return shown.sort(
			(a, b) => (a.place.ranges[0]?.from ?? 0) - (b.place.ranges[0]?.from ?? 0),
		);
	}
}

const overlap = (a: Found, b: Found): boolean =>
	a.ranges.some(({ from, to }) =>
		b.ranges.some((other) => from < other.to && to > other.from),
	);

/** Similar texts by how often they are there. */
function formsOf(
	places: readonly ListedPlace[],
	visible: ReadonlySet<string>,
): ListedForm[] {
	const forms = new Map<string, { text: string; count: number }>();
	for (const { text, isSimilar } of places) {
		if (isSimilar) {
			const key = comparable(text);
			const form = forms.get(key) ?? { text, count: 0 };
			form.count++;
			forms.set(key, form);
		}
	}
	return [...forms]
		.map(([key, form]) => ({ key, ...form, hidden: !visible.has(key) }))
		.sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, "cs"));
}
