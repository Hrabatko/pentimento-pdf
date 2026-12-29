// What the interface gets about paragraphs (018): which one is under the mouse
// and where in its text the user clicked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { caretAt } from "../../../src/core/text/paragraph-info.ts";
import {
	listTextLines,
	paragraphAt,
} from "../../../src/core/text/text-edit.ts";
import { fontFamilyOf } from "../../../src/ui/paragraph-field.ts";
import { value } from "./helpers.ts";
import { pageOf, textAt, typeset } from "./typeset.ts";

const TEXT =
	"Poskytovatel se zavazuje poskytovat objednateli sjednane sluzby v plnem rozsahu a objednatel se zavazuje za ne platit cenu podle teto smlouvy.";

test("odstavec pod myší: rozhoduje řádek pod ní, mezi řádky plocha odstavce", async () => {
	const bytes = await pageOf(
		typeset(TEXT, { x: 50, y: 350, width: 250 }),
		textAt("Nadpis stranky", 50, 380),
	);
	const page = value(await listTextLines(bytes, 0));
	assert.equal(page.paragraphs.length, 1);
	const [paragraph] = page.paragraphs;
	assert.ok(paragraph);
	assert.equal(paragraph.text, TEXT);
	assert.equal(paragraph.notEditable, null);
	const [, second] = paragraph.rows;
	assert.ok(second);
	assert.equal(paragraphAt(page, 60, 352), paragraph);
	assert.equal(paragraphAt(page, 60, second.y + 9.5), paragraph);
	assert.equal(paragraphAt(page, 60, 383), null);
	assert.equal(paragraphAt(page, 60, 100), null);
	// Another line lying in the paragraph isn't a part of it.
	const [line] = page.lines;
	assert.ok(line);
	const other = { ...line, index: 99 };
	assert.equal(
		paragraphAt(
			{ ...page, lines: [other] },
			line.bbox[0] + 1,
			line.bbox[1] + 1,
		),
		null,
	);
});

test("místo kliknutí v textu: nejbližší mezera mezi písmeny nejbližšího řádku", () => {
	const row = (from: number, y: number, letters: number) => ({
		from,
		y,
		edges: Array.from({ length: letters + 1 }, (_, i) => 100 + i * 10),
		width: letters * 10,
	});
	// "abcd" and "efg", divided by a space the row doesn't show.
	const paragraph = {
		text: "abcd efg",
		rows: [row(0, 200, 4), row(5, 180, 3)],
	};
	const at = (x: number, y: number) => caretAt(paragraph, x, y, 10);
	assert.equal(at(100, 203), 0);
	assert.equal(at(114, 203), 1);
	assert.equal(at(116, 203), 2);
	assert.equal(at(500, 203), 4);
	assert.equal(at(0, 183), 5);
	assert.equal(at(500, 183), 8);
	// Above and below the paragraph the nearest row counts.
	assert.equal(at(100, 500), 0);
	assert.equal(at(500, 0), 8);
	assert.equal(caretAt({ text: "abc", rows: [] }, 0, 0, 10), 3);
});

test("písmo v poli: název písma dokumentu se převede na název ve Windows", () => {
	for (const [name, family] of [
		["TimesNewRomanPSMT", '"Times New Roman"'],
		["ArialMT", '"Arial"'],
		["Arial-BoldMT", '"Arial"'],
		["Calibri,Bold", '"Calibri"'],
		["NotoSans-Regular", '"Noto Sans"'],
		['Nebezpecne";color:red', '"Nebezpecnecolorred"'],
	] as const) {
		assert.equal(fontFamilyOf(name, false).split(", ")[0], family, name);
	}
	assert.match(fontFamilyOf("", true), /^"Times New Roman"/);
	assert.match(fontFamilyOf("Neznamy", true), /serif$/);
	assert.match(fontFamilyOf("Neznamy", false), /sans-serif$/);
});
