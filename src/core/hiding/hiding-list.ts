// The list of data to be hidden (spec 027): what the program proposed and what
// the user marked, the labels and what is left visible – whole data, similar
// forms or single places. Nothing here is ever stored; it is gone with the closed
// document.
import type { Box } from "../text/geometry.ts";
import type { PagePlan } from "./create-copy.ts";
import { type Data, DataSearch, Dictionary } from "./data-search.ts";
import { guessKind } from "./guess-kind.ts";
import {
	type HiddenItem,
	isInside,
	placesOfForms,
	type SearchedDocument,
	withoutVisible,
} from "./hide-data.ts";
import { notationsOf } from "./known-data.ts";
import {
	cleanLabel,
	LabelNumbers,
	repeatedLabels,
	withWord,
} from "./labels.ts";
import type { PageFlow } from "./page-flow.ts";
import {
	type HiddenKind,
	isKnownKind,
	type MarkedKind,
	patternOf,
} from "./patterns.ts";
import {
	assignPlaces,
	boxOfRange,
	type Found,
	type Place,
	textAround,
} from "./places.ts";
import { comparable } from "./search-text.ts";
import { knownKindOf, type Suggestion } from "./suggest.ts";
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
	/** The program has proposed it, not the user. */
	readonly isSuggested: boolean;
	readonly text: string;
	readonly label: string;
	/** Another item has the same label. */
	readonly hasRepeatedLabel: boolean;
	/** false = the user leaves all of it visible. */
	readonly hidden: boolean;
	readonly forms: readonly ListedForm[];
	readonly places: readonly ListedPlace[];
}

/** A rectangle of a page to be black, whatever is there. */
export interface ListedArea {
	readonly id: string;
	/** The order in which the user added it, from 1. */
	readonly number: number;
	/** The page from 0. */
	readonly page: number;
	readonly box: Box;
	readonly hidden: boolean;
}

export type AddError = "too-short" | "not-found";

/** Places on the pages where there are any, also those of the forms left visible. */
type FoundOnPages = ReadonlyMap<number, readonly Found[]>;

interface Item extends Data {
	readonly isSuggested: boolean;
	/** The label the program gave it. */
	firstLabel: string;
	label: string;
	hidden: boolean;
	readonly visibleForms: Set<string>;
	/** Places left visible, by their keys. */
	readonly visiblePlaces: Set<string>;
	found: FoundOnPages;
}

interface Area {
	readonly number: number;
	/** The id of the page, so that it stays there when the pages move. */
	readonly page: string;
	readonly box: Box;
	hidden: boolean;
}

/** The places of one item on one page to be shown. */
type Shown = Array<{ readonly place: Found; readonly isTaken: boolean }>;

/** How much of the row around a place to show (characters). */
const AROUND = 32;

export class HidingList {
	/** The word for the label of the kind ("JMÉNO"), in the language of the program. */
	readonly #wordOf: (kind: HiddenKind) => string;
	#document: SearchedDocument;
	#items: Item[] = [];
	/** Proposed data the user doesn't want in the list, by their notations. */
	readonly #refused = new Set<string>();
	#lastId = 0;
	#areas: Area[] = [];
	#lastArea = 0;
	/** Places that would be hidden, page by page. */
	#assigned: Place<string>[][] = [];
	/** E-mails left visible, although a hidden name is in them. */
	#kept: Found[][] = [];
	#listed: ListedItem[] | null = null;

	constructor(
		document: SearchedDocument,
		wordOf: (kind: HiddenKind) => string,
	) {
		this.#document = document;
		this.#wordOf = wordOf;
		this.#addSuggestions();
		this.#changed();
	}

	get document(): SearchedDocument {
		return this.#document;
	}

	/** Is there anything the user would have to do again? */
	get hasUserWork(): boolean {
		return (
			this.#refused.size + this.#areas.length > 0 ||
			this.#items.some(
				({
					isSuggested,
					hidden,
					label,
					firstLabel,
					visibleForms,
					visiblePlaces,
				}) =>
					!isSuggested ||
					!hidden ||
					label !== firstLabel ||
					visibleForms.size + visiblePlaces.size > 0,
			)
		);
	}

	/** The document has changed: everything is looked up again. */
	setDocument(document: SearchedDocument): void {
		this.#document = document;
		const found = this.#find(this.#items);
		for (const item of this.#items) {
			item.found = found.get(item.id) ?? new Map();
			const keys = new Set(
				[...item.found].flatMap(([page, places]) =>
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
		this.#addSuggestions();
		this.#changed();
	}

	/** What the text marked in the document most likely is. */
	guess(text: string): MarkedKind {
		const search = new DataSearch([{ id: "", kind: "other", text }]);
		for (const { flow } of this.#document.pages) {
			const [first] =
				flow === null ? [] : (search.placesOn(flow).get("") ?? []);
			if (flow !== null && first !== undefined) {
				return guessKind(text, textAround(flow, first.ranges, AROUND).after);
			}
		}
		return guessKind(text);
	}

	/**
	 * Adds data to be hidden. Gives the id of the item, also when the same data
	 * are in the list already.
	 */
	add(
		marked: MarkedKind,
		text: string,
	): { ok: true; id: string; isNew: boolean } | { ok: false; error: AddError } {
		const wanted = text.replace(/\s+/g, " ").trim();
		const compared = comparable(wanted);
		const same = this.#items.find(
			(item) =>
				comparable(item.text) === compared ||
				// A phone number written in another way.
				(marked === "other" &&
					isKnownKind(item.kind) &&
					notationsOf(item.kind, item.text).includes(compared)),
		);
		if (
			same !== undefined &&
			(same.kind === marked || (marked === "other" && isKnownKind(same.kind)))
		) {
			same.hidden = true;
			this.#changed();
			return { ok: true, id: same.id, isNew: false };
		}
		if (patternOf(marked, wanted) === null) {
			return { ok: false, error: "too-short" };
		}
		const kind = marked === "other" ? (knownKindOf(wanted) ?? marked) : marked;
		const data = { id: `u${++this.#lastId}`, kind, text: wanted };
		const found = this.#find([data]);
		if (!found.has(data.id)) {
			return { ok: false, error: "not-found" };
		}
		if (same !== undefined) {
			// The user has changed their mind about what it is.
			this.remove(same.id);
		}
		this.#items.push(...this.#newItems([data], found, false));
		this.#changed();
		return { ok: true, id: data.id, isNew: true };
	}

	remove(id: string): void {
		const { kind, text, isSuggested } = this.#item(id);
		if (isSuggested && isKnownKind(kind)) {
			for (const written of notationsOf(kind, text)) {
				this.#refused.add(written);
			}
		}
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

	/**
	 * The language of the program has changed: the labels it gave are in the new
	 * one, with the same numbers. What the user has written stays.
	 */
	translateLabels(): void {
		const own = this.#items.filter(
			({ label, firstLabel }) => label === firstLabel,
		);
		const isTaken = new Set(
			this.#items
				.filter((item) => !own.includes(item))
				.map(({ label }) => comparable(label)),
		);
		const clashing: Item[] = [];
		for (const item of own) {
			const label = withWord(item.label, this.#wordOf(item.kind));
			if (label !== item.label && isTaken.has(comparable(label))) {
				clashing.push(item);
			} else {
				item.firstLabel = label;
				item.label = label;
			}
		}
		// The user has written the same label for something else.
		const labels = new LabelNumbers(this.#items.map(({ label }) => label));
		for (const item of clashing) {
			item.firstLabel = labels.next(this.#wordOf(item.kind));
			item.label = item.firstLabel;
		}
		this.#changed();
	}

	/**
	 * Hiding an item whose places are all left visible one by one hides them
	 * again (028).
	 */
	setItemHidden(id: string, hidden: boolean): void {
		const item = this.#item(id);
		if (hidden && item.hidden) {
			item.visibleForms.clear();
			item.visiblePlaces.clear();
		}
		item.hidden = hidden;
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

	/** Adds a rectangle to be black; gives its id. */
	addArea(page: number, box: Box): string {
		const id = this.#document.pages[page]?.id;
		if (id === undefined) {
			throw new Error(`Strana ${page + 1} v dokumentu není.`);
		}
		const number = ++this.#lastArea;
		this.#areas.push({ number, page: id, box, hidden: true });
		return areaId(number);
	}

	removeArea(id: string): void {
		this.#areas = this.#areas.filter(({ number }) => areaId(number) !== id);
	}

	setAreaHidden(id: string, hidden: boolean): void {
		for (const area of this.#areas) {
			if (areaId(area.number) === id) {
				area.hidden = hidden;
			}
		}
	}

	/** Without those on a page that is deleted now: they wait for Undo. */
	get areas(): ListedArea[] {
		const pages = new Map(this.#document.pages.map(({ id }, i) => [id, i]));
		return this.#areas.flatMap((area) => {
			const page = pages.get(area.page);
			return page === undefined
				? []
				: [{ ...area, id: areaId(area.number), page }];
		});
	}

	/** Will the copy be different from the document at any place? */
	get hidesAnything(): boolean {
		return (
			this.areas.some(({ hidden }) => hidden) ||
			this.items.some(({ places }) => places.some(({ hidden }) => hidden))
		);
	}

	/** The proposed items in the order on the pages, the others as they were added. */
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
		return this.#hiddenItems.map(({ id, kind, text, label, visibleForms }) => ({
			id,
			kind,
			text,
			label,
			visibleForms: new Set(visibleForms),
		}));
	}

	get plans(): Map<number, PagePlan> {
		const areas = Map.groupBy(
			this.areas.filter(({ hidden }) => hidden),
			({ page }) => page,
		);
		const visible = new Map(
			this.#items.map(({ id, visiblePlaces }) => [id, visiblePlaces]),
		);
		const visibleForms = Map.groupBy(
			this.#hiddenItems.flatMap(({ found, visibleForms }) =>
				[...found].flatMap(([page, places]) =>
					placesOfForms(places, visibleForms).map((place) => ({ page, place })),
				),
			),
			({ page }) => page,
		);
		return new Map(
			this.#assigned.map((places, page): [number, PagePlan] => {
				const isLeft = (place: Place<string>): boolean =>
					visible.get(place.item)?.has(this.#keyOf(page, place)) === true;
				const hide = places.filter((place) => !isLeft(place));
				const forms = (visibleForms.get(page) ?? [])
					.map(({ place }) => place)
					// Another item hides them.
					.filter((place) => !hide.some((other) => overlap(place, other)));
				const kept = this.#kept[page] ?? [];
				return [
					page,
					{
						hide,
						leave: [...places.filter(isLeft), ...forms, ...kept],
						areas: (areas.get(page) ?? []).map(({ box }) => box),
					},
				];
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

	/**
	 * Proposed data that aren't on any page any more (the page was deleted) wait
	 * for Undo and are neither shown nor hidden.
	 */
	get #listedItems(): Item[] {
		return this.#items.filter(
			({ isSuggested, found }) => !isSuggested || found.size > 0,
		);
	}

	get #hiddenItems(): Item[] {
		return this.#listedItems.filter(({ hidden }) => hidden);
	}

	/** Items with labels for the data that are in the document. */
	#newItems(
		data: readonly Data[],
		found: ReadonlyMap<string, FoundOnPages>,
		isSuggested: boolean,
	): Item[] {
		const labels = new LabelNumbers(this.#items.map(({ label }) => label));
		return data.flatMap((each): Item[] => {
			const places = found.get(each.id);
			if (places === undefined) {
				return [];
			}
			const label = labels.next(this.#wordOf(each.kind));
			return [
				{
					...each,
					isSuggested,
					firstLabel: label,
					label,
					hidden: true,
					visibleForms: new Set(),
					visiblePlaces: new Set(),
					found: places,
				},
			];
		});
	}

	/** Adds what the program proposes and isn't in the list yet. */
	#addSuggestions(): void {
		const known = new Dictionary<true>();
		const learn = ({ kind, text }: Suggestion): void => {
			for (const written of notationsOf(kind, text)) {
				known.add(written, true);
			}
		};
		for (const { kind, text } of this.#items) {
			if (isKnownKind(kind)) {
				learn({ kind, text });
			} else {
				known.add(comparable(text), true);
			}
		}
		const suggestions = this.#document.pages.flatMap(
			(page) => page.suggestions,
		);
		const proposed: Data[] = [];
		// Those with more notations first: an account without the bank is a part of
		// the whole one, even when it stands before it.
		for (const suggestion of suggestions.toSorted(
			(a, b) => Number(isPartial(a)) - Number(isPartial(b)),
		)) {
			const written = notationsOf(suggestion.kind, suggestion.text);
			if (
				!written.some(
					(text) =>
						known.ownerOf(text) !== undefined || this.#refused.has(text),
				)
			) {
				learn(suggestion);
				proposed.push({ id: `p${++this.#lastId}`, ...suggestion });
			}
		}
		const found = this.#find(proposed);
		proposed.sort((a, b) => comparePlaces(found.get(a.id), found.get(b.id)));
		this.#items.push(...this.#newItems(proposed, found, true));
	}

	#find(data: readonly Data[]): Map<string, FoundOnPages> {
		const search = new DataSearch(data);
		const found = new Map<string, Map<number, readonly Found[]>>();
		this.#document.pages.forEach(({ flow }, page) => {
			for (const [id, places] of flow === null ? [] : search.placesOn(flow)) {
				const own = found.get(id) ?? new Map();
				found.set(id, own.set(page, places));
			}
		});
		return found;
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
		const { pages } = this.#document;
		const byPage = pages.map(() => new Map<string, readonly Found[]>());
		const visible = pages.map((): Found[] => []);
		for (const { kind, found } of this.#listedItems.filter(
			({ hidden }) => !hidden,
		)) {
			for (const [page, places] of isKnownKind(kind) ? found : []) {
				visible[page]?.push(...places);
			}
		}
		const kept = pages.map(() => new Set<Found>());
		for (const { id, found, visibleForms } of this.#hiddenItems) {
			for (const [page, places] of found) {
				// What the user wants to see isn't hidden only for being similar.
				const hidden = withoutVisible(places, visibleForms).filter((place) => {
					const around =
						place.rank === "whole"
							? undefined
							: visible[page]?.find((other) => isInside(place, other));
					if (around !== undefined) {
						kept[page]?.add(around);
					}
					return around === undefined;
				});
				byPage[page]?.set(id, hidden);
			}
		}
		this.#kept = kept.map((places) => [...places]);
		this.#assigned = pages.map(({ flow }, page) =>
			flow === null ? [] : assignPlaces(flow, byPage[page] ?? new Map()),
		);
	}

	#list(): ListedItem[] {
		const items = this.#listedItems;
		const repeated = repeatedLabels(items.map(({ label }) => label));
		const assigned = this.#assigned.map((places) =>
			Map.groupBy(places, ({ item }) => item),
		);
		const listed = items.map((item) => {
			const own = [...item.found.keys()].flatMap((page) =>
				this.#placesOn(page, item, assigned[page]?.get(item.id) ?? []),
			);
			return {
				id: item.id,
				kind: item.kind,
				isSuggested: item.isSuggested,
				text: item.text,
				label: item.label,
				hasRepeatedLabel: repeated.has(item.label),
				hidden:
					item.hidden && (own.length === 0 || own.some(({ hidden }) => hidden)),
				forms: formsOf(own, item.visibleForms),
				places: own,
			};
		});
		// Proposed data may be only inside something the user has added.
		return listed.filter(
			({ isSuggested, places }) => !isSuggested || places.length > 0,
		);
	}

	/** The assigned places of the item and the ones it leaves visible. */
	#placesOn(
		page: number,
		item: Item,
		assigned: readonly Found[],
	): ListedPlace[] {
		const flow = this.#flow(page);
		if (flow === null) {
			return [];
		}
		const found = item.found.get(page) ?? [];
		const visible = item.hidden
			? placesOfForms(found, item.visibleForms)
			: found;
		const shown: Shown = [
			...assigned.map((place) => ({ place, isTaken: true })),
			// Without the doubles: "Novák" inside "Jan Novák".
			...assignPlaces(flow, new Map([[item.id, visible]])).map((place) => ({
				place,
				isTaken: false,
			})),
		];
		shown.sort(
			(a, b) => (a.place.ranges[0]?.from ?? 0) - (b.place.ranges[0]?.from ?? 0),
		);
		return shown.map(({ place, isTaken }) => {
			const key = this.#keyOf(page, place);
			return {
				key,
				item: item.id,
				page,
				text: place.text,
				...textAround(flow, place.ranges, AROUND),
				isSimilar: place.rank !== "whole",
				hidden: isTaken && !item.visiblePlaces.has(key),
				canChange: isTaken,
				boxes: place.ranges.map((range) => boxOfRange(flow, range)),
			};
		});
	}
}

const areaId = (number: number): string => `a${number}`;

/** An account written without the bank. */
const isPartial = ({ kind, text }: Suggestion): boolean =>
	kind === "account" && /^[\d -]+$/.test(text);

/** By the first place in the document. */
function comparePlaces(
	a: FoundOnPages | undefined,
	b: FoundOnPages | undefined,
): number {
	const first = (found: FoundOnPages | undefined): [number, number] => {
		const [entry] = found ?? [];
		return [
			entry?.[0] ?? Infinity,
			Math.min(...(entry?.[1] ?? []).map(({ ranges }) => ranges[0]?.from ?? 0)),
		];
	};
	const [pageA, fromA] = first(a);
	const [pageB, fromB] = first(b);
	return pageA === pageB ? fromA - fromB : pageA - pageB;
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
