// Spec 021 – Document properties and removing hidden data.
import { PDFDocument } from "@cantoo/pdf-lib";
import type { Locator } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { HIDDEN, type Parts, withHiddenData } from "../support/hidden-data.ts";
import { pdfA } from "../support/pdfa.ts";
import { unusedInFile } from "../support/unused-in-file.ts";
import { foundIn } from "../support/whole-file.ts";
import { readSimulatedFile, setNextSave } from "./fs-mock.ts";
import { expectOpened, fromMenu, gotoApp, openBytes } from "./helpers.ts";
import { opensWith } from "./pdf-inspect.ts";
import { expect, type Page, test } from "./test.ts";

const NAME = "smlouva.pdf";
const PASSWORD = "heslo123";
const ALL_TEXTS = Object.values(HIDDEN).flat();

const dialog = (page: Page): Locator => page.locator("#properties-dialog");
const hiddenDialog = (page: Page): Locator => page.locator("#hidden-dialog");
const message = (page: Page): Locator => page.locator("#message-text");

const button = (within: Locator, name: string): Locator =>
	within.getByRole("button", { name, exact: true });

async function open(
	page: Page,
	parts?: Parts,
	change: (doc: PDFDocument) => void = () => undefined,
): Promise<Uint8Array> {
	const doc = await withHiddenData(parts);
	change(doc);
	const bytes = await doc.save();
	await gotoApp(page);
	await openBytes(page, NAME, bytes);
	await expectOpened(page, NAME, 2);
	return bytes;
}

async function showProperties(page: Page): Promise<void> {
	await page.keyboard.press("Control+D");
	await expect(dialog(page)).toBeVisible();
}

async function saved(page: Page): Promise<Uint8Array> {
	await expect(page).toHaveTitle(/^\*/);
	await page.keyboard.press("Control+S");
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
	const bytes = await readSimulatedFile(page, NAME);
	if (bytes === null) {
		throw new Error(`Soubor ${NAME} se neuložil.`);
	}
	return bytes;
}

/** What the dialog says: label → value. */
const details = (page: Page): Promise<Record<string, string>> =>
	dialog(page)
		.locator("dl")
		.evaluate((list) =>
			Object.fromEntries(
				[...list.querySelectorAll("dt")].map((label) => [
					label.textContent,
					label.nextElementSibling?.textContent ?? "",
				]),
			),
		);

const fields = (page: Page): Promise<string[]> =>
	dialog(page)
		.locator("input")
		.evaluateAll((inputs) =>
			inputs.map((input) =>
				input instanceof HTMLInputElement ? input.value : "",
			),
		);

test("dialog ukáže všechny údaje, otevře ho nabídka i Ctrl+D a zavře Esc", async ({
	page,
}) => {
	await gotoApp(page);
	// Without a document there is nothing to show.
	await page.keyboard.press("Control+D");
	await expect(dialog(page)).toBeHidden();

	const bytes = await open(page);
	await (await fromMenu(page, "Vlastnosti dokumentu…")).click();
	await expect(dialog(page)).toBeVisible();
	expect(await fields(page)).toEqual([
		HIDDEN.title,
		HIDDEN.author,
		HIDDEN.subject,
		HIDDEN.keywords,
	]);
	const shown = await details(page);
	const date = (value: string): Promise<string> =>
		page.evaluate(
			(text) =>
				new Intl.DateTimeFormat("cs-CZ", {
					dateStyle: "medium",
					timeStyle: "medium",
				}).format(new Date(text)),
			value,
		);
	expect(shown).toEqual({
		Soubor: NAME,
		Aplikace: HIDDEN.creator,
		"Převod do PDF": HIDDEN.producer,
		Vytvořeno: await date("2024-03-05T09:30:00+01:00"),
		Změněno: await date("2024-03-06T12:00:00Z"),
		"Počet stránek": "2",
		"Velikost souboru": expect.stringMatching(/^\d,\d+ kB \(\d\s\d{3} B\)$/),
		"Verze PDF": "1.7",
		"Chráněno heslem": "Ne",
	});
	expect(shown["Velikost souboru"]?.replace(/\s/g, "")).toContain(
		`(${bytes.length}B)`,
	);
	await page.keyboard.press("Escape");
	await expect(dialog(page)).toBeHidden();
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
});

test("chybějící údaje jsou „—“ a dokument bez skrytých údajů nic nenabídne", async ({
	page,
}) => {
	await open(page, {});
	await showProperties(page);
	expect(await fields(page)).toEqual(["", "", "", ""]);
	const shown = await details(page);
	for (const label of ["Aplikace", "Převod do PDF", "Vytvořeno", "Změněno"]) {
		expect(shown[label]).toBe("—");
	}
	await button(dialog(page), "Odstranit skryté údaje…").click();
	await expect(hiddenDialog(page)).toContainText("Není co odstranit.");
	await expect(button(hiddenDialog(page), "Odstranit")).toBeHidden();
	await button(hiddenDialog(page), "Zavřít").click();
	await expect(hiddenDialog(page)).toBeHidden();
	await expect(dialog(page)).toBeVisible();
});

test("změna se uloží na obě místa, jde vrátit a Zrušit nic nezmění", async ({
	page,
}) => {
	const original = await open(page);
	await showProperties(page);
	await dialog(page).getByLabel("Název").fill("Něco jiného");
	await button(dialog(page), "Zrušit").click();
	await expect(dialog(page)).toBeHidden();
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);

	// OK without a change isn't a change either.
	await showProperties(page);
	expect((await fields(page))[0]).toBe(HIDDEN.title);
	await button(dialog(page), "OK").click();
	await expect(dialog(page)).toBeHidden();
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);

	await showProperties(page);
	await dialog(page).getByLabel("Název").fill("Dodatek č. 1");
	await dialog(page).getByLabel("Klíčová slova").fill("");
	await dialog(page).getByLabel("Název").press("Enter");
	await expect(page).toHaveTitle(`*${NAME} – Pentimento PDF`);
	await expect(page.locator("#save-button")).toHaveClass(/primary/);

	await page.keyboard.press("Control+Z");
	await expect(message(page)).toHaveText(
		"Vráceno: změna vlastností dokumentu.",
	);
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
	await showProperties(page);
	expect(await fields(page)).toContain(HIDDEN.title);
	await page.keyboard.press("Escape");
	await page.keyboard.press("Control+Y");
	await expect(message(page)).toHaveText(
		"Znovu: vlastnosti dokumentu změněny.",
	);

	const bytes = await saved(page);
	const task = getDocument({ data: Uint8Array.from(bytes), verbosity: 0 });
	const { info, metadata } = await (await task.promise).getMetadata();
	await task.destroy();
	expect(info).toMatchObject({
		Title: "Dodatek č. 1",
		Author: HIDDEN.author,
		Creator: HIDDEN.creator,
		ModDate: "D:20240306120000Z",
	});
	expect(info).not.toHaveProperty("Keywords");
	expect(metadata?.get("dc:title")).toBe("Dodatek č. 1");
	expect(await foundIn(bytes, [HIDDEN.title, "pdf-lib", "Pentimento"])).toEqual(
		[],
	);
	expect(bytes.length).not.toBe(original.length);
	// The size is the one of the saved file.
	await showProperties(page);
	expect(
		(await details(page))["Velikost souboru"]?.replace(/\s/g, ""),
	).toContain(`(${bytes.length}B)`);
});

test("skryté údaje: seznam, odstranění jednou změnou, Zpět a čistý soubor", async ({
	page,
}) => {
	const original = await open(page);
	expect(await foundIn(original, ALL_TEXTS)).toEqual(ALL_TEXTS);
	await showProperties(page);
	await button(dialog(page), "Odstranit skryté údaje…").click();
	await expect(hiddenDialog(page).getByRole("listitem")).toHaveText([
		"Popisné údaje: název, autor, předmět, klíčová slova, aplikace, převod do PDF, datum vytvoření, datum změny, další údaje",
		"3 přílohy: „faktura.xml“, „poznamka.txt“, „podklad.csv“",
		"Skripty (JavaScript)",
	]);
	await expect(page.locator("#hidden-pdfa")).toBeHidden();
	// Cancelled: back to the properties, nothing changed.
	await page.keyboard.press("Escape");
	await expect(hiddenDialog(page)).toBeHidden();
	await expect(dialog(page)).toBeVisible();
	await expect(button(dialog(page), "Odstranit skryté údaje…")).toBeFocused();
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);

	await button(dialog(page), "Odstranit skryté údaje…").click();
	await button(hiddenDialog(page), "Odstranit").click();
	await expect(dialog(page)).toBeHidden();
	await expect(message(page)).toHaveText(
		"Odstraněno: popisné údaje, 3 přílohy, skripty.",
	);
	await expect(page).toHaveTitle(`*${NAME} – Pentimento PDF`);

	await page.keyboard.press("Control+Z");
	await expect(message(page)).toHaveText(
		"Vráceno: odstranění skrytých údajů — v dokumentu zase jsou.",
	);
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
	await page.keyboard.press("Control+Y");

	const bytes = await saved(page);
	expect(await foundIn(bytes, ALL_TEXTS)).toEqual([]);
	expect(await unusedInFile(bytes)).toEqual([]);
	await showProperties(page);
	expect(await fields(page)).toEqual(["", "", "", ""]);
	await button(dialog(page), "Odstranit skryté údaje…").click();
	await expect(hiddenDialog(page)).toContainText("Není co odstranit.");
});

test("u souboru s heslem heslo zůstane", async ({ page }) => {
	const doc = await withHiddenData();
	doc.encrypt({ userPassword: PASSWORD, ownerPassword: PASSWORD });
	await gotoApp(page);
	await openBytes(page, NAME, await doc.save());
	await page.locator("#password-input").fill(PASSWORD);
	await page.locator("#password-input").press("Enter");
	await expectOpened(page, NAME, 2);
	await showProperties(page);
	expect((await fields(page))[1]).toBe(HIDDEN.author);
	expect((await details(page))["Chráněno heslem"]).toBe("Ano");
	await button(dialog(page), "Odstranit skryté údaje…").click();
	await button(hiddenDialog(page), "Odstranit").click();
	await expect(message(page)).toContainText("Odstraněno:");
	const bytes = await saved(page);
	expect(await opensWith(bytes)).toBe("PasswordException");
	expect(await opensWith(bytes, PASSWORD)).toBe(2);
	const read = await PDFDocument.load(bytes, {
		password: PASSWORD,
		updateMetadata: false,
	});
	expect(read.getAuthor()).toBeUndefined();
	expect(read.getProducer()).toBeUndefined();
});

test("u PDF/A upozorní, že jím dokument přestane být", async ({ page }) => {
	await gotoApp(page);
	await openBytes(page, NAME, await pdfA({ part: 3, level: "B" }));
	await expectOpened(page, NAME, 2);
	await showProperties(page);
	await button(dialog(page), "Odstranit skryté údaje…").click();
	await expect(page.locator("#hidden-pdfa")).toBeVisible();
	await expect(page.locator("#hidden-pdfa")).toContainText(
		"Dokument přestane být PDF/A",
	);
});

test("rozepsaný text se před zobrazením vlastností vloží do dokumentu", async ({
	page,
}) => {
	await open(page, {});
	await page.getByRole("button", { name: "Upravit text" }).click();
	await page.locator(".textLayer span").first().dblclick();
	const editField = page.getByLabel("Upravit řádek textu");
	await editField.fill("Prepsana strana");
	await page.keyboard.press("Control+D");
	await expect(dialog(page)).toBeVisible();
	await expect(editField).toBeHidden();
	await expect(page).toHaveTitle(`*${NAME} – Pentimento PDF`);
});

test("vyjmutý soubor převezme popisné údaje zdroje", async ({ page }) => {
	await open(page);
	await setNextSave(page, "strana.pdf");
	await page.locator("#extract-pages").click();
	await expect(message(page)).toContainText("strana.pdf");
	const bytes = await readSimulatedFile(page, "strana.pdf");
	const doc = await PDFDocument.load(bytes ?? new Uint8Array(), {
		updateMetadata: false,
	});
	expect(doc.getTitle()).toBe(HIDDEN.title);
	expect(doc.getAuthor()).toBe(HIDDEN.author);
	expect(doc.getProducer()).toBe(HIDDEN.producer);
});

test("anglicky a v úzkém okně se všechno vejde", async ({ page }) => {
	await open(page);
	await page.setViewportSize({ width: 480, height: 640 });
	await (await fromMenu(page, "Vlastnosti dokumentu…")).click();
	for (const name of ["OK", "Zrušit", "Odstranit skryté údaje…"]) {
		await expect(button(dialog(page), name)).toBeInViewport({ ratio: 1 });
	}
	await page.keyboard.press("Escape");
	await page.locator("#more-button").click();
	await page.getByRole("menuitemradio", { name: "English" }).click();
	await page.keyboard.press("Control+D");
	await expect(
		dialog(page).getByRole("heading", { name: "Document properties" }),
	).toBeVisible();
	expect((await details(page))["Password protected"]).toBe("No");
	await button(dialog(page), "Remove hidden data…").click();
	await expect(hiddenDialog(page).getByRole("listitem")).toHaveText([
		/^Descriptive data: title, author, .*, other data$/,
		"3 attachments: “faktura.xml”, “poznamka.txt”, “podklad.csv”",
		"Scripts (JavaScript)",
	]);
	await button(hiddenDialog(page), "Remove").click();
	await expect(message(page)).toHaveText(
		"Removed: descriptive data, 3 attachments, scripts.",
	);
});
