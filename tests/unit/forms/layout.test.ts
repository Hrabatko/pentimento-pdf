// Rozvržení hodnoty v poli formuláře (026): velikost písma, zalomení, zarovnání.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	type FieldFont,
	type FieldLook,
	pictureOf,
	styleByName,
} from "../../../src/core/forms/field-picture.ts";

/** Every character is half as wide as the font is large. */
const font: FieldFont = {
	has: () => true,
	width: (text) => [...text].length / 2,
};

const look = (changes: Partial<FieldLook> = {}): FieldLook => ({
	width: 104,
	height: 20,
	layout: { kind: "line" },
	background: null,
	border: null,
	style: { serif: false, bold: false, italic: false },
	size: 10,
	color: [0, 0, 0],
	align: "left",
	...changes,
});

const rows = (changes: Partial<FieldLook>, text: string) =>
	pictureOf(look(changes), { kind: "text", text }, font).rows;

const texts = (changes: Partial<FieldLook>, text: string) =>
	rows(changes, text).map((row) => row.text);

describe("rozvržení hodnoty v poli (026)", () => {
	test("řádek je u levého okraje, uprostřed nebo vpravo", () => {
		const start = (align: FieldLook["align"]) =>
			rows({ align }, "abcd").map(({ x }) => x);
		assert.deepEqual(start("left"), [2]);
		assert.deepEqual(start("center"), [42]);
		assert.deepEqual(start("right"), [82]);
	});

	test("text delší než pole začíná vlevo i při zarovnání vpravo", () => {
		const [row] = rows({ align: "right" }, "x".repeat(40));
		assert.equal(row?.x, 2);
	});

	test("víceřádkové pole zalomí text mezi slovy a dlouhé slovo kdekoli", () => {
		// 100 points = 20 characters.
		assert.deepEqual(
			texts(
				{ layout: { kind: "multiline" }, height: 100 },
				"Smlouva o dodávce zboží a služeb",
			).map((row) => row.trimEnd()),
			["Smlouva o dodávce", "zboží a služeb"],
		);
		assert.deepEqual(
			texts(
				{ layout: { kind: "multiline" }, height: 100 },
				`a ${"b".repeat(25)}`,
			),
			["a ", "b".repeat(20), "b".repeat(5)],
		);
	});

	test("konec řádku v textu začne nový řádek, prázdný řádek zůstane volný", () => {
		const drawn = rows(
			{ layout: { kind: "multiline" }, height: 100 },
			"první\r\rtřetí",
		);
		assert.deepEqual(
			drawn.map(({ text }) => text),
			["první", "třetí"],
		);
		const [first, third] = drawn;
		assert.equal(Math.round((first?.y ?? 0) - (third?.y ?? 0)), 24);
	});

	test("políčka po jednom znaku: znak je uprostřed svého políčka", () => {
		const drawn = rows(
			{ width: 100, layout: { kind: "comb", cells: 10 } },
			"85 5",
		);
		assert.deepEqual(
			drawn.map(({ text, x }) => [text, x]),
			[
				["8", 2.5],
				["5", 12.5],
				["5", 32.5],
			],
		);
	});

	test("bez dané velikosti písmo vyplní výšku a dlouhý text se zmenší", () => {
		const size = (text: string, changes: Partial<FieldLook> = {}) =>
			pictureOf(look({ size: 0, ...changes }), { kind: "text", text }, font)
				.size;
		const short = size("abc");
		assert.ok(short > 12 && short < 16, `krátký text ${short}`);
		assert.equal(size("x".repeat(20)), 10);
		// Víc řádků, než se vejde: menší písmo, ale čitelné.
		const many = { layout: { kind: "multiline" }, height: 40 } as const;
		assert.equal(size("a", many), 12);
		const long = size("slovo ".repeat(30), many);
		assert.ok(long < 12 && long >= 4, `dlouhý text ${long}`);
	});

	test("seznam ukáže vybranou položku, i když je až dole", () => {
		const picture = pictureOf(
			look({ layout: { kind: "list" }, height: 30 }),
			{
				kind: "items",
				items: ["a", "b", "c", "d"].map((text) => ({
					text,
					chosen: text === "d",
				})),
			},
			font,
		);
		assert.ok(picture.rows.some(({ text }) => text === "d"));
		assert.equal(picture.bands.length, 1);
		assert.ok((picture.bands[0]?.[1] ?? -1) >= 0, "pruh je v poli celý");
	});

	test("druh písma podle jména ve formuláři", () => {
		const plain = { serif: false, bold: false, italic: false };
		assert.deepEqual(styleByName("Helv"), plain);
		assert.deepEqual(styleByName("ArialMT"), plain);
		assert.deepEqual(styleByName("HeBo"), { ...plain, bold: true });
		assert.deepEqual(styleByName("Arial-BoldItalicMT"), {
			...plain,
			bold: true,
			italic: true,
		});
		assert.deepEqual(styleByName("TiRo"), { ...plain, serif: true });
		assert.deepEqual(styleByName("TimesNewRomanPS-BoldMT"), {
			...plain,
			serif: true,
			bold: true,
		});
		assert.deepEqual(styleByName("HeBI"), {
			...plain,
			bold: true,
			italic: true,
		});
	});
});
