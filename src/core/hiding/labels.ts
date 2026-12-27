// Labels standing in the copy instead of the hidden data (spec 027): the same
// data have the same label everywhere, different data a different one.
import type { FontStyle } from "../text/fonts.ts";
import { comparable } from "./search-text.ts";

/** The font the labels are written in. */
export const LABEL_FONT: FontStyle = {
	serif: false,
	bold: true,
	italic: false,
};

const LONGEST = 40;

/**
 * A label the user wrote, without what the font of the labels may lack and
 * what could divide the text; an empty text = it can't be a label.
 */
export function cleanLabel(text: string): string {
	return text
		.normalize("NFC")
		.replace(
			/[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Nd} .,:;/()[\]&+#§\u2013-]/gu,
			"",
		)
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, LONGEST);
}

/** "[JMÉNO 2]" given by LabelNumbers with another word: "[NAME 2]". */
export const withWord = (label: string, word: string): string =>
	label.replace(/^\[.* (?=\d+\]$)/, () => `[${word} `);

/** Gives "[JMÉNO 1]", "[JMÉNO 2]"… – always the first one not used yet. */
export class LabelNumbers {
	readonly #taken: Set<string>;
	/** The last number of each word. */
	readonly #numbers = new Map<string, number>();

	constructor(used: Iterable<string>) {
		this.#taken = new Set([...used].map(comparable));
	}

	next(word: string): string {
		for (let number = (this.#numbers.get(word) ?? 0) + 1; ; number++) {
			const label = `[${word} ${number}]`;
			if (!this.#taken.has(comparable(label))) {
				this.#numbers.set(word, number);
				return label;
			}
		}
	}
}

/** Labels that more than one of the items have. */
export function repeatedLabels(labels: readonly string[]): Set<string> {
	const counts = new Map<string, number>();
	for (const label of labels) {
		const key = comparable(label);
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return new Set(
		labels.filter((label) => (counts.get(comparable(label)) ?? 0) > 1),
	);
}
