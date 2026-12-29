// Finding paragraphs on a page (018, "Rozpoznání odstavce").
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	paragraphsOf,
	rowsOfText,
	type Style,
	textAt,
	textsOf,
	typeset,
	widthOf,
} from "./typeset.ts";

const FIRST =
	"Poskytovatel se zavazuje poskytovat objednateli sjednane sluzby v plnem rozsahu a objednatel se zavazuje za ne platit cenu podle teto smlouvy a jejich priloh, a to vzdy do konce mesice.";
const SECOND =
	"Druhy odstavec popisuje, kdy se sluzby poskytuji, kde se poskytuji a kdo za ne odpovida, pokud se smluvni strany pisemne nedohodnou jinak a nic jineho nevyplyva z okolnosti.";
const PLACE: Style = { x: 50, y: 350, width: 250 };

const below = (text: string, style: Style, gap = 0): Style => ({
	...style,
	y:
		style.y -
		rowsOfText(text, style).length *
			(style.leading ?? 1.2 * (style.size ?? 10)) -
		gap,
});

for (const [name, align] of [
	["zarovnaný vlevo", "left"],
	["zarovnaný do bloku", "justify"],
	["zarovnaný na střed", "center"],
	["zarovnaný vpravo", "right"],
] as const) {
	test(`odstavec ${name} je jeden celek`, async () => {
		const found = await paragraphsOf(typeset(FIRST, { ...PLACE, align }));
		assert.deepEqual(found.map(textsOf), [rowsOfText(FIRST, PLACE)]);
		assert.equal(found[0]?.alignment, align === "justify" ? "left" : align);
		assert.equal(found[0]?.notEditable, null);
	});
}

test("větší mezera mezi řádky odstavec ukončí", async () => {
	const second = below(FIRST, PLACE, 6);
	const found = await paragraphsOf(
		typeset(FIRST, PLACE),
		typeset(SECOND, second),
	);
	assert.deepEqual(found.map(textsOf), [
		rowsOfText(FIRST, PLACE),
		rowsOfText(SECOND, second),
	]);
});

test("odstavce bez mezery odliší kratší poslední řádek", async () => {
	const second = below(FIRST, PLACE);
	const found = await paragraphsOf(
		typeset(FIRST, PLACE),
		typeset(SECOND, second),
	);
	assert.deepEqual(found.map(textsOf), [
		rowsOfText(FIRST, PLACE),
		rowsOfText(SECOND, second),
	]);
});

test("odsazení prvního řádku začíná nový odstavec", async () => {
	const first: Style = { ...PLACE, indent: 20, align: "justify" };
	const second = below(FIRST, first);
	const found = await paragraphsOf(
		typeset(FIRST, first),
		typeset(SECOND, second),
	);
	assert.deepEqual(found.map(textsOf), [
		rowsOfText(FIRST, first),
		rowsOfText(SECOND, second),
	]);
});

test("nadpis jiné velikosti do odstavce nepatří", async () => {
	const found = await paragraphsOf(
		textAt("Smlouva o poskytovani sluzeb", 50, 365, 14, "F2"),
		typeset(FIRST, PLACE),
	);
	assert.deepEqual(found.map(textsOf), [rowsOfText(FIRST, PLACE)]);
});

test("tučný nadpis stejné velikosti do odstavce nepatří", async () => {
	const found = await paragraphsOf(
		textAt("Predmet smlouvy a jeho rozsah", 50, 362, 10, "F2"),
		typeset(FIRST, PLACE),
	);
	assert.deepEqual(found.map(textsOf), [rowsOfText(FIRST, PLACE)]);
});

test("tučné slovo uprostřed odstavec nerozdělí", async () => {
	const rows = rowsOfText(FIRST, PLACE);
	const [word = ""] = rows[1]?.split(" ") ?? [];
	const rest = rows[1]?.slice(word.length) ?? "";
	const found = await paragraphsOf(
		textAt(rows[0] ?? "", 50, 350),
		textAt(word, 50, 338, 10, "F2"),
		textAt(rest, 50 + widthOf(word, 10, "F2"), 338),
		...rows.slice(2).map((row, i) => textAt(row, 50, 326 - 12 * i)),
	);
	assert.deepEqual(found.map(textsOf), [rows]);
	assert.equal(found[0]?.rows[1].parts.length, 2);
});

test("vedlejší sloupec na stejné výšce do odstavce nepatří", async () => {
	const left: Style = { ...PLACE, width: 140, size: 9 };
	const right: Style = { ...left, x: 202 };
	const found = await paragraphsOf(
		typeset(FIRST, left),
		typeset(SECOND, right),
	);
	assert.deepEqual(
		new Set(found.map((paragraph) => textsOf(paragraph).join("\n"))),
		new Set([
			rowsOfText(FIRST, left).join("\n"),
			rowsOfText(SECOND, right).join("\n"),
		]),
	);
});

test("krátké řádky pod sebou (adresa) zůstanou samostatné", async () => {
	const found = await paragraphsOf(
		textAt("Contoso s.r.o.", 50, 350),
		textAt("Dlouha 12", 50, 338),
		textAt("110 00 Praha 1", 50, 326),
		textAt("jan.vzor@example.com", 50, 314),
	);
	assert.deepEqual(found.map(textsOf), []);
});

test("buňky tabulky pod sebou se nespojí", async () => {
	const rows = [
		["Graficky navrh webu", "1 ks", "15 000 Kc"],
		["Tisk letaku A5 na kridu", "200 ks", "1 500 Kc"],
		["doprava a baleni zasilky", "1 ks", "300 Kc"],
		["konzultace po telefonu", "3 h", "2 400 Kc"],
	] as const;
	const found = await paragraphsOf(
		...rows.flatMap(([name, amount, price], i) => [
			textAt(name, 50, 350 - 14 * i),
			textAt(amount, 200, 350 - 14 * i),
			textAt(price, 280, 350 - 14 * i),
		]),
	);
	assert.deepEqual(found.map(textsOf), []);
});

test("víceřádková buňka tabulky je odstavec, další řádek tabulky ne", async () => {
	const cell: Style = { ...PLACE, width: 130 };
	const text = "Doprava a baleni zasilky na adresu, kterou urci objednatel";
	const next = below(text, cell);
	const found = await paragraphsOf(
		typeset(text, cell),
		textAt("1 ks", 220, 350),
		typeset("Tisk letaku A5", next),
		textAt("200 ks", 220, next.y),
	);
	assert.deepEqual(found.map(textsOf), [rowsOfText(text, cell)]);
});

test("vodorovná čára přes celou šířku odstavec ukončí", async () => {
	const rows = rowsOfText(FIRST, PLACE);
	const line = "0.5 w 45 346.5 m 305 346.5 l S";
	const found = await paragraphsOf(typeset(FIRST, PLACE), line);
	assert.deepEqual(found.map(textsOf), [rows.slice(1)]);
});

test("podtržené slovo odstavec neukončí", async () => {
	const line = "0.5 w 60 348.5 m 100 348.5 l S";
	const found = await paragraphsOf(typeset(FIRST, PLACE), line);
	assert.deepEqual(found.map(textsOf), [rowsOfText(FIRST, PLACE)]);
});

for (const [name, marks] of [
	["s odrážkou", ["\x95", "\x95", "\x95"]],
	["s číslem", ["1.", "2.", "3."]],
	["s písmenem", ["a)", "b)", "c)"]],
	["s pomlčkou", ["-", "-", "-"]],
] as const) {
	test(`položka seznamu ${name} je samostatný odstavec`, async () => {
		const text = "polozka seznamu, ktera je delsi a zalomi se na druhy radek";
		const style: Style = { ...PLACE, x: 68, width: 200 };
		const rows = rowsOfText(text, style);
		assert.equal(rows.length, 2);
		const found = await paragraphsOf(
			...marks.flatMap((mark, i) => [
				textAt(mark, 50, 350 - 24 * i),
				typeset(text, { ...style, y: 350 - 24 * i }),
			]),
		);
		assert.equal(found.length, 3);
		for (const paragraph of found) {
			const [first, second] = paragraph.rows;
			const letters = first.letters.slice(paragraph.from);
			assert.equal(letters.map((l) => l.text).join(""), rows[0]);
			assert.equal(second.text, rows[1]);
			assert.ok(Math.abs(paragraph.box[0] - 68) < 0.5, "rámeček bez odrážky");
		}
	});
}

test("odrážka nakreslená jako tvar začíná novou položku", async () => {
	const text = "polozka seznamu, ktera je delsi a zalomi se na druhy radek";
	const style: Style = { ...PLACE, x: 68, width: 200 };
	const found = await paragraphsOf(
		...[0, 1].flatMap((i) => [
			`56 ${352 - 24 * i} 3 3 re f`,
			typeset(text, { ...style, y: 350 - 24 * i }),
		]),
	);
	assert.deepEqual(found.map(textsOf), [
		rowsOfText(text, style),
		rowsOfText(text, style),
	]);
});

test("index nad řádkem patří k řádku", async () => {
	const rows = rowsOfText(FIRST, PLACE);
	const found = await paragraphsOf(
		typeset(FIRST, PLACE),
		textAt("2", 50 + widthOf(rows[1] ?? "", 10), 341.5, 6),
	);
	assert.equal(found.length, 1);
	assert.equal(found[0]?.rows[1].text, `${rows[1]}2`);
});

test("odstavec s dvojitým řádkováním je jeden celek", async () => {
	const style: Style = { ...PLACE, leading: 24 };
	const found = await paragraphsOf(typeset(FIRST, style));
	assert.deepEqual(found.map(textsOf), [rowsOfText(FIRST, style)]);
});

test("text přidaný v programu se do odstavce nepočítá", async () => {
	const rows = rowsOfText(FIRST, PLACE);
	const found = await paragraphsOf(
		typeset(FIRST, PLACE),
		"/PentimentoText <</Id (a1)>> BDC",
		textAt("pridany text na dalsi radek", 50, 350 - 12 * rows.length),
		"EMC",
	);
	assert.deepEqual(found.map(textsOf), [rows]);
});

test("šikmý text odstavec netvoří", async () => {
	const found = await paragraphsOf(
		"q 0.9 0.4 -0.4 0.9 60 -60 cm",
		typeset(FIRST, PLACE),
		"Q",
	);
	assert.deepEqual(
		found.filter(({ notEditable }) => notEditable === null),
		[],
	);
});

test("stránka s tisíci kousky textu se projde rychle", async () => {
	const cells = Array.from({ length: 6000 }, (_, i) =>
		textAt(`${i % 97}`, 20 + 6 * (i % 60), 390 - 3.6 * Math.floor(i / 60), 3),
	);
	const started = performance.now();
	await paragraphsOf(...cells);
	assert.ok(performance.now() - started < 3000);
});

test("krátké řádky pod sebou se nespojí jen proto, že jiný řádek končí stejně daleko", async () => {
	const found = await paragraphsOf(
		textAt("Stav: zaplaceno do konce roku", 50, 350, 14),
		textAt("Vystavil Jan Novak z Prahy", 50, 320, 14),
		textAt("DORUCENO", 50, 290, 14),
	);
	assert.deepEqual(found.map(textsOf), []);
});
