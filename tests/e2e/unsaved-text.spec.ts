// Specs 006, 017 and 020: text still being typed into an open field counts as
// an unsaved change. Saving takes it along and closing asks about it (code
// review 2026-12-23: Ctrl+S ignored the open field and the text was lost).
import { DATA_FILES, TEXT_EDIT } from "../data/test-data.ts";
import {
	fsState,
	readSimulatedFile,
	seedFile,
	setNextOpen,
	setNextSave,
} from "./fs-mock.ts";
import {
	asksWhenClosing,
	clickWhileRedrawn,
	expectOpened,
	gotoApp,
	openViaPicker,
	settledBox,
} from "./helpers.ts";
import { numberedPdf, pageTexts } from "./pdf-inspect.ts";
import { expect, type Page, test } from "./test.ts";

const NAME = DATA_FILES.textEdit;
const NEW_LINE = "Total: 990 CZK";

const lineField = (page: Page) => page.getByLabel("Upravit řádek textu");
const newTextField = (page: Page) =>
	page.getByLabel("Nový text (Enter = nový řádek, Ctrl+Enter = vložit)");

async function openForEditing(page: Page): Promise<void> {
	await gotoApp(page);
	await openViaPicker(page, NAME);
	await expectOpened(page, NAME, 5);
	await page.getByRole("button", { name: "Upravit text" }).click();
}

/** Opens the line `text` of page 1 and types `newText` without confirming it. */
async function typeLine(
	page: Page,
	text: string,
	newText: string,
): Promise<void> {
	await page
		.locator('.page[data-page-number="1"] .textLayer span')
		.filter({ hasText: text })
		.first()
		.dblclick();
	await expect(lineField(page)).toBeFocused();
	await lineField(page).fill(newText);
}

async function typeNewText(page: Page, text: string): Promise<void> {
	await page.getByRole("button", { name: "Přidat text" }).click();
	const box = await settledBox(page, () =>
		page.locator('.page[data-page-number="1"]').boundingBox(),
	);
	await page.mouse.click(
		box.x + box.width * 0.2,
		box.y + Math.max(150, box.height * 0.3),
	);
	await expect(newTextField(page)).toBeFocused();
	await page.keyboard.type(text);
}

async function savedFirstPage(
	page: Page,
	name: string = NAME,
): Promise<string> {
	await expect.poll(() => fsState(page, "writes")).toEqual([name]);
	const bytes = await readSimulatedFile(page, name);
	return (await pageTexts(bytes ?? new Uint8Array()))[0] ?? "";
}

test("Ctrl+S s rozepsaným řádkem uloží i rozepsaný text", async ({ page }) => {
	await openForEditing(page);
	await typeLine(page, TEXT_EDIT.page1.total, NEW_LINE);
	await page.keyboard.press("Control+S");
	expect(await savedFirstPage(page)).toContain(NEW_LINE);
	await expect(lineField(page)).toBeHidden();
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
	expect(await asksWhenClosing(page)).toBe(false);
});

test("Ctrl+S s rozepsaným přidaným textem uloží i ten", async ({ page }) => {
	await openForEditing(page);
	await typeNewText(page, "Jan Novak");
	await page.keyboard.press("Control+S");
	expect(await savedFirstPage(page)).toContain("Jan Novak");
	await expect(newTextField(page)).toBeHidden();
	expect(await asksWhenClosing(page)).toBe(false);
});

test("Uložit jako s rozepsaným řádkem uloží i rozepsaný text", async ({
	page,
}) => {
	await openForEditing(page);
	await typeLine(page, TEXT_EDIT.page1.total, NEW_LINE);
	await setNextSave(page, "kopie.pdf");
	await page.keyboard.press("Control+Shift+S");
	expect(await savedFirstPage(page, "kopie.pdf")).toContain(NEW_LINE);
});

test("klik na Uložit hned po psaní změnu uloží", async ({ page }) => {
	await openForEditing(page);
	await typeLine(page, TEXT_EDIT.page1.total, NEW_LINE);
	// A real mouse: Playwright's click() would wait for the inactive button.
	const box = await page.locator("#save-button").boundingBox();
	await page.mouse.click(
		(box?.x ?? 0) + (box?.width ?? 0) / 2,
		(box?.y ?? 0) + (box?.height ?? 0) / 2,
	);
	expect(await savedFirstPage(page)).toContain(NEW_LINE);
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
});

test("zavření s rozepsaným textem se zeptá, s nezměněným polem ne", async ({
	page,
}) => {
	await openForEditing(page);
	await typeLine(page, TEXT_EDIT.page1.total, TEXT_EDIT.page1.total);
	expect(await asksWhenClosing(page)).toBe(false);
	await lineField(page).fill(NEW_LINE);
	expect(await asksWhenClosing(page)).toBe(true);
	// Also right after confirming, while the edit is still being written.
	const whileWriting = await page.evaluate(() => {
		document
			.querySelector(".text-line-editor")
			?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
		const event = new Event("beforeunload", { cancelable: true });
		window.dispatchEvent(event);
		return event.defaultPrevented;
	});
	expect(whileWriting).toBe(true);
	await expect(page).toHaveTitle(/^\*/);
	await page.keyboard.press("Control+Z");
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
	// An empty field for new text holds nothing to lose.
	await typeNewText(page, "");
	expect(await asksWhenClosing(page)).toBe(false);
	await page.keyboard.type("Jan Novak");
	expect(await asksWhenClosing(page)).toBe(true);
	// Esc throws the text away on purpose.
	await page.keyboard.press("Escape");
	expect(await asksWhenClosing(page)).toBe(false);
});

test("otevření jiného souboru rozepsaný řádek potvrdí; zavření se zeptá a Uložit ho uloží", async ({
	page,
}) => {
	await openForEditing(page);
	await seedFile(page, "jiny.pdf", await numberedPdf(2));
	await typeLine(page, TEXT_EDIT.page1.total, NEW_LINE);
	await setNextOpen(page, ["jiny.pdf"]);
	await page.keyboard.press("Control+O");
	await expectOpened(page, "jiny.pdf", 2);
	await page.getByRole("button", { name: `Zavřít ${NAME}` }).click();
	const dialog = page.getByRole("dialog", { name: "Neuložené změny" });
	await dialog.getByRole("button", { name: "Uložit", exact: true }).click();
	await expect(page.locator(".tab-name")).toHaveText(["jiny.pdf"]);
	await expectOpened(page, "jiny.pdf", 2);
	expect(await savedFirstPage(page)).toContain(NEW_LINE);
});

test("Přidat text: kliknutí na stránku, která se po Zpět zrovna překresluje, se neztratí", async ({
	page,
}) => {
	await openForEditing(page);
	await typeLine(page, TEXT_EDIT.page1.total, NEW_LINE);
	await lineField(page).press("Enter");
	await expect(page).toHaveTitle(/^\*/);
	await expect(
		page.locator(".page[data-page-number='1'] canvas"),
	).toBeVisible();
	await clickWhileRedrawn(page, "click", "#add-text-button");
	await page.keyboard.press("Control+Z");
	await expect(newTextField(page)).toBeFocused();
	await page.keyboard.type("Jan Novak");
	await expect(newTextField(page)).toHaveValue("Jan Novak");
});
