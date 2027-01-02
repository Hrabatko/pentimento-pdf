import assert from "node:assert/strict";
import { test } from "node:test";
import { selectedWord } from "../../../src/core/selected-word.ts";

/** What is selected after the correction; [ ] = what the browser selected. */
function corrected(marked: string, isOnWordBefore = true): string {
	const start = marked.indexOf("[");
	const end = marked.indexOf("]") - 1;
	const text = marked.replace(/[[\]]/g, "");
	return text.slice(...selectedWord(text, [start, end], isOnWordBefore));
}

test("dvojklik: mezera za slovem do výběru nepatří", () => {
	assert.equal(corrected("Druhý [kůň ]stál"), "kůň");
	assert.equal(corrected("[1250\u00a0]CZK"), "1250");
	assert.equal(corrected("[kůň  \n]stál"), "kůň");
	assert.equal(corrected("Druhý [kůň]"), "kůň");
});

test("dvojklik na konec posledního písmene vybere slovo, ne mezeru nebo tečku za ním", () => {
	assert.equal(corrected("Druhý kůň[ ]stál"), "kůň");
	assert.equal(corrected("stál opodál[.]"), "opodál");
	assert.equal(corrected("stál opodál[]"), "opodál");
	assert.equal(corrected("cena 1250,50[ ]Kč"), "1250,50");
});

test("dvojklik mimo písmeno nechá výběr, jak je", () => {
	assert.equal(corrected("Druhý kůň[ ]stál", false), " ");
	assert.equal(corrected("stál opodál[.]", false), ".");
	assert.equal(corrected("a [– ]b"), "–");
	assert.equal(corrected("[ ]kůň"), " ");
	assert.equal(corrected("[]"), "");
});
