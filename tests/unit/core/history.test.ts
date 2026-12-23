import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	History,
	MAX_UNDO_BYTES,
	MIN_LARGE_UNDO_STEPS,
	MIN_UNDO_STEPS,
} from "../../../src/core/history.ts";

/** A file of the given size, without really taking that much memory. */
function fileOf(byteLength: number): Uint8Array {
	return Object.defineProperty(new Uint8Array(1), "byteLength", {
		value: byteLength,
	});
}

/** How many steps back there are after `edits` edits of a file of this size. */
function stepsBack(byteLength: number, edits: number): number {
	const history = new History(fileOf(byteLength), MIN_UNDO_STEPS, (f) => f);
	for (let i = 0; i < edits; i++) {
		history.push(fileOf(byteLength));
	}
	let steps = 0;
	while (history.undo() !== null) {
		steps++;
	}
	return steps;
}

const MB = 1024 * 1024;

describe("Zpět a znovu", () => {
	it("na začátku nejde nic vrátit ani znovu provést", () => {
		const history = new History("a");
		assert.equal(history.canUndo, false);
		assert.equal(history.canRedo, false);
		assert.equal(history.undo(), null);
		assert.equal(history.redo(), null);
	});

	it("vrací a znovu provádí kroky", () => {
		const history = new History("a");
		history.push("b");
		history.push("c");
		assert.equal(history.undo(), "b");
		assert.equal(history.undo(), "a");
		assert.equal(history.canUndo, false);
		assert.equal(history.redo(), "b");
		assert.equal(history.current, "b");
	});

	it("nová úprava po vrácení zahodí kroky „znovu“", () => {
		const history = new History("a");
		history.push("b");
		history.undo();
		history.push("x");
		assert.equal(history.canRedo, false);
		assert.equal(history.undo(), "a");
	});

	it(`pamatuje si nejméně ${MIN_UNDO_STEPS} kroků`, () => {
		const history = new History(0, 10);
		for (let i = 1; i <= 80; i++) {
			history.push(i);
		}
		let steps = 0;
		while (history.undo() !== null) {
			steps++;
		}
		assert.ok(steps >= MIN_UNDO_STEPS);
		assert.equal(history.current, 80 - steps);
	});

	it("soubor do 20 MB má všech 50 kroků zpět, větší jich má méně, aby nezabral víc než 1 GB (Z-004)", () => {
		assert.equal(stepsBack(20 * MB, 80), MIN_UNDO_STEPS);
		const steps = stepsBack(50 * MB, 80);
		assert.ok(steps < MIN_UNDO_STEPS);
		assert.ok((steps + 1) * 50 * MB <= MAX_UNDO_BYTES);
		assert.ok((steps + 2) * 50 * MB > MAX_UNDO_BYTES, "zahodil víc, než musel");
	});

	it(`i u obrovského souboru zůstane ${MIN_LARGE_UNDO_STEPS} kroků zpět (Z-004)`, () => {
		assert.equal(stepsBack(500 * MB, 80), MIN_LARGE_UNDO_STEPS);
		assert.equal(stepsBack(500 * MB, 4), 4);
	});

	it("po zahození nejstarších kroků vrací ty nejnovější ve správném pořadí (Z-004)", () => {
		const files = Array.from({ length: 30 }, () => fileOf(100 * MB));
		const [first = fileOf(1), ...rest] = files;
		const history = new History(first, MIN_UNDO_STEPS, (f) => f);
		for (const file of rest) {
			history.push(file);
		}
		assert.equal(history.current, files.at(-1));
		assert.equal(history.undo(), files.at(-2));
		assert.equal(history.undo(), files.at(-3));
		assert.equal(history.redo(), files.at(-2));
	});

	it("kroky, které soubor nemění (heslo), se do paměti nepočítají (Z-004)", () => {
		const file = fileOf(500 * MB);
		const history = new History({ file, n: 0 }, MIN_UNDO_STEPS, (s) => s.file);
		for (let n = 1; n <= 30; n++) {
			history.push({ file, n });
		}
		let steps = 0;
		while (history.undo() !== null) {
			steps++;
		}
		assert.equal(steps, 30);
	});
});
