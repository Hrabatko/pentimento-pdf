// Hledání všech míst údaje v dokumentu (027).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { StandardFonts } from "@cantoo/pdf-lib";
import { DataSearch } from "../../../src/core/hiding/data-search.ts";
import { readForHiding } from "../../../src/core/hiding/hide-data.ts";
import { patternOf } from "../../../src/core/hiding/patterns.ts";
import {
	found,
	item,
	newDocument,
	pageWithRows,
} from "../../support/hiding.ts";
import {
	loadFallback,
	pageWith,
	pageWithFonts,
	value,
} from "../text/helpers.ts";

describe("stejný údaj (027)", () => {
	test("velikost písmen, mezery a pomlčky nerozhodují", async () => {
		const bytes = await pageWithRows(
			"Prodávající: Jan Novák, narozen v Praze",
			"podpis JAN  NOVÁK",
			"smlouva jan-novák",
		);
		assert.deepEqual(await found(bytes, item("person", "Jan Novák")), [
			"Jan Novák",
			"JAN NOVÁK",
			"jan-novák",
		]);
	});

	test("údaj rozdělený na dva a tři řádky", async () => {
		const bytes = await pageWithRows(
			"Kupující bytem Dlouhá",
			"12, Praha 1 převzal od Jan",
			"Novák vše; adresa: Dlouhá",
			"12, Praha",
			"1.",
		);
		assert.deepEqual(
			await found(
				bytes,
				item("address", "Dlouhá 12, Praha 1"),
				item("person", "Jan Novák"),
			),
			["Dlouhá 12, Praha 1", "Jan Novák", "Dlouhá 12, Praha 1"],
		);
	});

	test("celá adresa pod sebou v pěti řádcích", async () => {
		const bytes = await pageWithRows(
			"Pro: Jan Novák",
			"Contoso",
			"Dlouhá 12",
			"110 00 Praha 1",
			"Česko (zpět)",
		);
		assert.deepEqual(
			await found(
				bytes,
				item("address", "Jan Novák, Contoso, Dlouhá 12, 110 00 Praha 1, Česko"),
			),
			["Jan Novák Contoso Dlouhá 12 110 00 Praha 1 Česko"],
		);
	});

	test("jméno rozdělené spojovníkem na konci řádku", async () => {
		const bytes = await pageWithRows("Podepsal Jan No-", "vák v Praze");
		assert.deepEqual(await found(bytes, item("person", "Jan Novák")), [
			"Jan No- vák",
		]);
	});

	test("jméno napsané po písmenech a proloženě", async () => {
		const letters = [..."Jan Novak"]
			.map((char, i) => `1 0 0 1 ${20 + 9 * i} 300 Tm (${char}) Tj`)
			.join(" ");
		const bytes = await pageWith(
			`BT /F1 12 Tf ${letters} ET`,
			"BT /F1 12 Tf 20 200 Td [(J) -200 (a) -200 (n) -900 (N) -200 (o) -200 (v) -200 (a) -200 (k)] TJ ET",
		);
		const places = await found(bytes, item("person", "Jan Novak"));
		assert.equal(places.length, 2);
	});

	test("jméno každým slovem jiným písmem a dvakrát přes sebe (tučné)", async () => {
		const bytes = await pageWithFonts(
			{ F1: StandardFonts.Helvetica, F2: StandardFonts.TimesRoman },
			"BT /F1 12 Tf 20 300 Td (Pan Jan ) Tj /F2 12 Tf (Novak) Tj ET",
			"BT /F1 12 Tf 20 200 Td (Jan Novak) Tj ET BT /F1 12 Tf 20.3 200 Td (Jan Novak) Tj ET",
		);
		assert.deepEqual(await found(bytes, item("person", "Jan Novak")), [
			"Jan Novak",
			"Jan Novak",
		]);
	});

	test("jméno v pootočeném textu a ve sloupcích", async () => {
		const bytes = await pageWith(
			"BT /F1 12 Tf 0 1 -1 0 50 50 Tm (Jan Novak) Tj ET",
			// Two columns: the end of a row in the first one goes on under it.
			"BT /F1 12 Tf 100 300 Td (prodal pan Jan) Tj 150 0 Td (jiny sloupec) Tj ET",
			"BT /F1 12 Tf 100 286 Td (Novak v Brne) Tj 150 0 Td (dalsi text) Tj ET",
		);
		assert.deepEqual(await found(bytes, item("person", "Jan Novak")), [
			"Jan Novak",
			"Jan Novak",
		]);
	});

	test("číslo není nalezeno uvnitř jiného čísla", async () => {
		const bytes = await pageWithRows("Byt 12, dům 123, účet 4512 a 12-3");
		assert.deepEqual(await found(bytes, item("other", "12")), ["12", "12"]);
	});
});

describe("podobné tvary (027)", () => {
	test("jméno v jiném pádu, samotné příjmení, iniciála a obrácené pořadí", async () => {
		const bytes = await pageWithRows(
			"Smlouva s Janem Novákem ze dne 1. 2.",
			"Novák prohlašuje, že J. Novák zaplatí.",
			"Novákovi se vrátí, podpis: Novák Jan",
			"nováci na trhu a Nováčkův dům",
		);
		assert.deepEqual(await found(bytes, item("person", "Jan Novák")), [
			"Janem Novákem ~",
			"Novák ~",
			"J. Novák ~",
			"Novákovi ~",
			"Novák Jan ~",
		]);
	});

	test("označené skloněné jméno najde i základní tvar, e-mail a jméno bez háčků", async () => {
		const bytes = await pageWithRows(
			"zastoupená panem Janem Novákem",
			"Novák prohlašuje, že Jan Novák",
			"jan.novak@example.com a Jan Novak",
			"Nový Janov, Novotný",
		);
		assert.deepEqual(await found(bytes, item("person", "Janem Novákem")), [
			"Janem Novákem",
			"Novák ~",
			"Jan Novák ~",
			"jan.novak@example.com ~",
			"Jan Novak ~",
		]);
	});

	test("tituly k jménu nepatří, dvojité příjmení se hledá i po částech", async () => {
		const bytes = await pageWithRows(
			"Mgr. Jana Nováková-Svobodová, Ph.D.",
			"paní Svobodová a paní Nováková",
			"Ing. Petr Černý a Petr Černý",
		);
		assert.deepEqual(
			await found(
				bytes,
				item("person", "Jana Nováková-Svobodová"),
				item("person", "Ing. Petr Černý"),
			),
			[
				"Jana Nováková-Svobodová",
				"Svobodová ~",
				"Nováková ~",
				"Ing. Petr Černý",
				"Petr Černý",
			],
		);
	});

	test("jméno v e-mailu, v adrese webu a bez háčků", async () => {
		const bytes = await pageWithRows(
			"Kontakt: jan.novak@example.com nebo www.novak.example.com",
			"Novak Jan",
		);
		assert.deepEqual(await found(bytes, item("person", "Jan Novák")), [
			"jan.novak@example.com ~",
			"www.novak.example.com ~",
			"Novak Jan ~",
		]);
	});

	test("tečka zkratky patří k údaji, tečka za větou ne", async () => {
		const bytes = await pageWithRows(
			"Contoso Stavby, s.r.o., a Contoso Stavby.",
			"Fabrikam a. s. nebo Fabrikam Ltd. a Fabrikam",
			"Zástupce Novák J. je Jan Novák.",
		);
		assert.deepEqual(
			await found(
				bytes,
				item("company", "Contoso Stavby"),
				item("company", "Fabrikam"),
				item("person", "Jan Novák"),
			),
			[
				"Contoso Stavby, s.r.o. ~",
				"Contoso Stavby",
				"Fabrikam a. s. ~",
				"Fabrikam Ltd. ~",
				"Fabrikam",
				"Novák J. ~",
				"Jan Novák",
			],
		);
	});

	test("firma bez s.r.o. a v jiném pádu", async () => {
		const bytes = await pageWithRows(
			"Contoso Stavby, s.r.o. (dále Contoso Stavby)",
			"faktura pro CONTOSO STAVBY s. r. o. zní",
			"ve společnosti Contoso Stavbách, naše stavby",
		);
		assert.deepEqual(
			await found(bytes, item("company", "Contoso Stavby, s.r.o.")),
			[
				"Contoso Stavby, s.r.o.",
				"Contoso Stavby ~",
				"CONTOSO STAVBY s. r. o.",
				"Contoso Stavbách ~",
			],
		);
	});

	test("adresa bez města, jiný údaj uvnitř delšího slova", async () => {
		const bytes = await pageWithRows(
			"Dlouhá 12/3, 110 00 Praha 1",
			"byt na Dlouhá 12/3 a Dlouhá 12",
			"parcela Zelenáč, Zelenáčova ulice",
		);
		assert.deepEqual(
			await found(
				bytes,
				item("address", "Dlouhá 12/3, 110 00 Praha 1"),
				item("other", "Zelenáč"),
			),
			[
				"Dlouhá 12/3, 110 00 Praha 1",
				"Dlouhá 12/3 ~",
				"Zelenáč",
				"Zelenáčova ~",
			],
		);
	});

	test("vynechané tvary se nehledají", async () => {
		const bytes = await pageWithRows("Jan Novák, Nováka a Novákovi");
		assert.deepEqual(
			await found(bytes, item("person", "Jan Novák", "[A]", ["nováka"])),
			["Jan Novák", "Novákovi ~"],
		);
	});
});

describe("co ke kterému údaji patří (027)", () => {
	test("delší údaj má přednost a nic mezi údaji nezůstane vidět", async () => {
		const bytes = await pageWithRows("Smlouva: Dlouhá 12, Praha 1 Jan Novák");
		assert.deepEqual(
			await found(
				bytes,
				item("other", "Praha 1 Jan"),
				item("address", "Dlouhá 12, Praha 1"),
				item("person", "Jan Novák"),
			),
			// "Praha 1 Jan" zbyde jen jméno, a to už patří Janu Novákovi.
			["Dlouhá 12, Praha 1", "Jan Novák"],
		);
	});

	test("dva lidé se stejným příjmením", async () => {
		const bytes = await pageWithRows("Jan Novák a Petr Novák, Petrem Novákem");
		const writer = await found(
			bytes,
			item("person", "Jan Novák", "[1]"),
			item("person", "Petr Novák", "[2]"),
		);
		assert.deepEqual(writer, ["Jan Novák", "Petr Novák", "Petrem Novákem ~"]);
	});

	test("příliš krátký údaj nejde hledat", () => {
		assert.equal(patternOf("other", " a. "), null);
		assert.notEqual(patternOf("other", "AB"), null);
	});
});

test("údaj ve více objektech a na více stránkách (027)", async () => {
	const { doc, font, page } = await newDocument();
	page({ x: 40, y: 300, text: "Jan Novák" });
	const inner = await doc.embedPage(
		page({ x: 10, y: 10, text: "Podpis: Jan Novák" }),
	);
	const last = page({ x: 40, y: 300, text: "Bez údajů" });
	last.drawPage(inner, { x: 20, y: 20 });
	last.drawText("Jan ", { x: 40, y: 200, size: 12, font });
	last.drawText("Novák", {
		x: 40 + font.widthOfTextAtSize("Jan ", 12),
		y: 200,
		size: 12,
		font,
	});
	assert.deepEqual(await found(await doc.save(), item("person", "Jan Novák")), [
		"Jan Novák",
		"Jan Novák",
		"Jan Novák",
		"Jan Novák",
	]);
});

test("hustých 100 stran se přečte a prohledá rychle a stránky pustí okno ke slovu (027)", async () => {
	const { doc, font } = await newDocument();
	for (let number = 1; number <= 100; number++) {
		const page = doc.addPage([595, 842]);
		page.drawText(
			Array.from(
				{ length: 45 },
				(_, row) =>
					`Řádek ${row}: smlouvu podepsal pan Jan Novák a společnost Contoso Stavby, s.r.o.`,
			).join("\n"),
			{ x: 40, y: 800, size: 11, lineHeight: 16, font },
		);
	}
	const bytes = await doc.save();
	const visited: number[] = [];
	const start = performance.now();
	const { pages } = value(
		await readForHiding(bytes, {
			loadFont: loadFallback,
			onPage: async (index) => visited.push(index) > 0,
		}),
	);
	let places = 0;
	for (const each of [
		item("person", "Jan Novák"),
		item("company", "Contoso Stavby, s.r.o."),
		item("other", "nic takového"),
	]) {
		const search = new DataSearch([each]);
		for (const { flow } of pages) {
			places +=
				flow === null ? 0 : (search.placesOn(flow).get(each.id)?.length ?? 0);
		}
	}
	const time = performance.now() - start;
	assert.equal(places, 2 * 45 * 100);
	assert.equal(visited.length, 100);
	// Alone about 0.7 s.
	assert.ok(time < 4000, `${Math.round(time)} ms`);
});

test("čtení jde zrušit (027)", async () => {
	const result = await readForHiding(await pageWithRows("Jan Novák"), {
		loadFont: loadFallback,
		onPage: async () => false,
	});
	assert.deepEqual(result, { ok: false, error: { kind: "cancelled" } });
});
