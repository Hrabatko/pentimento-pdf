import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { walkNumbers } from "../../../scripts/random-walk.ts";
import { Random } from "../../support/random.ts";

describe("náhodné klikání", () => {
	it("stejné číslo dá vždy stejný postup, jiné číslo jiný", () => {
		const numbers = (seed: number) => {
			const random = new Random(seed);
			return Array.from({ length: 20 }, () => random.whole(0, 99));
		};
		assert.deepEqual(numbers(7), numbers(7));
		assert.notDeepEqual(numbers(7), numbers(8));
		assert.ok(numbers(7).every((n) => n >= 0 && n <= 99));
	});

	it("příkaz: nové procházky, jejich počet, zopakování jedné, nesmysl", () => {
		assert.equal(walkNumbers([], 5000)?.length, 20);
		assert.deepEqual(walkNumbers(["3"], 5000), [5000, 5001, 5002]);
		assert.deepEqual(walkNumbers(["opakovat", "1234"], 5000), [1234]);
		for (const wrong of ["0", "-2", "abc", "1.5", "5000", "opakovat"]) {
			assert.equal(walkNumbers([wrong], 5000), null);
		}
	});
});
