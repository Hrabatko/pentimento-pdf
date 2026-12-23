// Objects nothing refers to are removed before writing to disk (code review
// 2026-12-21): the old text of a rewritten line and the content of a deleted
// page must not stay hidden in the saved file.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	decodePDFRawStream,
	PDFDocument,
	PDFName,
	PDFRawStream,
	PDFStream,
} from "@cantoo/pdf-lib";
import { deletePages } from "../../../src/core/pdf-editing.ts";
import { withoutUnusedObjects } from "../../../src/core/unused-objects.ts";
import { DATA_FILES, TEXT_EDIT } from "../../data/test-data.ts";
import { unusedInFile } from "../../support/unused-in-file.ts";
import { dataFile, pdfJsText, replace, value } from "../text/helpers.ts";

/** How many streams in the whole file (also unused ones) contain the text. */
async function streamsWith(bytes: Uint8Array, text: string): Promise<number> {
	// The test file writes text as hex strings (<496E…> Tj), the app in lower case.
	const needle = Buffer.from(text, "latin1").toString("hex");
	const doc = await PDFDocument.load(bytes, { updateMetadata: false });
	let found = 0;
	for (const [, object] of doc.context.enumerateIndirectObjects()) {
		if (object instanceof PDFStream) {
			const data =
				object instanceof PDFRawStream
					? decodePDFRawStream(object).decode()
					: object.getContents();
			if (Buffer.from(data).toString("latin1").toLowerCase().includes(needle)) {
				found++;
			}
		}
	}
	return found;
}

async function pageCount(bytes: Uint8Array): Promise<number> {
	return (await PDFDocument.load(bytes)).getPageCount();
}

describe("úklid nepoužitých objektů před uložením", () => {
	it("po přepsání řádku starý text v uloženém souboru není ani skrytý (006)", async () => {
		const bytes = await dataFile(DATA_FILES.textEdit);
		assert.equal(await streamsWith(bytes, "2026-001"), 1);
		const edited = await replace(
			bytes,
			0,
			TEXT_EDIT.page1.title,
			"Invoice 2026-002",
		);
		assert.notDeepEqual(await unusedInFile(edited.bytes), []);
		const saved = value(await withoutUnusedObjects(edited.bytes));
		assert.deepEqual(await unusedInFile(saved), []);
		assert.equal(await streamsWith(saved, "2026-001"), 0);
		assert.equal(await streamsWith(saved, "2026-002"), 1);
		assert.match(await pdfJsText(saved, 1), /Invoice 2026-002/);
	});

	it("velmi dlouhé pole v souboru uložení nezastaví (revize 2026-12-23)", async () => {
		const doc = await PDFDocument.create();
		doc.addPage();
		doc.catalog.set(
			PDFName.of("Zkouska"),
			doc.context.obj(new Array<number>(200_000).fill(0)),
		);
		const bytes = await doc.save();
		const saved = value(await withoutUnusedObjects(bytes));
		assert.equal(await pageCount(saved), 1);
	});

	it("po smazání stránky její obsah v uloženém souboru není (003)", async () => {
		const bytes = await dataFile(DATA_FILES.textEdit);
		const deletedText = TEXT_EDIT.page3.rotated;
		assert.equal(await streamsWith(bytes, deletedText), 1);
		const deleted = value(await deletePages(bytes, [2]));
		const saved = value(await withoutUnusedObjects(deleted));
		assert.deepEqual(await unusedInFile(saved), []);
		assert.equal(await streamsWith(saved, deletedText), 0);
		assert.equal(await pageCount(saved), (await pageCount(bytes)) - 1);
	});

	it("dokument bez nepoužitých objektů se vrátí beze změny", async () => {
		const doc = await PDFDocument.create();
		doc.addPage().drawText("Strana 1", { x: 50, y: 700 });
		// Without object streams (after loading those would be unused, see above).
		const bytes = await doc.save({ useObjectStreams: false });
		assert.equal(value(await withoutUnusedObjects(bytes)), bytes);
	});

	it("testovací PDF: úklid nezmění stránky ani text a nic nepoužitého nezůstane", async () => {
		const names = Object.values(DATA_FILES).filter(
			(name) =>
				name !== DATA_FILES.password &&
				name !== DATA_FILES.corrupted &&
				name !== DATA_FILES.notPdf,
		);
		for (const name of names) {
			const bytes = await dataFile(name);
			const cleaned = value(await withoutUnusedObjects(bytes));
			const count = await pageCount(bytes);
			assert.equal(await pageCount(cleaned), count, name);
			// All pages; of the 200-page document a few.
			const pages =
				count > 20
					? [1, Math.ceil(count / 2), count]
					: Array.from({ length: count }, (_, i) => i + 1);
			for (const page of pages) {
				assert.equal(
					await pdfJsText(cleaned, page),
					await pdfJsText(bytes, page),
					`${name}, strana ${page}`,
				);
			}
			assert.deepEqual(await unusedInFile(cleaned), [], name);
		}
	});
});
