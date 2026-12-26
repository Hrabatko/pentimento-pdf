// Looks for all data to be hidden at once (spec 027). What the user marked has
// its own pattern; data with a clear shape are only looked up in a dictionary of
// all the ways they may be written, so that hundreds of them (a list of contacts)
// take no longer than one.
import { notationsOf } from "./known-data.ts";
import type { PageFlow } from "./page-flow.ts";
import {
	type HiddenKind,
	isKnownKind,
	type Match,
	mayBeInside,
	patternOf,
} from "./patterns.ts";
import { type Finder, type Found, findPlaces } from "./places.ts";
import type { SearchText } from "./search-text.ts";

export interface Data {
	readonly id: string;
	readonly kind: HiddenKind;
	readonly text: string;
}

/** Exact texts and whose they are. */
export class Dictionary<Owner> {
	readonly #owners = new Map<string, Owner>();
	/** Lengths of the texts by their first character. */
	readonly #lengths = new Map<string, Set<number>>();

	/** The first owner of a text keeps it. */
	add(text: string, owner: Owner): void {
		const first = text[0];
		if (first === undefined || this.#owners.has(text)) {
			return;
		}
		this.#owners.set(text, owner);
		const lengths = this.#lengths.get(first) ?? new Set();
		this.#lengths.set(first, lengths.add(text.length));
	}

	ownerOf(text: string): Owner | undefined {
		return this.#owners.get(text);
	}

	/** All the texts standing alone, not inside a longer word or number. */
	find({ text, breaks }: SearchText): Array<Match & { owner: Owner }> {
		const found: Array<Match & { owner: Owner }> = [];
		for (let from = 0; from < text.length; from++) {
			const lengths = breaks[from]
				? this.#lengths.get(text[from] ?? "")
				: undefined;
			for (const length of lengths ?? []) {
				const to = from + length;
				const owner = breaks[to]
					? this.#owners.get(text.slice(from, to))
					: undefined;
				if (owner !== undefined) {
					found.push({ from, to, rank: "whole", owner });
				}
			}
		}
		return found;
	}
}

/** A text the user marked (a whole address) is in at most this many rows. */
const MARKED_ROWS = 6;
/** Numbers and e-mails are divided by one end of a row at most. */
const KNOWN_ROWS = 2;

export class DataSearch {
	readonly #finders: Finder<string>[];

	constructor(data: Iterable<Data>) {
		const known = new Dictionary<string>();
		let longest = 0;
		this.#finders = [];
		for (const { id, kind, text } of data) {
			if (isKnownKind(kind)) {
				longest = Math.max(longest, text.length);
				for (const written of notationsOf(kind, text)) {
					known.add(written, id);
				}
				continue;
			}
			const pattern = patternOf(kind, text);
			if (pattern !== null) {
				this.#finders.push({
					reach: text.length,
					ending: /[^\p{L}\p{N}\s]$/u.exec(text.trim())?.[0] ?? "",
					rows: MARKED_ROWS,
					mayBeInside: mayBeInside(text),
					find: (searched) =>
						pattern(searched).map((match) => ({ ...match, owner: id })),
				});
			}
		}
		if (longest > 0) {
			this.#finders.push({
				reach: longest,
				ending: "",
				rows: KNOWN_ROWS,
				mayBeInside: () => false,
				find: (searched) => known.find(searched),
			});
		}
	}

	/** Places of the data on the page, by their ids. */
	placesOn(flow: PageFlow): Map<string, Found[]> {
		return new Map(
			this.#finders.flatMap((finder) => [...findPlaces(flow, finder)]),
		);
	}

	/** The data in a text written in one piece. */
	matchesIn(text: SearchText): ReadonlyArray<Match & { owner: string }> {
		return this.#finders.flatMap(({ find }) => find(text));
	}
}
