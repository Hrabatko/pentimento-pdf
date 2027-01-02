// Specs 006, 018, 020 – choosing a word by a double click in an open field
// (reported by the owner 2027-01-02).
import type { Locator } from "@playwright/test";
import { DATA_FILES, TEXT_EDIT } from "../data/test-data.ts";
import { expectOpened, gotoApp, openViaPicker } from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

const lineField = (page: Page) => page.getByLabel("Upravit řádek textu");
const paragraphField = (page: Page) => page.getByLabel("Upravit odstavec");
const addedField = (page: Page) => page.getByLabel("Upravit přidaný text");
const newField = (page: Page) =>
	page.getByLabel("Nový text (Enter = nový řádek, Ctrl+Enter = vložit)");
const span = (page: Page, text: string) =>
	page
		.locator('.page[data-page-number="1"] .textLayer span')
		.filter({ hasText: text })
		.first();

async function openForEditing(
	page: Page,
	name: string,
	pages: number,
): Promise<void> {
	await gotoApp(page);
	await openViaPicker(page, name);
	await expectOpened(page, name, pages);
	await page.getByRole("button", { name: "Upravit text" }).click();
}

/** Clicks into the middle of a word on the first row of the field. */
async function clickWord(
	page: Page,
	field: Locator,
	word: string,
	clickCount = 2,
): Promise<void> {
	await expect(field).toBeFocused();
	const along = await field.evaluate((element, wanted) => {
		const input = element as HTMLInputElement | HTMLTextAreaElement;
		const style = getComputedStyle(input);
		const context = document.createElement("canvas").getContext("2d");
		const at = input.value.indexOf(wanted);
		if (context === null || at < 0) {
			throw new Error(`V poli není „${wanted}“.`);
		}
		context.font = style.font;
		const width = (text: string) => context.measureText(text).width;
		return (
			Number.parseFloat(style.borderLeftWidth) +
			Number.parseFloat(style.paddingLeft) +
			width(input.value.slice(0, at)) +
			width(wanted) / 2
		);
	}, word);
	const box = await field.boundingBox();
	const row = await field.evaluate((element) =>
		element instanceof HTMLTextAreaElement
			? Number.parseFloat(getComputedStyle(element).fontSize)
			: element.getBoundingClientRect().height,
	);
	await page.mouse.click((box?.x ?? 0) + along, (box?.y ?? 0) + row / 2, {
		clickCount,
	});
}

const selected = (field: Locator): Promise<string> =>
	field.evaluate((element) => {
		const { value, selectionStart, selectionEnd } = element as
			| HTMLInputElement
			| HTMLTextAreaElement;
		return value.slice(selectionStart ?? 0, selectionEnd ?? 0);
	});

test.describe("dvojklik v otevřeném poli označí slovo", () => {
	test("řádek: označené slovo se přepíše psaním; trojklik označí celý řádek", async ({
		page,
	}) => {
		await openForEditing(page, DATA_FILES.textEdit, 5);
		await span(page, TEXT_EDIT.page1.total).dblclick();
		const field = lineField(page);
		await clickWord(page, field, "1250");
		// Without the space Windows adds: the number typed over mustn't join "CZK".
		expect(await selected(field)).toBe("1250");
		await page.keyboard.type("1300");
		await expect(field).toHaveValue(
			TEXT_EDIT.page1.total.replace("1250", "1300"),
		);
		await clickWord(page, field, "1300", 3);
		expect(await selected(field)).toBe(await field.inputValue());
		await page.keyboard.press("Enter");
		await expect(span(page, "1300")).toBeVisible();
	});

	test("odstavec", async ({ page }) => {
		await openForEditing(page, DATA_FILES.paragraphs, 2);
		await span(page, "Poskytovatel se").dblclick();
		const field = paragraphField(page);
		await clickWord(page, field, "Poskytovatel");
		expect(await selected(field)).toBe("Poskytovatel");
	});

	test("nový text a jeho pozdější úprava, i velikost písma v liště", async ({
		page,
	}) => {
		await openForEditing(page, DATA_FILES.textEdit, 5);
		await page.getByRole("button", { name: "Přidat text" }).click();
		const box = await page.locator('.page[data-page-number="1"]').boundingBox();
		await page.mouse.click(
			(box?.x ?? 0) + (box?.width ?? 0) * 0.2,
			(box?.y ?? 0) + Math.max(150, (box?.height ?? 0) * 0.3),
		);
		await expect(newField(page)).toBeFocused();
		await page.keyboard.type("Jana Malá Nováková\nBrno");
		await clickWord(page, newField(page), "Malá");
		expect(await selected(newField(page))).toBe("Malá");
		const size = page.getByRole("combobox", { name: "Velikost písma (body)" });
		await size.dblclick();
		expect(await selected(size)).toBe(await size.inputValue());
		await page.keyboard.press("Control+Enter");

		await span(page, "Jana Malá").dblclick();
		await clickWord(page, addedField(page), "Malá");
		expect(await selected(addedField(page))).toBe("Malá");
	});
});
