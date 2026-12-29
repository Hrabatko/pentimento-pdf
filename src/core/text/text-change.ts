// What stayed of a text after the user changed it. The document gets back the
// very characters it had there — their shapes (small capitals, old-style
// digits), distances and, in a paragraph, their font (018, findings Z-050 and
// Z-051) — and only the rest is written anew.

/** A word and where it is in the text. */
interface Word {
	readonly text: string;
	readonly from: number;
	readonly to: number;
}

/** More comparisons than this would be noticed (2000 × 2000 words). */
const MAX_COMPARED = 4_000_000;

function wordsOf(text: string): Word[] {
	return [...text.matchAll(/\S+/g)].map(({ 0: word, index }) => ({
		text: word,
		from: index,
		to: index + word.length,
	}));
}

/**
 * The longest common sequence of words, as pairs of their positions. Words are
 * compared first: letters alone would match by accident and a word typed
 * before a bold one could take its first letter from it.
 */
function commonWords(
	before: readonly Word[],
	after: readonly Word[],
): Array<readonly [Word, Word]> {
	const pairs: Array<readonly [Word, Word]> = [];
	let start = 0;
	while (
		start < Math.min(before.length, after.length) &&
		before[start]?.text === after[start]?.text
	) {
		start++;
	}
	let end = 0;
	while (
		end < Math.min(before.length, after.length) - start &&
		before.at(-1 - end)?.text === after.at(-1 - end)?.text
	) {
		end++;
	}
	const add = (i: number, j: number): void => {
		const [a, b] = [before[i], after[j]];
		if (a !== undefined && b !== undefined) {
			pairs.push([a, b]);
		}
	};
	for (let i = 0; i < start; i++) {
		add(i, i);
	}
	const rows = before.length - start - end;
	const columns = after.length - start - end;
	if (rows * columns <= MAX_COMPARED) {
		// lengths[i][j] = the longest common sequence from there to the end.
		const width = columns + 1;
		const lengths = new Uint32Array((rows + 1) * width);
		for (let i = rows - 1; i >= 0; i--) {
			for (let j = columns - 1; j >= 0; j--) {
				lengths[i * width + j] =
					before[start + i]?.text === after[start + j]?.text
						? 1 + (lengths[(i + 1) * width + j + 1] ?? 0)
						: Math.max(
								lengths[(i + 1) * width + j] ?? 0,
								lengths[i * width + j + 1] ?? 0,
							);
			}
		}
		let [i, j] = [0, 0];
		while (i < rows && j < columns) {
			if (before[start + i]?.text === after[start + j]?.text) {
				add(start + i, start + j);
				i++;
				j++;
			} else if (
				(lengths[(i + 1) * width + j] ?? 0) >= (lengths[i * width + j + 1] ?? 0)
			) {
				i++;
			} else {
				j++;
			}
		}
	}
	for (let k = end - 1; k >= 0; k--) {
		add(before.length - 1 - k, after.length - 1 - k);
	}
	return pairs;
}

/**
 * For every character (UTF-16 unit) of the new text the position of the same
 * character in the old one; -1 = it was written anew.
 */
export function keptCharacters(oldText: string, newText: string): number[] {
	const kept = new Array<number>(newText.length).fill(-1);
	/** What is the same at both ends of a part between two common words. */
	const align = (
		oldFrom: number,
		oldTo: number,
		newFrom: number,
		newTo: number,
	): void => {
		const most = Math.min(oldTo - oldFrom, newTo - newFrom);
		let start = 0;
		while (
			start < most &&
			oldText[oldFrom + start] === newText[newFrom + start]
		) {
			kept[newFrom + start] = oldFrom + start;
			start++;
		}
		for (
			let end = 1;
			end <= most - start && oldText[oldTo - end] === newText[newTo - end];
			end++
		) {
			kept[newTo - end] = oldTo - end;
		}
	};
	let [oldAt, newAt] = [0, 0];
	for (const [a, b] of commonWords(wordsOf(oldText), wordsOf(newText))) {
		align(oldAt, a.from, newAt, b.from);
		align(a.from, a.to, b.from, b.to);
		[oldAt, newAt] = [a.to, b.to];
	}
	align(oldAt, oldText.length, newAt, newText.length);
	return kept;
}
