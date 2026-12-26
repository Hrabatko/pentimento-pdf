// Co program sám navrhne ke skrytí (027). Čísla jsou vymyšlená.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { knownKindOf } from "../../../src/core/hiding/suggest.ts";
import {
	newDocument,
	pageWithRows,
	type Row,
	searched,
} from "../../support/hiding.ts";
import { pageWith } from "../text/helpers.ts";

/** What is proposed on the first page: "kind text". */
async function suggested(bytes: Uint8Array): Promise<string[]> {
	const { pages } = await searched(bytes);
	return (pages[0]?.suggestions ?? []).map(
		({ kind, text }) => `${kind} ${text}`,
	);
}

/** Every text on a page of its own. */
async function suggestedAlone(texts: readonly string[]): Promise<string[][]> {
	const { doc, page } = await newDocument();
	for (const text of texts) {
		page({ x: 10, y: 300, text });
	}
	const { pages } = await searched(await doc.save());
	return pages.map(({ suggestions }) =>
		suggestions.map(({ kind, text }) => `${kind} ${text}`),
	);
}

const FOUND: ReadonlyArray<readonly [string, ...string[]]> = [
	// Birth numbers
	["r. č. 855101/0006, bytem", "birth-number 855101/0006"],
	["855101/0006", "birth-number 855101/0006"],
	["RČ: 8551010006", "birth-number 8551010006"],
	["rodné číslo 855101 0006", "birth-number 855101 0006"],
	["nar. 85 51 01 / 0006", "birth-number 85 51 01 / 0006"],
	["narozen 450101/123 v Brně", "birth-number 450101/123"],
	["rodné číslo: 450101123", "birth-number 450101123"],
	["8 5 5 1 0 1 / 0 0 0 6", "birth-number 855101/0006"],
	// Companies
	[
		"IČO: 12345679, DIČ: CZ12345679",
		"company-id 12345679",
		"tax-id CZ12345679",
	],
	["IČ 123 45 679", "company-id 123 45 679"],
	["Klient A, 12345679, Praha", "company-id 12345679"],
	["IČO 006947", "company-id 006947"],
	[
		"IČ DPH: SK2022749619, DIČ: 2022749619",
		"tax-id SK2022749619",
		"tax-id 2022749619",
	],
	["DIČ CZ8551010006", "tax-id CZ8551010006"],
	["IČO:12345679/DIČ:CZ 12345679", "company-id 12345679", "tax-id CZ 12345679"],
	// Accounts
	["účet 19-2000145399/0800", "account 19-2000145399/0800"],
	["č. ú.: 2000145399 / 0800", "account 2000145399 / 0800"],
	["20 0014 5399/0800", "account 20 0014 5399/0800"],
	["2000145399/2010", "account 2000145399/2010"],
	["4343/0800", "account 4343/0800"],
	["č. účtu 19-2000145399, kód banky 0800", "account 19-2000145399"],
	[
		"IBAN: CZ65 0800 0000 1920 0014 5399, BIC",
		"account CZ65 0800 0000 1920 0014 5399",
	],
	["CZ6508000000192000145399", "account CZ6508000000192000145399"],
	["DE89 3704 0044 0532 0130 00", "account DE89 3704 0044 0532 0130 00"],
	// Phones
	["tel. +420 777 123 456", "phone +420 777 123 456"],
	["777 123 456", "phone 777 123 456"],
	["777123456", "phone 777123456"],
	["777-123-456", "phone 777-123-456"],
	["777 12 34 56", "phone 777 12 34 56"],
	["224 123 456", "phone 224 123 456"],
	["(+420) 777 123 456", "phone (+420) 777 123 456"],
	["00420777123456", "phone 00420777123456"],
	["0905 123 456", "phone 0905 123 456"],
	["+49 30 1234567", "phone +49 30 1234567"],
	["+1 (555) 123-4567", "phone +1 (555) 123-4567"],
	["tel.: 224123456", "phone 224123456"],
	["telefon na pana jednatele: 224123456", "phone 224123456"],
	["tel: 777 123 456, 605 111 222", "phone 777 123 456", "phone 605 111 222"],
	["T: 224 123 456, M: 777123456", "phone 224 123 456", "phone 777123456"],
	["mobil 777/123 456", "phone 777/123 456"],
	// E-mails
	["jan.novak@example.com", "email jan.novak@example.com"],
	[
		"e-mail:jan_novak+x@mail.example.co.uk.",
		"email jan_novak+x@mail.example.co.uk",
	],
	[
		"(eva@example.cz), Eva-Vesela@Example.COM;a@example.com",
		"email eva@example.cz",
		"email Eva-Vesela@Example.COM",
		"email a@example.com",
	],
];

/** Amounts, dates, deadlines, laws, mistakes in check digits and the like. */
const NOT_FOUND = [
	"cena 125 000 000 Kč",
	"celkem 777 123 456 Kč",
	"€ 777 123 456",
	"777 123 456,50",
	"777 123 456,-",
	"1 777 123 456",
	"777.123.456,00",
	"základní kapitál 236 456 000",
	"+10 000 000 Kč",
	"zvýšení o +10 000 000",
	"12 345 679",
	"12345679 ks",
	"do 14 dnů od 25. 12. 2026",
	"25.12.2026",
	"2026-12-25",
	"20261225",
	"25122026",
	"do 30 dnů, nejpozději 12:30-14:45",
	"zákona č. 262/2006 Sb.",
	"č. 89/2012 Sb., 169/2011 Sb.",
	"č. j. 123457/2026",
	"smlouva č. 2026/015",
	"IČO 12345678",
	"DIČ CZ12345678",
	"r. č. 855101/0007",
	"účet 19-2000145398/0800",
	"CZ66 0800 0000 1920 0014 5399",
	"110 00 Praha 1",
	"variabilní symbol 12345679",
	"@example",
	"jan@example",
	"viz bod 12.3.4.5.6.7.8",
	"50.0755381, 14.4378005",
	"100 200 300 400",
	"192.168.100.200",
	"ISBN 978-80-7502-123-4",
	"1234567890123",
	"EAN 8594001234567",
	"KS8551010006X",
];

describe("údaje s jasným tvarem (027)", () => {
	test("pozná je v běžných zápisech", async () => {
		const found = await suggestedAlone(FOUND.map(([text]) => text));
		assert.deepEqual(
			found.map((all, i) => [FOUND[i]?.[0], ...all]),
			FOUND,
		);
	});

	test("částky, data, lhůty a čísla s chybou nenavrhne", async () => {
		const found = await suggestedAlone(NOT_FOUND);
		assert.deepEqual(
			found.flatMap((all, i) => (all.length > 0 ? [[NOT_FOUND[i], all]] : [])),
			[],
		);
	});

	test("jen celý text je údaj", () => {
		assert.equal(knownKindOf(" 777 123 456 "), "phone");
		assert.equal(knownKindOf("855101/0006"), "birth-number");
		assert.equal(knownKindOf("tel. 777 123 456"), null);
		assert.equal(knownKindOf("Jan Novák"), null);
	});
});

describe("údaj rozdělený na dva řádky (027)", () => {
	for (const [name, rows, expected] of [
		[
			"telefon",
			["Volejte prosím na 777 123", "456 nebo pište."],
			"phone 777 123 456",
		],
		[
			"účet",
			["zaplatí na účet 19-20", "00145399/0800 do"],
			"account 19-20 00145399/0800",
		],
		[
			"rodné číslo",
			["Jan Novák, r. č. 855101/", "0006, bytem"],
			"birth-number 855101/ 0006",
		],
		[
			"IBAN",
			["převodem na CZ65 0800 0000 1920", "0014 5399 v bance"],
			"account CZ65 0800 0000 1920 0014 5399",
		],
		[
			"DIČ",
			["Klient A, Dlouhá 12, Praha 1, DIČ: CZ", "8551010006, zapsaný"],
			"tax-id CZ 8551010006",
		],
		[
			"e-mail za zavináčem",
			["pište na adresu jan.novak@", "example.com nebo"],
			"email jan.novak@example.com",
		],
		[
			"e-mail před zavináčem",
			["pište na adresu jan.novak", "@example.com nebo"],
			"email jan.novak@example.com",
		],
	] as const) {
		test(name, async () => {
			assert.deepEqual(await suggested(await pageWithRows(...rows)), [
				expected,
			]);
		});
	}

	test("čísla pod sebou v tabulce nejsou jeden telefon", async () => {
		const { doc, page } = await newDocument();
		const rows: Row[] = [
			["Položka", "Cena"],
			["Střecha", "777 123"],
			["Okna", "456"],
			["Dveře", "605 111"],
			["Komín", "222"],
		].flatMap(([name = "", price = ""], i) => [
			{ x: 40, y: 300 - 16 * i, text: name },
			{ x: 250, y: 300 - 16 * i, text: price },
		]);
		page(...rows);
		assert.deepEqual(await suggested(await doc.save()), []);
	});

	test("číslo na konci buňky a částka vedle ní nejsou telefon", async () => {
		const { doc, page } = await newDocument();
		page(
			{ x: 40, y: 300, text: "Okno typ 205" },
			{ x: 250, y: 300, text: "125 500" },
			{ x: 40, y: 280, text: "Dveře 777" },
			{ x: 250, y: 280, text: "605 111" },
			// The price first.
			{ x: 40, y: 200, text: "125 500" },
			{ x: 250, y: 200, text: "Okno typ 205" },
			{ x: 40, y: 180, text: "130 400" },
			{ x: 250, y: 180, text: "Okno typ 210" },
		);
		assert.deepEqual(await suggested(await doc.save()), []);
	});

	test("celý údaj na konci řádku se nespojí s číslem na dalším", async () => {
		assert.deepEqual(
			await suggested(
				await pageWithRows("tel. +420 777 123 456", "605 111 222 zápisník"),
			),
			["phone +420 777 123 456", "phone 605 111 222"],
		);
	});
});

test("slovo před číslem v jiném sloupci řádku také napoví (027)", async () => {
	const { doc, page } = await newDocument();
	page(
		{ x: 40, y: 300, text: "Telefon:" },
		{ x: 200, y: 300, text: "224123456" },
		{ x: 40, y: 280, text: "Objednávka:" },
		{ x: 200, y: 280, text: "224123456" },
	);
	assert.deepEqual(await suggested(await doc.save()), ["phone 224123456"]);
});

test("číslo napsané po číslicích (027)", async () => {
	const digits = [..."855101/0006"]
		.map((char, i) => `1 0 0 1 ${20 + 14 * i} 300 Tm (${char}) Tj`)
		.join(" ");
	assert.deepEqual(
		await suggested(await pageWith(`BT /F1 12 Tf ${digits} ET`)),
		["birth-number 855101/0006"],
	);
});
