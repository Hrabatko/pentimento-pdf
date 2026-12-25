// A page whose own content leaves "q" open or has an extra "Q" (finding
// Z-008): what the app adds (text, a signature, recognised text) must still
// land where it belongs. Every content below leaves the page at half its size
// for whatever is drawn after it without protection.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PDFArray, PDFDocument, PDFName } from "@cantoo/pdf-lib";
import { addTextLayer } from "../../../src/core/ocr/text-layer.ts";
import { isolatePageContent } from "../../../src/core/page-isolation.ts";
import { placeSignature } from "../../../src/core/signature/signature-pdf.ts";
import { addText } from "../../../src/core/text/add-text.ts";
import { listTextLines } from "../../../src/core/text/text-edit.ts";
import { DEFAULT_TEXT_FORMAT } from "../../../src/core/text/text-format.ts";
import { find, lines, loadFallback, pageWith, value } from "./helpers.ts";

const LEFT_OPEN = {
	"transformace a neuzavřené q": "0.5 0 0 0.5 0 0 cm q",
	"tři neuzavřená q": "q 0.5 0 0 0.5 0 0 cm q q",
	"přebytečné Q": "Q 0.5 0 0 0.5 0 0 cm",
	"přebytečná Q a neuzavřené q": "Q Q 0.5 0 0 0.5 0 0 cm q",
} as const;

// A 1 × 1 pixel PNG.
const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	"base64",
);

const rounded = (numbers: readonly number[] | undefined): number[] =>
	(numbers ?? []).map(Math.round);

for (const [name, content] of Object.entries(LEFT_OPEN)) {
	describe(`stránka s obsahem, který neuklidí stav: ${name}`, () => {
		const source = (): Promise<Uint8Array> =>
			pageWith(`${content} BT /F1 12 Tf 50 300 Td (Own) Tj ET`);

		it("přidaný text je na svém místě a ve své velikosti", async () => {
			const added = value(
				await addText(
					await source(),
					{
						id: "a",
						pageIndex: 0,
						text: "Added",
						at: [100, 200],
						format: { ...DEFAULT_TEXT_FORMAT, size: 20 },
					},
					loadFallback,
				),
			);
			const line = find(await lines(added.bytes, 0), "Added");
			assert.equal(Math.round(line.fontSize), 20);
			assert.equal(Math.round(line.bbox[0]), 100);
		});

		it("rozpoznaný text je na svém místě", async () => {
			const result = value(
				await addTextLayer(
					await source(),
					[
						{
							pageIndex: 0,
							words: [
								{
									text: "Word",
									box: [100, 200, 160, 220],
								},
							],
						},
					],
					await loadFallback(DEFAULT_TEXT_FORMAT.style),
				),
			);
			const line = (await lines(result, 0)).find((l) =>
				l.text.startsWith("Word"),
			);
			assert.equal(Math.round(line?.bbox[0] ?? 0), 100);
		});

		it("podpis je na svém místě a ve své velikosti", async () => {
			const result = value(
				await placeSignature(
					await source(),
					{
						id: "s",
						pageIndex: 0,
						box: [100, 200, 180, 240],
						rotation: 0,
					},
					PNG,
				),
			);
			const page = value(await listTextLines(result.bytes, 0));
			assert.deepEqual(rounded(page.imageAreas[0]), [100, 200, 180, 240]);
		});
	});
}

describe("prázdná stránka bez obsahu (Z-013)", () => {
	const empty = async (contents: "chybí" | "prázdné pole") => {
		const doc = await PDFDocument.create();
		const page = doc.addPage([400, 400]);
		page.node.delete(PDFName.of("Contents"));
		if (contents === "prázdné pole") {
			page.node.set(PDFName.of("Contents"), PDFArray.withContext(doc.context));
		}
		return doc.save();
	};

	for (const contents of ["chybí", "prázdné pole"] as const) {
		it(`obsah ${contents}: nic zbytečného nevznikne`, async () => {
			const doc = await PDFDocument.load(await empty(contents));
			const before = doc.context.enumerateIndirectObjects().length;
			isolatePageContent(doc.getPage(0));
			assert.equal(doc.context.enumerateIndirectObjects().length, before);
		});

		it(`obsah ${contents}: přidané texty jsou na svém místě`, async () => {
			let bytes: Uint8Array = await empty(contents);
			for (const [id, y] of [
				["Prvni", 300],
				["Druhy", 200],
			] as const) {
				bytes = value(
					await addText(
						bytes,
						{
							id,
							pageIndex: 0,
							text: id,
							at: [100, y],
							format: DEFAULT_TEXT_FORMAT,
						},
						loadFallback,
					),
				).bytes;
			}
			const found = await lines(bytes, 0);
			assert.equal(Math.round(find(found, "Prvni").bbox[0]), 100);
			assert.equal(Math.round(find(found, "Druhy").bbox[0]), 100);
		});
	}
});
