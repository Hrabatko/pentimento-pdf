// Marks in the content of a page (ISO 32000-1, 14.6) that say what was written
// over a finished page: text added in this program (020) and fields turned into
// ordinary text. Such a text is drawn last, but it is read where it stands. A
// label is marked too: it takes the whole place of the hidden data, even when it
// is shorter.
import { ADDED_TEXT_TAG } from "../text/add-text.ts";

/** Marks used in the copy: they say nothing about the program or the text. */
export const ADDED_IN_COPY = "Added";
export const LABEL_TAG = "Label";

export const ADDED_TAG: ReadonlySet<string> = new Set([
	ADDED_IN_COPY,
	ADDED_TEXT_TAG,
]);
