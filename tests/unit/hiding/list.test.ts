// Seznam údajů ke skrytí: štítky, výjimky a místa (027).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { guessKind } from "../../../src/core/hiding/guess-kind.ts";
import { HidingList } from "../../../src/core/hiding/hiding-list.ts";
import {
	copiedText,
	copyFileName,
	hidingErrorMessage,
	pagesWithoutText,
	summaryOf,
} from "../../../src/core/hiding/hiding-texts.ts";
import type { HiddenKind } from "../../../src/core/hiding/patterns.ts";
import { addedTextAt } from "../../../src/core/hiding/places.ts";
import { type Message, translate } from "../../../src/core/i18n/index.ts";
import {
	copyFrom,
	newDocument,
	pageWithRows,
	readByPdfJs,
	searched,
} from "../../support/hiding.ts";
import { value } from "../text/helpers.ts";

const WORDS = {
	person: "JMÉNO",
	company: "FIRMA",
	address: "ADRESA",
	other: "ÚDAJ",
} as const;

const cs = (text: Message): string => translate("cs", text);

/** Adds the data and returns the id of its item. */
function add(list: HidingList, kind: HiddenKind, text: string): string {
	const added = list.add(kind, text, WORDS[kind]);
	assert.ok(added.ok, `${text}: ${added.ok ? "" : added.error}`);
	return added.id;
}

const listOf = async (bytes: Uint8Array): Promise<HidingList> =>
	new HidingList(await searched(bytes));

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
		const again = list.add("person", " jan  NOVÁK ", "JMÉNO");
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
			assert.deepEqual(list.add("other", text ?? "", "ÚDAJ"), {
				ok: false,
				error,
			});
		}
		assert.equal(list.isEmpty, true);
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
		for (const text of ["Jana Nováková", "novak@example.com"]) {
			const form = list.items[0]?.forms.find((each) => each.text === text);
			assert.ok(form, text);
			list.setFormHidden(id, form.key, false);
		}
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
		const missed = await copyFrom(
			bytes,
			list.hiddenItems,
			plans,
			async (written) => {
				const pages = await readByPdfJs(written);
				return pages.map((pieces) => [...pieces, "a Nováková"]);
			},
		);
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

describe("souhrn, název souboru a texty (027)", () => {
	test("počty podle češtiny a viditelná místa", async () => {
		const list = await listOf(await pageWithRows(...CONTRACT));
		const id = add(list, "person", "Jan Novák");
		assert.equal(
			cs(summaryOf(list, false).hidden),
			"Skryje se 1 údaj na 4 místech.",
		);
		assert.deepEqual(summaryOf(list, false).warnings, []);
		add(list, "person", "Petr Svoboda");
		list.setFormHidden(id, list.items[0]?.forms[1]?.key ?? "", false);
		const { hidden, warnings, leftOut } = summaryOf(list, true);
		assert.equal(cs(hidden), "Skryjí se 2 údaje na 4 místech.");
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
		assert.match(text({ kind: "in-picture", pages: [3] }), /: 4$/);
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
