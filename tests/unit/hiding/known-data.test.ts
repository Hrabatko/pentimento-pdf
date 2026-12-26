// Kontrolní číslice a zápisy rodných čísel, IČO, DIČ, účtů a telefonů (027).
// Všechna čísla jsou vymyšlená nebo z veřejných příkladů.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	isAccount,
	isBirthNumber,
	isCompanyId,
	isIban,
	isTaxId,
	type KnownKind,
	notationsOf,
} from "../../../src/core/hiding/known-data.ts";
import { comparable } from "../../../src/core/hiding/search-text.ts";

/** Those the check accepts. */
const right = (
	numbers: readonly string[],
	isRight: (number: string) => boolean,
): string[] => numbers.filter((number) => isRight(number));

describe("kontrolní číslice (027)", () => {
	test("IČO", () => {
		const valid = ["12345679", "25123891", "00006947", "00000019"];
		assert.deepEqual(right(valid, isCompanyId), valid);
		assert.deepEqual(
			right(["12345678", "00000000", "1234567", "123456790"], isCompanyId),
			[],
		);
		// Any mistake in one digit is found.
		for (let at = 0; at < 8; at++) {
			for (let digit = 0; digit <= 9; digit++) {
				const other = `${"12345679".slice(0, at)}${digit}${"12345679".slice(at + 1)}`;
				assert.equal(isCompanyId(other), other === "12345679", other);
			}
		}
	});

	test("rodné číslo: skutečné datum a dělitelnost", () => {
		const valid = [
			"8551010006", // a woman
			"7103192745",
			"450101123", // before 1954 without the check digit
			"0471010001", // a man, the numbers of the day ran out
			"0001010009",
		];
		assert.deepEqual(right(valid, isBirthNumber), valid);
		assert.deepEqual(
			right(
				[
					"8551010007", // the check digit
					"8513010007", // the 13th month
					"8502300004", // 30 February
					"540101123", // nine digits after 1953
					"7121010000", // the numbers of a day didn't run out before 2004
					"85510100",
				],
				isBirthNumber,
			),
			[],
		);
	});

	test("DIČ české i slovenské", () => {
		for (const [country, digits, expected] of [
			["cz", "12345679", true],
			["cz", "12345678", false],
			["cz", "7103192745", true],
			["cz", "640903926", true],
			["cz", "640903927", false],
			["sk", "2022749619", true],
			["sk", "2022749618", false],
		] as const) {
			assert.equal(isTaxId(country, digits), expected, digits);
		}
	});

	test("číslo účtu a IBAN", () => {
		assert.equal(isAccount("19", "2000145399"), true);
		assert.equal(isAccount("", "2000145399"), true);
		assert.equal(isAccount("18", "2000145399"), false);
		assert.equal(isAccount("19", "2000145398"), false);
		assert.equal(isAccount("", "0000000000"), false);
		const valid = [
			"CZ6508000000192000145399",
			"SK3112000000198742637541",
			"DE89370400440532013000",
			"GB29NWBK60161331926819",
		];
		assert.deepEqual(right(valid, isIban), valid);
		assert.deepEqual(
			right(["CZ6608000000192000145399", "CZ65", "CZ65 0800"], isIban),
			[],
		);
	});
});

describe("různé zápisy téhož údaje (027)", () => {
	for (const [kind, ...texts] of [
		["birth-number", "855101/0006", "8551010006", "855101 / 0006"],
		["company-id", "00006947", "000 06 947"],
		["tax-id", "CZ12345679", "cz 123 45 679"],
		["tax-id", "SK2022749619", "sk 2022749619"],
		[
			"account",
			"19-2000145399/0800",
			"000019-2000145399 / 0800",
			"19 - 20 0014 5399/0800",
			"CZ65 0800 0000 1920 0014 5399",
		],
		["account", "SK31 1200 0000 1987 4263 7541", "19-8742637541/1200"],
		["account", "123457/0800", "0000123457/0800"],
		[
			"phone",
			"+420 777 123 456",
			"777 123 456",
			"777123456",
			"00420 777 123 456",
			"(+420) 777-123-456",
			"+420777123456",
		],
		["phone", "+421 905 123 456", "0905 123 456"],
		["phone", "+49 30 1234567", "0049 30 1234567"],
		["email", "Jan.Novak@Example.com", "jan.novak@example.com"],
	] satisfies Array<[KnownKind, ...string[]]>) {
		test(`${kind}: ${texts.join(" = ")}`, () => {
			const [first] = notationsOf(kind, texts[0] ?? "");
			for (const text of texts) {
				const notations = notationsOf(kind, text);
				assert.equal(notations[0], first, text);
				// Whichever is found first, it finds all the others.
				for (const other of texts) {
					assert.ok(notations.includes(comparable(other)), `${text}: ${other}`);
				}
			}
		});
	}

	test("jiný účet s jiným předčíslím není stejný", () => {
		assert.ok(
			!notationsOf("account", "19-2000145399/0800").includes("2000145399/0800"),
		);
	});
});
