// Místa rozpoznaných slov: slovo nesmí ležet přes další (008, 027).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { apart } from "../../../src/core/ocr/word-boxes.ts";

const line = (...words: ReadonlyArray<readonly [number, number]>) =>
	apart(words.map(([x0, x1]) => ({ x0, x1 }))).map(({ x0, x1 }) => [x0, x1]);

describe("místa rozpoznaných slov", () => {
	test("slova, která se nepřekrývají, zůstanou", () => {
		assert.deepEqual(line(), []);
		assert.deepEqual(line([10, 50], [50, 80], [90, 120]), [
			[10, 50],
			[50, 80],
			[90, 120],
		]);
	});

	test("příliš dlouhé slovo skončí na začátku dalšího", () => {
		assert.deepEqual(line([58, 145], [129, 147], [151, 189]), [
			[58, 129],
			[129, 147],
			[151, 189],
		]);
	});

	test("slovo se nezkrátí o víc než polovinu", () => {
		assert.deepEqual(line([58, 145], [70, 190]), [
			[58, 145],
			[145, 190],
		]);
	});

	test("slovo uvnitř jiného a slova v opačném pořadí se nemění", () => {
		assert.deepEqual(line([10, 100], [40, 60]), [
			[10, 100],
			[40, 60],
		]);
		assert.deepEqual(line([50, 90], [10, 60]), [
			[50, 90],
			[10, 60],
		]);
	});
});
