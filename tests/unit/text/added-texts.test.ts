// Spec 020, batch 3 – moving and deleting added text.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { degrees, PDFDocument } from "@cantoo/pdf-lib";
import {
	addText,
	DEFAULT_TEXT_FORMAT,
} from "../../../src/core/text/add-text.ts";
import {
	listAddedTexts,
	moveAddedText,
	removeAddedText,
} from "../../../src/core/text/added-texts.ts";
import { replaceTextLine } from "../../../src/core/text/text-edit.ts";
import { find, lines, loadFallback, pdfJsText, value } from "./helpers.ts";

/** A page with original text and two added texts (a, b). */
async function withAdded(rotation = 0): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const page = doc.addPage([595, 842]);
	page.setRotation(degrees(rotation));
	page.drawText("Puvodni text", { x: 50, y: 750, size: 12 });
	let bytes: Uint8Array = await doc.save();
	for (const [id, text, y] of [
		["a", "Jan Novák", 700],
		["b", "Praha", 650],
	] as const) {
		bytes = value(
			await addText(
				bytes,
				{ pageIndex: 0, at: [100, y], text, format: DEFAULT_TEXT_FORMAT, id },
				loadFallback,
			),
		).bytes;
	}
	return bytes;
}

const close = (a: number, b: number) =>
	assert.ok(Math.abs(a - b) < 1, `${a} ≠ ${b}`);

describe("přidaný text: najít, přesunout, smazat (020)", () => {
	it("najde přidané texty stránky s jejich obdélníky (ne původní text)", async () => {
		const texts = value(await listAddedTexts(await withAdded(), 0));
		assert.deepEqual(
			texts.map((t) => t.id),
			["a", "b"],
		);
		close(texts[0]?.box[0] ?? 0, 100);
		close(texts[0]?.box[3] ?? 0, 700);
	});

	it("přesun posune jen ten text; původní obsah a druhý text zůstanou", async () => {
		const bytes = await withAdded();
		const moved = value(await moveAddedText(bytes, 0, "a", 50, -20));
		const all = await lines(moved.bytes, 0);
		close(find(all, "Jan Novák").bbox[0], 150);
		close(find(all, "Praha").bbox[0], 100);
		close(find(all, "Puvodni text").bbox[0], 50);
		close((moved.newBox?.[0] ?? 0) - moved.oldBox[0], 50);
		// A second move adds up (one translation, not stacked).
		assert.equal(moved.placement?.offPage, false);
		// Partly out of the page (Z-040).
		const out = value(await moveAddedText(moved.bytes, 0, "a", 400, 0));
		assert.equal(out.placement?.offPage, true);
		const again = value(await moveAddedText(moved.bytes, 0, "a", 10, 0));
		close(find(await lines(again.bytes, 0), "Jan Novák").bbox[0], 160);
		const texts = value(await listAddedTexts(again.bytes, 0));
		close(texts.find((t) => t.id === "a")?.box[0] ?? 0, 160);
	});

	it("smazání odstraní jen ten text", async () => {
		const removed = value(await removeAddedText(await withAdded(), 0, "a"));
		const text = await pdfJsText(removed.bytes, 1);
		assert.doesNotMatch(text, /Jan Novák/);
		assert.match(text, /Praha/);
		assert.match(text, /Puvodni text/);
		assert.equal(removed.newBox, null);
		assert.deepEqual(
			value(await listAddedTexts(removed.bytes, 0)).map((t) => t.id),
			["b"],
		);
	});

	it("po úpravě řádku dvojklikem (006) jde text pořád přesunout i smazat", async () => {
		const bytes = await withAdded();
		const line = find(await lines(bytes, 0), "Jan Novák");
		const edited = value(
			await replaceTextLine(
				bytes,
				0,
				line.index,
				"Jana Nováková",
				loadFallback,
			),
		).bytes;
		const moved = value(await moveAddedText(edited, 0, "a", 0, -100));
		close(
			find(await lines(moved.bytes, 0), "Jana Nováková").bbox[1],
			line.bbox[1] - 100,
		);
		const removed = value(await removeAddedText(moved.bytes, 0, "a"));
		assert.doesNotMatch(await pdfJsText(removed.bytes, 1), /Nováková/);
		assert.match(await pdfJsText(removed.bytes, 1), /Puvodni text/);
	});

	it("neznámý text = chyba, dokument se nezmění", async () => {
		const result = await moveAddedText(await withAdded(), 0, "x", 1, 1);
		assert.deepEqual(result, { ok: false, error: { kind: "no-such-line" } });
	});
});
