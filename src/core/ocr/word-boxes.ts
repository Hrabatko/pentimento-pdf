// Places of recognised words (specs 008 and 027). The recognition sometimes
// says that a word reaches far into the next one ("Zmocnitel:" up to the middle
// of "Jan"). Words lying over each other can't be selected properly and the
// name would be read as two unrelated texts.

export interface WordInLine {
	/** From the left to the right in the picture. */
	readonly x0: number;
	readonly x1: number;
}

/**
 * The words of one line without lying over the next one. The start of a word is
 * more reliable than its end, so the end of the previous one is moved – unless
 * more than half of it would be lost.
 */
export function apart<T extends WordInLine>(words: readonly T[]): T[] {
	const result: T[] = [];
	for (const word of words) {
		const before = result.at(-1);
		if (
			before === undefined ||
			word.x0 >= before.x1 ||
			word.x0 <= before.x0 ||
			word.x1 <= before.x1
		) {
			result.push(word);
		} else if (word.x0 - before.x0 >= (before.x1 - before.x0) / 2) {
			result[result.length - 1] = { ...before, x1: word.x0 };
			result.push(word);
		} else {
			result.push({ ...word, x0: before.x1 });
		}
	}
	return result;
}
