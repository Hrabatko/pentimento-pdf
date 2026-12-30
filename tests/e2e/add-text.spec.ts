// Spec 020 – adding new text (batch 1: one format).

import {
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFRawStream,
} from "@cantoo/pdf-lib";
import { DATA_FILES } from "../data/test-data.ts";
import { expectSameInWindows } from "../support/windows-reader.ts";
import { readSimulatedFile, setNextOpen } from "./fs-mock.ts";
import {
	collectErrors,
	expectOpened,
	gotoApp,
	openViaPicker,
} from "./helpers.ts";
import { pageTexts } from "./pdf-inspect.ts";
import { expect, type Page, test } from "./test.ts";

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

/**
 * Turns on Add text and clicks into an empty part of page 1: below its text
 * (the page's top quarter), still within the window at any zoom.
 */
async function clickToAdd(page: Page): Promise<void> {
	await modeButton(page).click();
	await addButton(page).click();
	await expect(addButton(page)).toHaveAttribute("aria-pressed", "true");
	const box = await firstPage(page).boundingBox();
	await page.mouse.click(
		(box?.x ?? 0) + (box?.width ?? 0) * 0.2,
		(box?.y ?? 0) + Math.max(150, (box?.height ?? 0) * 0.3),
	);
	await expect(field(page)).toBeFocused();
}

async function saveAndReadTexts(page: Page): Promise<string[]> {
	await page.keyboard.press("Control+S");
	await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
	const bytes = await readSimulatedFile(page, DATA_FILES.textEdit);
	expect(bytes).not.toBeNull();
	await expectSameInWindows(page, bytes ?? new Uint8Array());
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

	test("po nečekané chybě při otevírání pole další klik pole otevře (Z-035)", async ({
		page,
		errorWatch,
	}) => {
		const CAUSED = "zkouška: pole se neotevřelo";
		errorWatch.allow(new RegExp(CAUSED));
		await openDoc(page);
		await modeButton(page).click();
		await addButton(page).click();
		await page.evaluate((text) => {
			document.elementFromPoint = () => {
				// Only once: the original is on the prototype.
				Reflect.deleteProperty(document, "elementFromPoint");
				throw new Error(text);
			};
		}, CAUSED);
		const box = await firstPage(page).boundingBox();
		const click = () =>
			page.mouse.click(
				(box?.x ?? 0) + (box?.width ?? 0) * 0.2,
				(box?.y ?? 0) + Math.max(150, (box?.height ?? 0) * 0.3),
			);
		await click();
		await expect(page.getByRole("alert")).toContainText("Akce se nepovedla");
		await expect(field(page)).toBeHidden();
		await click();
		await expect(field(page)).toBeFocused();
		await page.keyboard.type("Podruhé už ano");
		await page.keyboard.press("Control+Enter");
		await expect(
			firstPage(page).locator(".textLayer").getByText("Podruhé už ano"),
		).toBeAttached();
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

	test("Home, End a Ctrl+Z při psaní pracují v poli, ne s dokumentem (revize 2026-12-21)", async ({
		page,
	}) => {
		// The keyboard shortcuts of the window didn't know the multi-line field:
		// Home/End jumped to the first/last page instead of moving the caret and
		// Ctrl+Z undid the previous change of the document.
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("Dřívější text");
		await page.keyboard.press("Control+Enter");
		const earlier = firstPage(page)
			.locator(".textLayer")
			.getByText("Dřívější text");
		await expect(earlier).toBeAttached();
		await addButton(page).click();
		const box = await firstPage(page).boundingBox();
		await page.mouse.click(
			(box?.x ?? 0) + (box?.width ?? 0) * 0.2,
			(box?.y ?? 0) + Math.max(260, (box?.height ?? 0) * 0.45),
		);
		await expect(field(page)).toBeFocused();
		await page.keyboard.type("Řádek jedna");
		await page.keyboard.press("Enter");
		await page.keyboard.type("Řádek dva");
		const caret = () =>
			field(page).evaluate((element) =>
				element instanceof HTMLTextAreaElement ? element.selectionStart : -1,
			);
		const pageNumber = page.getByLabel("Číslo stránky");
		await page.keyboard.press("Home");
		expect(await caret()).toBe("Řádek jedna\n".length);
		await page.keyboard.press("End");
		expect(await caret()).toBe("Řádek jedna\nŘádek dva".length);
		await expect(pageNumber).toHaveValue("1");
		await page.keyboard.press("Control+Z");
		await expect(field(page)).toBeFocused();
		await expect(earlier).toBeAttached();
		await page.keyboard.press("Escape");
		await expect(field(page)).toBeHidden();
		await expect(earlier).toBeAttached();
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
	const fontBox = (page: Page) =>
		bar(page).getByRole("combobox", { name: "Písmo", exact: true });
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
		await expect(fontBox(page)).toHaveValue("Bezpatkové (Noto Sans)");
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
		await fontBox(page).click();
		await bar(page)
			.getByRole("option", { name: "Patkové (Noto Serif)" })
			.click();
		await expect(field(page)).toBeFocused();
		await page.keyboard.press("Control+Enter");
		await expect(page).toHaveTitle(`*${DATA_FILES.textEdit} – Pentimento PDF`);
		await page.keyboard.press("Control+S");
		await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
		const bytes = await readSimulatedFile(page, DATA_FILES.textEdit);
		await expectSameInWindows(page, bytes ?? new Uint8Array());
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

	test("výběr velikosti ze seznamu nabídek nehlásí chybu (oprava 2026-12-01)", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("Jan");
		const size = bar(page).getByLabel("Velikost písma (body)");
		await size.click();
		// Picking an item of the suggestion list: Chrome sends a "keydown" event
		// without a key, then the new value.
		await size.evaluate((input: HTMLInputElement) => {
			input.dispatchEvent(new Event("keydown", { bubbles: true }));
			input.value = "16";
			input.dispatchEvent(new Event("change", { bubbles: true }));
		});
		await expect(field(page)).toHaveCSS("font-size", /^2[0-9].?[0-9]*px$/);
		await expect(page.getByRole("alert")).toBeHidden();
		expect(errors).toEqual([]);
	});

	const fontSizeOf = (page: Page) =>
		field(page).evaluate((element) =>
			Number.parseFloat(getComputedStyle(element).fontSize),
		);

	test("velikost: jedno pole se šipkou, výběr ze seznamu myší (2026-12-20)", async ({
		page,
	}) => {
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("Jan");
		// One size control; font and size are the same kind of box (2026-12-20).
		await expect(bar(page).locator("select")).toHaveCount(0);
		await expect(bar(page).getByRole("combobox")).toHaveCount(2);
		const before = await fontSizeOf(page);
		await bar(page)
			.getByRole("button", { name: "Vybrat velikost ze seznamu" })
			.click();
		const list = bar(page).getByRole("listbox", {
			name: "Vybrat velikost ze seznamu",
		});
		await expect(list).toBeVisible();
		await expect(list.getByRole("option")).toHaveCount(18);
		await expect(list.getByRole("option", { name: "72" })).toBeAttached();
		await list.getByRole("option", { name: "24", exact: true }).click();
		await expect(list).toBeHidden();
		await expect(
			bar(page).getByRole("combobox", { name: "Velikost písma (body)" }),
		).toHaveValue("24");
		await expect(field(page)).toBeFocused();
		expect(await fontSizeOf(page)).toBeGreaterThan(before);
	});

	test("velikost: klávesnice – šipky a Enter vyberou, Esc zavře jen seznam", async ({
		page,
	}) => {
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("Jan");
		const size = bar(page).getByRole("combobox", {
			name: "Velikost písma (body)",
		});
		await size.focus();
		await page.keyboard.press("ArrowDown");
		const list = bar(page).getByRole("listbox");
		await expect(list).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(list).toBeHidden();
		// The new text is still being written (Esc closed only the list).
		await expect(field(page)).toBeAttached();
		await expect(field(page)).toHaveValue("Jan");
		await page.keyboard.press("ArrowDown");
		await page.keyboard.press("ArrowDown");
		await page.keyboard.press("Enter");
		await expect(size).not.toHaveValue("");
		const chosen = Number((await size.inputValue()).replace(",", "."));
		expect([6, 7, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24]).toContain(chosen);
		await expect(field(page)).toBeFocused();
	});

	test("velikost: vlastní hodnota s desetinnou čárkou; nesmysl se vrátí", async ({
		page,
	}) => {
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("Jan");
		const size = bar(page).getByRole("combobox", {
			name: "Velikost písma (body)",
		});
		await size.click();
		await page.keyboard.type("13,5");
		await page.keyboard.press("Enter");
		await expect(field(page)).toBeFocused();
		await expect(size).toHaveValue("13,5");
		await size.click();
		await page.keyboard.type("abc");
		await page.keyboard.press("Enter");
		await expect(size).toHaveValue("13,5");
	});

	test("u pravého okraje stránky je lišta celá vidět (oprava 2026-12-20)", async ({
		page,
	}) => {
		await openDoc(page);
		await modeButton(page).click();
		await addButton(page).click();
		const pageBox = await firstPage(page).boundingBox();
		const viewer = await page.locator("#viewer-container").boundingBox();
		const right = Math.min(
			(pageBox?.x ?? 0) + (pageBox?.width ?? 0),
			(viewer?.x ?? 0) + (viewer?.width ?? 0),
		);
		await page.mouse.click(right - 15, (pageBox?.y ?? 0) + 200);
		await expect(field(page)).toBeFocused();
		const barBox = await bar(page).boundingBox();
		expect((barBox?.x ?? 0) + (barBox?.width ?? 0)).toBeLessThanOrEqual(right);
		expect(barBox?.x ?? 0).toBeGreaterThanOrEqual(pageBox?.x ?? 0);
	});

	test("u horního okraje stránky je lišta pod polem", async ({ page }) => {
		await openDoc(page);
		await modeButton(page).click();
		await addButton(page).click();
		const pageBox = await firstPage(page).boundingBox();
		await page.mouse.click((pageBox?.x ?? 0) + 100, (pageBox?.y ?? 0) + 25);
		await expect(field(page)).toBeFocused();
		const barBox = await bar(page).boundingBox();
		const fieldBox = await field(page).boundingBox();
		expect(barBox?.y ?? 0).toBeGreaterThan(fieldBox?.y ?? 0);
	});

	test("písmo dokumentu bez napsaného znaku nejde zvolit", async ({ page }) => {
		await openDoc(page);
		await clickNextTo(page, "Total: 1250 CZK");
		const list = bar(page).getByRole("listbox", {
			name: "Vybrat písmo ze seznamu",
			includeHidden: true,
		});
		// The third item is the first font of the document (after the two Notos).
		const documentFont = list
			.getByRole("option", { includeHidden: true })
			.nth(2);
		await expect(documentFont).toBeEnabled();
		await page.keyboard.type("Řeřicha");
		await expect(documentFont).toBeDisabled();
		await expect(documentFont).toHaveAttribute(
			"title",
			"Písmo nemá všechny napsané znaky",
		);
		// A click on it does nothing; the font stays.
		await fontBox(page).click();
		await documentFont.click({ force: true });
		await expect(fontBox(page)).not.toHaveValue(
			(await documentFont.textContent()) ?? "",
		);
	});

	test("písmo: stejné pole se šipkou jako velikost, výběr klávesnicí (2026-12-20)", async ({
		page,
	}) => {
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("Jan");
		const font = fontBox(page);
		const size = bar(page).getByRole("combobox", {
			name: "Velikost písma (body)",
		});
		// The same look: equal height, an arrow next to each.
		const fontHeight = (await font.boundingBox())?.height ?? 0;
		const sizeHeight = (await size.boundingBox())?.height ?? 0;
		expect(Math.abs(fontHeight - sizeHeight)).toBeLessThan(1);
		await expect(
			bar(page).getByRole("button", { name: "Vybrat písmo ze seznamu" }),
		).toBeVisible();
		// Start from sans serif (the default depends on the nearest text).
		await font.click();
		await bar(page)
			.getByRole("option", { name: "Bezpatkové (Noto Sans)" })
			.click();
		await expect(font).toHaveValue("Bezpatkové (Noto Sans)");
		// Typing into the font box doesn't change it.
		await font.focus();
		await page.keyboard.type("x");
		await expect(font).toHaveValue("Bezpatkové (Noto Sans)");
		await page.keyboard.press("ArrowDown");
		const list = bar(page).getByRole("listbox", {
			name: "Vybrat písmo ze seznamu",
		});
		await expect(list).toBeVisible();
		await page.keyboard.press("ArrowDown");
		await page.keyboard.press("Enter");
		await expect(list).toBeHidden();
		await expect(font).toHaveValue("Patkové (Noto Serif)");
		await expect(field(page)).toBeFocused();
		await expect(field(page)).toHaveCSS("font-family", /Noto Serif/);
	});

	test("podtržení: tlačítko U i Ctrl+U, projeví se v poli (2026-12-20)", async ({
		page,
	}) => {
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("Jan Novák");
		const button = bar(page).getByRole("button", {
			name: "Podtržené (Ctrl+U)",
		});
		await expect(button).toHaveAttribute("aria-pressed", "false");
		await page.keyboard.press("Control+U");
		await expect(button).toHaveAttribute("aria-pressed", "true");
		await expect(field(page)).toHaveCSS("text-decoration-line", "underline");
		await button.click();
		await expect(button).toHaveAttribute("aria-pressed", "false");
		await expect(field(page)).toHaveCSS("text-decoration-line", "none");
		await button.click();
		await expect(field(page)).toBeFocused();
		await page.keyboard.press("Control+Enter");
		await expect(textBox(page, "Jan Novák")).toBeAttached();
	});
});

test.describe("přesun a smazání přidaného textu (020, dávka 3)", () => {
	const span = (page: Page, text: string) =>
		firstPage(page)
			.locator(".textLayer span:not(.markedContent)")
			.filter({ hasText: text })
			.first();

	/** Adds "Jan Novák" near the top of page 1 and leaves the edit mode on. */
	async function addName(page: Page): Promise<void> {
		await clickToAdd(page);
		await page.keyboard.type("Jan Novák");
		await page.keyboard.press("Control+Enter");
		await expect(span(page, "Jan Novák")).toBeAttached();
	}

	async function centerOf(page: Page, text: string): Promise<[number, number]> {
		// The text layer is drawn again after every edit: wait for a box.
		for (let attempt = 0; attempt < 50; attempt++) {
			const box = await span(page, text).boundingBox();
			if (box !== null) {
				return [box.x + box.width / 2, box.y + box.height / 2];
			}
			await page.waitForTimeout(100);
		}
		throw new Error(`Text „${text}“ is not on the page.`);
	}

	test("tažením se přidaný text přesune; jde vrátit Zpět", async ({ page }) => {
		await openDoc(page);
		await addName(page);
		const [x, y] = await centerOf(page, "Jan Novák");
		await page.mouse.move(x, y);
		await expect(page.locator(".text-line-outline")).toBeVisible();
		await page.mouse.down();
		await page.mouse.move(x + 60, y + 40, { steps: 5 });
		await page.mouse.up();
		await expect
			.poll(async () => (await centerOf(page, "Jan Novák"))[0])
			.toBeGreaterThan(x + 50);
		const [, movedY] = await centerOf(page, "Jan Novák");
		expect(movedY).toBeGreaterThan(y + 30);
		await page.keyboard.press("Control+Z");
		await expect
			.poll(async () => (await centerOf(page, "Jan Novák"))[0])
			.toBeLessThan(x + 5);
	});

	test("text přes okraj stránky: program upozorní, sám ho neposune (Z-040)", async ({
		page,
	}) => {
		await openDoc(page);
		await modeButton(page).click();
		await addButton(page).click();
		const box = await firstPage(page).boundingBox();
		const right = (box?.x ?? 0) + (box?.width ?? 0);
		const y = (box?.y ?? 0) + Math.max(150, (box?.height ?? 0) * 0.3);
		await page.mouse.click(right - 30, y);
		await expect(field(page)).toBeFocused();
		await page.keyboard.type("Jan Novák");
		await page.keyboard.press("Control+Enter");
		const notice = page.locator("#message.info");
		await expect(notice).toContainText("mimo stránku");
		await page.locator("#message-close").click();

		// Back on the page there is nothing to report.
		const [x, textY] = await centerOf(page, "Jan");
		await page.mouse.move(x, textY);
		await expect(page.locator(".text-line-outline")).toBeVisible();
		await page.mouse.down();
		await page.mouse.move(x - 200, textY, { steps: 5 });
		await page.mouse.up();
		await expect
			.poll(async () => (await centerOf(page, "Jan Novák"))[0])
			.toBeLessThan(x - 100);
		await expect(notice).toBeHidden();
	});

	test("Esc během tažení přesun zruší", async ({ page }) => {
		await openDoc(page);
		await addName(page);
		await expect(page).toHaveTitle(`*${DATA_FILES.textEdit} – Pentimento PDF`);
		await page.keyboard.press("Control+S");
		await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
		const [x, y] = await centerOf(page, "Jan Novák");
		await page.mouse.move(x, y);
		await expect(page.locator(".text-line-outline")).toBeVisible();
		await page.mouse.down();
		await page.mouse.move(x + 80, y, { steps: 5 });
		await page.keyboard.press("Escape");
		await page.mouse.up();
		await expect(page.locator(".added-text-frame")).toBeHidden();
		await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
		expect((await centerOf(page, "Jan Novák"))[0]).toBeCloseTo(x, 0);
	});

	test("klik vybere přidaný text a Delete ho smaže; původní text nejde", async ({
		page,
	}) => {
		await openDoc(page);
		await addName(page);
		const [x, y] = await centerOf(page, "Jan Novák");
		await page.mouse.move(x, y);
		await expect(page.locator(".text-line-outline")).toBeVisible();
		await page.mouse.click(x, y);
		await expect(page.locator(".added-text-frame")).toBeVisible();
		await page.keyboard.press("Delete");
		await expect(span(page, "Jan Novák")).not.toBeAttached();
		// The document's own text is not "added": a click doesn't select it.
		const [tx, ty] = await centerOf(page, "Total: 1250 CZK");
		await page.mouse.move(tx, ty);
		await page.mouse.click(tx, ty);
		await expect(page.locator(".added-text-frame")).toBeHidden();
		await page.keyboard.press("Delete");
		await expect(span(page, "Total: 1250 CZK")).toBeAttached();
		await page.keyboard.press("Control+Z");
		await expect(span(page, "Jan Novák")).toBeAttached();
	});

	test("přesun funguje i po uložení a znovuotevření dokumentu", async ({
		page,
	}) => {
		await openDoc(page);
		await addName(page);
		await page.keyboard.press("Control+S");
		await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
		await setNextOpen(page, [DATA_FILES.textEdit]);
		await page.locator("#open-button").click();
		await expectOpened(page, DATA_FILES.textEdit, 5);
		// Opening turns the edit mode off: that shows the file was opened again.
		await expect(modeButton(page)).toHaveAttribute("aria-pressed", "false");
		await modeButton(page).click();
		const [x, y] = await centerOf(page, "Jan Novák");
		await page.mouse.move(x + 200, y + 200);
		await page.mouse.move(x, y);
		await expect(page.locator(".text-line-outline")).toBeVisible();
		await page.mouse.down();
		await page.mouse.move(x, y + 60, { steps: 5 });
		await page.mouse.up();
		await expect
			.poll(async () => (await centerOf(page, "Jan Novák"))[1])
			.toBeGreaterThan(y + 50);
	});

	const LINES = ["Jan Novák", "Dlouhá 12", "Praha 1"];
	/** The field for all lines of an added text (020 after 018). */
	const whole = (page: Page) =>
		page.getByLabel(
			"Upravit přidaný text (Enter = nový řádek, Ctrl+Enter = uložit)",
		);

	async function addLines(page: Page): Promise<void> {
		await clickToAdd(page);
		await field(page).fill(LINES.join("\n"));
		await page.keyboard.press("Control+Enter");
		await expect(span(page, LINES[2] ?? "")).toBeAttached();
	}

	async function editAt(page: Page, text: string): Promise<void> {
		await page.mouse.dblclick(...(await centerOf(page, text)));
	}

	test("víceřádkový přidaný text se dvojklikem upraví celý; je to jeden krok Zpět", async ({
		page,
	}) => {
		await openDoc(page);
		await addLines(page);
		await editAt(page, "Dlouhá 12");
		await expect(whole(page)).toBeFocused();
		await expect(whole(page)).toHaveValue(LINES.join("\n"));
		// The caret is where the user clicked: in the middle of the second line.
		const caret = await whole(page).evaluate((input) =>
			input instanceof HTMLTextAreaElement ? input.selectionStart : -1,
		);
		expect(Math.abs(caret - "Jan Novák\nDlouh".length)).toBeLessThan(3);
		// The field lies over the text.
		const [box, first, last] = [
			await whole(page).boundingBox(),
			await span(page, "Jan Novák").boundingBox(),
			await span(page, "Praha 1").boundingBox(),
		];
		expect(Math.abs((box?.x ?? 0) - (first?.x ?? 0))).toBeLessThan(3);
		expect(Math.abs((box?.y ?? 0) - (first?.y ?? 0))).toBeLessThan(5);
		const bottom = (item: typeof box) => (item?.y ?? 0) + (item?.height ?? 0);
		expect(Math.abs(bottom(box) - bottom(last))).toBeLessThan(5);

		await page.keyboard.press("End");
		await page.keyboard.press("Enter");
		await page.keyboard.type("120 00 a hodně dlouhý řádek, který se nezalomí");
		const grown = await whole(page).boundingBox();
		expect(grown?.width ?? 0).toBeGreaterThan((box?.width ?? 0) * 2);
		expect(
			await whole(page).evaluate(
				(input) => input.scrollWidth <= input.clientWidth,
			),
		).toBe(true);
		await page.keyboard.press("Control+Enter");
		await expect(whole(page)).toBeHidden();
		await expect(span(page, "120 00 a hodně")).toBeAttached();
		const texts = await saveAndReadTexts(page);
		expect(texts[0]).toMatch(
			/Jan Novák\s+Dlouhá 12\s+120 00 a hodně dlouhý řádek, který se nezalomí\s+Praha 1/,
		);
		await page.keyboard.press("Control+Z");
		await expect(span(page, "120 00 a hodně")).toHaveCount(0);
		await expect(span(page, "Dlouhá 12")).toBeAttached();
		await page.keyboard.press("Control+Y");
		await expect(span(page, "120 00 a hodně")).toBeAttached();
	});

	test("úprava přidaného textu: Esc nic nezmění, Ctrl+S uloží i rozepsané, prázdné pole text smaže", async ({
		page,
	}) => {
		await openDoc(page);
		await addLines(page);
		await editAt(page, "Praha 1");
		await whole(page).fill("Jiný text");
		await page.keyboard.press("Escape");
		await expect(whole(page)).toBeHidden();
		await expect(span(page, "Praha 1")).toBeAttached();

		await editAt(page, "Praha 1");
		await whole(page).fill("Brno\nSlovensko");
		const texts = await saveAndReadTexts(page);
		expect(texts[0]).toMatch(/Brno\s+Slovensko/);
		expect(texts[0]).not.toContain("Praha 1");
		// The comparison with Windows leaves the last page on the screen.
		await page.locator("#page-input").fill("1");
		await page.locator("#page-input").press("Enter");

		await editAt(page, "Brno");
		await expect(whole(page)).toHaveValue("Brno\nSlovensko");
		await whole(page).fill("");
		await page.keyboard.press("Control+Enter");
		await expect(span(page, "Brno")).toHaveCount(0);
		expect((await saveAndReadTexts(page))[0]).not.toContain("Slovensko");
	});

	test("Alt a dvojklik upraví jen jeden řádek přidaného textu", async ({
		page,
	}) => {
		await openDoc(page);
		await addLines(page);
		await page.keyboard.down("Alt");
		await editAt(page, "Dlouhá 12");
		await page.keyboard.up("Alt");
		const line = page.getByLabel("Upravit řádek textu");
		await expect(line).toHaveValue("Dlouhá 12");
		await line.fill("Krátká 7");
		await line.press("Enter");
		await expect(span(page, "Krátká 7")).toBeAttached();
		await editAt(page, "Krátká 7");
		await expect(whole(page)).toHaveValue("Jan Novák\nKrátká 7\nPraha 1");
	});

	const oneLine = (page: Page) => page.getByLabel("Upravit řádek textu");

	async function editWithAlt(page: Page, text: string): Promise<void> {
		const place = await centerOf(page, text);
		await page.keyboard.down("Alt");
		await page.mouse.dblclick(...place);
		await page.keyboard.up("Alt");
	}

	/** Adds text starting in the middle of the text `over` of the document. */
	async function addOver(page: Page, over: string, text: string) {
		await modeButton(page).click();
		const place = await centerOf(page, over);
		await addButton(page).click();
		await page.mouse.click(...place);
		await field(page).fill(text);
		await page.keyboard.press("Control+Enter");
		await expect(span(page, text.split("\n")[0] ?? "")).toBeAttached();
	}

	test("Alt a dvojklik na otočené stránce upraví řádek přidaného textu", async ({
		page,
	}) => {
		await openDoc(page);
		await page.locator("#rotate-right").click();
		await expect(page).toHaveTitle(/^\*/);
		await addLines(page);
		await editWithAlt(page, "Dlouhá 12");
		await expect(oneLine(page)).toHaveValue("Dlouhá 12");
		await expect(oneLine(page)).toBeFocused();
		const [box, line] = [
			await oneLine(page).boundingBox(),
			await span(page, "Dlouhá 12").boundingBox(),
		];
		expect(Math.abs((box?.x ?? 0) - (line?.x ?? 0))).toBeLessThan(3);
		expect(Math.abs((box?.y ?? 0) - (line?.y ?? 0))).toBeLessThan(5);
		await oneLine(page).fill("Krátká 7");
		await page.keyboard.press("Enter");
		await expect(span(page, "Krátká 7")).toBeAttached();
		expect((await saveAndReadTexts(page))[0]).toMatch(
			/Jan Novák\s+Krátká 7\s+Praha 1/,
		);
	});

	test("Alt a dvojklik vedle krátkého řádku, ale v rámečku textu, otevře ten řádek", async ({
		page,
	}) => {
		await openDoc(page);
		await clickToAdd(page);
		await field(page).fill("Dlouhá ulice 1234/56\nBrno\n60200");
		await page.keyboard.press("Control+Enter");
		await expect(span(page, "60200")).toBeAttached();
		const [x] = await centerOf(page, "Dlouhá ulice");
		for (const line of ["Brno", "60200"]) {
			const [, y] = await centerOf(page, line);
			await page.keyboard.down("Alt");
			await page.mouse.dblclick(x + 40, y);
			await page.keyboard.up("Alt");
			await expect(oneLine(page)).toHaveValue(line);
			await page.keyboard.press("Escape");
		}
	});

	test("přidaný text přes text dokumentu: dvojklik ani Alt neotevře ten původní", async ({
		page,
	}) => {
		await openDoc(page);
		await addOver(page, "Total: 1250 CZK", "Jan Novák\nDlouhá 12");
		await editWithAlt(page, "Jan Novák");
		await expect(oneLine(page)).toHaveValue("Jan Novák");
		await page.keyboard.press("Escape");
		await editAt(page, "Jan Novák");
		await expect(whole(page)).toHaveValue("Jan Novák\nDlouhá 12");
		await whole(page).fill("Eva");
		await page.keyboard.press("Control+Enter");
		// Now it has just one line.
		await expect(span(page, "Jan Novák")).toHaveCount(0);
		await editAt(page, "Eva");
		await expect(oneLine(page)).toHaveValue("Eva");
		await page.keyboard.press("Escape");
		expect((await saveAndReadTexts(page))[0]).toContain("Total: 1250 CZK");
	});

	test("jednořádkový přidaný text přes odstavec: dvojklik otevře přidaný text", async ({
		page,
	}) => {
		await gotoApp(page);
		await openViaPicker(page, DATA_FILES.paragraphs);
		await expectOpened(page, DATA_FILES.paragraphs, 2);
		await addOver(page, "Odstavec zarovnaný", "Eva");
		await editAt(page, "Eva");
		await expect(oneLine(page)).toHaveValue("Eva");
	});

	test("s klávesou Alt se orámuje jen řádek přidaného textu", async ({
		page,
	}) => {
		await openDoc(page);
		await addLines(page);
		const [x, y] = await centerOf(page, "Dlouhá 12");
		const outline = page.locator(".text-line-outline");
		await page.mouse.move(x, y);
		await expect(outline).toHaveAttribute("title", /s klávesou Alt jen řádek/);
		const all = await outline.boundingBox();
		await page.keyboard.down("Alt");
		await page.mouse.move(x + 1, y);
		await expect(outline).toHaveAttribute("title", "Dvojklikem upravit");
		const row = await outline.boundingBox();
		await page.keyboard.up("Alt");
		expect(row?.height ?? 0).toBeLessThan((all?.height ?? 0) / 2);
		expect(row?.y ?? 0).toBeLessThan(y);
		expect((row?.y ?? 0) + (row?.height ?? 0)).toBeGreaterThan(y);
	});

	test("na otočené stránce jde přidaný text upravit a pole se otáčí s textem", async ({
		page,
	}) => {
		await openDoc(page);
		await page.locator("#rotate-right").click();
		await expect(page).toHaveTitle(/^\*/);
		await addLines(page);
		await editAt(page, "Dlouhá 12");
		await expect(whole(page)).toHaveValue(LINES.join("\n"));
		const [upright, line] = [
			await whole(page).boundingBox(),
			await span(page, "Jan Novák").boundingBox(),
		];
		expect(upright?.width ?? 0).toBeGreaterThan(upright?.height ?? 0);
		expect(Math.abs((upright?.x ?? 0) - (line?.x ?? 0))).toBeLessThan(3);
		expect(Math.abs((upright?.y ?? 0) - (line?.y ?? 0))).toBeLessThan(5);
		await whole(page).fill("Jana Nováková\nPraha 1");
		await page.keyboard.press("Control+Enter");
		await expect(span(page, "Jana Nováková")).toBeAttached();

		// The page is turned further: the text lies on its side, and so does the field.
		await page.locator("#rotate-right").click();
		await expect
			.poll(async () => {
				const box = await span(page, "Jana Nováková").boundingBox();
				return (box?.height ?? 0) > (box?.width ?? 0);
			})
			.toBe(true);
		await editAt(page, "Jana Nováková");
		const side = await whole(page).boundingBox();
		expect(side?.height ?? 0).toBeGreaterThan(side?.width ?? 0);
		await whole(page).fill("Eva\nBrno");
		await page.keyboard.press("Control+Enter");
		await expect(span(page, "Eva")).toBeAttached();
		expect((await saveAndReadTexts(page))[0]).toMatch(/Eva\s+Brno/);
	});

	/** Widths of the underlines on page 1 of the saved file. */
	async function savedUnderlines(page: Page): Promise<number[]> {
		await page.keyboard.press("Control+S");
		await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
		const bytes = await readSimulatedFile(page, DATA_FILES.textEdit);
		await expectSameInWindows(page, bytes ?? new Uint8Array());
		const doc = await PDFDocument.load(bytes ?? new Uint8Array());
		const contents = doc.getPage(0).node.Contents();
		const streams =
			contents instanceof PDFArray
				? contents.asArray().map((ref) => doc.context.lookup(ref))
				: [contents];
		const text = streams
			.filter((s): s is PDFRawStream => s instanceof PDFRawStream)
			.map((s) =>
				new TextDecoder("latin1").decode(decodePDFRawStream(s).decode()),
			)
			.join("\n");
		return [...text.matchAll(/0 [-\d.]+ ([\d.]+) [\d.]+ re f/g)].map((match) =>
			Number(match[1]),
		);
	}

	test("podtržení se po úpravě textu dvojklikem zkrátí a po smazání zmizí (oprava 2026-12-20)", async ({
		page,
	}) => {
		await openDoc(page);
		await clickToAdd(page);
		await page.keyboard.type("Jan Novák");
		await page.keyboard.press("Control+U");
		await page.keyboard.press("Control+Enter");
		await expect(span(page, "Jan Novák")).toBeAttached();
		const [before = 0] = await savedUnderlines(page);
		expect(before).toBeGreaterThan(0);
		const editLine = page.getByLabel("Upravit řádek textu");
		const exactly = (text: string) =>
			firstPage(page)
				.locator(".textLayer span:not(.markedContent)")
				.filter({ hasText: new RegExp(`^${text}$`) });
		const edit = async (from: string, to: string) => {
			await exactly(from).first().dblclick();
			await editLine.fill(to);
			await editLine.press("Enter");
			// The edit is done (unsaved change) before the file is saved.
			await expect(page).toHaveTitle(
				`*${DATA_FILES.textEdit} – Pentimento PDF`,
			);
		};
		await edit("Jan Novák", "Jan");
		await expect(exactly("Jan")).toHaveCount(1);
		const [after = 0] = await savedUnderlines(page);
		expect(after).toBeGreaterThan(0);
		expect(after).toBeLessThan(before * 0.6);
		// Deleting the whole text by editing removes its underline too.
		await edit("Jan", "");
		await expect(exactly("Jan")).toHaveCount(0);
		expect(await savedUnderlines(page)).toEqual([]);
	});
});
