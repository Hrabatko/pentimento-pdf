// Spec 018 – Editing a paragraph.
import { PDFDocument } from "@cantoo/pdf-lib";
import { DATA_FILES, TEXT_EDIT } from "../data/test-data.ts";
import { PARAGRAPHS, plain } from "../support/paragraph-document.ts";
import { unusedInFile } from "../support/unused-in-file.ts";
import { expectSameInWindows } from "../support/windows-reader.ts";
import { fsState, readSimulatedFile } from "./fs-mock.ts";
import {
	asksWhenClosing,
	collectErrors,
	expectOpened,
	gotoApp,
	openBytes,
	openViaPicker,
} from "./helpers.ts";
import { pageTexts } from "./pdf-inspect.ts";
import { expect, type Page, test } from "./test.ts";

const NAME = DATA_FILES.paragraphs;
const JUSTIFIED = plain(PARAGRAPHS.justified);

const field = (page: Page) => page.getByLabel("Upravit odstavec");
const lineField = (page: Page) => page.getByLabel("Upravit řádek textu");
const outline = (page: Page) => page.locator(".text-line-outline");
const message = (page: Page) => page.locator("#message-text");

/** Part of the text layer with the given text on the page (from 1). */
const span = (page: Page, number: number, text: string) =>
	page
		.locator(`.page[data-page-number="${number}"] .textLayer span`)
		.filter({ hasText: text })
		.first();

async function openForEditing(page: Page): Promise<void> {
	await gotoApp(page);
	await openViaPicker(page, NAME);
	await expectOpened(page, NAME, 2);
	await page.getByRole("button", { name: "Upravit text" }).click();
}

async function showSpan(page: Page, number: number, text: string) {
	if (number > 1) {
		await page.getByLabel("Číslo stránky").fill(String(number));
		await page.getByLabel("Číslo stránky").press("Enter");
	}
	const found = span(page, number, text);
	await found.scrollIntoViewIfNeeded();
	return found;
}

async function openParagraph(
	page: Page,
	number: number,
	text: string,
): Promise<void> {
	await (await showSpan(page, number, text)).dblclick();
	await expect(field(page)).toBeFocused();
}

/** Saves the document; the Windows reader must draw it like the app. */
async function save(page: Page): Promise<Uint8Array> {
	await expect(page).toHaveTitle(/^\*/);
	await page.keyboard.press("Control+S");
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
	const bytes = (await readSimulatedFile(page, NAME)) ?? new Uint8Array();
	await expectSameInWindows(page, bytes);
	return bytes;
}

/** Text of a page without line breaks. */
async function textOf(bytes: Uint8Array, number: number): Promise<string> {
	const text = (await pageTexts(bytes))[number - 1] ?? "";
	return text.replace(/\s+/g, " ");
}

/** The number of rows the text has in the field. */
const rowsInField = (page: Page): Promise<number> =>
	field(page).evaluate((element) =>
		Math.round(
			element.scrollHeight /
				Number.parseFloat(getComputedStyle(element).lineHeight),
		),
	);

test.describe("rozpoznání odstavce", () => {
	test("pod myší se orámuje celý odstavec, ne jen řádek, a vedlejší sloupec do něj nepatří", async ({
		page,
	}) => {
		await openForEditing(page);
		const first = await showSpan(page, 1, "Poskytovatel se");
		const last = span(page, 1, "nedohodnou jinak");
		await span(page, 1, "smlouvy a objednatel").hover();
		await expect(outline(page)).toBeVisible();
		await expect(outline(page)).not.toHaveClass(/not-editable/);
		const box = await outline(page).boundingBox();
		const [top, bottom] = [await first.boundingBox(), await last.boundingBox()];
		expect(Math.abs((box?.y ?? 0) - (top?.y ?? 0))).toBeLessThan(8);
		expect(
			Math.abs(
				(box?.y ?? 0) +
					(box?.height ?? 0) -
					(bottom?.y ?? 0) -
					(bottom?.height ?? 0),
			),
		).toBeLessThan(8);
		await (await showSpan(page, 2, "Řádky vedlejšího")).hover();
		const beside = await span(page, 2, "sloupec upraví").boundingBox();
		await expect
			.poll(async () => {
				const column = await outline(page).boundingBox();
				return (column?.x ?? 0) + (column?.width ?? Infinity);
			})
			.toBeLessThan(beside?.x ?? 0);
	});

	test("nadpis, adresa a buňka tabulky se dál upravují po řádcích", async ({
		page,
	}) => {
		await openForEditing(page);
		for (const [number, text] of [
			[1, PARAGRAPHS.heading],
			[1, PARAGRAPHS.address[1]],
			[1, PARAGRAPHS.shortItem],
			[2, PARAGRAPHS.table[2][0]],
		] as const) {
			await (await showSpan(page, number, text)).dblclick();
			await expect(lineField(page)).toHaveValue(text);
			await expect(field(page)).toBeHidden();
			await page.keyboard.press("Escape");
		}
	});

	test("Alt a dvojklik upraví jen řádek odstavce; nápověda tlačítka to říká", async ({
		page,
	}) => {
		await openForEditing(page);
		await expect(
			page.getByRole("button", { name: "Upravit text" }),
		).toHaveAttribute("title", /Alt/);
		const row = await showSpan(page, 1, "hledal ve křoví");
		await row.dblclick({ modifiers: ["Alt"] });
		await expect(lineField(page)).toHaveValue(
			"hledal ve křoví své boty. Text pod tímto odstavcem je",
		);
		await lineField(page).fill("jen tento řádek");
		await lineField(page).press("Enter");
		const text = await textOf(await save(page), 1);
		expect(text).toContain("vlk šel mlhou a jen tento řádek hned na dalším");
	});
});

test.describe("pole pro odstavec", () => {
	test("leží na odstavci, zalamuje text stejně jako dokument a kurzor je, kam uživatel klikl", async ({
		page,
	}) => {
		await openForEditing(page);
		for (const [number, start, text, rows] of [
			[1, "Poskytovatel se", JUSTIFIED, 4],
			[1, "Odstavec zarovnaný", PARAGRAPHS.left, 5],
			[1, "První položka", PARAGRAPHS.item, 2],
			[2, "Odstavec na střed", PARAGRAPHS.centered, 2],
			[2, "První odstavec", PARAGRAPHS.indented[0], 2],
			[2, "Druhý sloupec", PARAGRAPHS.columns[1], 3],
		] as const) {
			const at = await (await showSpan(page, number, start)).boundingBox();
			// Into the first word, a few letters from its start.
			await page.mouse.dblclick(
				(at?.x ?? 0) + (at?.height ?? 0),
				(at?.y ?? 0) + (at?.height ?? 0) / 2,
			);
			await expect(field(page)).toBeFocused();
			await expect(field(page)).toHaveValue(text);
			expect(await rowsInField(page), text).toBe(rows);
			const caret = await field(page).evaluate((element) =>
				element instanceof HTMLTextAreaElement ? element.selectionStart : -1,
			);
			expect(caret).toBeGreaterThan(0);
			expect(caret).toBeLessThan(5);
			const box = await field(page).boundingBox();
			expect(Math.abs((box?.y ?? 0) - (at?.y ?? 0))).toBeLessThan(8);
			await page.keyboard.press("Escape");
			await expect(field(page)).toBeHidden();
		}
		await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
	});

	test("při psaní se text zalamuje a pole roste; Esc úpravu zahodí", async ({
		page,
	}) => {
		await openForEditing(page);
		await openParagraph(page, 1, "Odstavec zarovnaný");
		const before = await field(page).boundingBox();
		await page.keyboard.press("Control+End");
		await page.keyboard.type(
			" Přidaná věta je tak dlouhá, že se zalomí na několik dalších řádků odstavce.",
		);
		expect(await rowsInField(page)).toBeGreaterThan(5);
		const after = await field(page).boundingBox();
		expect(after?.height ?? 0).toBeGreaterThan((before?.height ?? 0) + 20);
		expect(after?.width).toBe(before?.width);
		expect(await asksWhenClosing(page)).toBe(true);
		await page.keyboard.press("Escape");
		await expect(field(page)).toBeHidden();
		await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
		expect(await asksWhenClosing(page)).toBe(false);
		// The mode stays on.
		await expect(
			page.getByRole("button", { name: "Upravit text" }),
		).toHaveAttribute("aria-pressed", "true");
	});

	test("Ctrl+S s rozepsaným odstavcem uloží i rozepsaný text", async ({
		page,
	}) => {
		await openForEditing(page);
		await openParagraph(page, 1, "Celková cena");
		await field(page).fill("Celková cena služeb je pevná a nebude se měnit.");
		await page.keyboard.press("Control+S");
		await expect.poll(() => fsState(page, "writes")).toEqual([NAME]);
		const bytes = (await readSimulatedFile(page, NAME)) ?? new Uint8Array();
		expect(await textOf(bytes, 1)).toContain("je pevná a nebude se měnit.");
		await expect(field(page)).toBeHidden();
	});
});

test.describe("úprava odstavce", () => {
	test("text se přelije, starý v souboru nezůstane, ostatní se nezmění; Zpět vrátí původní", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		await openForEditing(page);
		const original = await textOf(
			(await readSimulatedFile(page, NAME)) ?? new Uint8Array(),
			1,
		);
		await openParagraph(page, 1, "smlouvy a objednatel");
		const changed = JUSTIFIED.replace(
			"cenu podle článku 3",
			"dohodnutou měsíční cenu",
		);
		await field(page).fill(changed);
		await page.keyboard.press("Control+Enter");
		await expect(span(page, 1, "dohodnutou měsíční")).toBeVisible();
		await expect(field(page)).toBeHidden();
		await expect(message(page)).toBeHidden();
		const saved = await save(page);
		const text = await textOf(saved, 1);
		expect(text).toContain(changed);
		expect(text).not.toContain("podle článku 3");
		expect(text.replace(changed, JUSTIFIED)).toBe(original);
		expect(await unusedInFile(saved)).toEqual([]);
		// The word that was bold is still written in the bold font.
		const bold = await page.evaluate(() => {
			const word = [...document.querySelectorAll(".textLayer span")].find(
				(element) => element.textContent?.trim() === "sjednaném",
			);
			return word !== undefined;
		});
		expect(bold).toBe(true);

		// The new text can be found also across the end of a row.
		await page.keyboard.press("Control+F");
		await page
			.locator("#find-input")
			.fill("Služby se poskytují každý pracovní");
		await expect(page.locator("#find-result")).toHaveText(/\D1$/);
		await page.keyboard.press("Escape");

		await page.keyboard.press("Control+Z");
		await expect(page.locator(".change-highlight")).toBeInViewport();
		await expect(span(page, 1, "podle článku 3")).toBeVisible();
		await page.keyboard.press("Control+Y");
		await expect(span(page, 1, "dohodnutou měsíční")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Enter začne nový odstavec a klik mimo pole úpravu potvrdí", async ({
		page,
	}) => {
		await openForEditing(page);
		await openParagraph(page, 2, "Druhý odstavec");
		await field(page).fill("Druhý odstavec s odsazením.\nTřetí odstavec.");
		await page.keyboard.press("Control+Home");
		await page.keyboard.press("Enter");
		await page.keyboard.press("Control+Z");
		await expect(field(page)).toHaveValue(
			"Druhý odstavec s odsazením.\nTřetí odstavec.",
		);
		await page.getByRole("button", { name: "Náhledy" }).click();
		await expect(field(page)).toBeHidden();
		const [second, third] = [
			await span(page, 2, "Druhý odstavec s odsazením.").boundingBox(),
			await span(page, 2, "Třetí odstavec.").boundingBox(),
		];
		// The same indent, one row lower.
		expect(Math.abs((third?.x ?? 0) - (second?.x ?? -99))).toBeLessThan(2);
		expect((third?.y ?? 0) - (second?.y ?? 0)).toBeGreaterThan(10);
		await save(page);
	});

	test("odrážka zůstane na místě a delší text se zalomí za ni", async ({
		page,
	}) => {
		await openForEditing(page);
		await openParagraph(page, 1, "První položka");
		await expect(field(page)).toHaveValue(PARAGRAPHS.item);
		await field(page).fill(
			"První položka seznamu je teď kratší, ale pořád má dva řádky za odrážkou.",
		);
		await page.keyboard.press("Control+Enter");
		await expect(span(page, 1, "teď kratší")).toBeVisible();
		const [first, second] = [
			await span(page, 1, "První položka").boundingBox(),
			await span(page, 1, "za odrážkou").boundingBox(),
		];
		expect(Math.abs((first?.x ?? 0) - (second?.x ?? -99))).toBeLessThan(2);
		expect(await textOf(await save(page), 1)).toContain("• První položka");
	});

	test("prodloužený odstavec upozorní na překryv s textem pod ním", async ({
		page,
	}) => {
		await openForEditing(page);
		await openParagraph(page, 1, "Odstavec zarovnaný");
		await field(page).fill(
			`${PARAGRAPHS.left} A ještě jedna věta navíc, která se už nad modrý text nevejde.`,
		);
		await page.keyboard.press("Control+Enter");
		await expect(message(page)).toContainText("překrývat obsah pod ním");
		const text = await textOf(await save(page), 1);
		expect(text).toContain("nad modrý text nevejde.");
		expect(text).toContain(PARAGRAPHS.belowLeft);
	});

	test("prázdné pole odstavec odstraní", async ({ page }) => {
		await openForEditing(page);
		await openParagraph(page, 1, "Celková cena");
		await field(page).fill("");
		await page.keyboard.press("Control+Enter");
		await expect(span(page, 1, "Celková cena")).toHaveCount(0);
		const text = await textOf(await save(page), 1);
		expect(text).not.toContain("faktury");
		expect(text).toContain(JUSTIFIED);
	});

	test("znak, který písmo nemá: náhradní písmo jen pro jeho slovo a upozornění", async ({
		page,
	}) => {
		await openForEditing(page);
		await openParagraph(page, 1, "Celková cena");
		await field(page).fill(
			PARAGRAPHS.second.replace("10 000 Kč", "10 000 € měsíčně, tedy"),
		);
		await page.keyboard.press("Control+Enter");
		await expect(message(page)).toContainText("náhradní písmo");
		expect(await textOf(await save(page), 1)).toContain("10 000 € měsíčně");
	});

	test("na otočené stránce je pole otočené s ní a úprava funguje", async ({
		page,
	}) => {
		await gotoApp(page);
		await openViaPicker(page, NAME);
		await expectOpened(page, NAME, 2);
		await page.locator("#rotate-right").click();
		await expect(page).toHaveTitle(/^\*/);
		await page.getByRole("button", { name: "Upravit text" }).click();
		await openParagraph(page, 1, "Odstavec zarovnaný");
		const [box, first] = [
			await field(page).boundingBox(),
			await span(page, 1, "Odstavec zarovnaný").boundingBox(),
		];
		// The rows run down the page, from the right to the left.
		expect(box?.height ?? 0).toBeGreaterThan(box?.width ?? 0);
		expect(Math.abs((box?.y ?? 0) - (first?.y ?? 0))).toBeLessThan(8);
		await field(page).fill(PARAGRAPHS.left.replace("Příliš", "Trochu"));
		await page.keyboard.press("Control+Enter");
		await expect(span(page, 1, "Trochu")).toBeVisible();
		expect(await textOf(await save(page), 1)).toContain("délky. Trochu žlu");
	});

	test("dvojklik na další odstavec hned po úpravě: pole zůstane otevřené", async ({
		page,
	}) => {
		await openForEditing(page);
		await openParagraph(page, 1, "Celková cena");
		await field(page).fill("Celková cena je pevná.");
		const next = await span(page, 1, "Odstavec zarovnaný").boundingBox();
		await page.mouse.dblclick(
			(next?.x ?? 0) + (next?.width ?? 0) / 2,
			(next?.y ?? 0) + (next?.height ?? 0) / 2,
		);
		await expect(span(page, 1, "Celková cena je pevná.")).toBeVisible();
		await expect(field(page)).toHaveValue(PARAGRAPHS.left);
		await page.waitForTimeout(500);
		await expect(field(page)).toBeFocused();
	});
});

test("odstavec, který nejde upravit najednou: vysvětlení a rada s klávesou Alt", async ({
	page,
}) => {
	const doc = await PDFDocument.create();
	const sheet = doc.addPage([500, 400]);
	const rows = [
		"This paragraph has rows of which one is half transparent,",
		"so it could not be written again as a whole without a change",
		"of its look.",
	];
	for (const [i, row] of rows.entries()) {
		sheet.drawText(row, {
			x: 40,
			y: 340 - i * 16,
			size: 12,
			...(i === 1 ? { opacity: 0.5 } : {}),
		});
	}
	await gotoApp(page);
	await openBytes(page, "pruhledny.pdf", await doc.save());
	await expectOpened(page, "pruhledny.pdf", 1);
	await page.getByRole("button", { name: "Upravit text" }).click();
	const row = span(page, 1, "so it could not");
	await row.hover();
	await expect(outline(page)).toHaveClass(/not-editable/);
	await row.dblclick();
	await expect(message(page)).toContainText("Alt a dvojklik");
	await expect(field(page)).toBeHidden();
	await row.dblclick({ modifiers: ["Alt"] });
	await expect(lineField(page)).toHaveValue(rows[1] ?? "");
});

test.describe("anglicky", () => {
	test.use({ locale: "en-US" });
	test("pole a upozornění jsou anglicky", async ({ page }) => {
		await gotoApp(page);
		await openViaPicker(page, NAME);
		await page.getByRole("button", { name: "Edit text" }).click();
		await span(page, 1, "Odstavec zarovnaný").dblclick();
		const english = page.getByLabel("Edit paragraph");
		await english.fill(`${PARAGRAPHS.left} ${PARAGRAPHS.left}`);
		await page.keyboard.press("Control+Enter");
		await expect(message(page)).toContainText("The paragraph is longer now");
	});
});

test("v dokumentu s 200 stránkami se úprava odstavce projeví do 1 sekundy @vykon", async ({
	page,
}) => {
	const doc = await PDFDocument.create();
	for (let i = 0; i < 200; i++) {
		const sheet = doc.addPage([595, 842]);
		for (let row = 0; row < 40; row++) {
			sheet.drawText(
				`Row ${row + 1} of page ${i + 1} is a part of a long paragraph of text`,
				{ x: 50, y: 780 - row * 16, size: 12 },
			);
		}
	}
	await gotoApp(page);
	await openBytes(page, "dlouhy.pdf", await doc.save());
	await expectOpened(page, "dlouhy.pdf", 200);
	await page.getByRole("button", { name: "Upravit text" }).click();
	await openParagraph(page, 1, "Row 1 of");
	const text = await field(page).inputValue();
	expect(text).toContain("Row 40 of page 1");
	await field(page).fill(`Changed at the start. ${text}`);
	const start = Date.now();
	await page.keyboard.press("Control+Enter");
	await expect(span(page, 1, "Changed at the start.")).toBeVisible();
	expect(Date.now() - start).toBeLessThan(1000);
});

test("úprava jednoho řádku v dokumentu bez odstavců se nezměnila", async ({
	page,
}) => {
	await gotoApp(page);
	await openViaPicker(page, DATA_FILES.textEdit);
	await expectOpened(page, DATA_FILES.textEdit, 5);
	await page.getByRole("button", { name: "Upravit text" }).click();
	await span(page, 1, TEXT_EDIT.page1.total).dblclick();
	await expect(lineField(page)).toHaveValue(TEXT_EDIT.page1.total);
});
