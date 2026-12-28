// Čísla ve formuláři (026): co uživatel napíše, co je v souboru a co je vidět.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	calculationIn,
	commandIn,
	isNumberCheck,
	numberFormatIn,
} from "../../../src/core/forms/field-script.ts";
import {
	editedNumber,
	type NumberFormat,
	numberIn,
	plainNumber,
	readNumber,
	writtenNumber,
} from "../../../src/core/forms/number-format.ts";

function format(script: string): NumberFormat {
	const found = numberFormatIn(script);
	assert.ok(found !== null, script);
	return found;
}

/** "1.234,50 Kč", the way Acrobat writes the script. */
const CROWNS = format('AFNumber_Format(2, 2, 0, 0, " K\\u010d", false);');
const DOLLARS = format('AFNumber_Format(2, 0, 0, 0, "$", true);');
const PERCENT = format("AFPercent_Format(1, 3);");

describe("čtení napsaného čísla (026)", () => {
	for (const [typed, expected] of [
		["1234,5", "1234.5"],
		["1234.5", "1234.5"],
		["1 234,50", "1234.50"],
		["1\u00a0234,50 Kč", "1234.50"],
		["1.234,50", "1234.50"],
		["1.234", "1234"],
		["1.234.567", "1234567"],
		["12.5", "12.5"],
		["-3", "-3"],
		["−3,5", "-3.5"],
		["(3)", "-3"],
		["007", "7"],
		["-0", "0"],
		[",5", "0.5"],
		["5,", "5"],
	] as const) {
		test(`v poli s korunami „${typed}“ je ${expected}`, () => {
			assert.equal(readNumber(typed, CROWNS), expected);
		});
	}

	for (const typed of ["abc", "", "12 34", "1,2,3", "1.23.456", "5 ks", "-"]) {
		test(`„${typed}“ není číslo`, () => {
			assert.equal(readNumber(typed, CROWNS), null);
		});
	}

	test("jediný oddělovač znamená tisíce jen tam, kde ho tak formulář píše", () => {
		assert.equal(readNumber("1,234", DOLLARS), "1234");
		assert.equal(readNumber("1,234", CROWNS), "1.234");
		assert.equal(readNumber("12,5", DOLLARS), "12.5");
		assert.equal(readNumber("$1,234.50", DOLLARS), "1234.50");
	});

	test("procenta jdou napsat i se znakem %", () => {
		assert.equal(readNumber("25 %", PERCENT), "0.25");
		assert.equal(readNumber("0,25", PERCENT), "0.25");
	});

	test("v textu bez předepsaného tvaru se pozná jedno číslo, ne datum", () => {
		assert.equal(numberIn("12 ks"), 12);
		assert.equal(numberIn("1 234,5"), 1234.5);
		assert.equal(numberIn("celkem -7,5 kg"), -7.5);
		assert.equal(numberIn("28. 12. 2026"), null);
		assert.equal(numberIn("nevím"), null);
	});
});

describe("tvar čísla v poli (026)", () => {
	const written = (plain: string, script: string | NumberFormat) =>
		writtenNumber(plain, typeof script === "string" ? format(script) : script)
			.text;

	test("desetinná místa, oddělovač tisíců a měna", () => {
		assert.equal(written("1234.5", CROWNS), "1.234,50 Kč");
		assert.equal(written("1234567", CROWNS), "1.234.567,00 Kč");
		assert.equal(written("999", CROWNS), "999,00 Kč");
		assert.equal(written("0", CROWNS), "0,00 Kč");
		assert.equal(written("1234.5", DOLLARS), "$1,234.50");
		assert.equal(
			written("1234.5", 'AFNumber_Format(0, 1, 0, 0, "", true)'),
			"1235",
		);
		assert.equal(
			written("1234.5", 'AFNumber_Format(1, 4, 0, 0, "", true)'),
			"1'234.5",
		);
		assert.equal(written("0.255", PERCENT), "25,5%");
	});

	test("zaokrouhluje se na posledním místě nahoru, i když to počítač neumí přesně", () => {
		assert.equal(written("1.005", CROWNS), "1,01 Kč");
		assert.equal(written("0.994999", CROWNS), "0,99 Kč");
		assert.equal(written("9.999", CROWNS), "10,00 Kč");
		assert.equal(written(".5", CROWNS), "0,50 Kč");
	});

	test("záporné číslo: minus, závorky nebo červeně", () => {
		assert.equal(written("-3", CROWNS), "-3,00 Kč");
		assert.equal(written("-3", DOLLARS), "-$3.00");
		assert.equal(written("-0.001", CROWNS), "0,00 Kč");
		const shapes = [1, 2, 3].map((style) =>
			writtenNumber("-3", format(`AFNumber_Format(0, 1, ${style}, 0, "", 0)`)),
		);
		assert.deepEqual(shapes, [
			{ text: "3", color: [1, 0, 0] },
			{ text: "(3)" },
			{ text: "(3)", color: [1, 0, 0] },
		]);
	});

	test("co v poli není číslo, zůstane, jak je", () => {
		assert.equal(written("dohodou", CROWNS), "dohodou");
		assert.equal(written("", CROWNS), "");
	});

	test("při psaní je v poli desetinná čárka podle formuláře", () => {
		assert.equal(editedNumber("1234.5", CROWNS), "1234,5");
		assert.equal(editedNumber("1234.5", DOLLARS), "1234.5");
		assert.equal(editedNumber("dohodou", CROWNS), "dohodou");
	});

	test("výsledek výpočtu nemá šum z počítání", () => {
		assert.equal(plainNumber(0.1 + 0.2), "0.3");
		assert.equal(plainNumber(100), "100");
		assert.equal(plainNumber(-0.0000001), "0");
	});
});

describe("příkazy Acrobatu ve formuláři (026)", () => {
	test("výpočet: seznam polí jako pole i jako text", () => {
		const total = { operation: "SUM", sources: ["a", "b.c"] };
		for (const script of [
			'AFSimple_Calculate("SUM", new Array ("a", "b.c"));',
			"AFSimple_Calculate('SUM', ['a', 'b.c'])",
			'  AFSimple_Calculate("SUM", "a, b.c") ;\r\n',
		]) {
			assert.deepEqual(calculationIn(script), total, script);
		}
	});

	test("cokoli navíc je skript, který program nezná", () => {
		for (const script of [
			"",
			"event.value = 5;",
			'AFSimple_Calculate("SUM", new Array("a")); app.alert("x");',
			'AFSimple_Calculate("SUM", new Array(jine()));',
			'AFSimple_Calculate("SUM", new Array());',
			'AFSimple_Calculate("MEDIAN", new Array("a"));',
			'var a = 1; AFSimple_Calculate("SUM", "a");',
			'AFSimple_Calculate("SUM", "a"',
			'AFSimple_Calculate("SUM" "a")',
		]) {
			assert.equal(calculationIn(script), null, script);
		}
		assert.equal(numberFormatIn('AFDate_FormatEx("dd.mm.yyyy");'), null);
		assert.equal(numberFormatIn("AFNumber_Format(2, 9, 0, 0)"), null);
		assert.equal(numberFormatIn("AFNumber_Format(-1, 0, 0, 0)"), null);
		assert.ok(!isNumberCheck('AFDate_KeystrokeEx("dd.mm.yyyy");'));
	});

	test("texty se čtou i se zvláštními znaky", () => {
		assert.deepEqual(commandIn("f(\"a\\\"b\\x41\\n\", '\\'', true, -1.5)"), {
			name: "f",
			args: ['a"bA\n', "'", true, -1.5],
		});
		assert.deepEqual(commandIn("f()"), { name: "f", args: [] });
	});
});
