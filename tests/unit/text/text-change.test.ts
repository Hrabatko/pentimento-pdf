// What stayed of a text after a change (018, findings Z-050 and Z-051).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { keptCharacters } from "../../../src/core/text/text-change.ts";

/** The new text with the newly written characters in brackets. */
function marked(oldText: string, newText: string): string {
	const kept = keptCharacters(oldText, newText);
	assert.equal(kept.length, newText.length);
	let last = -1;
	for (const [i, from] of kept.entries()) {
		if (from !== -1) {
			assert.equal(oldText[from], newText[i]);
			assert.ok(from > last, "zachované znaky jdou po sobě");
			last = from;
		}
	}
	return [...newText]
		.map((char, i) => (kept[i] === -1 ? `[${char}]` : char))
		.join("")
		.replaceAll("][", "");
}

describe("co z textu zůstalo", () => {
	for (const [oldText, newText, expected] of [
		["jeden dva tři", "jeden dva tři", "jeden dva tři"],
		["jeden dva tři", "jeden pět tři", "jeden [pět] tři"],
		["jeden dva tři", "jeden tři", "jeden tři"],
		// The word typed before "dva" doesn't take the letter "d" from it.
		["jeden dva", "jeden dobrý dva", "jeden [dobrý ]dva"],
		["jeden dva", "jeden dva a dost", "jeden dva[ a dost]"],
		["tučné slovo", "tučnější slovo", "tučn[ější] slovo"],
		["Cena 1500 Kč bez DPH", "Cena 1600 Kč s DPH", "Cena 1[6]00 Kč [s] DPH"],
		["a b c d e", "x b c y e", "[x] b c [y] e"],
		["", "nový", "[nový]"],
		["starý", "", ""],
		["ano ano ano", "ano ano", "ano ano"],
		["  odsazeno", "  Odsazeno", "  [O]dsazeno"],
	] as const) {
		it(`„${oldText}“ → „${newText}“`, () => {
			assert.equal(marked(oldText, newText), expected);
		});
	}

	it("celý nový odstavec o tisících slov se porovná rychle", () => {
		const words = (seed: number): string =>
			Array.from({ length: 6000 }, (_, i) => `s${(i * seed) % 9973}`).join(" ");
		const start = performance.now();
		marked(words(7), words(11));
		assert.ok(performance.now() - start < 1000);
	});
});
