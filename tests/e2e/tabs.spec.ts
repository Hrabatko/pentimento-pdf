// Spec 015 – several documents in tabs of one window.
import { PDFDocument } from "@cantoo/pdf-lib";
import {
	DATA_FILES,
	SCAN_TEXT,
	TEST_PASSWORD,
	TEXT_EDIT,
} from "../data/test-data.ts";
import { contrast } from "../support/contrast.ts";
import { FILLABLE } from "../support/fillable-form.ts";
import {
	fsState,
	readSimulatedFile,
	seedFile,
	setNextOpen,
	setNextSave,
} from "./fs-mock.ts";
import {
	asksWhenClosing,
	dropFiles,
	expectOpened,
	fromMenu,
	gotoApp,
	openBytes,
	openViaPicker,
	zoomPercent,
} from "./helpers.ts";
import { numberedPdf, pageFacts, pageTexts } from "./pdf-inspect.ts";
import { expect, type Locator, type Page, test } from "./test.ts";

const bar = (page: Page): Locator => page.locator("#tab-bar");
const tabs = (page: Page): Locator => bar(page).getByRole("listitem");
const names = (page: Page): Locator => bar(page).locator(".tab-name");
/** The tab with the document; its name is without the asterisk. */
const tab = (page: Page, name: string): Locator =>
	tabs(page).filter({ has: page.locator(`.tab-name[title="${name}"]`) });
const nameOf = (page: Page, name: string): Locator =>
	tab(page, name).locator(".tab-name");
const cross = (page: Page, name: string): Locator =>
	page.getByRole("button", { name: `Zavřít ${name}`, exact: true });
const message = (page: Page): Locator => page.locator("#message");
const unsaved = (page: Page): Locator =>
	page.getByRole("dialog", { name: "Neuložené změny" });
const thumb = (page: Page, index: number): Locator =>
	page.locator(`.thumb[data-index="${index}"]`);

/** Small documents a.pdf, b.pdf… with 2, 3… pages; the last one is shown. */
async function openSome(page: Page, files: readonly string[]): Promise<void> {
	for (const [i, name] of files.entries()) {
		await openBytes(page, name, await numberedPdf(i + 2));
		await expectOpened(page, name, i + 2);
	}
}

async function expectShown(page: Page, name: string): Promise<void> {
	await expect(page).toHaveTitle(
		new RegExp(`^\\*?${name.replaceAll(".", "\\.")} – Pentimento PDF$`),
	);
	await expect(bar(page).locator("[aria-current]")).toHaveAttribute(
		"title",
		name,
	);
}

async function rotate(page: Page): Promise<void> {
	await thumb(page, 0).click();
	await page
		.locator("#thumbnail-panel")
		.getByRole("button", { name: "Otočit vpravo", exact: true })
		.click();
	await expect(page).toHaveTitle(/^\*/);
}

const answer = (page: Page, name: string): Promise<void> =>
	unsaved(page).getByRole("button", { name, exact: true }).click();

test.beforeEach(async ({ page }) => {
	await gotoApp(page);
});

test.describe("lišta záložek (015)", () => {
	test("bez dokumentu není vidět; s dokumentem ukazuje název, hvězdičku a křížek", async ({
		page,
	}) => {
		await expect(page.locator("#tab-bar")).toBeHidden();
		await openSome(page, ["a.pdf"]);
		await expect(
			page.getByRole("navigation", { name: "Otevřené dokumenty" }),
		).toBeVisible();
		await expect(names(page)).toHaveText(["a.pdf"]);
		await expect(nameOf(page, "a.pdf")).toHaveAttribute("aria-current", "true");
		await expect(cross(page, "a.pdf")).toBeVisible();
		// The cross is in line with the name.
		const middle = (each: Locator): Promise<number> =>
			each.evaluate((node) => {
				const { top, bottom } = node.getBoundingClientRect();
				return (top + bottom) / 2;
			});
		const icon = cross(page, "a.pdf").locator("svg");
		expect(
			Math.abs((await middle(icon)) - (await middle(names(page).first()))),
		).toBeLessThan(1.5);

		await rotate(page);
		await expect(names(page)).toHaveText(["*a.pdf"]);
		await page.keyboard.press("Control+S");
		await expect(names(page)).toHaveText(["a.pdf"]);

		await cross(page, "a.pdf").click();
		await expect(page.locator("#tab-bar")).toBeHidden();
		await expect(page.locator("#empty-state")).toBeVisible();
		await expect(page).toHaveTitle("Pentimento PDF");
	});

	test("titulek okna a tlačítko Uložit ukazují aktivní dokument", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		await rotate(page);
		const save = page.locator("#save-button");
		await expect(save).toHaveAttribute("aria-disabled", "false");
		await nameOf(page, "a.pdf").click();
		await expectShown(page, "a.pdf");
		await expect(page).toHaveTitle("a.pdf – Pentimento PDF");
		await expect(save).toHaveAttribute("aria-disabled", "true");
		await expect(names(page)).toHaveText(["a.pdf", "*b.pdf"]);
		await expect(page.locator("#page-count")).toHaveText("/ 2");
		await nameOf(page, "b.pdf").click();
		await expect(page).toHaveTitle("*b.pdf – Pentimento PDF");
		await expect(save).toHaveAttribute("aria-disabled", "false");
		await expect(page.locator("#page-count")).toHaveText("/ 3");
	});

	for (const scheme of ["light", "dark"] as const) {
		test(`aktivní záložka je odlišená a názvy jsou čitelné (${scheme})`, async ({
			page,
		}) => {
			await page.emulateMedia({ colorScheme: scheme });
			await openSome(page, ["a.pdf", "b.pdf"]);
			const look = (name: string) =>
				tab(page, name).evaluate((item) => {
					const own = getComputedStyle(item);
					const behind = item.closest(".tab-bar");
					return {
						color: own.color,
						weight: own.fontWeight,
						background: own.backgroundColor,
						bar:
							behind === null ? "" : getComputedStyle(behind).backgroundColor,
					};
				});
			const active = await look("b.pdf");
			const other = await look("a.pdf");
			expect(active.background).not.toBe(other.background);
			expect(active.weight).not.toBe(other.weight);
			expect(contrast(active.color, active.background)).toBeGreaterThan(4.5);
			// The other one has no background of its own.
			expect(contrast(other.color, other.bar)).toBeGreaterThan(4.5);
		});
	}

	test("dlouhý název se zkrátí, celý je v nápovědě", async ({ page }) => {
		const long = `${"Velmi dlouhý název smlouvy ".repeat(4)}.pdf`;
		await openSome(page, [long]);
		const name = names(page).first();
		await expect(name).toHaveAttribute("title", long);
		await expect(name).toHaveCSS("text-overflow", "ellipsis");
		const [shown, whole] = await name.evaluate((each) => [
			each.clientWidth,
			each.scrollWidth,
		]);
		expect(shown).toBeLessThan(whole ?? 0);
		await expect(cross(page, long)).toBeInViewport();
	});

	test("záložky se zúží a při úzkém okně jde lištou posouvat; aktivní je vidět", async ({
		page,
	}) => {
		const files = [..."abcdefgh"].map((letter) => `dokument-${letter}.pdf`);
		await page.setViewportSize({ width: 1300, height: 800 });
		await openSome(page, files);
		const scrolls = () =>
			page
				.locator("#tab-bar")
				.evaluate((each) => each.scrollWidth > each.clientWidth);
		expect(await scrolls()).toBe(false);
		await expect(tabs(page)).toHaveCount(8);
		await expect(tabs(page).first()).toBeInViewport({ ratio: 1 });
		await expect(tabs(page).last()).toBeInViewport({ ratio: 1 });

		await page.setViewportSize({ width: 600, height: 800 });
		expect(await scrolls()).toBe(true);
		await nameOf(page, "dokument-a.pdf").click();
		await expect(tabs(page).first()).toBeInViewport({ ratio: 1 });
		await page.keyboard.press("Control+Shift+Tab");
		await expectShown(page, "dokument-h.pdf");
		await expect(tabs(page).last()).toBeInViewport({ ratio: 1 });
		// An ordinary mouse has only an up and down wheel.
		await tabs(page).last().hover();
		await page.mouse.wheel(0, -2000);
		await expect(tabs(page).first()).toBeInViewport({ ratio: 1 });
		await expectShown(page, "dokument-h.pdf");
	});

	test("lišta nic nezakrývá: náhledy i dokument začínají pod ní", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf"]);
		const bottom = await page
			.locator("#tab-bar")
			.evaluate((each) => each.getBoundingClientRect().bottom);
		for (const id of ["thumbnail-panel", "document-area"]) {
			const top = await page
				.locator(`#${id}`)
				.evaluate((each) => each.getBoundingClientRect().top);
			expect(top, id).toBe(bottom);
		}
	});

	test("v angličtině má lišta anglické názvy, i po změně jazyka", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		await page.getByRole("button", { name: "Další možnosti" }).click();
		await page.getByRole("menuitemradio", { name: "English" }).click();
		await page.keyboard.press("Escape");
		await expect(
			page.getByRole("navigation", { name: "Open documents" }),
		).toBeVisible();
		await page.getByRole("button", { name: "Close b.pdf" }).click();
		await expect(names(page)).toHaveText(["a.pdf"]);
		// The tab that wasn't shown during the change speaks English as well.
		await (await openEnglishPanel(page)).getByLabel("Text to hide").waitFor();
	});
});

async function openEnglishPanel(page: Page): Promise<Locator> {
	await page.getByRole("button", { name: "More options" }).click();
	await page.getByRole("menuitem", { name: /^Hide personal/ }).click();
	return page.locator("#hiding-panel");
}

test.describe("otevírání (015)", () => {
	test("další dokument je nová záložka vpravo a je vidět", async ({ page }) => {
		await openSome(page, ["a.pdf", "b.pdf", "c.pdf"]);
		await nameOf(page, "a.pdf").click();
		await openViaPicker(page, DATA_FILES.czech);
		await expectOpened(page, DATA_FILES.czech, 3);
		await expect(names(page)).toHaveText([
			"a.pdf",
			"b.pdf",
			"c.pdf",
			DATA_FILES.czech,
		]);
		await expectShown(page, DATA_FILES.czech);
	});

	test("víc přetažených souborů: každý má vlastní záložku, chybný se ohlásí", async ({
		page,
	}) => {
		await dropFiles(page, [
			DATA_FILES.czech,
			DATA_FILES.corrupted,
			DATA_FILES.textEdit,
			DATA_FILES.notPdf,
			DATA_FILES.nested,
		]);
		await expect(names(page)).toHaveText([
			DATA_FILES.czech,
			DATA_FILES.textEdit,
			DATA_FILES.nested,
		]);
		await expectShown(page, DATA_FILES.nested);
		await expect(message(page)).toContainText(DATA_FILES.corrupted);
		await expect(message(page)).toContainText(DATA_FILES.notPdf);
		await nameOf(page, DATA_FILES.czech).click();
		await expectOpened(page, DATA_FILES.czech, 3);
	});

	test("stejný soubor se neotevře podruhé, ukáže se jeho záložka", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		await nameOf(page, "a.pdf").click();
		await rotate(page);
		await nameOf(page, "b.pdf").click();
		await setNextOpen(page, ["a.pdf"]);
		await page.keyboard.press("Control+O");
		await expectShown(page, "a.pdf");
		await expect(names(page)).toHaveText(["*a.pdf", "b.pdf"]);
	});

	test("heslo: zrušení záložku neotevře, správné heslo ano", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf"]);
		await openViaPicker(page, DATA_FILES.password);
		const dialog = page.locator("#password-dialog");
		await dialog.getByRole("button", { name: "Zrušit" }).click();
		await expect(names(page)).toHaveText(["a.pdf"]);
		await expect(message(page)).toBeHidden();

		await openViaPicker(page, DATA_FILES.password);
		await page.locator("#password-input").fill(TEST_PASSWORD);
		await page.keyboard.press("Enter");
		await expectOpened(page, DATA_FILES.password, 1);
		// The lock belongs to the document, not to the window.
		await expect(page.locator("#lock-indicator")).toBeVisible();
		await nameOf(page, "a.pdf").click();
		await expect(page.locator("#lock-indicator")).toBeHidden();
	});

	test("víc souborů s heslem najednou: dotaz řekne, o který jde", async ({
		page,
	}) => {
		await dropFiles(page, [DATA_FILES.password, DATA_FILES.czech]);
		const dialog = page.locator("#password-dialog");
		await expect(dialog).toContainText(DATA_FILES.password);
		await dialog.getByRole("button", { name: "Zrušit" }).click();
		await expectOpened(page, DATA_FILES.czech, 3);
		await expect(names(page)).toHaveText([DATA_FILES.czech]);
	});

	test("nejvýš 10 dokumentů; další se neotevře a program řekne proč", async ({
		page,
	}) => {
		const files = Array.from({ length: 10 }, (_, i) => `d${i}.pdf`);
		await openSome(page, files);
		await openViaPicker(page, DATA_FILES.czech);
		await expect(message(page)).toContainText(
			"Otevřít jde nejvýš 10 dokumentů najednou. Nejdřív nějaký zavřete.",
		);
		await expect(tabs(page)).toHaveCount(10);
		await expectShown(page, "d9.pdf");

		// One that is already open isn't another one.
		await setNextOpen(page, ["d3.pdf"]);
		await page.keyboard.press("Control+O");
		await expectShown(page, "d3.pdf");

		await cross(page, "d3.pdf").click();
		await openViaPicker(page, DATA_FILES.czech);
		await expectOpened(page, DATA_FILES.czech, 3);
		await expect(tabs(page)).toHaveCount(10);
	});

	test("z přetažených souborů se otevřou ty, co se vejdou, ostatní program vyjmenuje", async ({
		page,
	}) => {
		const files = Array.from({ length: 8 }, (_, i) => `d${i}.pdf`);
		await openSome(page, files);
		await dropFiles(page, [
			DATA_FILES.czech,
			DATA_FILES.textEdit,
			DATA_FILES.nested,
			DATA_FILES.contents,
		]);
		await expect(message(page)).toContainText(
			`Neotevřelo se: ${DATA_FILES.nested}, ${DATA_FILES.contents}.`,
		);
		await expect(tabs(page)).toHaveCount(10);
		await expectShown(page, DATA_FILES.textEdit);
	});
});

test.describe("přepínání (015)", () => {
	test("klik, Ctrl+Tab a Ctrl+Shift+Tab, dokola", async ({ page }) => {
		await openSome(page, ["a.pdf", "b.pdf", "c.pdf"]);
		for (const name of ["a.pdf", "b.pdf", "c.pdf", "a.pdf"]) {
			await page.keyboard.press("Control+Tab");
			await expectShown(page, name);
		}
		for (const name of ["c.pdf", "b.pdf"]) {
			await page.keyboard.press("Control+Shift+Tab");
			await expectShown(page, name);
		}
		await nameOf(page, "a.pdf").click();
		await expectOpened(page, "a.pdf", 2);
		await expect(page.locator(".thumb")).toHaveCount(2);
	});

	test("dokument je po návratu přesně, jak ho uživatel opustil", async ({
		page,
	}) => {
		await openViaPicker(page, DATA_FILES.czech);
		await expectOpened(page, DATA_FILES.czech, 3);
		await rotate(page);
		await rotate(page);
		await page.keyboard.press("Control+Z");
		await expect(page.locator("#redo-button")).toBeEnabled();
		// The page is turned once now: wider than high.
		await expect
			.poll(async () => {
				const box = await page.locator(".page").first().boundingBox();
				return (box?.width ?? 0) > (box?.height ?? 0);
			})
			.toBe(true);
		await page.keyboard.press("Control+F");
		await page.getByLabel("Hledat v dokumentu").fill("kůň");
		await expect(page.locator("#find-result")).toHaveText(/z 3/);
		for (let i = 0; i < 2; i++) {
			await page.getByRole("button", { name: "Přiblížit" }).click();
		}
		await thumb(page, 1).click();
		await thumb(page, 2).click({ modifiers: ["Control"] });
		const viewer = page.locator("#viewer-container");
		await viewer.evaluate((each) => {
			each.scrollTop = 777;
			each.scrollLeft = 40;
		});
		const state = async () => ({
			zoom: await zoomPercent(page),
			page: await page.locator("#page-input").inputValue(),
			place: await viewer.evaluate((each) => [each.scrollLeft, each.scrollTop]),
			selected: await page
				.locator(".thumb.selected")
				.evaluateAll((all) => all.map((each) => each.dataset["index"])),
			query: await page.locator("#find-input").inputValue(),
			found: await page.locator("#find-result").textContent(),
			undo: await page.locator("#undo-button").isEnabled(),
			redo: await page.locator("#redo-button").isEnabled(),
		});
		await expect.poll(async () => (await state()).selected).toEqual(["1", "2"]);
		// The page shown in the toolbar follows the scrolling a moment later.
		await page.waitForTimeout(300);
		const before = await state();
		expect(before.place[1]).toBe(777);

		await openSome(page, ["jiny.pdf"]);
		await expect(page.locator("#find-bar")).toBeHidden();
		await expect(page.locator("#undo-button")).toBeDisabled();
		await page.getByRole("button", { name: "Oddálit" }).click();

		await nameOf(page, DATA_FILES.czech).click();
		await expect(page.locator("#find-bar")).toBeVisible();
		await page.waitForTimeout(500);
		expect(await state()).toEqual(before);
		// What was undone can still be done again.
		await page.locator("#redo-button").click();
		await expect(page.locator("#redo-button")).toBeDisabled();
	});

	test("skryté náhledy jsou skryté jen v té záložce", async ({ page }) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		const toggle = page.locator("#panel-toggle");
		await toggle.click();
		await expect(page.locator("#thumbnail-panel")).toBeHidden();
		await page.keyboard.press("Control+Tab");
		await expectShown(page, "a.pdf");
		await expect(page.locator("#thumbnail-panel")).toBeVisible();
		await page.keyboard.press("Control+Tab");
		await expect(page.locator("#thumbnail-panel")).toBeHidden();
	});

	test("po změně velikosti okna se přizpůsobí i dokument, který vidět nebyl", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1300, height: 800 });
		await openSome(page, ["a.pdf", "b.pdf"]);
		await nameOf(page, "a.pdf").click();
		await (await fromMenu(page, "Na šířku")).click();
		await nameOf(page, "b.pdf").click();
		const wide = await zoomPercent(page);
		await page.setViewportSize({ width: 900, height: 800 });
		await nameOf(page, "a.pdf").click();
		await expect
			.poll(() =>
				page.locator("#viewer-container").evaluate((each) => {
					const first = each.querySelector(".page");
					const width = first?.getBoundingClientRect().width ?? 0;
					return width > 0 && Math.abs(width - each.clientWidth) < 40;
				}),
			)
			.toBe(true);
		expect(wide).toBeGreaterThan(0);
	});

	// Random walk 359993007.
	test("„Celá stránka“ se návratem do záložky nepřepočítá podle jiné stránky", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		await thumb(page, 1).click();
		await page.locator("#rotate-right").click();
		await expect(page).toHaveTitle(/^\*/);
		// The first page is fitted, the turned second one would be fitted otherwise.
		await page.locator("#page-input").fill("1");
		await page.keyboard.press("Enter");
		await (await fromMenu(page, "Celá stránka")).click();
		await page.locator("#page-input").fill("2");
		await page.keyboard.press("Enter");
		await page.waitForTimeout(500);
		const state = async () => ({
			zoom: await zoomPercent(page),
			page: await page.locator("#page-input").inputValue(),
			top: await page
				.locator("#viewer-container")
				.evaluate((each) => each.scrollTop),
		});
		const before = await state();
		await nameOf(page, "a.pdf").click();
		await expectShown(page, "a.pdf");
		await page.waitForTimeout(300);
		await nameOf(page, "b.pdf").click();
		await expectShown(page, "b.pdf");
		await page.waitForTimeout(500);
		expect(await state()).toEqual(before);
	});

	test("rozepsaný řádek se přepnutím potvrdí, jako klik mimo pole", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf"]);
		await openViaPicker(page, DATA_FILES.textEdit);
		await expectOpened(page, DATA_FILES.textEdit, 5);
		await page.getByRole("button", { name: "Upravit text" }).click();
		const span = page
			.locator('.page[data-page-number="1"] .textLayer span')
			.filter({ hasText: TEXT_EDIT.page1.total })
			.first();
		await span.dblclick();
		const field = page.getByLabel("Upravit řádek textu");
		await field.fill("Total: 990 CZK");
		await page.keyboard.press("Control+Tab");
		await expectShown(page, "a.pdf");
		await expect(names(page)).toHaveText(["a.pdf", `*${DATA_FILES.textEdit}`]);
		// The mode belongs to the document it was turned on in.
		const editButton = page.locator("#edit-text-button");
		await expect(editButton).toHaveAttribute("aria-pressed", "false");

		await page.keyboard.press("Control+Tab");
		await expect(editButton).toHaveAttribute("aria-pressed", "true");
		await expect(field).toBeHidden();
		await page.keyboard.press("Control+S");
		await expect(page).toHaveTitle(`${DATA_FILES.textEdit} – Pentimento PDF`);
		const saved = await readSimulatedFile(page, DATA_FILES.textEdit);
		expect((await pageTexts(saved ?? new Uint8Array()))[0]).toContain(
			"Total: 990 CZK",
		);
	});

	test("text, který zapsat nejde, od dokumentu nepustí a vrátí se do pole", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf"]);
		await openViaPicker(page, DATA_FILES.textEdit);
		await expectOpened(page, DATA_FILES.textEdit, 5);
		await page.getByRole("button", { name: "Upravit text" }).click();
		await page
			.locator('.page[data-page-number="1"] .textLayer span')
			.filter({ hasText: TEXT_EDIT.page1.total })
			.first()
			.dblclick();
		const field = page.getByLabel("Upravit řádek textu");
		await field.fill("Total → 990");
		await nameOf(page, "a.pdf").click();
		await expect(message(page)).toContainText("zapsat neumí");
		await expectShown(page, DATA_FILES.textEdit);
		await expect(field).toHaveValue("Total → 990");
		await expect(field).toBeFocused();
		await page.keyboard.press("Escape");
		await nameOf(page, "a.pdf").click();
		await expectShown(page, "a.pdf");
	});

	test("rozepsané pole formuláře se přepnutím zapíše", async ({ page }) => {
		await openViaPicker(page, DATA_FILES.fillable);
		await expect(page).toHaveTitle(`${DATA_FILES.fillable} – Pentimento PDF`);
		const field = page
			.locator(".form-layer")
			.getByLabel(FILLABLE.name.label, { exact: true });
		await field.fill("Klient A");
		await openSome(page, ["a.pdf"]);
		await expect(names(page)).toHaveText([`*${DATA_FILES.fillable}`, "a.pdf"]);
		await page.keyboard.press("Control+Tab");
		await expect(field).toHaveValue("Klient A");
		// Only a document with fields has the item for them.
		const highlight = page.locator("#highlight-fields");
		await page.getByRole("button", { name: "Další možnosti" }).click();
		await expect(highlight).toBeVisible();
		await page.keyboard.press("Escape");
		await page.keyboard.press("Control+Tab");
		await page.getByRole("button", { name: "Další možnosti" }).click();
		await expect(highlight).toBeHidden();
	});

	test("přepnutí hned po úpravě počká, až doběhne; druhý dokument se nezmění", async ({
		page,
	}) => {
		await openBytes(page, "velky.pdf", await numberedPdf(200));
		await expectOpened(page, "velky.pdf", 200);
		await openSome(page, ["maly.pdf"]);
		await nameOf(page, "velky.pdf").click();
		await thumb(page, 0).click();
		await page.keyboard.press("Control+A");
		await page.evaluate(() => {
			document.querySelector<HTMLElement>("#rotate-right")?.click();
			document
				.querySelector<HTMLElement>('.tab-name[title="maly.pdf"]')
				?.click();
		});
		await expectShown(page, "maly.pdf");
		await expect(names(page)).toHaveText(["*velky.pdf", "maly.pdf"]);
		await expect(page.locator(".page")).toHaveCount(2);
		await expect(page.locator(".thumb")).toHaveCount(2);

		await thumb(page, 1).click();
		await page.keyboard.press("Delete");
		await expect(page.locator(".page")).toHaveCount(1);
		await nameOf(page, "velky.pdf").click();
		await expect(page.locator(".page")).toHaveCount(200);
	});

	test("během rozpoznávání textu přepnout nejde a program řekne proč", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf"]);
		await openViaPicker(page, DATA_FILES.scanText);
		await expectOpened(page, DATA_FILES.scanText, 3);
		const ocr = page.locator("#ocr-button");
		await expect(ocr).toHaveAttribute("aria-disabled", "false");
		await ocr.click();
		await expect(page.locator("#progress")).toBeVisible();
		await page.keyboard.press("Control+Tab");
		await expect(message(page)).toContainText("Program teď pracuje");
		await expectShown(page, DATA_FILES.scanText);
		await expect(message(page)).toContainText("Text je rozpoznaný", {
			timeout: 60_000,
		});
		await page.keyboard.press("Control+F");
		await page
			.getByLabel("Hledat v dokumentu")
			.fill(SCAN_TEXT.searchable[0] ?? "");
		await expect(page.locator("#find-result")).toHaveText(/1 z/);
		await page.keyboard.press("Control+Tab");
		await expectShown(page, "a.pdf");
	});

	test("zpráva o dokumentu patří k jeho záložce", async ({ page }) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		// All pages can't be deleted.
		await thumb(page, 0).click();
		await page.keyboard.press("Control+A");
		await page.keyboard.press("Delete");
		await expect(message(page)).toBeVisible();
		const text = await page.locator("#message-text").textContent();
		await page.keyboard.press("Control+Tab");
		await expectShown(page, "a.pdf");
		await expect(message(page)).toBeHidden();
		// An error has to be read, so it waits for the user.
		await page.keyboard.press("Control+Tab");
		await expect(message(page)).toBeVisible();
		await expect(page.locator("#message-text")).toHaveText(text ?? "");
		await page.getByRole("button", { name: "Zavřít zprávu" }).click();
		await page.keyboard.press("Control+Tab");
		await page.keyboard.press("Control+Tab");
		await expectShown(page, "b.pdf");
		await expect(message(page)).toBeHidden();
	});

	test("zpráva o souboru, který nejde otevřít, zmizí s dalším otevíráním; zpráva o dokumentu na něj počká", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf"]);
		// All pages can't be deleted: the message is about the document.
		await thumb(page, 0).click();
		await page.keyboard.press("Control+A");
		await page.keyboard.press("Delete");
		await expect(message(page)).toBeVisible();
		const about = (await page.locator("#message-text").textContent()) ?? "";
		await openSome(page, ["b.pdf"]);
		await expect(message(page)).toBeHidden();
		await openBytes(page, "neni-to.pdf", new Uint8Array([1, 2, 3]));
		await expect(message(page)).toContainText("neni-to.pdf");
		await openBytes(page, "c.pdf", await numberedPdf(2));
		await expectShown(page, "c.pdf");
		await expect(message(page)).toBeHidden();
		await nameOf(page, "a.pdf").click();
		await expect(message(page)).toContainText(about);
	});

	test("dokument, který není vidět, uvolní nakreslené stránky; po návratu se zase nakreslí", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf"]);
		await openViaPicker(page, DATA_FILES.long);
		await expectOpened(page, DATA_FILES.long, 200);
		const viewer = await page.locator("#viewer-container").elementHandle();
		const drawn = (): Promise<(string | undefined)[] | undefined> =>
			viewer?.evaluate((each) =>
				[...each.querySelectorAll<HTMLElement>(".page")]
					.filter((sheet) => sheet.querySelector("canvas") !== null)
					.map((sheet) => sheet.dataset["pageNumber"]),
			) ?? Promise.resolve(undefined);
		const scroll = (pages: number): Promise<void> | undefined =>
			viewer?.evaluate((each, count) => {
				const sheet = each.querySelector<HTMLElement>(".page");
				each.scrollTop += (sheet?.offsetHeight ?? 0) * count;
			}, pages);
		for (let i = 0; i < 5; i++) {
			await scroll(1);
			await page.waitForTimeout(150);
		}
		await expect.poll(async () => (await drawn())?.length).toBeGreaterThan(5);

		await nameOf(page, "a.pdf").click();
		await expectShown(page, "a.pdf");
		const left = (await drawn()) ?? [];
		// Only what the user saw; the document is back at once.
		expect(left.length).toBeGreaterThan(0);
		expect(left.length).toBeLessThanOrEqual(2);

		await nameOf(page, DATA_FILES.long).click();
		await expectShown(page, DATA_FILES.long);
		await scroll(-2);
		await expect.poll(drawn).toContain(String(Number(left[0]) - 2));
	});

	test("rozpracované skrývání údajů zůstane ve své záložce", async ({
		page,
	}) => {
		await openViaPicker(page, DATA_FILES.contract);
		await expect(page).toHaveTitle(`${DATA_FILES.contract} – Pentimento PDF`);
		await (await fromMenu(page, "Skrýt citlivé údaje…")).click();
		const panel = page.locator("#hiding-panel");
		await panel.getByLabel("Text ke skrytí").fill("smlouva");
		await panel.getByRole("button", { name: "Přidat", exact: true }).click();
		const added = page.locator("#hiding-list .hiding-item");
		await expect(added).toHaveCount(1);
		const marks = await page.locator(".hiding-mark").count();
		expect(marks).toBeGreaterThan(0);

		await openSome(page, ["a.pdf"]);
		await expect(panel).toBeHidden();
		await expect(page.locator(".hiding-mark")).toHaveCount(0);
		const area = page.locator("#document-area");
		const free = (await area.boundingBox())?.width ?? 0;
		await page.keyboard.press("Control+Tab");
		await expect(panel).toBeVisible();
		await expect(added).toHaveCount(1);
		await expect.poll(() => page.locator(".hiding-mark").count()).toBe(marks);
		expect((await area.boundingBox())?.width ?? 0).toBeLessThan(free);

		// Closing asks also about what was found.
		await cross(page, DATA_FILES.contract).click();
		await expect(page.getByRole("dialog")).toBeVisible();
		await page.getByRole("button", { name: "Zrušit", exact: true }).click();
		await expect(tabs(page)).toHaveCount(2);
	});
});

// @vykon: measures time, runs after the other tests (playwright.config.ts).
test("přepnutí mezi dokumenty s 200 stránkami se projeví do 0,5 sekundy (015) @vykon", async ({
	page,
}) => {
	await openViaPicker(page, DATA_FILES.long);
	await expectOpened(page, DATA_FILES.long, 200);
	const original = await readSimulatedFile(page, DATA_FILES.long);
	await openBytes(page, "druhy.pdf", original ?? new Uint8Array());
	await expectOpened(page, "druhy.pdf", 200);
	// In the middle of both documents.
	for (const number of ["150", "90"]) {
		await page.locator("#page-input").fill(number);
		await page.keyboard.press("Enter");
		await expect(
			page.locator(`.page[data-page-number="${number}"] canvas`),
		).toBeVisible();
		await page.keyboard.press("Control+Tab");
	}
	for (const [name, number] of [
		["druhy.pdf", "150"],
		[DATA_FILES.long, "90"],
		["druhy.pdf", "150"],
	] as const) {
		const took = await page.evaluate(
			async ([file, shown]) => {
				const start = performance.now();
				document
					.querySelector<HTMLElement>(`.tab-name[title="${file}"]`)
					?.click();
				const isShown = (): boolean =>
					document.title.startsWith(file) &&
					document.querySelector<HTMLInputElement>("#page-input")?.value ===
						shown &&
					document.querySelector(
						`.page[data-page-number="${shown}"] canvas`,
					) !== null;
				while (!isShown() && performance.now() - start < 5000) {
					await new Promise(requestAnimationFrame);
				}
				// Painted on the screen.
				await new Promise(requestAnimationFrame);
				await new Promise(requestAnimationFrame);
				return performance.now() - start;
			},
			[name, number] as const,
		);
		expect(took, name).toBeLessThan(500);
	}
});

test.describe("zavírání (015)", () => {
	test("Ctrl+W, křížek i prostřední tlačítko zavřou záložku; ukáže se ta vlevo, u první vpravo", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf", "b.pdf", "c.pdf", "d.pdf"]);
		await page.keyboard.press("Control+W");
		await expectShown(page, "c.pdf");
		await nameOf(page, "b.pdf").click();
		await cross(page, "b.pdf").click();
		await expectShown(page, "a.pdf");
		await expectOpened(page, "a.pdf", 2);
		await nameOf(page, "a.pdf").click({ button: "middle" });
		await expectShown(page, "c.pdf");
		await expect(names(page)).toHaveText(["c.pdf"]);
		await page.keyboard.press("Control+W");
		await expect(page.locator("#empty-state")).toBeVisible();
		await expect(page.locator("#tab-bar")).toBeHidden();
		// Nothing is left of the last document.
		await expect(page.locator(".page, .thumb")).toHaveCount(0);
		await expect(page.locator("#save-button")).toBeHidden();
		await page.keyboard.press("Control+W");
		await openSome(page, ["a.pdf"]);
	});

	test("zavření a přepnutí, když se dokument ještě kreslí, nic nehlásí a nic po něm nezůstane", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf"]);
		for (const wait of [0, 20, 60, 150]) {
			await openViaPicker(page, DATA_FILES.long);
			// Right when the tab appears, then a bit later and later.
			await cross(page, DATA_FILES.long).waitFor();
			await page.waitForTimeout(wait);
			await page.keyboard.press("Control+Tab");
			await page.keyboard.press("Control+Tab");
			await page.keyboard.press("Control+W");
			await expect(tabs(page)).toHaveCount(1);
			await expectOpened(page, "a.pdf", 2);
			await expect(page.locator(".thumb")).toHaveCount(2);
		}
		// Anything that went wrong meanwhile would have been reported.
		await page.waitForTimeout(300);
		await expect(message(page)).toBeHidden();
	});

	test("zavření neaktivní záložky nechá uživatele, kde je", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf", "b.pdf", "c.pdf"]);
		await cross(page, "a.pdf").click();
		await expect(names(page)).toHaveText(["b.pdf", "c.pdf"]);
		await expectShown(page, "c.pdf");
	});

	test("neuložené změny: Zrušit nezavře, Neukládat zahodí, Uložit uloží", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf", "b.pdf", "c.pdf"]);
		await rotate(page);
		await page.keyboard.press("Control+W");
		await expect(unsaved(page)).toContainText("c.pdf");
		await answer(page, "Zrušit");
		await expect(tabs(page)).toHaveCount(3);
		await expectShown(page, "c.pdf");

		await page.keyboard.press("Control+W");
		await answer(page, "Neukládat");
		await expectShown(page, "b.pdf");
		expect(await fsState(page, "writes")).toEqual([]);

		await rotate(page);
		await page.keyboard.press("Control+W");
		await answer(page, "Uložit");
		await expectShown(page, "a.pdf");
		expect(await fsState(page, "writes")).toEqual(["b.pdf"]);
		const saved = await readSimulatedFile(page, "b.pdf");
		expect((await pageFacts(saved ?? new Uint8Array())).length).toBe(3);
	});

	test("zavření jiné záložky se změnami: program ji ukáže, zeptá se a vrátí se zpět", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf", "b.pdf", "c.pdf"]);
		await nameOf(page, "a.pdf").click();
		await rotate(page);
		await nameOf(page, "c.pdf").click();
		await cross(page, "a.pdf").click();
		await expect(unsaved(page)).toBeVisible();
		await expectShown(page, "a.pdf");
		await answer(page, "Neukládat");
		await expectShown(page, "c.pdf");
		await expect(names(page)).toHaveText(["b.pdf", "c.pdf"]);
		await expectOpened(page, "c.pdf", 4);
	});

	test("rozepsaný text se zavřením neztratí bez ptaní", async ({ page }) => {
		await openViaPicker(page, DATA_FILES.textEdit);
		await expectOpened(page, DATA_FILES.textEdit, 5);
		await page.getByRole("button", { name: "Upravit text" }).click();
		await page
			.locator('.page[data-page-number="1"] .textLayer span')
			.filter({ hasText: TEXT_EDIT.page1.total })
			.first()
			.dblclick();
		await page.getByLabel("Upravit řádek textu").fill("Total: 990 CZK");
		await page.keyboard.press("Control+W");
		await expect(unsaved(page)).toBeVisible();
		await answer(page, "Uložit");
		await expect(page.locator("#empty-state")).toBeVisible();
		const saved = await readSimulatedFile(page, DATA_FILES.textEdit);
		expect((await pageTexts(saved ?? new Uint8Array()))[0]).toContain(
			"Total: 990 CZK",
		);
	});

	test("okno se před zavřením zeptá i na změny v jiné záložce", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf"]);
		await rotate(page);
		await openSome(page, ["b.pdf"]);
		await expect(page).toHaveTitle("b.pdf – Pentimento PDF");
		expect(await asksWhenClosing(page)).toBe(true);
		await cross(page, "a.pdf").click();
		await answer(page, "Neukládat");
		await expect(tabs(page)).toHaveCount(1);
		expect(await asksWhenClosing(page)).toBe(false);
	});
});

test.describe("práce se soubory (015)", () => {
	test("Uložit uloží jen aktivní dokument", async ({ page }) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		await rotate(page);
		await nameOf(page, "a.pdf").click();
		await rotate(page);
		await page.keyboard.press("Control+S");
		await expect(names(page)).toHaveText(["a.pdf", "*b.pdf"]);
		expect(await fsState(page, "writes")).toEqual(["a.pdf"]);
	});

	test("Uložit jako změní název záložky", async ({ page }) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		await setNextSave(page, "novy.pdf");
		await page.keyboard.press("Control+Shift+S");
		await expect(names(page)).toHaveText(["a.pdf", "novy.pdf"]);
		await expectShown(page, "novy.pdf");
	});

	test("Uložit jako přes soubor otevřený v jiné záložce nejde; program nabídne jiný název", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		const before = await readSimulatedFile(page, "a.pdf");
		await setNextSave(page, "a.pdf");
		await page.keyboard.press("Control+Shift+S");
		const dialog = page.getByRole("dialog");
		await expect(dialog).toContainText("„a.pdf“ je otevřený v jiné záložce");
		await setNextSave(page, "jiny.pdf");
		await dialog.getByRole("button", { name: "Vybrat jiný název" }).click();
		await expect(names(page)).toHaveText(["a.pdf", "jiny.pdf"]);
		expect(await fsState(page, "writes")).toEqual(["jiny.pdf"]);
		expect(await readSimulatedFile(page, "a.pdf")).toEqual(before);
	});

	test("Vložit PDF vloží stránky do aktivního dokumentu", async ({ page }) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		await nameOf(page, "a.pdf").click();
		await seedFile(page, "vlozit.pdf", await numberedPdf(4));
		await setNextOpen(page, ["vlozit.pdf"]);
		await page.locator("#insert-pages").click();
		await page.locator('#insert-menu [data-action="insert"]').click();
		await page
			.getByRole("dialog", { name: "Vložit stránky" })
			.getByRole("button", { name: "Vložit" })
			.click();
		await expect(page.locator(".thumb")).toHaveCount(6);
		await expect(names(page)).toHaveText(["*a.pdf", "b.pdf"]);
		await nameOf(page, "b.pdf").click();
		await expect(page.locator(".thumb")).toHaveCount(3);
	});

	test("v každé záložce je vlastní soubor: dvě úpravy se nepromíchají", async ({
		page,
	}) => {
		await openSome(page, ["a.pdf", "b.pdf"]);
		for (const name of ["a.pdf", "b.pdf"]) {
			await nameOf(page, name).click();
			await thumb(page, 0).click();
			await page.keyboard.press("Delete");
			await expect(page).toHaveTitle(/^\*/);
			await page.keyboard.press("Control+S");
			await expect(nameOf(page, name)).toHaveText(name);
		}
		for (const [name, count] of [
			["a.pdf", 1],
			["b.pdf", 2],
		] as const) {
			const saved = await readSimulatedFile(page, name);
			const doc = await PDFDocument.load(saved ?? new Uint8Array());
			expect(doc.getPageCount(), name).toBe(count);
			expect(doc.getPage(0).getWidth(), name).toBe(101);
		}
	});
});
