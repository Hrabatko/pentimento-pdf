// Commands written tightly one after another without spaces (T*[(a)]TJ), the
// way e.g. Ghostscript writes them. What the app writes among them must not
// join with its neighbour into a command no reader knows (027, manual test
// 2026-12-25: Adobe Reader said "An error exists on this page").
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { patternOf } from "../../../src/core/hiding/patterns.ts";
import { applyEdits } from "../../../src/core/text/content-writer.ts";
import { contractDocument } from "../../support/contract.ts";
import { copyOf, item } from "../../support/hiding.ts";
import {
	contentProblems,
	writtenTightly,
} from "../../support/sound-content.ts";
import { dataFile, find, lines, pageWith, replace, value } from "./helpers.ts";

const bytesOf = (text: string): Uint8Array => Buffer.from(text, "latin1");
const written = (
	content: string,
	...edits: Parameters<typeof applyEdits>[1]
): string =>
	Buffer.from(applyEdits(bytesOf(content), edits)).toString("latin1");

/** Rows moved to by T* right before their text. */
const TIGHT_ROWS =
	"q BT/F1 12 Tf 14 TL 1 0 0 1 50 300 Tm[(First row)]TJ T*[(Second row)]TJ T*" +
	"[(Third)-300(row)]TJ T*(Fourth row)Tj ET Q";

describe("příkazy zapsané těsně za sebou", () => {
	test("nový zápis se neslepí s příkazem před sebou ani za sebou", () => {
		assert.equal(
			written("T*[(a)]TJ", { start: 2, end: 9, text: "ET q" }),
			"T*\nET q",
		);
		assert.equal(written("(a)Tj q", { start: 0, end: 6, text: "ET" }), "ET\nq");
		assert.equal(
			written("T*[(a)]TJ ET", { start: 2, end: 10, text: "" }),
			"T*\nET",
		);
		assert.equal(
			written("T*[(a)]TJ", { start: 2, end: 9, text: "(b)Tj" }),
			"T*(b)Tj",
		);
		// Two edits right next to each other.
		assert.equal(
			written(
				"(a)Tj(b)Tj",
				{ start: 0, end: 5, text: "ET" },
				{ start: 5, end: 10, text: "BT" },
			),
			"ET\nBT",
		);
	});

	test("přísná kontrola slepené příkazy pozná", async () => {
		assert.deepEqual(
			await contentProblems(
				await pageWith("BT /F1 12 Tf T*ET q BT (a) Tj ET Q"),
			),
			[
				"strana 1: neznámý příkaz T*ET (0)",
				"strana 1: q mezi BT a ET",
				"strana 1: BT mezi BT a ET",
				"strana 1: Q mezi BT a ET",
				"strana 1: neuzavřené BT",
			],
		);
	});

	for (const row of ["First row", "Second row", "Third row", "Fourth row"]) {
		test(`řádek „${row}“ jde přepsat, smazat i skrýt`, async () => {
			const bytes = await pageWith(TIGHT_ROWS);
			for (const text of ["New text", "Žluťoučký", ""]) {
				// "replace" checks the commands of the page.
				const { bytes: edited } = await replace(bytes, 0, row, text);
				const after = await lines(edited, 0);
				if (text !== "") {
					const [x, y] = find(await lines(bytes, 0), row).bbox;
					const [newX, newY] = find(after, text).bbox;
					assert.ok(
						Math.abs(newX - x) < 0.5 && Math.abs(newY - y) < 0.5,
						`„${text}“ je na [${newX}, ${newY}] místo [${x}, ${y}]`,
					);
				}
				assert.deepEqual(
					after.map((line) => line.text).sort(),
					["First row", "Second row", "Third row", "Fourth row", text]
						.filter((each) => each !== row && each !== "")
						.sort(),
				);
			}
			const copy = value(await copyOf(bytes, [item("other", row)]));
			assert.deepEqual(copy.texts, [
				["First row", "Second row", "Third row", "Fourth row"]
					.map((each) => (each === row ? "[ŠTÍTEK]" : each))
					.join("\n"),
			]);
		});
	}

	test("každý řádek smlouvy a ukázkových dokumentů jde přepsat i skrýt", async () => {
		const documents = [
			await (await contractDocument()).save(),
			await dataFile("upravy-textu.pdf"),
			await dataFile("casti-radku.pdf"),
		];
		for (const document of documents) {
			const bytes = await writtenTightly(document);
			for (const { text, notEditable } of await lines(bytes, 0)) {
				if (notEditable === null) {
					await replace(bytes, 0, text, "Nový text");
				}
				if (patternOf("other", text) !== null) {
					value(await copyOf(bytes, [item("other", text)]));
				}
			}
		}
	});
});
