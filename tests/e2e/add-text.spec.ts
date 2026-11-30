// Spec 020 – adding new text (batch 1: one format).
import { PDFDict, PDFDocument, PDFName } from "@cantoo/pdf-lib";
import { expect, type Page, test } from "@playwright/test";
import { DATA_FILES } from "../data/test-data.ts";
import { readSimulatedFile } from "./fs-mock.ts";
import {
	collectErrors,
	expectOpened,
	gotoApp,
	openViaPicker,
} from "./helpers.ts";
import { pageTexts } from "./pdf-inspect.ts";

const modeButton = (page: Page) =>
	page.getByRole("button", { name: "Upravit text" });
const addButton = (page: Page) =>
	page.getByRole("button", { name: "Přidat text" });
const field = (page: Page) =>
	page.getByLabel("Nový text (Enter = nový řádek, Ctrl+Enter = vložit)");
const firstPage = (page: Page) => page.locator('.page[data-page-number="1"]');

async function openDoc(page: Page): Promise<void> {
	await gotoApp(page);
	await openViaPicker(page, DATA_FILES.textEdit);
	await expectOpened(page, DATA_FILES.textEdit, 5);
}

/** Turns on Add text and clicks into the bottom part of page 1. */
async function clickToAdd(page: Page): Promise<void> {
	await modeButton(page).click();
	await addButton(page).click();
	await expect(addButton(page)).toHaveAttribute("aria-pressed", "true");
	const box = await firstPage(page).boundingBox();
	await page.mouse.click(
		(box?.x ?? 0) + (box?.width ?? 0) * 0.2,
		(box?.y ?? 0) + 150,
	);
	await expect(field(page)).toBeFocused();
}

async function saveAndReadTexts(page: Page): Promise<string[]> {
	await page.keyboard.press("Control+S");
	await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
	const bytes = await readSimulatedFile(page, DATA_FILES.textEdit);
	expect(bytes).not.toBeNull();
	return pageTexts(bytes ?? new Uint8Array());
}

test.describe("přidání textu (020)", () => {
	test("tlačítko Přidat text je jen v režimu Upravit text", async ({
		page,
	}) => {
		await openDoc(page);
		await expect(addButton(page)).toBeHidden();
		await modeButton(page).click();
		await expect(addButton(page)).toBeVisible();
		await modeButton(page).click();
		await expect(addButton(page)).toBeHidden();
	});

	test("klik na stránku, psaní, Enter = nový řádek, Ctrl+Enter vloží opravdový text; tlačítko se vypne", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("Jan Novák");
		await page.keyboard.press("Enter");
		await page.keyboard.type("Šťastná 12, Praha");
		await page.keyboard.press("Control+Enter");
		await expect(field(page)).toBeHidden();
		await expect(page).toHaveTitle(`*${DATA_FILES.textEdit} – Pentimento PDF`);
		await expect(addButton(page)).toHaveAttribute("aria-pressed", "false");
		await expect(modeButton(page)).toHaveAttribute("aria-pressed", "true");
		// The new text is in the text layer (search and copy find it).
		await expect(
			firstPage(page).locator(".textLayer").getByText("Šťastná 12, Praha"),
		).toBeAttached();
		const texts = await saveAndReadTexts(page);
		expect(texts[0]).toContain("Jan Novák");
		expect(texts[0]).toContain("Šťastná 12, Praha");
		expect(errors).toEqual([]);
	});

	test("klik mimo pole text vloží; Zpět ho odebere a Znovu vrátí", async ({
		page,
	}) => {
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("Podpis zákazníka");
		await page.locator("#app-title").click();
		await expect(page).toHaveTitle(`*${DATA_FILES.textEdit} – Pentimento PDF`);
		const added = firstPage(page)
			.locator(".textLayer")
			.getByText("Podpis zákazníka");
		await expect(added).toBeAttached();
		await page.keyboard.press("Control+Z");
		await expect(added).not.toBeAttached();
		await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
		await page.keyboard.press("Control+Y");
		await expect(added).toBeAttached();
	});

	test("Esc pole zruší a nic nezmění; prázdné pole se nevloží", async ({
		page,
	}) => {
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("nic");
		await page.keyboard.press("Escape");
		await expect(field(page)).toBeHidden();
		await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
		// After Esc "Add text" stays on; an empty field + click outside = nothing.
		const box = await firstPage(page).boundingBox();
		await page.mouse.click((box?.x ?? 0) + 60, (box?.y ?? 0) + 60);
		await expect(field(page)).toBeFocused();
		await page.locator("#app-title").click();
		await expect(field(page)).toBeHidden();
		await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
	});
});

test.describe("anglicky (020)", () => {
	test.use({ locale: "en-US" });

	test("tlačítko a pole jsou anglicky", async ({ page }) => {
		await openDoc(page);
		await page.getByRole("button", { name: "Edit text" }).click();
		await page.getByRole("button", { name: "Add text" }).click();
		const box = await firstPage(page).boundingBox();
		await page.mouse.click((box?.x ?? 0) + 80, (box?.y ?? 0) + 80);
		await expect(
			page.getByLabel("New text (Enter = new line, Ctrl+Enter = add)"),
		).toBeFocused();
	});
});

test.describe("lišta formátu (020, dávka 2)", () => {
	const bar = (page: Page) =>
		page.getByRole("toolbar", { name: "Formát nového textu" });
	const textBox = (page: Page, text: string) =>
		page.locator(".page .textLayer span").filter({ hasText: text }).first();

	/** Clicks just right of a line of the page (the default format comes from it). */
	async function clickNextTo(page: Page, text: string): Promise<void> {
		await modeButton(page).click();
		await addButton(page).click();
		const box = await textBox(page, text).boundingBox();
		await page.mouse.click(
			(box?.x ?? 0) + (box?.width ?? 0) + 40,
			(box?.y ?? 0) + 2,
		);
		await expect(field(page)).toBeFocused();
	}

	test("výchozí formát podle nejbližšího textu; Noto, když písmo nemá češtinu", async ({
		page,
	}) => {
		await openDoc(page);
		await clickNextTo(page, "Total: 1250 CZK");
		await expect(bar(page).getByLabel("Velikost písma (body)")).toHaveValue(
			"12",
		);
		await expect(bar(page).getByLabel("Písmo")).toHaveValue("sans");
		await expect(
			bar(page).getByRole("button", { name: "Černá" }),
		).toHaveAttribute("aria-pressed", "true");
	});

	test("velikost, barva, tučné a kurzíva se projeví v poli i v uloženém PDF", async ({
		page,
	}) => {
		await openDoc(page);
		await clickNextTo(page, "Total: 1250 CZK");
		await page.keyboard.type("Jan Novák");
		const size = bar(page).getByLabel("Velikost písma (body)");
		await size.click();
		await page.keyboard.type("20");
		await page.keyboard.press("Enter");
		await expect(field(page)).toBeFocused();
		await bar(page).getByRole("button", { name: "Červená" }).click();
		await page.keyboard.press("Control+B");
		await bar(page).getByRole("button", { name: "Kurzíva (Ctrl+I)" }).click();
		await expect(field(page)).toHaveCSS("font-weight", "700");
		await expect(field(page)).toHaveCSS("font-style", "italic");
		await expect(field(page)).toHaveCSS("color", "rgb(204, 0, 0)");
		await bar(page).getByLabel("Písmo").selectOption("serif");
		await expect(field(page)).toBeFocused();
		await page.keyboard.press("Control+Enter");
		await expect(page).toHaveTitle(`*${DATA_FILES.textEdit} – Pentimento PDF`);
		await page.keyboard.press("Control+S");
		await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
		const bytes = await readSimulatedFile(page, DATA_FILES.textEdit);
		const doc = await PDFDocument.load(bytes ?? new Uint8Array());
		const fonts = doc
			.getPage(0)
			.node.Resources()
			?.lookupMaybe(PDFName.of("Font"), PDFDict);
		const names = (fonts?.keys() ?? []).map((key) =>
			fonts
				?.lookupMaybe(key, PDFDict)
				?.lookupMaybe(PDFName.of("BaseFont"), PDFName)
				?.decodeText(),
		);
		expect(names.some((name) => /NotoSerif-BoldItalic/.test(name ?? ""))).toBe(
			true,
		);
		expect((await pageTexts(bytes ?? new Uint8Array()))[0]).toContain(
			"Jan Novák",
		);
	});

	test("písmo dokumentu bez napsaného znaku nejde zvolit", async ({ page }) => {
		await openDoc(page);
		await clickNextTo(page, "Total: 1250 CZK");
		const font = bar(page).getByLabel("Písmo");
		const documentFont = font.locator('option[value^="doc:"]').first();
		await expect(documentFont).toBeEnabled();
		await page.keyboard.type("Řeřicha");
		await expect(documentFont).toBeDisabled();
		await expect(documentFont).toHaveAttribute(
			"title",
			"Písmo nemá všechny napsané znaky",
		);
	});
});
