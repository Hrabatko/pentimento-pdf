// Finding Z-062: a character that no font of the app has (an arrow, a tick)
// used to be written as an empty box without a word. Now the text isn't
// written, the app says why and the user gets the field back with the text.
import { DATA_FILES, TEXT_EDIT } from "../data/test-data.ts";
import { PARAGRAPHS, plain } from "../support/paragraph-document.ts";
import { expectSameInWindows } from "../support/windows-reader.ts";
import {
	fsState,
	readSimulatedFile,
	seedFile,
	setNextOpen,
} from "./fs-mock.ts";
import {
	asksWhenClosing,
	expectOpened,
	gotoApp,
	openViaPicker,
} from "./helpers.ts";
import { numberedPdf, pageTexts } from "./pdf-inspect.ts";
import { expect, type Locator, type Page, test } from "./test.ts";

const NAME = DATA_FILES.textEdit;

const message = (page: Page) => page.locator("#message-text");
const lineField = (page: Page) => page.getByLabel("Upravit řádek textu");
const paragraphField = (page: Page) => page.getByLabel("Upravit odstavec");
const addedField = (page: Page) => page.getByLabel("Upravit přidaný text");
const newTextField = (page: Page) =>
	page.getByLabel("Nový text (Enter = nový řádek, Ctrl+Enter = vložit)");
const editButton = (page: Page) =>
	page.getByRole("button", { name: "Upravit text" });
const addButton = (page: Page) =>
	page.getByRole("button", { name: "Přidat text" });

async function open(page: Page, name: string, pages: number): Promise<void> {
	await gotoApp(page);
	await openViaPicker(page, name);
	await expectOpened(page, name, pages);
	await editButton(page).click();
}

const span = (page: Page, text: string) =>
	page
		.locator('.page[data-page-number="1"] .textLayer span')
		.filter({ hasText: text })
		.first();

async function openLine(page: Page): Promise<void> {
	await open(page, NAME, 5);
	await span(page, TEXT_EDIT.page1.total).dblclick();
	await expect(lineField(page)).toBeFocused();
}

/** An empty place on page 1, still within the window. */
async function emptyPlace(page: Page): Promise<{ x: number; y: number }> {
	const box = await page.locator('.page[data-page-number="1"]').boundingBox();
	return {
		x: (box?.x ?? 0) + (box?.width ?? 0) * 0.2,
		y: (box?.y ?? 0) + Math.max(150, (box?.height ?? 0) * 0.3),
	};
}

async function openNewText(page: Page): Promise<void> {
	await addButton(page).click();
	const { x, y } = await emptyPlace(page);
	await page.mouse.click(x, y);
	await expect(newTextField(page)).toBeFocused();
}

/** The user has the field back with everything typed, and knows why. */
async function expectRefused(
	page: Page,
	field: Locator,
	text: string,
	characters: string,
): Promise<void> {
	await expect(message(page)).toHaveText(
		`Tyto znaky program do dokumentu zapsat neumí: ${characters}. Opravte text v poli, nebo úpravu zrušte klávesou Esc.`,
	);
	await expect(field).toBeFocused();
	await expect(field).toHaveValue(text);
	// The first of the characters is selected: typing replaces it.
	expect(
		await field.evaluate((element) =>
			element instanceof HTMLTextAreaElement ||
			element instanceof HTMLInputElement
				? element.value.slice(
						element.selectionStart ?? 0,
						element.selectionEnd ?? 0,
					)
				: null,
		),
	).toBe(characters.split(" ")[0]);
}

async function savedText(page: Page, name: string = NAME): Promise<string> {
	await expect(page).toHaveTitle(/^\*/);
	await page.keyboard.press("Control+S");
	await expect(page).toHaveTitle(`${name} – Pentimento PDF`);
	const bytes = (await readSimulatedFile(page, name)) ?? new Uint8Array();
	await expectSameInWindows(page, bytes);
	return ((await pageTexts(bytes))[0] ?? "").replace(/\s+/g, " ");
}

test.describe("znak, který nemá žádné písmo (Z-062)", () => {
	test("řádek: nezapíše se, pole se vrátí s textem a po opravě se zapíše", async ({
		page,
	}) => {
		await openLine(page);
		await lineField(page).fill("Total → 990 CZK");
		await lineField(page).press("Enter");
		await expectRefused(page, lineField(page), "Total → 990 CZK", "→");
		await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
		await page.keyboard.type("is");
		await page.keyboard.press("Enter");
		await expect(lineField(page)).toBeHidden();
		await expect(message(page)).toBeHidden();
		expect(await savedText(page)).toContain("Total is 990 CZK");
	});

	test("odstavec: totéž, i po kliknutí mimo pole", async ({ page }) => {
		const name = DATA_FILES.paragraphs;
		await open(page, name, 2);
		const text = plain(PARAGRAPHS.justified);
		const words = text.split(" ");
		await span(page, words.slice(0, 2).join(" ")).dblclick();
		await expect(paragraphField(page)).toBeFocused();
		await expect(paragraphField(page)).toHaveValue(text);
		const typed = `${words[0]} ✓ ${words.slice(1).join(" ")} →`;
		await paragraphField(page).fill(typed);
		const box = await page.locator('.page[data-page-number="1"]').boundingBox();
		await page.mouse.click((box?.x ?? 0) + 5, (box?.y ?? 0) + 5);
		await expectRefused(page, paragraphField(page), typed, "✓ →");
		await paragraphField(page).fill(
			typed.replace("✓", "ano").replace("→", "ne"),
		);
		await page.keyboard.press("Control+Enter");
		await expect(paragraphField(page)).toBeHidden();
		await expect(
			message(page).filter({ hasText: "zapsat neumí" }),
		).toBeHidden();
		const saved = await savedText(page, name);
		expect(saved).toContain(`${words[0]} ano ${words[1]}`);
	});

	test("nový text: pole se vrátí i s formátem; po vložení totéž u jeho úpravy", async ({
		page,
	}) => {
		await open(page, NAME, 5);
		await openNewText(page);
		await page.keyboard.press("Control+B");
		await page.keyboard.type("Jan 😀\nPraha");
		await page.keyboard.press("Control+Enter");
		await expectRefused(page, newTextField(page), "Jan 😀\nPraha", "😀");
		await expect(page.getByRole("button", { name: /^Tučné/ })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await expect(addButton(page)).toHaveAttribute("aria-pressed", "false");
		await page.keyboard.type("Novák");
		await page.keyboard.press("Control+Enter");
		await expect(newTextField(page)).toBeHidden();
		await expect(message(page)).toBeHidden();

		await span(page, "Praha").dblclick();
		await expect(addedField(page)).toHaveValue("Jan Novák\nPraha");
		await addedField(page).fill("Jan Novák\nPraha ✓");
		await page.keyboard.press("Control+Enter");
		await expectRefused(page, addedField(page), "Jan Novák\nPraha ✓", "✓");
		await page.keyboard.type("7");
		await page.keyboard.press("Control+Enter");
		await expect(addedField(page)).toBeHidden();
		expect(await savedText(page)).toMatch(/Jan Novák Praha 7/);
	});

	test("Esc úpravu zruší, hláška zmizí a dokument se nezmění", async ({
		page,
	}) => {
		await openLine(page);
		await lineField(page).fill("Total →");
		await lineField(page).press("Enter");
		await expectRefused(page, lineField(page), "Total →", "→");
		expect(await asksWhenClosing(page)).toBe(true);
		await page.keyboard.press("Escape");
		await expect(lineField(page)).toBeHidden();
		await expect(message(page)).toBeHidden();
		await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
		expect(await asksWhenClosing(page)).toBe(false);
		// Everything works as before.
		await span(page, TEXT_EDIT.page1.total).dblclick();
		await expect(lineField(page)).toHaveValue(TEXT_EDIT.page1.total);
	});

	test("uložení počká: bez toho textu se dokument neuloží", async ({
		page,
	}) => {
		await openLine(page);
		await lineField(page).fill("Invoice total");
		await lineField(page).press("Enter");
		await expect(page).toHaveTitle(/^\*/);
		await span(page, TEXT_EDIT.page1.title).dblclick();
		await lineField(page).fill("Invoice ✓");
		await page.keyboard.press("Control+S");
		await expectRefused(page, lineField(page), "Invoice ✓", "✓");
		// The button as well, by a real mouse.
		await page.locator("#save-button").click();
		await expectRefused(page, lineField(page), "Invoice ✓", "✓");
		await expect(page).toHaveTitle(/^\*/);
		expect(await fsState(page, "writes")).toEqual([]);
		await page.keyboard.type("2026");
		expect(await savedText(page)).toMatch(/Invoice 2026.*Invoice total/);
	});

	test("jiná tlačítka ani otevření souboru rozepsaný text nezahodí", async ({
		page,
	}) => {
		await openLine(page);
		await lineField(page).fill("Nový řádek");
		await lineField(page).press("Enter");
		await expect(page).toHaveTitle(/^\*/);
		await span(page, TEXT_EDIT.page1.title).dblclick();
		const typed = "Invoice ✓";
		await lineField(page).fill(typed);
		for (const button of [
			"#edit-text-button",
			"#add-text-button",
			"#undo-button",
			"#rotate-right",
		]) {
			await page.locator(button).click();
			await expectRefused(page, lineField(page), typed, "✓");
			await expect(editButton(page)).toHaveAttribute("aria-pressed", "true");
			await expect(addButton(page)).toHaveAttribute("aria-pressed", "false");
		}
		// Undo and turning the page didn't happen.
		await expect(span(page, "Nový řádek")).toBeVisible();

		await seedFile(page, "jiny.pdf", await numberedPdf(2));
		await setNextOpen(page, ["jiny.pdf"]);
		await page.keyboard.press("Control+O");
		await expectRefused(page, lineField(page), typed, "✓");
		await expect(page).toHaveTitle(/^\*/);

		await page.keyboard.press("Escape");
		await page.locator("#undo-button").click();
		await expect(span(page, TEXT_EDIT.page1.total)).toBeVisible();
	});
});
