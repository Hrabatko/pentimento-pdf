// The check of saved files by the Windows PDF reader
// (tests/support/windows-reader.ts) itself: it must notice a difference,
// otherwise it would guard nothing. The check is used in the tests that save
// files (text, images, signature, recognised text, random walks).
import { readFile } from "node:fs/promises";
import { PDFDict, PDFDocument, PDFName } from "@cantoo/pdf-lib";
import { DATA_FILES, TEXT_EDIT } from "../data/test-data.ts";
import {
	ALLOWED_DIFFERENCE,
	differenceInWindows,
	drawInWindows,
	expectSameInWindows,
} from "../support/windows-reader.ts";
import {
	dataFile,
	expectOpened,
	gotoApp,
	openBytes,
	openViaPicker,
} from "./helpers.ts";
import { expect, test } from "./test.ts";

const load = async (name: string) =>
	new Uint8Array(await readFile(dataFile(name)));

test("stejný dokument: rozdíl proti čtečce Windows je hluboko pod hranicí", async ({
	page,
}) => {
	await gotoApp(page);
	await openViaPicker(page, DATA_FILES.textEdit);
	await expectOpened(page, DATA_FILES.textEdit, 5);
	const [first] = await drawInWindows(await load(DATA_FILES.textEdit));
	await expect
		.poll(() => differenceInWindows(page, 1, first ?? Buffer.alloc(0)))
		.toBeLessThan(ALLOWED_DIFFERENCE / 2);
});

test("jediný přepsaný řádek čtečka Windows pozná", async ({ page }) => {
	await gotoApp(page);
	await openViaPicker(page, DATA_FILES.textEdit);
	await expectOpened(page, DATA_FILES.textEdit, 5);
	const [original] = await drawInWindows(await load(DATA_FILES.textEdit));
	// The app shows the edited page, Windows the original one.
	await page.locator("#edit-text-button").click();
	await page
		.locator('.page[data-page-number="1"] .textLayer span')
		.filter({ hasText: TEXT_EDIT.page1.total })
		.first()
		.dblclick();
	const field = page.getByLabel("Upravit řádek textu");
	await field.fill("X");
	await field.press("Enter");
	await expect(page).toHaveTitle(/^\*/);
	await expect
		.poll(() => differenceInWindows(page, 1, original ?? Buffer.alloc(0)))
		.toBeGreaterThan(ALLOWED_DIFFERENCE);
});

test("vyplněná pole a komentáře vypadají stejně jako ve čtečce Windows (023)", async ({
	page,
}) => {
	const doc = await PDFDocument.load(await load(DATA_FILES.formAndComments));
	// Every program has its own icon of a note.
	const comments = doc.getPage(1).node.Annots();
	const icon = comments
		?.asArray()
		.findIndex(
			(item) =>
				doc.context.lookup(item, PDFDict).get(PDFName.of("Subtype")) ===
				PDFName.of("Text"),
		);
	expect(icon).toBeGreaterThanOrEqual(0);
	comments?.remove(icon ?? 0);
	const bytes = await doc.save({ updateFieldAppearances: false });
	await gotoApp(page);
	await openBytes(page, "formular.pdf", bytes);
	await expectOpened(page, "formular.pdf", 3);
	await expectSameInWindows(page, bytes);
});

test("poškozený soubor čtečka Windows odmítne", async () => {
	await expect(
		drawInWindows(await load(DATA_FILES.corrupted)),
	).rejects.toThrow();
});
