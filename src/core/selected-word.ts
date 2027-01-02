// Which characters a double click selects (specs 002, 006).

const WORDS = new Intl.Segmenter("cs", { granularity: "word" });
const HAS_LETTER = /[\p{L}\p{N}]/u;

/**
 * Corrects what the built-in browser selected (`start`–`end` of `text`):
 * - On Windows it adds the space after the word, so a word typed over it would
 *   join the next one and a copied one has an extra space.
 * - The right half of the last letter counts as the place after the word, so
 *   the space or the full stop there is selected instead. `isOnWordBefore` =
 *   the mouse may be on that letter.
 */
export function selectedWord(
	text: string,
	[start, end]: readonly [number, number],
	isOnWordBefore: boolean,
): readonly [number, number] {
	const selected = text.slice(start, end);
	if (isOnWordBefore && !HAS_LETTER.test(selected)) {
		const before = WORDS.segment(text).containing(start - 1);
		if (before?.isWordLike === true) {
			return [before.index, before.index + before.segment.length];
		}
	}
	const word = selected.trimEnd();
	return word === "" ? [start, end] : [start, start + word.length];
}
