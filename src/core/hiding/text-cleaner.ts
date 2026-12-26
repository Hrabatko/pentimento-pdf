// Labels instead of the hidden data in a text that isn't on a page: the name of
// a bookmark, an address of a link, the name of the file (spec 027).
import { DataSearch } from "./data-search.ts";
import type { HiddenItem } from "./hide-data.ts";
import { isAbbreviation } from "./patterns.ts";
import { plainSearchText } from "./search-text.ts";

interface Part {
	from: number;
	to: number;
	readonly label: string;
}

export class TextCleaner {
	readonly #items: ReadonlyMap<string, HiddenItem>;
	readonly #search: DataSearch;

	constructor(items: readonly HiddenItem[]) {
		this.#items = new Map(items.map((item) => [item.id, item]));
		this.#search = new DataSearch(items);
	}

	hasHidden(text: string): boolean {
		return this.#partsOf(text).length > 0;
	}

	replace(text: string): string {
		const chars = [...text];
		for (const { from, to, label } of this.#partsOf(text)) {
			chars.splice(from, to - from, label);
		}
		return chars.join("");
	}

	/** What to replace, from the end. */
	#partsOf(text: string): Part[] {
		const searched = plainSearchText(text);
		const chars = [...text];
		const found = this.#search
			.matchesIn(searched)
			.flatMap(({ owner, rank, ...match }): Part[] => {
				const item = this.#items.get(owner);
				if (
					item === undefined ||
					(rank !== "whole" &&
						item.visibleForms.has(searched.text.slice(match.from, match.to)))
				) {
					return [];
				}
				const from = searched.sources[match.from] ?? 0;
				const to = (searched.sources[match.to - 1] ?? 0) + 1;
				const withDot =
					chars[to] === "." && isAbbreviation(chars.slice(from, to).join(""));
				return [{ from, to: withDot ? to + 1 : to, label: item.label }];
			});
		found.sort((a, b) => b.to - b.from - (a.to - a.from));
		const parts: Part[] = [];
		for (const part of found) {
			const other = parts.find(
				({ from, to }) => part.from < to && part.to > from,
			);
			if (other === undefined) {
				parts.push(part);
			} else {
				// The longer one has its label already; the rest goes with it.
				other.from = Math.min(other.from, part.from);
				other.to = Math.max(other.to, part.to);
			}
		}
		return joined(parts).reverse();
	}
}

/** From the beginning; parts that grew into each other become one. */
function joined(parts: readonly Part[]): Part[] {
	const result: Part[] = [];
	for (const part of parts.toSorted((a, b) => a.from - b.from)) {
		const last = result.at(-1);
		if (last !== undefined && part.from < last.to) {
			last.to = Math.max(last.to, part.to);
		} else {
			result.push({ ...part });
		}
	}
	return result;
}

/** The first label that has some of the hidden data in it. */
export function labelWithData(items: readonly HiddenItem[]): string | null {
	const cleaner = new TextCleaner(items);
	return items.find(({ label }) => cleaner.hasHidden(label))?.label ?? null;
}
