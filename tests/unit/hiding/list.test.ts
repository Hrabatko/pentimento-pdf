// Seznam údajů ke skrytí: štítky, výjimky a místa (027).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { PDFName, type PDFPage } from "@cantoo/pdf-lib";
import { guessKind } from "../../../src/core/hiding/guess-kind.ts";
import { HidingList } from "../../../src/core/hiding/hiding-list.ts";
import {
	copiedText,
	copyFileName,
	hidingErrorMessage,
	LABEL_WORDS,
	pagesWithoutText,
	placesText,
	scannedPages,
	summaryOf,
	totalOf,
} from "../../../src/core/hiding/hiding-texts.ts";
import type { MarkedKind } from "../../../src/core/hiding/patterns.ts";
import { addedTextAt } from "../../../src/core/hiding/places.ts";
import { comparable } from "../../../src/core/hiding/search-text.ts";
import { toneOf } from "../../../src/core/hiding/tones.ts";
import {
	type Message,
	message,
	translate,
} from "../../../src/core/i18n/index.ts";
import { addTextLayer } from "../../../src/core/ocr/text-layer.ts";
import {
	deletePages,
	movePages,
	rotatePages,
} from "../../../src/core/pdf-editing.ts";
import {
	copyFrom,
	listOf,
	newDocument,
	pageWithRows,
	readByPdfJs,
	searched,
} from "../../support/hiding.ts";
import { loadFallback, value } from "../text/helpers.ts";

const cs = (text: Message): string => translate("cs", text);

/** Adds the data and returns the id of its item. */
function add(list: HidingList, kind: MarkedKind, text: string): string {
	const added = list.add(kind, text);
	assert.ok(added.ok, `${text}: ${added.ok ? "" : added.error}`);
	return added.id;
}

/** What the list shows of the item: "text" hidden, "(text)" left visible. */
const placesOf = (list: HidingList, id: string): string[] =>
	(list.items.find((item) => item.id === id)?.places ?? []).map(
		({ text, hidden }) => (hidden ? text : `(${text})`),
	);

const CONTRACT = [
	"Jan Novák prodává Petru Svobodovi",
	"Novák bere na vědomí, že Jan Novák",
	"předá věc paní Novákové.",
];

describe("součet a řádek údaje (028)", () => {
	const totals = (list: HidingList): string[] =>
		(["cs", "en"] as const).map((language) =>
			translate(language, totalOf(list.items, list.areas)),
		);
	const rowOf = (list: HidingList, id: string): string => {
		const item = list.items.find((each) => each.id === id);
		assert.ok(item);
		return cs(placesText(item));
	};

	test("součet: údaje, místa a obdélníky, které se opravdu skryjí", async () => {
		const list = await listOf(
			await pageWithRows(...CONTRACT, "tel. 777 123 456"),
		);
		assert.deepEqual(totals(list), [
			"Skryje se 1 údaj · 1 místo",
			"1 item will be hidden · 1 place",
		]);
		const id = add(list, "person", "Jan Novák");
		assert.equal(totals(list)[0], "Skryjí se 2 údaje · 5 míst");
		list.addArea(0, [10, 10, 60, 60]);
		assert.deepEqual(totals(list), [
			"Skryjí se 2 údaje · 5 míst · 1 obdélník",
			"2 items will be hidden · 5 places · 1 rectangle",
		]);
		list.setItemHidden(id, false);
		list.setItemHidden(
			list.items.find((item) => item.isSuggested)?.id ?? "",
			false,
		);
		list.addArea(0, [100, 10, 160, 60]);
		assert.deepEqual(totals(list), [
			"Začerní se 2 obdélníky",
			"2 rectangles will be blacked out",
		]);
		for (const { id: each } of list.areas) {
			list.setAreaHidden(each, false);
		}
		assert.deepEqual(totals(list), [
			"Zatím se nic neskryje",
			"Nothing will be hidden yet",
		]);
	});

	test("řádek řekne, kolik míst se skryje, když některá zůstanou vidět", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		const id = add(list, "person", "Jan Novák");
		assert.equal(rowOf(list, id), "4 místa");
		const [first, ...others] = list.items[0]?.places ?? [];
		list.setPlaceHidden(id, first?.key ?? "", false);
		assert.equal(rowOf(list, id), "3 ze 4 míst");
		// A whole item left visible is crossed out in the list.
		list.setItemHidden(id, false);
		assert.equal(rowOf(list, id), "4 místa");
		list.setItemHidden(id, true);
		assert.equal(rowOf(list, id), "3 ze 4 míst");

		for (const { key } of others) {
			list.setPlaceHidden(id, key, false);
		}
		assert.equal(list.items[0]?.hidden, false);
		assert.equal(rowOf(list, id), "4 místa");
		// Nothing else can be meant by hiding it than to hide all of it.
		list.setItemHidden(id, true);
		assert.equal(list.items[0]?.hidden, true);
		assert.deepEqual(placesOf(list, id), [
			"Jan Novák",
			"Novák",
			"Jan Novák",
			"Novákové",
		]);
	});

	test("barva podle druhu: jména, firmy a všechno ostatní", () => {
		assert.deepEqual(
			(["person", "company", "address", "other", "phone"] as const).map(toneOf),
			["person", "company", "data", "data", "data"],
		);
	});
});

describe("údaje a štítky (027)", () => {
	test("stejný údaj má jeden štítek, různé mají různé", async () => {
		const list = await listOf(
			await pageWithRows(...CONTRACT, "Contoso s.r.o."),
		);
		add(list, "person", "Jan Novák");
		add(list, "person", "Petr Svoboda");
		add(list, "company", "Contoso s.r.o.");
		assert.deepEqual(
			list.items.map(({ label, text }) => [label, text]),
			[
				["[JMÉNO 1]", "Jan Novák"],
				["[JMÉNO 2]", "Petr Svoboda"],
				["[FIRMA 1]", "Contoso s.r.o."],
			],
		);
		const again = list.add("person", " jan  NOVÁK ");
		assert.deepEqual(again, { ok: true, id: "u1", isNew: false });
		assert.equal(list.items.length, 3);
	});

	test("jiný druh stejného textu údaj nahradí", async () => {
		const list = await listOf(await pageWithRows("Novák a Nováka"));
		add(list, "address", "Novák");
		assert.deepEqual(placesOf(list, "u1"), ["Novák"]);
		const id = add(list, "person", "Novák");
		assert.equal(list.items.length, 1);
		assert.deepEqual(placesOf(list, id), ["Novák", "Nováka"]);
	});

	test("krátký a neexistující text seznam nepřijme", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		for (const [text, error] of [
			["", "too-short"],
			["a", "too-short"],
			["Dvořák", "not-found"],
			["Nov", "not-found"],
		]) {
			assert.deepEqual(list.add("other", text ?? ""), {
				ok: false,
				error,
			});
		}
		assert.equal(list.items.length, 0);
	});

	test("napsaný základní tvar, který v dokumentu je jen skloněný", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		const id = add(list, "person", "Petr Svoboda");
		assert.deepEqual(placesOf(list, id), ["Petru Svobodovi"]);
	});

	test("přejmenování: stejný štítek dvou údajů se pozná, prázdný nejde", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		const novak = add(list, "person", "Jan Novák");
		const svoboda = add(list, "person", "Petr Svoboda");
		assert.equal(list.rename(novak, "  [PRODÁVAJÍCÍ]\n"), "[PRODÁVAJÍCÍ]");
		assert.equal(list.rename(svoboda, "[prodávající]"), "[prodávající]");
		assert.deepEqual(
			list.items.map(({ hasRepeatedLabel }) => hasRepeatedLabel),
			[true, true],
		);
		assert.equal(list.rename(svoboda, " \t"), "[prodávající]");
		list.rename(svoboda, "[KUPUJÍCÍ]");
		assert.deepEqual(
			list.items.map(({ hasRepeatedLabel }) => hasRepeatedLabel),
			[false, false],
		);
	});

	test("štítek se skrývaným údajem", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		const id = add(list, "person", "Jan Novák");
		assert.equal(list.labelWithData, null);
		list.rename(id, "[pan Novák]");
		assert.equal(list.labelWithData, "[pan Novák]");
	});

	test("po změně jazyka jsou štítky v něm, čísla a přepsané štítky zůstanou", async () => {
		let language: "cs" | "en" = "cs";
		const list = new HidingList(
			await searched(await pageWithRows(...CONTRACT, "tel. 777 123 456")),
			(kind) => translate(language, message(LABEL_WORDS[kind])),
		);
		const labels = (): string[] => list.items.map(({ label }) => label);
		const change = (to: "cs" | "en"): string[] => {
			language = to;
			list.translateLabels();
			return labels();
		};
		assert.deepEqual(change("en"), ["[PHONE 1]"]);
		// Only the program has worked on it so far.
		assert.equal(list.hasUserWork, false);
		change("cs");
		const novak = add(list, "person", "Jan Novák");
		const svoboda = add(list, "person", "Petr Svoboda");
		const row = add(list, "other", "věc");
		list.remove(novak);
		list.rename(row, "[VĚC $&]");
		assert.deepEqual(labels(), ["[TELEFON 1]", "[JMÉNO 2]", "[VĚC &]"]);
		assert.deepEqual(change("en"), ["[PHONE 1]", "[NAME 2]", "[VĚC &]"]);
		assert.deepEqual(change("en"), ["[PHONE 1]", "[NAME 2]", "[VĚC &]"]);
		assert.deepEqual(
			list.hiddenItems.map(({ label }) => label),
			labels(),
		);

		// The user has written what would be the label of something else.
		list.rename(row, "[jméno 2]");
		assert.deepEqual(change("cs"), ["[TELEFON 1]", "[JMÉNO 1]", "[jméno 2]"]);
		// A label the user has made the same on purpose stays the same.
		list.rename(row, "[JMÉNO 1]");
		assert.deepEqual(change("cs"), ["[TELEFON 1]", "[JMÉNO 1]", "[JMÉNO 1]"]);
		assert.equal(list.items.find(({ id }) => id === svoboda)?.hidden, true);
	});

	test("číslo smazaného štítku se použije znovu, ostatní se nezmění", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		const novak = add(list, "person", "Jan Novák");
		add(list, "person", "Petr Svoboda");
		list.remove(novak);
		add(list, "person", "Novákové");
		assert.deepEqual(
			list.items.map(({ label }) => label),
			["[JMÉNO 2]", "[JMÉNO 1]"],
		);
	});
});

describe("návrhy programu v seznamu (027)", () => {
	const labels = (list: HidingList): string[][] =>
		list.items.map(({ label, text }) => [label, text]);

	test("každý údaj jednou, v pořadí na stránkách a zaškrtnutý", async () => {
		const { doc, page } = await newDocument();
		page(
			{ x: 40, y: 300, text: "účet 19-2000145399, tel. +420 777 123 456" },
			{ x: 40, y: 280, text: "platba na 000019-2000145399/0800" },
		);
		page(
			{ x: 40, y: 300, text: "777123456 nebo jan@example.com" },
			{ x: 40, y: 280, text: "CZ65 0800 0000 1920 0014 5399" },
		);
		const list = await listOf(await doc.save());
		assert.deepEqual(labels(list), [
			["[ÚČET 1]", "000019-2000145399/0800"],
			["[TELEFON 1]", "+420 777 123 456"],
			["[E-MAIL 1]", "jan@example.com"],
		]);
		assert.ok(
			list.items.every(({ hidden, isSuggested }) => hidden && isSuggested),
		);
		assert.deepEqual(placesOf(list, list.items[0]?.id ?? ""), [
			"19-2000145399",
			"000019-2000145399/0800",
			"CZ65 0800 0000 1920 0014 5399",
		]);
		assert.deepEqual(placesOf(list, list.items[1]?.id ?? ""), [
			"+420 777 123 456",
			"777123456",
		]);
		assert.equal(list.hasUserWork, false);
	});

	test("návrh není práce uživatele, jeho změna ano", async () => {
		const bytes = await pageWithRows("tel. 777 123 456, tel. 605 111 222");
		for (const change of [
			(list: HidingList, id: string) => list.setItemHidden(id, false),
			(list: HidingList, id: string) => list.rename(id, "[MOBIL]"),
			(list: HidingList, id: string) => list.remove(id),
			(list: HidingList, id: string) => {
				const [place] = list.items[0]?.places ?? [];
				list.setPlaceHidden(id, place?.key ?? "", false);
			},
			(list: HidingList) => {
				add(list, "other", "tel");
			},
		]) {
			const list = await listOf(bytes);
			assert.equal(list.hasUserWork, false);
			change(list, list.items[0]?.id ?? "");
			assert.equal(list.hasUserWork, true);
		}
	});

	test("odebraný návrh se po úpravě dokumentu nevrátí, nový přibude", async () => {
		const list = await listOf(await pageWithRows("tel. 777 123 456"));
		list.remove(list.items[0]?.id ?? "");
		assert.deepEqual(labels(list), []);
		list.setDocument(
			await searched(
				await pageWithRows("tel. +420777123456", "tel. 605 111 222"),
			),
		);
		assert.deepEqual(labels(list), [["[TELEFON 1]", "605 111 222"]]);
		// The user may still add it.
		add(list, "other", "777 123 456");
		assert.deepEqual(labels(list), [
			["[TELEFON 1]", "605 111 222"],
			["[TELEFON 2]", "777 123 456"],
		]);
	});

	test("návrh ze smazané stránky se neukáže a po Zpět je zase tu", async () => {
		const bytes = await pageWithRows("tel. 777 123 456", "jan@example.com");
		const list = await listOf(bytes);
		list.setItemHidden(list.items[0]?.id ?? "", false);
		list.setDocument(await searched(await pageWithRows("jan@example.com")));
		assert.deepEqual(labels(list), [["[E-MAIL 1]", "jan@example.com"]]);
		assert.deepEqual(
			list.hiddenItems.map(({ text }) => text),
			["jan@example.com"],
		);
		list.setDocument(await searched(bytes));
		assert.deepEqual(
			list.items.map(({ label, hidden }) => [label, hidden]),
			[
				["[TELEFON 1]", false],
				["[E-MAIL 1]", true],
			],
		);
	});

	test("ručně označený údaj, který program zná, je tentýž", async () => {
		const list = await listOf(
			await pageWithRows("tel. 777 123 456", "číslo 224.123.456"),
		);
		const [phone] = list.items;
		list.setItemHidden(phone?.id ?? "", false);
		assert.deepEqual(list.add("other", "+420777123456"), {
			ok: true,
			id: phone?.id,
			isNew: false,
		});
		assert.deepEqual(
			list.items.map(({ label, hidden }) => [label, hidden]),
			[["[TELEFON 1]", true]],
		);
	});

	test("údaj označený jako jméno nahradí návrh", async () => {
		const list = await listOf(await pageWithRows("Pište jan@example.com"));
		add(list, "person", "jan@example.com");
		assert.deepEqual(labels(list), [["[JMÉNO 1]", "jan@example.com"]]);
		// The program doesn't propose it again.
		list.setDocument(await searched(await pageWithRows("jan@example.com")));
		assert.deepEqual(labels(list), [["[JMÉNO 1]", "jan@example.com"]]);
	});

	test("firma se jménem v e-mailu: e-mail má svůj štítek", async () => {
		const bytes = await pageWithRows(
			"Contoso s.r.o., info@contoso.example.com",
		);
		const list = await listOf(bytes);
		add(list, "company", "Contoso s.r.o.");
		const { texts } = value(
			await copyFrom(bytes, list.hiddenItems, list.plans),
		);
		assert.deepEqual(texts, ["[FIRMA 1], [E-MAIL 1]"]);
	});

	for (const [name, rows, visible, expected] of [
		[
			"IBAN skrytého účtu",
			["účet 19-2000145399/0800", "IBAN CZ65 0800 0000 1920 0014 5399"],
			"CZ65 0800 0000 1920 0014 5399",
			"účet [ÚČET 1]\nIBAN CZ65 0800 0000 1920 0014 5399",
		],
		[
			"telefon s předvolbou",
			["tel. +420 777 123 456", "tel. 777123456, 777 123 456"],
			"+420 777 123 456",
			"tel. +420 777 123 456\ntel. [TELEFON 1], [TELEFON 1]",
		],
		[
			"telefon rozdělený na dva řádky",
			["volejte 777 123", "456 a tel. 777123456"],
			"777 123 456",
			"volejte 777 123\n456 a tel. [TELEFON 1]",
		],
	] as const) {
		test(`jedno místo viditelné, jiný zápis téhož údaje skrytý: ${name}`, async () => {
			const bytes = await pageWithRows(...rows);
			const list = await listOf(bytes);
			const [item] = list.items;
			const place = item?.places.find(({ text }) => text === visible);
			assert.ok(item !== undefined && place !== undefined);
			list.setPlaceHidden(item.id, place.key, false);
			// The check of the copy must not refuse what the user wants to see.
			const { texts } = value(
				await copyFrom(bytes, list.hiddenItems, list.plans),
			);
			assert.deepEqual(texts, [expected]);
		});
	}

	test("DIČ s rodným číslem zůstane viditelné, i když se rodné číslo skrývá", async () => {
		const bytes = await pageWithRows("r. č. 855101/0006, DIČ CZ8551010006");
		const list = await listOf(bytes);
		const tax = list.items.find(({ kind }) => kind === "tax-id");
		list.setItemHidden(tax?.id ?? "", false);
		const { texts } = value(
			await copyFrom(bytes, list.hiddenItems, list.plans),
		);
		assert.deepEqual(texts, ["r. č. [RODNÉ ČÍSLO 1], DIČ CZ8551010006"]);
	});

	test("tabulka s mnoha malými buňkami přidání údaje nezdrží", async () => {
		const { doc, page } = await newDocument();
		for (let i = 0; i < 20; i++) {
			page(
				...Array.from({ length: 450 }, (_, cell) => ({
					x: 10 + 39 * (cell % 10),
					y: 385 - 8.4 * Math.floor(cell / 10),
					size: 6,
					text:
						{ 77: "Dlouhá 12,", 87: "110 00", 97: "Praha" }[cell] ??
						`abc ${cell}`,
				})),
			);
		}
		const list = await listOf(await doc.save());
		const start = performance.now();
		const id = add(list, "address", "Dlouhá 12, 110 00 Praha");
		const time = performance.now() - start;
		assert.equal(placesOf(list, id).length, 20);
		// All the ways through the cells would take two seconds.
		assert.ok(time < 600, `Přidání trvalo ${Math.round(time)} ms.`);
	});

	test("stovky údajů na mnoha stránkách nezdrží", async () => {
		const { doc, page } = await newDocument();
		for (let i = 0; i < 60; i++) {
			page(
				...Array.from({ length: 20 }, (_, row) => ({
					x: 20,
					y: 380 - 18 * row,
					size: 9,
					text: `Zaměstnanec, tel. 777 ${100 + i} ${100 + row}, e-mail z${i}x${row}@example.com`,
				})),
			);
		}
		const document = await searched(await doc.save());
		const start = performance.now();
		const list = new HidingList(document, () => "ÚDAJ");
		assert.equal(list.items.length, 2400);
		const time = performance.now() - start;
		// One pass for each of them would take minutes.
		assert.ok(time < 2000, `Seznam trval ${Math.round(time)} ms.`);
	});
});

describe("co zůstane viditelné (027)", () => {
	test("podobné tvary jsou zvlášť a jdou vynechat najednou", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		const id = add(list, "person", "Jan Novák");
		const forms = () =>
			list.items[0]?.forms.map(({ text, count, hidden }) => [
				text,
				count,
				hidden,
			]);
		assert.deepEqual(forms(), [
			["Novák", 1, true],
			["Novákové", 1, true],
		]);
		const [, wife] = list.items[0]?.forms ?? [];
		list.setFormHidden(id, wife?.key ?? "", false);
		assert.deepEqual(placesOf(list, id), [
			"Jan Novák",
			"Novák",
			"Jan Novák",
			"(Novákové)",
		]);
		assert.deepEqual(forms(), [
			["Novák", 1, true],
			["Novákové", 1, false],
		]);
		assert.equal(list.items[0]?.places.at(-1)?.canChange, false);
		list.setFormHidden(id, wife?.key ?? "", true);
		assert.equal(placesOf(list, id).at(-1), "Novákové");
	});

	test("tvar rozdělený koncem řádku zůstane viditelný celý", async () => {
		const bytes = await pageWithRows(
			"Dílo převezme Jan Novák, jindy Jana",
			"Nováková. Protokol podepíše Novák",
			"nebo Nováková.",
		);
		const list = await listOf(bytes);
		const id = add(list, "person", "Jan Novák");
		assert.deepEqual(placesOf(list, id), [
			"Jan Novák",
			"Jana Nováková",
			"Novák",
			"Nováková",
		]);
		const form = list.items[0]?.forms.find(
			({ text }) => text === "Jana Nováková",
		);
		list.setFormHidden(id, form?.key ?? "", false);
		assert.deepEqual(placesOf(list, id), [
			"Jan Novák",
			"(Jana Nováková)",
			"Novák",
			"Nováková",
		]);
		const copy = value(await copyFrom(bytes, list.hiddenItems, list.plans));
		assert.deepEqual(copy.texts, [
			[
				"Dílo převezme [JMÉNO 1], jindy Jana",
				"Nováková. Protokol podepíše [JMÉNO 1]",
				"nebo [JMÉNO 1].",
			].join("\n"),
		]);
	});

	test("viditelný tvar nebrání skrýt stejné slovo jinde a nic neprojde kontrolou navíc", async () => {
		const bytes = await pageWithRows(
			"Jan Novák, Jana Nováková, e-mail novak@example.com",
			"Nováková i Novak podepsali.",
		);
		const list = await listOf(bytes);
		const id = add(list, "person", "Jan Novák");
		const forms = (): string[] | undefined =>
			list.items.find((each) => each.id === id)?.forms.map(({ text }) => text);
		assert.deepEqual(forms(), ["Jana Nováková", "Novak", "Nováková"]);
		list.setFormHidden(id, comparable("Jana Nováková"), false);
		const [email] = list.items;
		assert.deepEqual(
			[email?.text, email?.label],
			["novak@example.com", "[E-MAIL 1]"],
		);
		// The name in it doesn't hide it again.
		list.setItemHidden(email?.id ?? "", false);
		assert.deepEqual(forms(), ["Jana Nováková", "Novak", "Nováková"]);
		const plans = list.plans;
		assert.deepEqual(
			plans.get(0)?.leave.map(({ text }) => text),
			["Jana Nováková", "novak@example.com"],
		);
		const copy = value(await copyFrom(bytes, list.hiddenItems, plans));
		assert.deepEqual(copy.texts, [
			"[JMÉNO 1], Jana Nováková, e-mail novak@example.com\n[JMÉNO 1] i [JMÉNO 1] podepsali.",
		]);
		// The other program still finds the surname next to the visible name.
		const missed = await copyFrom(bytes, list.hiddenItems, plans, {
			readElsewhere: async (written) => {
				const pages = await readByPdfJs(written);
				return pages.map((pieces) => [...pieces, "a Nováková"]);
			},
		});
		assert.deepEqual(missed, {
			ok: false,
			error: { kind: "still-there", page: 0 },
		});
	});

	test("jedno místo a celý údaj", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		const id = add(list, "person", "Jan Novák");
		const place = list.items[0]?.places[2];
		assert.ok(place);
		assert.deepEqual(
			[place.before, place.text, place.after],
			["Novák bere na vědomí, že ", "Jan Novák", ""],
		);
		list.setPlaceHidden(id, place.key, false);
		const oneLeft = ["Jan Novák", "Novák", "(Jan Novák)", "Novákové"];
		assert.deepEqual(placesOf(list, id), oneLeft);
		list.setItemHidden(id, false);
		assert.deepEqual(placesOf(list, id), [
			"(Jan Novák)",
			"(Novák)",
			"(Jan Novák)",
			"(Novákové)",
		]);
		assert.deepEqual(list.hiddenItems, []);
		list.setItemHidden(id, true);
		assert.deepEqual(placesOf(list, id), oneLeft);
	});

	test("kopie podle seznamu: vynechané místo zůstane, ostatní jsou štítky", async () => {
		const bytes = await pageWithRows(...CONTRACT);
		const list = await listOf(bytes);
		const id = add(list, "person", "Jan Novák");
		list.setPlaceHidden(id, list.items[0]?.places[2]?.key ?? "", false);
		const copy = value(await copyFrom(bytes, list.hiddenItems, list.plans));
		assert.deepEqual(copy.texts, [
			[
				"[JMÉNO 1] prodává Petru Svobodovi",
				"[JMÉNO 1] bere na vědomí, že Jan Novák",
				"předá věc paní [JMÉNO 1].",
			].join("\n"),
		]);
	});

	test("údaj uvnitř jiného údaje patří tomu delšímu, dokud se skrývá", async () => {
		const list = await listOf(
			await pageWithRows("Novák Stavby s.r.o. zastupuje Novák"),
		);
		const company = add(list, "company", "Novák Stavby s.r.o.");
		const person = add(list, "person", "Novák");
		assert.deepEqual(placesOf(list, person), ["Novák"]);
		list.setItemHidden(company, false);
		assert.deepEqual(placesOf(list, person), ["Novák", "Novák"]);
	});

	test("po úpravě dokumentu se místa najdou znovu a výjimka drží jen na svém místě", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		const id = add(list, "person", "Jan Novák");
		const [first, , third] = list.items[0]?.places ?? [];
		list.setPlaceHidden(id, first?.key ?? "", false);
		list.setPlaceHidden(id, third?.key ?? "", false);
		list.setDocument(
			await searched(
				await pageWithRows(
					"Jan Novák prodává Petru Svobodovi",
					"Jan Novák",
					"Novák bere na vědomí, že Jan Novák",
				),
			),
		);
		assert.deepEqual(placesOf(list, id), [
			"(Jan Novák)",
			"Jan Novák",
			"Novák",
			"Jan Novák",
		]);
	});
});

describe("obdélníky (027)", () => {
	const AREA = [100, 100, 200, 160] as const;

	const threePages = async (): Promise<Uint8Array> => {
		const { doc, page } = await newDocument();
		for (const text of ["První", "Druhá", "Třetí"]) {
			page({ x: 40, y: 300, text });
		}
		return doc.save();
	};

	/** "page: box" of each, "(…)" left visible. */
	const areasOf = (list: HidingList): string[] =>
		list.areas.map(({ number, page, box, hidden }) => {
			const text = `${number} na ${page + 1}: ${box.join(" ")}`;
			return hidden ? text : `(${text})`;
		});

	test("jde přidat, nechat vidět a odebrat; čísla se neopakují", async () => {
		const list = await listOf(await threePages());
		assert.equal(list.hidesAnything, false);
		assert.equal(list.hasUserWork, false);
		const first = list.addArea(0, AREA);
		const second = list.addArea(2, [1, 2, 30, 40]);
		assert.deepEqual(areasOf(list), [
			"1 na 1: 100 100 200 160",
			"2 na 3: 1 2 30 40",
		]);
		assert.equal(list.hidesAnything, true);
		assert.equal(list.hasUserWork, true);
		list.setAreaHidden(first, false);
		assert.deepEqual(areasOf(list)[0], "(1 na 1: 100 100 200 160)");
		assert.deepEqual(
			[...list.plans.values()].map(({ areas }) => areas.length),
			[0, 0, 1],
		);
		list.removeArea(second);
		assert.equal(list.hidesAnything, false);
		list.addArea(1, AREA);
		assert.deepEqual(areasOf(list)[1], "3 na 2: 100 100 200 160");
	});

	test("zůstane na své stránce, i když se přesune, otočí nebo smaže a vrátí", async () => {
		const bytes = await threePages();
		const list = await listOf(bytes);
		list.addArea(1, AREA);
		const show = async (changed: Uint8Array): Promise<string[]> => {
			list.setDocument(await searched(changed));
			return areasOf(list);
		};
		const moved = value(await movePages(bytes, [1], 3));
		assert.deepEqual(await show(moved), ["1 na 3: 100 100 200 160"]);
		const turned = value(await rotatePages(moved, [2], 90));
		assert.deepEqual(await show(turned), ["1 na 3: 100 100 200 160"]);
		const deleted = value(await deletePages(turned, [2]));
		assert.deepEqual(await show(deleted), []);
		assert.equal(list.hidesAnything, false);
		assert.deepEqual(await show(turned), ["1 na 3: 100 100 200 160"]);
		const without = value(await deletePages(turned, [0]));
		assert.deepEqual(await show(without), ["1 na 2: 100 100 200 160"]);
	});
});

/** A picture over the place, the same one every time it is asked for. */
function pictureWriter({ doc }: Awaited<ReturnType<typeof newDocument>>) {
	const { context } = doc;
	const image = context.register(
		context.stream(new Uint8Array([200, 0, 0]), {
			Type: "XObject",
			Subtype: "Image",
			Width: 1,
			Height: 1,
			ColorSpace: "DeviceRGB",
			BitsPerComponent: 8,
		}),
	);
	return (page: PDFPage, x: number, y: number, size: number): void => {
		page.node.setXObject(PDFName.of("Obr"), image);
		page.node.addContentStream(
			context.register(
				context.stream(`q ${size} 0 0 ${size} ${x} ${y} cm /Obr Do Q`),
			),
		);
	};
}

describe("souhrn, název souboru a texty (027)", () => {
	test("obdélníky, sken a obrázek, který je i jinde", async () => {
		const writer = await newDocument();
		const { doc, page } = writer;
		const pages = [
			page({ x: 40, y: 350, text: "První" }),
			page({ x: 40, y: 350, text: "Druhá" }),
			page(),
		];
		await doc.flush();
		const paint = pictureWriter(writer);
		for (const each of pages) {
			paint(each, 100, 100, 100);
		}
		const bytes = await doc.save();
		const list = await listOf(bytes);
		assert.deepEqual(scannedPages(list), [2]);
		const texts = (): string[] => {
			const { hidden, warnings } = summaryOf(list, false);
			return [...hidden, ...warnings]
				.map(cs)
				.filter((text) => !text.startsWith("Žádné jméno"));
		};
		list.addArea(0, [90, 90, 210, 210]);
		assert.deepEqual(texts(), [
			"Začerní se 1 obdélník.",
			"Stránky bez textu (skeny) nešly prohledat: 3",
			"Obrázek, ve kterém je váš obdélník, je i jinde a tam zůstane vidět. Stránky: 2-3",
			"Do obrázků program nevidí; zůstanou, jak jsou, na stránkách: 2",
		]);
		list.addArea(1, [150, 150, 210, 210]);
		add(list, "person", "Druhá");
		assert.deepEqual(texts().slice(0, 2), [
			"Skryje se 1 údaj na 1 místě.",
			"Začerní se 2 obdélníky.",
		]);
		assert.ok(!texts().some((text) => text.startsWith("Do obrázků")));

		const recognised = value(
			await addTextLayer(
				bytes,
				[
					{
						pageIndex: 2,
						words: [{ text: "Novák", box: [110, 150, 160, 165] }],
					},
				],
				await loadFallback({ serif: false, bold: false, italic: false }),
			),
		);
		list.setDocument(await searched(recognised));
		assert.deepEqual(scannedPages(list), []);
		assert.deepEqual(texts().slice(2, 3), [
			"Text skenu je jen rozpoznaný a program v něm mohl údaj přehlédnout. Stránky: 3",
		]);
		add(list, "person", "Novák");
		assert.equal(texts()[0], "Skryjí se 2 údaje na 2 místech.");
	});

	test("stránka, kterou program neumí přečíst", async () => {
		const { doc, page } = await newDocument();
		page({ x: 40, y: 350, text: "První" });
		const broken = page();
		await doc.flush();
		broken.node.addContentStream(
			doc.context.register(doc.context.stream("BT (nic ET")),
		);
		const list = await listOf(await doc.save());
		add(list, "person", "První");
		assert.deepEqual(scannedPages(list), []);
		assert.match(
			summaryOf(list, false).warnings.map(cs).join("\n"),
			/^Stránky, které program neumí přečíst, .*: 2$/,
		);
	});

	test("počty podle češtiny a viditelná místa", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		const id = add(list, "person", "Jan Novák");
		assert.equal(
			summaryOf(list, false).hidden.map(cs).join(),
			"Skryje se 1 údaj na 4 místech.",
		);
		assert.deepEqual(summaryOf(list, false).warnings, []);
		add(list, "person", "Petr Svoboda");
		list.setFormHidden(id, list.items[0]?.forms[1]?.key ?? "", false);
		const { hidden, warnings, leftOut } = summaryOf(list, true);
		assert.deepEqual(hidden.map(cs), ["Skryjí se 2 údaje na 4 místech."]);
		assert.deepEqual(warnings.map(cs), ["Viditelné zůstane 1 místo: Novákové"]);
		assert.deepEqual(leftOut.map(cs), [
			"heslo – kopii otevře každý",
			"popisné údaje, přílohy a skripty",
		]);
	});

	test("stránky, do kterých program nevidí", async () => {
		const { doc, page } = await newDocument();
		page({ x: 40, y: 300, text: "Jan Novák" });
		page().drawRectangle({ x: 10, y: 10, width: 300, height: 300 });
		page();
		const list = await listOf(await doc.save());
		add(list, "person", "Jan Novák");
		assert.deepEqual(pagesWithoutText(list), [1]);
		assert.deepEqual(summaryOf(list, false).warnings.map(cs), [
			"Stránky bez textu (skeny) nešly prohledat: 2",
		]);
	});

	test("název kopie nemá skrývaný údaj ani znaky, které Windows nedovolí", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT, "Contoso"));
		const id = add(list, "person", "Jan Novák");
		const name = (file: string) => copyFileName(file, list, "bez údajů");
		assert.equal(
			name("Smlouva Novák.pdf"),
			"Smlouva [JMÉNO 1] – bez údajů.pdf",
		);
		// Like an address: what belongs together goes as a whole.
		assert.equal(
			name("smlouva_jan_novak 2026.PDF"),
			"[JMÉNO 1] 2026 – bez údajů.pdf",
		);
		assert.equal(name("2026.pdf"), "2026 – bez údajů.pdf");
		add(list, "company", "Contoso");
		assert.equal(name("Contoso s.r.o..pdf"), "[FIRMA 1] – bez údajů.pdf");
		list.rename(id, "[A/B: C]");
		assert.equal(name("Novák.pdf"), "[A-B- C] – bez údajů.pdf");
	});

	test("zkopírovaný text má před každou stránkou její číslo", () => {
		assert.equal(
			copiedText(["První\nřádek", "", "Třetí"], (page) => `--- ${page} ---`),
			"--- 1 ---\n\nPrvní\nřádek\n\n--- 2 ---\n\n--- 3 ---\n\nTřetí\n",
		);
	});

	test("chyby řeknou stránku, zrušení nic", () => {
		assert.equal(hidingErrorMessage({ kind: "cancelled" }), null);
		const text = (error: Parameters<typeof hidingErrorMessage>[0]) =>
			cs(hidingErrorMessage(error) ?? { key: "common.ok" });
		assert.match(text({ kind: "still-there", page: 2 }), /Na straně 3 /);
		assert.match(text({ kind: "still-there", page: null }), /ověřit/);
		assert.match(text({ kind: "unreadable", pages: [0, 1, 4] }), /: 1-2,5$/);
		assert.match(text({ kind: "label", label: "[X]" }), /„\[X\]“/);
	});
});

describe("co je označený text (027)", () => {
	test("odhad druhu", () => {
		for (const [text, kind] of [
			["Jan Novák", "person"],
			["Ing. arch. Jan Novák, Ph.D.", "person"],
			["JAN NOVÁK", "person"],
			["Nováková-Svobodová", "person"],
			["J. Novák", "person"],
			["Contoso s.r.o.", "company"],
			["Contoso Stavby, spol. s r.o.", "company"],
			["Contoso, a.s.", "company"],
			["Dlouhá 12, 110 00 Praha 1", "address"],
			["Dlouhá 12", "address"],
			["nám. Míru 5/3a", "address"],
			["602 00 Brno", "address"],
			["800101/1234", "other"],
			["+420 777 123 456", "other"],
			["19-2000145399/0800", "other"],
			["jan.novak@example.com", "other"],
			["tajný projekt", "other"],
		] as const) {
			assert.equal(guessKind(text), kind, text);
		}
	});

	test("firma se pozná podle toho, co za textem následuje", async () => {
		const list = await listOf(
			await pageWithRows("Objednatel: Contoso Stavby, s.r.o., Jan Novák, as"),
		);
		assert.equal(list.guess("Contoso Stavby"), "company");
		assert.equal(list.guess("Jan Novák"), "person");
		assert.equal(list.guess("Objednatel"), "person");
	});

	test("hodnota pole na místě, kam uživatel klikl", async () => {
		const { doc, page } = await newDocument();
		page({ x: 40, y: 300, text: "Jméno:" });
		const field = doc.getForm().createTextField("jmeno");
		field.setText("Jan Novák");
		field.addToPage(doc.getPage(0), { x: 100, y: 290, width: 200, height: 24 });
		const { pages } = await searched(await doc.save());
		const flow = pages[0]?.flow;
		assert.ok(flow);
		assert.equal(addedTextAt(flow, 110, 302), "Jan Novák");
		assert.equal(addedTextAt(flow, 50, 302), "");
	});
});
