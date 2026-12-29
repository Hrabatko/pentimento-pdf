// Spec 027 and 028 – Hiding personal data: the panel, marking, the list, the copy.
import { readFile } from "node:fs/promises";
import { degrees, type PDFDocument } from "@cantoo/pdf-lib";
import type { Locator } from "@playwright/test";
import type { Pixels } from "../../src/core/hiding/pictures.ts";
import { DATA_FILES } from "../data/test-data.ts";
import { contrast, rgbOf } from "../support/contrast.ts";
import { drawn, newDocument, readByPdfJs } from "../support/hiding.ts";
import { foundIn } from "../support/whole-file.ts";
import {
	fsState,
	readSimulatedFile,
	setFsOption,
	setNextOpen,
	setNextSave,
} from "./fs-mock.ts";
import {
	asksWhenClosing,
	dataFile,
	expectOpened,
	fromMenu,
	gotoApp,
	openBytes,
} from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

const NAME = "Smlouva Novák.pdf";
const COPY = "Smlouva [JMÉNO 1] – bez údajů.pdf";

const FIRST = [
	"Prodávající Jan Novák, bytem Dlouhá 12, Praha",
	"Kupující Contoso Stavby, s.r.o., IČO 12345678",
	"Novák předá věc paní Novákové do pěti dnů.",
];
const SECOND = ["Podpis: JAN NOVÁK", "Kontakt: jan.novak@example.com"];

const panel = (page: Page): Locator => page.locator("#hiding-panel");
const field = (page: Page): Locator => panel(page).getByLabel("Text ke skrytí");
const kind = (page: Page, name: string): Locator =>
	panel(page).getByRole("radio", { name, exact: true });
/** What the user has added. */
const items = (page: Page): Locator =>
	page.locator("#hiding-list .hiding-item");
/** What the program proposed. */
const suggested = (page: Page): Locator =>
	page.locator("#hiding-suggested .hiding-item");
const marks = (page: Page): Locator => page.locator(".hiding-mark");
const summary = (page: Page): Locator => page.locator("#hiding-dialog");
const message = (page: Page): Locator => page.locator("#message-text");

const button = (within: Locator, name: string): Locator =>
	within.getByRole("button", { name, exact: true });

async function contract(
	change: (doc: PDFDocument) => void = () => undefined,
): Promise<Uint8Array> {
	const { doc, page } = await newDocument();
	for (const rows of [FIRST, SECOND]) {
		page(...rows.map((text, i) => ({ x: 40, y: 350 - 24 * i, text })));
	}
	change(doc);
	return doc.save();
}

async function open(
	page: Page,
	change?: (doc: PDFDocument) => void,
	pageCount = 2,
): Promise<Uint8Array> {
	const bytes = await contract(change);
	await gotoApp(page);
	await openBytes(page, NAME, bytes);
	await expectOpened(page, NAME, pageCount);
	return bytes;
}

async function openPanel(page: Page): Promise<void> {
	await (await fromMenu(page, "Skrýt citlivé údaje…")).click();
	await expect(field(page)).toBeFocused();
	await expect(page.locator("#hiding-status")).toBeEmpty();
}

async function add(page: Page, text: string, what = "Jméno"): Promise<void> {
	const before = await items(page).count();
	await field(page).fill(text);
	await kind(page, what).check();
	await button(panel(page), "Přidat").click();
	await expect(items(page)).toHaveCount(before + 1);
}

/** The row of the item; a click opens it and closes the one before. */
const row = (page: Page, text: string): Locator =>
	panel(page).locator(`.hiding-open[title="${text}"]`);

async function openItem(page: Page, text: string): Promise<void> {
	if ((await row(page, text).getAttribute("aria-expanded")) !== "true") {
		await row(page, text).click();
	}
	await expect(row(page, text)).toHaveAttribute("aria-expanded", "true");
}

async function removeItem(page: Page, text: string): Promise<void> {
	await openItem(page, text);
	await button(panel(page), `Odebrat ze seznamu: ${text}`).click();
	await expect(row(page, text)).toHaveCount(0);
}

/** What the rows say under the texts: "JMÉNO 1 · 4 místa". */
const about = (list: Locator): Locator => list.locator(".hiding-open small");

interface Box {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

/** Runs in the window: where the text is on the page. */
function placeOfText(text: string): Box {
	for (const span of document.querySelectorAll(".textLayer span")) {
		const node = span.firstChild;
		const from = node instanceof Text ? node.data.indexOf(text) : -1;
		if (node !== null && from >= 0) {
			const range = document.createRange();
			range.setStart(node, from);
			range.setEnd(node, from + text.length);
			const { x, y, width, height } = range.getBoundingClientRect();
			return { x, y, width, height };
		}
	}
	throw new Error(`Text „${text}“ na stránce není.`);
}

/**
 * Where the text is once it stays there. The page gets narrower when the panel
 * opens: the text moves and for a moment it's hidden, then its place is 0, 0.
 */
async function settledPlace(page: Page, text: string): Promise<Box> {
	const find = (): Promise<Box> => page.evaluate(placeOfText, text);
	let box = await find();
	let same = 0;
	await expect(async () => {
		const last = box;
		await page.evaluate(
			() =>
				new Promise((resolve) => {
					requestAnimationFrame(resolve);
				}),
		);
		box = await find();
		const stays =
			box.width > 0 &&
			box.x === last.x &&
			box.y === last.y &&
			box.width === last.width;
		same = stays ? same + 1 : 0;
		expect(same).toBeGreaterThanOrEqual(5);
	}).toPass({ intervals: [0], timeout: 5000 });
	return box;
}

/** Marks the text on the page with the mouse, from its first letter to its last. */
async function markText(page: Page, text: string): Promise<void> {
	const box = await settledPlace(page, text);
	const middle = box.y + box.height / 2;
	await page.mouse.move(box.x + 1, middle);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width - 1, middle, { steps: 5 });
	await page.mouse.up();
}

async function saveCopy(page: Page): Promise<Uint8Array> {
	await setNextSave(page, "kopie.pdf");
	await button(panel(page), "Uložit kopii…").click();
	await button(summary(page), "Uložit kopii…").click();
	await expect(message(page)).toHaveText(
		"Kopie „kopie.pdf“ je uložená. Otevřený dokument se nezměnil.",
	);
	const bytes = await readSimulatedFile(page, "kopie.pdf");
	if (bytes === null) {
		throw new Error("Kopie se neuložila.");
	}
	return bytes;
}

/** A label is narrower than the text was, so there may be a space after it. */
const textOf = async (bytes: Uint8Array): Promise<string> =>
	(await readByPdfJs(bytes))
		.flat()
		.join(" ")
		.replace(/\s+/g, " ")
		.replace(/\] ([,.])/g, "]$1");

test("celá cesta: označit, zkontrolovat souhrn, uložit kopii; dokument se nezmění", async ({
	page,
	baseURL,
}) => {
	const requests: string[] = [];
	page.on("request", (request) => requests.push(request.url()));
	const original = await open(page);
	await openPanel(page);
	await expect(page.locator("#hiding-empty")).toHaveText(
		"Jména, firmy a adresy program sám nepozná. Přidejte je, třeba označením na stránce.",
	);
	await expect(suggested(page)).toHaveCount(1);
	const email = panel(page).getByLabel("Skrýt údaj jan.novak@example.com");
	await expect(email).toBeChecked();
	await email.uncheck();
	await expect(button(panel(page), "Uložit kopii…")).toBeDisabled();
	await expect(button(panel(page), "Zkopírovat text")).toBeDisabled();
	await email.check();

	await add(page, "Jan Novák");
	await add(page, "Contoso Stavby", "Firma");
	await add(page, "Dlouhá 12, Praha", "Adresa");
	await expect(about(items(page))).toHaveText([
		"JMÉNO 1 · 4 místa",
		"FIRMA 1 · 1 místo",
		"ADRESA 1 · 1 místo",
	]);
	await expect(page.locator("#hiding-empty")).toBeHidden();

	await button(panel(page), "Uložit kopii…").click();
	await expect(summary(page)).toContainText("Skryjí se 4 údaje na 7 místech.");
	await expect(summary(page)).toContainText("popisné údaje, přílohy a skripty");
	await expect(summary(page)).toContainText("Program nemusel najít všechno.");
	await button(summary(page), "Zrušit").click();
	await expect(summary(page)).toBeHidden();
	expect(await fsState(page, "writes")).toEqual([]);

	const copy = await saveCopy(page);
	expect(await fsState(page, "lastSuggestedName")).toBe(COPY);
	expect(await textOf(copy)).toBe(
		"Prodávající [JMÉNO 1], bytem [ADRESA 1] " +
			"Kupující [FIRMA 1], IČO 12345678 " +
			"[JMÉNO 1] předá věc paní [JMÉNO 1] do pěti dnů. " +
			"Podpis: [JMÉNO 1] Kontakt: [E-MAIL 1]",
	);
	expect(
		await foundIn(copy, ["Novák", "NOVÁK", "novak", "Contoso", "Dlouhá"]),
	).toEqual([]);

	// Nothing has changed in the open document, nothing was sent anywhere.
	await expect(page).toHaveTitle(`${NAME} – Pentimento PDF`);
	await expect(page.locator("#save-button")).toBeDisabled();
	await expect(page.locator("#undo-button")).toBeDisabled();
	expect(await fsState(page, "writes")).toEqual(["kopie.pdf"]);
	expect(Buffer.from((await readSimulatedFile(page, NAME)) ?? [])).toEqual(
		Buffer.from(original),
	);
	expect(await asksWhenClosing(page)).toBe(false);
	const { origin } = new URL(baseURL ?? "");
	expect(requests.filter((url) => !/^(?:blob|data):/.test(url))).not.toEqual(
		[],
	);
	expect(
		requests.filter(
			(url) => !/^(?:blob|data):/.test(url) && !url.startsWith(`${origin}/`),
		),
	).toEqual([]);
});

test("označení myší: celá slova, druh údaje a místa vidět na stránce", async ({
	page,
}) => {
	await open(page);
	await openPanel(page);
	for (const [marked, text, what] of [
		["n Nov", "Jan Novák", "Jméno"],
		["Contoso Stavby", "Contoso Stavby", "Firma"],
		["Dlouhá 12, Praha", "Dlouhá 12, Praha", "Adresa"],
		["12345678", "12345678", "Jiný"],
	] as const) {
		await markText(page, marked);
		await expect(field(page)).toHaveValue(text);
		await expect(kind(page, what)).toBeChecked();
	}
	// Nothing is added before the user agrees; the e-mail on the next page is
	// proposed by the program.
	await expect(items(page)).toHaveCount(0);
	await expect(
		page.locator('.page[data-page-number="1"] .hiding-mark'),
	).toHaveCount(0);

	// A new item goes in with Enter; the marks are where the text is.
	await markText(page, "Jan Novák");
	await field(page).press("Enter");
	await expect(items(page)).toHaveCount(1);
	await expect(field(page)).toHaveValue("");
	await expect(field(page)).toBeFocused();
	const first = page.locator('.page[data-page-number="1"]');
	await expect(first.locator(".hiding-mark")).toHaveCount(3);
	await expect(first.locator(".hiding-mark.is-similar")).toHaveCount(2);
	const word = first.locator(".textLayer span", { hasText: FIRST[0] ?? "" });
	const [mark, row] = await Promise.all([
		first.locator(".hiding-mark:not(.is-similar)").boundingBox(),
		word.boundingBox(),
	]);
	expect(Math.abs((mark?.y ?? 0) - (row?.y ?? 99))).toBeLessThan(8);
	expect(mark?.x).toBeGreaterThan(row?.x ?? Number.POSITIVE_INFINITY);

	// The marks keep their place at another zoom and after turning the page.
	await page.keyboard.press("Control++");
	await expect(first.locator(".hiding-mark")).toHaveCount(3);
});

test("podobné tvary, jednotlivá místa a celý údaj jde nechat viditelné", async ({
	page,
}) => {
	await open(page);
	await openPanel(page);
	await add(page, "Jan Novák");
	const similar = panel(page).getByRole("group", {
		name: "Podobné tvary – zkontrolujte",
	});
	await expect(similar.getByRole("checkbox")).toHaveCount(2);
	await expect(similar.getByRole("checkbox", { checked: true })).toHaveCount(2);
	const wife = similar.getByLabel("Novákové");
	await wife.uncheck();
	await expect(wife).toBeFocused();
	await expect(marks(page).and(page.locator(".is-visible"))).toHaveCount(1);

	const place = panel(page).getByLabel("Skrýt na straně 2: JAN NOVÁK");
	await place.uncheck();
	await expect(place).toBeFocused();
	await expect(
		panel(page).getByLabel("Skrýt na straně 1: Novákové"),
	).toBeDisabled();

	// A click on the place goes to it and shows which one it is.
	const go = panel(page).getByRole("button", { name: /JAN NOVÁK/ });
	await go.click();
	await expect(go).toHaveAttribute("aria-current", "true");
	await expect(page.locator("#page-input")).toHaveValue("2");
	await expect(page.locator(".hiding-mark.is-current")).toBeInViewport();

	const copy = await saveCopy(page);
	const text = await textOf(copy);
	expect(text).toContain("[JMÉNO 1] předá věc paní Novákové");
	expect(text).toContain("Podpis: JAN NOVÁK Kontakt: [E-MAIL 1]");

	await button(panel(page), "Uložit kopii…").click();
	await expect(summary(page)).toContainText(
		"Viditelná zůstanou 2 místa: Novákové, JAN NOVÁK",
	);
	await page.keyboard.press("Escape");
	await expect(summary(page)).toBeHidden();

	await panel(page).getByLabel("Skrýt údaj Jan Novák").uncheck();
	await panel(page).getByLabel("Skrýt údaj jan.novak@example.com").uncheck();
	await expect(button(panel(page), "Uložit kopii…")).toBeDisabled();
	await panel(page).getByLabel("Skrýt údaj Jan Novák").check();
	await expect(place).not.toBeChecked();
});

test("návrhy programu: co pozná, co ne a co má zůstat vidět", async ({
	page,
}) => {
	const { doc, page: write } = await newDocument();
	write(
		...[
			"Klient A, IČO: 12345679, DIČ: CZ12345679",
			"Eva Veselá, r. č. 855101/0006, tel. +420 777 123 456",
			"účet 19-2000145399/0800, eva@example.com",
			"cena 125 000 000 Kč do 30. 11. 2026, č. 89/2012 Sb.",
			"Volejte prosím na číslo 777 123",
			"456 nebo na 777123456.",
		].map((text, i) => ({ x: 20, y: 350 - 24 * i, text })),
	);
	await gotoApp(page);
	await openBytes(page, NAME, await doc.save());
	await expectOpened(page, NAME, 1);
	await openPanel(page);
	await expect(page.locator("#hiding-total")).toHaveText(
		"Skryje se 6 údajů · 8 míst",
	);
	// The phone is there three times, once divided by the end of a row.
	await expect(about(suggested(page))).toHaveText([
		"IČO 1 · 1 místo",
		"DIČ 1 · 1 místo",
		"RODNÉ ČÍSLO 1 · 1 místo",
		"TELEFON 1 · 3 místa",
		"ÚČET 1 · 1 místo",
		"E-MAIL 1 · 1 místo",
	]);
	await expect(marks(page)).toHaveCount(9);

	// The amount can still be added by hand.
	await add(page, "125 000 000 Kč", "Jiný");
	await panel(page).getByLabel("Skrýt údaj CZ12345679").uncheck();
	await removeItem(page, "eva@example.com");
	await expect(suggested(page)).toHaveCount(5);
	await button(panel(page), "Uložit kopii…").click();
	await expect(summary(page)).toContainText(
		"Žádné jméno, firmu ani adresu jste nepřidali.",
	);
	await button(summary(page), "Zrušit").click();
	await add(page, "Eva Veselá");
	expect(await textOf(await saveCopy(page))).toBe(
		"Klient A, IČO: [IČO 1], DIČ: CZ12345679 " +
			"[JMÉNO 1], r. č. [RODNÉ ČÍSLO 1], tel. [TELEFON 1] " +
			"účet [ÚČET 1], eva@example.com " +
			"cena [ÚDAJ 1] do 30. 11. 2026, č. 89/2012 Sb. " +
			"Volejte prosím na číslo [TELEFON 1] nebo na [TELEFON 1].",
	);
	await expect(summary(page)).toBeHidden();
	await button(panel(page), "Uložit kopii…").click();
	await expect(summary(page)).not.toContainText("jste nepřidali");
});

test("hledání jde zrušit a spustit znovu, okno mezitím reaguje", async ({
	page,
}) => {
	const { doc, page: write } = await newDocument();
	for (let i = 0; i < 150; i++) {
		write(
			...Array.from({ length: 30 }, (_, row) => ({
				x: 20,
				y: 380 - 12 * row,
				size: 8,
				text: `Prodávající předá kupujícímu věc číslo ${i} v pořádku a včas, viz bod ${row}.`,
			})),
			{ x: 20, y: 10, size: 8, text: `tel. 777 123 ${100 + i}` },
		);
	}
	await gotoApp(page);
	await openBytes(page, NAME, await doc.save());
	await expectOpened(page, NAME, 150);
	const status = page.locator("#hiding-status");
	const cancel = button(panel(page), "Zrušit hledání");
	await (await fromMenu(page, "Skrýt citlivé údaje…")).click();
	// Right in the window, before the search can end.
	await page.evaluate(() => {
		document.getElementById("hiding-search")?.click();
	});
	await expect(status).toHaveText("Hledání je zrušené, seznam není úplný.");
	await expect(cancel).toHaveCount(0);
	await expect(suggested(page)).toHaveCount(0);
	await expect(button(panel(page), "Uložit kopii…")).toBeDisabled();

	await button(panel(page), "Prohledat dokument").click();
	await expect(status).toBeEmpty();
	await expect(page.locator("#hiding-search")).toBeHidden();
	// A long list isn't shown all at once.
	await expect(page.locator("#hiding-total")).toHaveText(
		"Skryje se 150 údajů · 150 míst",
	);
	await expect(suggested(page)).toHaveCount(100);
	await button(panel(page), "Zobrazit další návrhy").click();
	await expect(suggested(page)).toHaveCount(150);
	await expect(row(page, "777 123 200")).toBeFocused();
	await expect(button(panel(page), "Zobrazit další návrhy")).toHaveCount(0);
});

test("dvě stě stránek textu projde do 3 sekund a okno nezamrzne (027) @vykon", async ({
	page,
}) => {
	const { doc, page: write } = await newDocument();
	for (let i = 0; i < 200; i++) {
		write(
			...Array.from({ length: 45 }, (_, row) => ({
				x: 15,
				y: 385 - 8.4 * row,
				size: 6,
				text:
					row % 15 === 7
						? `Zástupce č. ${i}, tel. 777 ${100 + i} ${100 + row}, e-mail z${i}x${row}@example.com, účet 19-2000145399/0800, převzal`
						: `${row}. Prodávající předá kupujícímu věc v ceně 125 000 Kč do 14 dnů od 25. 12. 2026 v místě plnění podle bodu ${i}.`,
			})),
		);
	}
	await gotoApp(page);
	await openBytes(page, NAME, await doc.save());
	await expectOpened(page, NAME, 200);
	// The first pages are being drawn in the meantime.
	await expect(page.locator(".textLayer span").first()).toBeVisible();
	const entry = await fromMenu(page, "Skrýt citlivé údaje…");
	const { total, longest } = await entry.evaluate(async (button) => {
		const status = document.getElementById("hiding-status");
		if (!(button instanceof HTMLElement) || status === null) {
			throw new Error("Panel není.");
		}
		const start = performance.now();
		let last = start;
		let longest = 0;
		button.click();
		do {
			await new Promise((resolve) => {
				setTimeout(resolve, 0);
			});
			const now = performance.now();
			longest = Math.max(longest, now - last);
			last = now;
		} while (status.textContent !== "");
		return { total: last - start, longest };
	});
	console.log(
		`Hledání ${Math.round(total)} ms, nejdelší pauza ${Math.round(longest)} ms`,
	);
	await expect(page.locator("#hiding-total")).toContainText(
		"Skryje se 1201 údajů",
	);
	expect(total).toBeLessThan(3000);
	expect(longest).toBeLessThan(600);
});

test("štítek jde přejmenovat, stejný u dvou údajů se ohlásí a údaj v něm být nesmí", async ({
	page,
}) => {
	await open(page);
	await openPanel(page);
	await add(page, "Jan Novák");
	await add(page, "Contoso Stavby", "Firma");
	await openItem(page, "Jan Novák");
	await panel(page).getByLabel("Štítek pro Jan Novák").fill("[STRANA]");
	// A click right from the field: the label is renamed and the item opened.
	await row(page, "Contoso Stavby").click();
	await expect(about(items(page)).first()).toHaveText("STRANA · 4 místa");
	const buyer = panel(page).getByLabel("Štítek pro Contoso Stavby");
	await buyer.fill("[strana]");
	await buyer.press("Tab");
	// Both rows say so, also the one that is closed.
	await expect(
		items(page).getByText("Stejný štítek má i jiný údaj."),
	).toHaveCount(2);
	await expect(buyer).toHaveAttribute("aria-invalid", "true");
	await expect(about(items(page)).last()).toHaveText("strana · 1 místo");
	await buyer.fill("[Novák a spol.]");
	await buyer.press("Tab");
	await expect(
		items(page).getByText("Stejný štítek má i jiný údaj."),
	).toHaveCount(0);
	await button(panel(page), "Uložit kopii…").click();
	await expect(message(page)).toHaveText(
		"Ve štítku „[Novák a spol.]“ je některý ze skrývaných údajů. Přejmenujte ho.",
	);
	await page.locator("#message-close").click();
	await buyer.fill("[KUPUJÍCÍ]");
	const text = await textOf(await saveCopy(page));
	expect(text).toContain("Prodávající [STRANA], bytem");
	expect(text).toContain("Kupující [KUPUJÍCÍ], IČO");

	await removeItem(page, "Jan Novák");
	await expect(items(page)).toHaveCount(1);
	await expect(field(page)).toBeFocused();
});

test("krátký nebo neexistující text panel odmítne, text jde opravit", async ({
	page,
}) => {
	await open(page);
	await openPanel(page);
	const error = page.locator("#hiding-error");
	for (const [text, answer] of [
		["", "Text je moc krátký."],
		["Dvořák", "Takový text v dokumentu není. Hledají se celá slova."],
	] as const) {
		await field(page).fill(text);
		await field(page).press("Enter");
		await expect(error).toHaveText(answer);
	}
	await field(page).pressSequentially("ová");
	await expect(error).toBeEmpty();
	await expect(items(page)).toHaveCount(0);
});

test("zkopírování textu: stránky s čísly a štítky, nic se neuloží", async ({
	page,
	context,
}) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await open(
		page,
		(doc) => {
			doc.addPage([400, 400]).drawRectangle({ width: 300, height: 300 });
		},
		3,
	);
	await openPanel(page);
	await add(page, "Jan Novák");
	await button(panel(page), "Zkopírovat text").click();
	await button(summary(page), "Zkopírovat text").click();
	await expect(message(page)).toHaveText(
		"Text dokumentu se štítky je ve schránce. Bez textu jsou stránky: 3.",
	);
	const copied = await page.evaluate(() => navigator.clipboard.readText());
	expect(copied.replaceAll("\r\n", "\n")).toBe(
		[
			"--- Strana 1 ---",
			"",
			"Prodávající [JMÉNO 1], bytem Dlouhá 12, Praha",
			"Kupující Contoso Stavby, s.r.o., IČO 12345678",
			"[JMÉNO 1] předá věc paní [JMÉNO 1] do pěti dnů.",
			"",
			"--- Strana 2 ---",
			"",
			"Podpis: [JMÉNO 1]",
			"Kontakt: [E-MAIL 1]",
			"",
			"--- Strana 3 ---",
			"",
		].join("\n"),
	);
	expect(await fsState(page, "writes")).toEqual([]);
	expect(await asksWhenClosing(page)).toBe(false);
});

test("otevřený soubor kopií přepsat nejde", async ({ page }) => {
	const original = await open(page);
	await openPanel(page);
	await add(page, "Jan Novák");
	await setNextSave(page, NAME);
	await button(panel(page), "Uložit kopii…").click();
	await button(summary(page), "Uložit kopii…").click();
	const question = page.getByRole("dialog", {
		name: "Původní soubor nejde přepsat",
	});
	await expect(question).toContainText(`„${NAME}“ je otevřený dokument`);
	await setNextSave(page, NAME);
	await button(question, "Vybrat jiný název").click();
	await expect(question).toBeVisible();
	await setNextSave(page, "jina.pdf");
	await button(question, "Vybrat jiný název").click();
	await expect(message(page)).toContainText("Kopie „jina.pdf“ je uložená.");
	expect(Buffer.from((await readSimulatedFile(page, NAME)) ?? [])).toEqual(
		Buffer.from(original),
	);
	expect(await fsState(page, "writes")).toEqual(["jina.pdf"]);
});

test("neuložená kopie: chyba zápisu i zrušený dialog nechají práci rozdělanou", async ({
	page,
}) => {
	await open(page);
	await openPanel(page);
	await add(page, "Jan Novák");
	await setFsOption(page, { failWrites: true });
	await setNextSave(page, "kopie.pdf");
	await button(panel(page), "Uložit kopii…").click();
	await button(summary(page), "Uložit kopii…").click();
	await expect(message(page)).toContainText("kopie.pdf");
	expect(await asksWhenClosing(page)).toBe(true);
	await setFsOption(page, { failWrites: false });
	await saveCopy(page);
	expect(await asksWhenClosing(page)).toBe(false);
});

test("zavření panelu, okna i dokumentu s rozdělaným označením se zeptá", async ({
	page,
}) => {
	await open(page);
	await openPanel(page);
	const question = page.getByRole("dialog", {
		name: "Zahodit označené údaje?",
	});
	// Only what the program proposed: nothing to ask about.
	await expect(suggested(page)).toHaveCount(1);
	await button(panel(page), "Zavřít panel").click();
	await expect(panel(page)).toBeHidden();
	expect(await asksWhenClosing(page)).toBe(false);

	await openPanel(page);
	await add(page, "Jan Novák");
	expect(await asksWhenClosing(page)).toBe(true);
	await button(panel(page), "Zavřít panel").click();
	await button(question, "Zrušit").click();
	await expect(items(page)).toHaveCount(1);

	await setNextOpen(page, [NAME]);
	await page.locator("#open-button").click();
	await button(question, "Zrušit").click();
	await expect(items(page)).toHaveCount(1);
	await setNextOpen(page, [NAME]);
	await page.locator("#open-button").click();
	await button(question, "Zahodit").click();
	await expect(panel(page)).toBeHidden();
	await expect(marks(page)).toHaveCount(0);
	expect(await asksWhenClosing(page)).toBe(false);
});

test("úprava dokumentu při otevřeném panelu: místa se najdou znovu, údaje zůstanou", async ({
	page,
}) => {
	await open(page);
	await openPanel(page);
	await add(page, "Jan Novák");
	await expect(items(page)).toContainText("4 místa");
	await expect(suggested(page)).toHaveCount(1);
	await page.locator('.thumb[data-index="1"]').click();
	await page
		.locator("#thumbnail-panel")
		.getByRole("button", { name: "Smazat", exact: true })
		.click();
	await expect(page.locator("#page-count")).toHaveText("/ 1");
	await expect(items(page)).toContainText("3 místa");
	await expect(marks(page)).toHaveCount(3);
	await expect(suggested(page)).toHaveCount(0);
	await expect(panel(page)).toContainText("Program nenašel žádné rodné číslo");
	await page.keyboard.press("Control+Z");
	await expect(items(page)).toContainText("4 místa");
	await expect(suggested(page)).toHaveCount(1);
	expect(await textOf(await saveCopy(page))).toContain("Podpis: [JMÉNO 1]");
});

test("údaj připsaný při otevřeném panelu program navrhne, odebraný už ne", async ({
	page,
}) => {
	const { doc, page: write } = await newDocument();
	write({
		x: 20,
		y: 370,
		size: 9,
		text: "tel. +420 777 123 456, účet 19-2000145399/0800",
	});
	await gotoApp(page);
	await openBytes(page, NAME, await doc.save());
	await expectOpened(page, NAME, 1);
	await openPanel(page);
	await expect(suggested(page)).toHaveCount(2);
	await page.getByRole("button", { name: "Upravit text" }).click();
	await page.getByRole("button", { name: "Přidat text" }).click();
	const box = await page.locator('.page[data-page-number="1"]').boundingBox();
	await page.mouse.click(
		(box?.x ?? 0) + (box?.width ?? 0) * 0.05,
		(box?.y ?? 0) + (box?.height ?? 0) * 0.4,
	);
	await expect(page.getByLabel(/^Nový text/)).toBeFocused();
	await page.keyboard.type("777123456, účet CZ65 0800 0000 1920 0014 5399");
	await page.keyboard.press("Enter");
	await page.keyboard.type("cena 125 000 000 Kč, tel. 605 111 222");
	await page.keyboard.press("Control+Enter");
	await expect(suggested(page)).toHaveCount(3);
	await expect(suggested(page).nth(0)).toContainText("2 místa");
	await expect(suggested(page).nth(1)).toContainText("2 místa");

	await removeItem(page, "605 111 222");
	await expect(suggested(page)).toHaveCount(2);
	await page.locator("#undo-button").click();
	await expect(suggested(page).nth(0)).toContainText("1 místo");
	await page.locator("#redo-button").click();
	await expect(suggested(page).nth(0)).toContainText("2 místa");
	await expect(suggested(page)).toHaveCount(2);
});

test("vyplněné pole se přidá kliknutím a v kopii je z něj text", async ({
	page,
}) => {
	await open(page, (doc) => {
		const name = doc.getForm().createTextField("zmocnenec");
		name.setText("Eva Veselá");
		name.addToPage(doc.getPage(0), { x: 40, y: 200, width: 200, height: 24 });
	});
	await openPanel(page);
	const box = await page.locator('.page[data-page-number="1"]').boundingBox();
	const scale = (box?.width ?? 0) / 400;
	await page.mouse.click(
		(box?.x ?? 0) + 60 * scale,
		(box?.y ?? 0) + (400 - 212) * scale,
	);
	await expect(field(page)).toHaveValue("Eva Veselá");
	const before = await marks(page).count();
	await field(page).press("Enter");
	await expect(marks(page)).toHaveCount(before + 1);
	const copy = await saveCopy(page);
	expect(await textOf(copy)).toContain("[JMÉNO 1]");
	expect(await foundIn(copy, ["Veselá"])).toEqual([]);
});

/** Rectangles to be black. */
const areas = (page: Page): Locator =>
	page.locator("#hiding-area-list .hiding-item");
const areaButton = (page: Page): Locator => button(panel(page), "Obdélník");

/** Drags over the place given in the coordinates of a page 400 × 400. */
async function dragOver(
	page: Page,
	[x0, y0, x1, y1]: readonly [number, number, number, number],
	pageNumber = 1,
): Promise<void> {
	const box = await page
		.locator(`.page[data-page-number="${pageNumber}"] canvas`)
		.boundingBox();
	const at = (x: number, y: number): [number, number] => [
		(box?.x ?? 0) + (x / 400) * (box?.width ?? 0),
		(box?.y ?? 0) + (1 - y / 400) * (box?.height ?? 0),
	];
	await page.mouse.move(...at(x0, y0));
	await page.mouse.down();
	await page.mouse.move(...at((x0 + x1) / 2, (y0 + y1) / 2), { steps: 3 });
	await page.mouse.move(...at(x1, y1), { steps: 3 });
	await page.mouse.up();
}

/** A signature drawn by a line. */
const SIGNATURE =
	"150 90 m 170 150 190 60 210 110 c 230 140 240 90 250 105 c S";

function sign(doc: PDFDocument): void {
	const { context } = doc;
	doc
		.getPage(0)
		.node.addContentStream(
			context.register(context.stream(`q 2 w ${SIGNATURE} Q`)),
		);
}

test("obdélník myší: podpis v kopii není, dokument se nezmění", async ({
	page,
}) => {
	const bytes = await open(page, sign);
	expect(await foundIn(bytes, ["170 150 190 60"])).toHaveLength(1);
	await openPanel(page);
	// The program proposes the e-mail; without it only the rectangle hides.
	await suggested(page).getByRole("checkbox").first().uncheck();
	const save = button(panel(page), "Uložit kopii…");
	await expect(save).toBeDisabled();

	await expect(areaButton(page)).toHaveAttribute("aria-pressed", "false");
	await areaButton(page).click();
	await expect(areaButton(page)).toHaveAttribute("aria-pressed", "true");
	await expect(panel(page)).toContainText("Táhněte myší přes místo");
	// Any direction; a click alone marks nothing and text isn't selected.
	await page.locator('.page[data-page-number="1"]').click();
	await expect(areas(page)).toHaveCount(0);
	await dragOver(page, [270, 160, 130, 50]);
	await expect(areas(page)).toHaveCount(1);
	await expect(areas(page)).toContainText("Obdélník 1");
	await expect(areas(page)).toContainText("Strana 1");
	await expect(areaButton(page)).toHaveAttribute("aria-pressed", "false");
	await expect(
		panel(page).getByLabel("Začernit obdélník 1 na straně 1"),
	).toBeFocused();
	await expect(field(page)).toHaveValue("");
	expect(await page.evaluate(() => String(getSelection()))).toBe("");
	await expect(page.locator(".hiding-mark.is-black")).toHaveCount(1);

	// One rectangle at a time: dragging selects text again.
	await markText(page, "Jan Novák");
	await expect(field(page)).toHaveValue("Jan Novák");
	await field(page).fill("");

	await expect(save).toBeEnabled();
	await save.click();
	await expect(summary(page)).toContainText("Začerní se 1 obdélník.");
	await button(summary(page), "Zrušit").click();
	const copy = await saveCopy(page);
	expect(await foundIn(copy, ["170 150 190 60"])).toEqual([]);
	expect(await textOf(copy)).toContain("Jan Novák, bytem");
	await expect(page.locator("#save-button")).toBeDisabled();
});

test("obdélník jde nechat vidět, najít a odebrat; zavření se zeptá", async ({
	page,
}) => {
	await open(page, sign);
	await openPanel(page);
	await areaButton(page).click();
	await dragOver(page, [130, 50, 270, 160]);
	await areas(page).getByRole("checkbox").uncheck();
	await expect(page.locator(".hiding-mark.is-black")).toHaveCount(0);
	await areas(page).getByRole("checkbox").check();
	await expect(page.locator(".hiding-mark.is-black")).toHaveCount(1);

	await page.locator("#page-input").fill("2");
	await page.locator("#page-input").press("Enter");
	await areas(page)
		.getByRole("button", { name: /Obdélník 1/ })
		.first()
		.click();
	await expect(
		page.locator(".hiding-mark.is-black.is-current"),
	).toBeInViewport();

	expect(await asksWhenClosing(page)).toBe(true);
	await button(panel(page), "Odebrat obdélník 1").click();
	await expect(areas(page)).toHaveCount(0);
	await expect(areaButton(page)).toBeFocused();
	await expect(marks(page).and(page.locator(".is-black"))).toHaveCount(0);
});

test("označování obdélníku zruší Esc, druhé stisknutí i úprava textu", async ({
	page,
}) => {
	await open(page);
	await openPanel(page);
	const frame = page.locator(".hiding-area-frame");
	const isOff = async (): Promise<void> => {
		await expect(areaButton(page)).toHaveAttribute("aria-pressed", "false");
		await expect(frame).toHaveCount(0);
		await expect(areas(page)).toHaveCount(0);
		await expect(panel(page)).toBeVisible();
	};
	await areaButton(page).click();
	await page.keyboard.press("Escape");
	await isOff();
	await expect(areaButton(page)).toBeFocused();
	await areaButton(page).press("Enter");
	await expect(frame).toBeFocused();
	await page.keyboard.press("Escape");
	await isOff();
	await areaButton(page).click();
	await areaButton(page).click();
	await isOff();
	await areaButton(page).click();
	await page.locator("#edit-text-button").click();
	await isOff();
	await areaButton(page).click();
	await expect(page.locator("#edit-text-button")).toHaveAttribute(
		"aria-pressed",
		"false",
	);
	await page.locator("#hiding-close").click();
	await expect(panel(page)).toBeHidden();
	await expect(page.locator(".hiding-area-tool")).toHaveCount(0);
});

test("obdélník klávesnicí na otočené stránce při jiném zvětšení", async ({
	page,
}) => {
	await open(page, (doc) => {
		sign(doc);
		doc.getPage(0).setRotation(degrees(90));
	});
	await openPanel(page);
	await page.getByRole("button", { name: "Oddálit" }).click();
	await areaButton(page).press("Enter");
	const frame = page.locator(".hiding-area-frame");
	await expect(frame).toBeFocused();
	await expect(panel(page)).toContainText("Šipky obdélník posouvají");
	const sheet = page.locator('.page[data-page-number="1"] canvas');
	const places = async (): Promise<readonly [Box, Box]> => {
		const [of, own] = [await sheet.boundingBox(), await frame.boundingBox()];
		if (of === null || own === null) {
			throw new Error("Obdélník na stránce není.");
		}
		return [of, own];
	};
	// Turned by 90° clockwise: [130, 50, 270, 160] lies from the left 50–160 and
	// from the top 130–270.
	const press = async (key: string, times: number): Promise<void> => {
		for (let i = 0; i < Math.abs(Math.round(times)); i++) {
			await page.keyboard.press(key);
		}
	};
	const [start, first] = await places();
	const unit = start.width / 400;
	const left = (first.x - start.x - 50 * unit) / 4;
	const top = (first.y - start.y - 130 * unit) / 4;
	await press(left > 0 ? "ArrowLeft" : "ArrowRight", left);
	await press(top > 0 ? "ArrowUp" : "ArrowDown", top);
	const wide = (first.width - 110 * unit) / 4;
	const high = (first.height - 140 * unit) / 4;
	await press(wide > 0 ? "Shift+ArrowLeft" : "Shift+ArrowRight", wide);
	await press(high > 0 ? "Shift+ArrowUp" : "Shift+ArrowDown", high);
	const [, moved] = await places();
	expect(Math.abs(moved.x - start.x - 50 * unit)).toBeLessThan(5);
	expect(Math.abs(moved.height - 140 * unit)).toBeLessThan(5);
	// It can't get out of the page.
	await press("ArrowLeft", 60);
	const [, atEdge] = await places();
	expect(Math.abs(atEdge.x - start.x)).toBeLessThan(2);
	await press("ArrowRight", (50 * unit) / 4);
	await page.keyboard.press("Enter");
	await expect(areas(page).getByRole("checkbox")).toBeFocused();
	const copy = await saveCopy(page);
	expect(await foundIn(copy, ["170 150 190 60"])).toEqual([]);
	expect(await textOf(copy)).toContain("Jan Novák, bytem");
});

const darkPoints = ({ data }: Pixels): number => {
	let count = 0;
	for (let i = 0; i < data.length; i += 4) {
		count += (data[i] ?? 0) < 60 ? 1 : 0;
	}
	return count;
};

test("sken: program nabídne rozpoznání, pak v něm hledá a začerní i obrázek", async ({
	page,
}) => {
	test.slow();
	await gotoApp(page);
	const name = DATA_FILES.scanText;
	const bytes = new Uint8Array(await readFile(dataFile(name)));
	await openBytes(page, name, bytes);
	await expectOpened(page, name, 3);
	await openPanel(page);
	const offer = page.locator("#hiding-scans");
	await expect(offer).toContainText("Skeny bez textu: 1.");
	await button(offer, "Rozpoznat text").click();
	await expect(message(page)).toContainText("Text je rozpoznaný", {
		timeout: 60_000,
	});
	await expect(offer).toBeHidden();
	await add(page, "Contoso s.r.o.", "Firma");
	await expect(marks(page)).toHaveCount(1);
	await setNextSave(page, "kopie.pdf");
	await button(panel(page), "Uložit kopii…").click();
	await expect(summary(page)).toContainText(
		"Text skenu je jen rozpoznaný a program v něm mohl údaj přehlédnout. Stránky: 1",
	);
	await button(summary(page), "Uložit kopii…").click();
	await expect(message(page)).toContainText("Kopie „kopie.pdf“ je uložená.");
	const copy = (await readSimulatedFile(page, "kopie.pdf")) ?? new Uint8Array();
	const text = await textOf(copy);
	expect(text).toContain("[FIRMA 1]");
	expect(text).toContain("Faktura");
	expect(text).not.toContain("Contoso");
	// The black is in the picture itself.
	const after = darkPoints(await drawn(copy, 0));
	const original = darkPoints(await drawn(bytes, 0));
	expect(after).toBeGreaterThan(original * 1.5);
	// The recognized text can be taken back.
	await page.locator("#undo-button").click();
	await expect(offer).toBeVisible();
});

test("stránku, ze které místo nejde vyříznout, program převede a řekne to", async ({
	page,
}) => {
	await open(page, sign);
	await openPanel(page);
	await add(page, "Jan Novák");
	await areaButton(page).click();
	// Only half of the signature: its line can't be divided.
	await dragOver(page, [130, 50, 200, 160]);
	await setNextSave(page, "kopie.pdf");
	await button(panel(page), "Uložit kopii…").click();
	await button(summary(page), "Uložit kopii…").click();
	await expect(message(page)).toContainText(
		"jen převodem stránky na obrázek s textem. Stránky: 1",
	);
	// The message disappears; the panel keeps it until something changes.
	const result = page.locator("#hiding-result");
	await expect(result).toContainText("na obrázek s textem. Stránky: 1");
	await areas(page).getByRole("checkbox").uncheck();
	await expect(result).toBeHidden();
	const copy = (await readSimulatedFile(page, "kopie.pdf")) ?? new Uint8Array();
	expect(await foundIn(copy, ["170 150 190 60"])).toEqual([]);
	expect(await textOf(copy)).toContain("Prodávající [JMÉNO 1], bytem");
});

test("celé jde ovládat klávesnicí", async ({ page }) => {
	await open(page);
	const { keyboard } = page;
	const tab = async (times = 1): Promise<void> => {
		for (let i = 0; i < times; i++) {
			await keyboard.press("Tab");
		}
	};
	await page.locator("#more-button").focus();
	await keyboard.press("Enter");
	await expect(page.getByRole("menu")).toBeVisible();
	await page.getByRole("menuitem", { name: "Skrýt citlivé údaje…" }).focus();
	await keyboard.press("Enter");
	await expect(field(page)).toBeFocused();
	await keyboard.type("Jan Novák");
	await keyboard.press("Enter");
	await expect(items(page)).toHaveCount(1);

	// What it is: with the arrows, once there is a text.
	await keyboard.type("Contoso Stavby");
	await tab(2);
	await expect(kind(page, "Jméno")).toBeFocused();
	await keyboard.press("ArrowRight");
	await expect(kind(page, "Firma")).toBeChecked();
	await tab();
	await expect(button(panel(page), "Přidat")).toBeFocused();
	await keyboard.press("Enter");
	await expect(about(items(page)).last()).toHaveText("FIRMA 1 · 1 místo");
	await expect(field(page)).toBeFocused();

	// Text → rectangle → the row → its eye → similar forms → label → places.
	await tab(2);
	await expect(row(page, "Jan Novák")).toBeFocused();
	await expect(row(page, "Jan Novák")).toHaveAttribute(
		"aria-expanded",
		"false",
	);
	await keyboard.press("Enter");
	await expect(row(page, "Jan Novák")).toHaveAttribute("aria-expanded", "true");
	await expect(row(page, "Jan Novák")).toBeFocused();
	await expect(page.locator(".hiding-mark.is-current")).toHaveCount(1);
	const eye = panel(page).getByLabel("Skrýt údaj Jan Novák");
	await tab();
	await expect(eye).toBeFocused();
	await keyboard.press("Space");
	await expect(eye).not.toBeChecked();
	await expect(eye).toBeFocused();
	await keyboard.press("Space");
	await tab();
	await keyboard.press("Space");
	await expect(
		panel(page).getByRole("checkbox", { checked: false }),
	).toHaveCount(2);
	await keyboard.press("Space");
	await tab(2);
	await expect(panel(page).getByLabel("Štítek pro Jan Novák")).toBeFocused();
	await keyboard.type("[PRODÁVAJÍCÍ]");
	await tab();
	await expect(about(items(page)).first()).toHaveText("PRODÁVAJÍCÍ · 4 místa");
	const first = panel(page)
		.getByRole("button", { name: /^Strana 1/ })
		.first();
	await expect(first).toBeFocused();
	await tab();
	await expect(
		panel(page).getByLabel("Skrýt na straně 1: Jan Novák"),
	).toBeFocused();

	await setNextSave(page, "kopie.pdf");
	await button(panel(page), "Uložit kopii…").focus();
	await keyboard.press("Enter");
	await expect(button(summary(page), "Uložit kopii…")).toBeFocused();
	await keyboard.press("Enter");
	await expect(message(page)).toContainText("Kopie „kopie.pdf“ je uložená.");
	const copy = await readSimulatedFile(page, "kopie.pdf");
	expect(await textOf(copy ?? new Uint8Array())).toContain(
		"Prodávající [PRODÁVAJÍCÍ], bytem",
	);
});

/** The agreement from the pictures in the Store: 7 items at 12 places. */
async function openAgreement(page: Page): Promise<void> {
	const { doc, page: write } = await newDocument();
	write(
		...[
			"CONTOSO",
			"Objednatel: Contoso s.r.o., IČO 12345679",
			"Zhotovitelka: Jana Nováková, r. č. 855101/0006",
			"Telefon: +420 777 123 456",
			"E-mail: jana.novakova@example.com",
			"Číslo účtu: 19-2000145399/0800",
			"1. Jana Nováková připraví pro Contoso s.r.o. návrh.",
			"2. Objednatel zaplatí Janě Novákové 18 000 Kč.",
			"3. Změny musí Nováková předem odsouhlasit.",
		].map((text, i) => ({ x: 20, y: 370 - 24 * i, text })),
	);
	await gotoApp(page);
	await openBytes(page, NAME, await doc.save());
	await expectOpened(page, NAME, 1);
	await openPanel(page);
}

test.describe("jednoduchý panel (028)", () => {
	const total = (page: Page): Locator => page.locator("#hiding-total");
	const opened = (page: Page): Locator =>
		page.locator('.hiding-open[aria-expanded="true"]');

	test("sedm údajů je v okně vysokém 768 bodů vidět najednou", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1366, height: 768 });
		await openAgreement(page);
		await add(page, "Contoso s.r.o.", "Firma");
		await add(page, "Jana Nováková");
		await row(page, "Jana Nováková").click();
		await expect(opened(page)).toHaveCount(0);
		await expect(total(page)).toHaveText("Skryje se 7 údajů · 12 míst");
		const rows = panel(page).locator(".hiding-row");
		await expect(rows).toHaveCount(7);
		for (const each of await rows.all()) {
			await expect(each).toBeInViewport({ ratio: 1 });
		}
		// Nothing has to be scrolled for it, and nothing is cut off on the side.
		const list = page.locator(".hiding-items");
		expect(
			await list.evaluate((each) => [
				each.scrollHeight - each.clientHeight,
				each.scrollWidth - each.clientWidth,
			]),
		).toEqual([0, 0]);
		await expect(panel(page).locator(".hiding-check")).toHaveText([
			"1 ke kontrole",
			"2 ke kontrole",
		]);
	});

	test("druh se vybírá, až když je co přidat; součet počítá i obdélníky", async ({
		page,
	}) => {
		await openAgreement(page);
		const kinds = page.locator("#hiding-kinds");
		await expect(kinds).toBeHidden();
		await expect(button(panel(page), "Přidat")).toBeHidden();
		await field(page).fill("Contoso");
		await expect(kinds).toBeVisible();
		await field(page).fill(" ");
		await expect(kinds).toBeHidden();
		await markText(page, "Contoso s.r.o.");
		await expect(kinds).toBeVisible();
		await expect(kind(page, "Firma")).toBeChecked();
		await field(page).press("Enter");
		await expect(kinds).toBeHidden();
		await expect(total(page)).toHaveText("Skryje se 6 údajů · 8 míst");

		await areaButton(page).click();
		await dragOver(page, [200, 60, 300, 100]);
		await expect(total(page)).toHaveText(
			"Skryje se 6 údajů · 8 míst · 1 obdélník",
		);
		for (const eye of await panel(page)
			.locator("ul:not(#hiding-area-list) .hiding-row input")
			.all()) {
			await eye.uncheck();
		}
		await expect(total(page)).toHaveText("Začerní se 1 obdélník");
		await areas(page).getByRole("checkbox").uncheck();
		await expect(total(page)).toHaveText("Zatím se nic neskryje");
		await expect(button(panel(page), "Uložit kopii…")).toBeDisabled();
	});

	test("rozbalený je jeden údaj; nový s podobnými tvary se rozbalí sám", async ({
		page,
	}) => {
		await openAgreement(page);
		await add(page, "Jana Nováková");
		await expect(opened(page)).toHaveAttribute("title", "Jana Nováková");
		const forms = panel(page).getByRole("group", {
			name: "Podobné tvary – zkontrolujte",
		});
		await expect(forms).toBeInViewport({ ratio: 1 });
		// Adding doesn't take the user to another place of the document.
		await expect(page.locator(".hiding-mark.is-current")).toHaveCount(0);
		await add(page, "18 000 Kč", "Jiný");
		await expect(opened(page)).toHaveCount(0);

		await row(page, "+420 777 123 456").click();
		await expect(opened(page)).toHaveAttribute("title", "+420 777 123 456");
		await expect(page.locator(".hiding-mark.is-current")).toHaveCount(1);
		await row(page, "Jana Nováková").click();
		await expect(opened(page)).toHaveCount(1);
		await expect(opened(page)).toHaveAttribute("title", "Jana Nováková");
		// The first place of the item is the one shown on the page.
		const places = panel(page).locator(".hiding-go");
		await expect(places).toHaveCount(4);
		await expect(places.first()).toHaveAttribute("aria-current", "true");
		await row(page, "Jana Nováková").click();
		await expect(opened(page)).toHaveCount(0);
		await expect(page.locator(".hiding-mark.is-current")).toHaveCount(0);
	});

	test("oko ukáže místo, i když je na jiné straně", async ({ page }) => {
		const { doc, page: write } = await newDocument();
		write({ x: 20, y: 370, text: "Prodávající Jan Novák, tel. 777 123 456" });
		write(
			{ x: 20, y: 370, text: "Podpis: Jan Novák" },
			{ x: 20, y: 340, text: "Zapsal J. Novák, jan@example.com" },
		);
		await gotoApp(page);
		await openBytes(page, NAME, await doc.save());
		await expectOpened(page, NAME, 2);
		await openPanel(page);
		await add(page, "Jan Novák");
		const shown = page.locator("#page-input");
		const current = page.locator(".hiding-mark.is-current");
		await expect(shown).toHaveValue("1");

		// The eye of a place always shows which place it is.
		for (const [number, look] of [
			["2", "is-visible"],
			["1", "is-visible"],
			["2", "is-hidden"],
		] as const) {
			const eye = panel(page).getByLabel(
				`Skrýt na straně ${number}: Jan Novák`,
			);
			await eye.click();
			await expect(shown).toHaveValue(number);
			await expect(current).toHaveCount(1);
			await expect(current).toHaveClass(new RegExp(look));
			await expect(current).toBeInViewport({ ratio: 1 });
			await expect(eye).toBeFocused();
			await expect(
				panel(page).locator(".hiding-go[aria-current]"),
			).toContainText(`Strana ${number}`);
		}

		// So does a similar form or a whole item that isn't seen at all.
		const phone = panel(page).getByLabel("Skrýt údaj 777 123 456");
		await phone.uncheck();
		await expect(shown).toHaveValue("1");
		await expect(current).toBeInViewport({ ratio: 1 });
		await expect(phone).toBeFocused();
		await expect(opened(page)).toHaveAttribute("title", "Jan Novák");
		await expect(panel(page).locator(".hiding-go[aria-current]")).toHaveCount(
			0,
		);
		const form = panel(page).getByRole("checkbox", { name: "J. Novák" });
		await form.first().uncheck();
		await expect(shown).toHaveValue("2");
		await expect(current).toBeInViewport({ ratio: 1 });
		await expect(form.first()).toBeFocused();

		// What is seen already doesn't move the document.
		const scroll = page.locator("#viewer-container");
		const before = await scroll.evaluate(({ scrollTop }) => scrollTop);
		await panel(page).getByLabel("Skrýt údaj Jan Novák").uncheck();
		await panel(page).getByLabel("Skrýt údaj jan@example.com").uncheck();
		await expect(suggested(page).last()).toHaveClass(/is-visible/);
		expect(await scroll.evaluate(({ scrollTop }) => scrollTop)).toBe(before);
	});

	test("štítky jsou po změně jazyka v novém jazyce, přepsané zůstanou", async ({
		page,
	}) => {
		await openAgreement(page);
		await add(page, "Contoso s.r.o.", "Firma");
		await panel(page).locator(".hiding-label").fill("[OBJEDNATEL]");
		await panel(page).locator(".hiding-label").press("Tab");
		await add(page, "Jana Nováková");
		const label = panel(page).locator(".hiding-label");
		await expect(label).toHaveValue("[JMÉNO 1]");
		const language = async (name: string): Promise<void> => {
			await page.locator("#more-button").click();
			await page.getByRole("menuitemradio", { name }).click();
			await page.keyboard.press("Escape");
		};
		await language("English");
		await expect(label).toHaveValue("[NAME 1]");
		await expect(about(items(page))).toHaveText([
			"OBJEDNATEL · 3 places",
			"NAME 1 · 4 places",
		]);
		await expect(about(suggested(page)).first()).toHaveText(
			"COMPANY ID 1 · 1 place",
		);
		await language("Čeština");
		await expect(label).toHaveValue("[JMÉNO 1]");
		await language("English");

		await setNextSave(page, "copy.pdf");
		await page.locator("#hiding-save").click();
		await page.locator("#hiding-confirm").click();
		await expect(message(page)).toContainText("copy.pdf");
		const copy = await readSimulatedFile(page, "copy.pdf");
		const text = await textOf(copy ?? new Uint8Array());
		expect(text).toContain("[NAME 1]");
		expect(text).toContain("[OBJEDNATEL]");
		expect(text).toContain("[COMPANY ID 1]");
		expect(text).not.toMatch(/\[(JMÉNO|IČO|TELEFON)/);
	});

	test("oko obdélníku ho ukáže, i když je na jiné straně", async ({ page }) => {
		await open(page);
		await openPanel(page);
		await areaButton(page).click();
		await dragOver(page, [200, 60, 300, 100]);
		await expect(areas(page)).toHaveCount(1);
		const shown = page.locator("#page-input");
		await shown.fill("2");
		await shown.press("Enter");
		await expect(shown).toHaveValue("2");
		await areas(page).getByRole("checkbox").uncheck();
		await expect(shown).toHaveValue("1");
		await expect(page.locator(".hiding-mark.is-current")).toBeInViewport({
			ratio: 1,
		});
	});

	test("řádek jde rozbalit i sbalit kliknutím kamkoli, i na šipku", async ({
		page,
	}) => {
		await openAgreement(page);
		await add(page, "Jana Nováková");
		await row(page, "Jana Nováková").click();
		for (const text of ["Jana Nováková", "+420 777 123 456"]) {
			const box = await row(page, text)
				.locator("xpath=..")
				.locator(".hiding-chevron")
				.boundingBox();
			const [x, y] = [
				(box?.x ?? 0) + (box?.width ?? 0) / 2,
				(box?.y ?? 0) + (box?.height ?? 0) / 2,
			];
			await page.mouse.click(x, y);
			await expect(opened(page)).toHaveAttribute("title", text);
			await page.mouse.click(x, y);
			await expect(opened(page)).toHaveCount(0);
		}

		// Nothing in a row may cover the place that is clicked, whatever its state.
		await areaButton(page).click();
		await dragOver(page, [200, 60, 300, 100]);
		await expect(areas(page)).toHaveCount(1);
		await panel(page).getByLabel("Skrýt údaj 12345679").uncheck();
		await row(page, "Jana Nováková").click();
		await expect(opened(page)).toHaveCount(1);
		const dead = await panel(page)
			.locator(".hiding-row")
			.evaluateAll((rows) =>
				rows.flatMap((each) => {
					each.scrollIntoView({ block: "center" });
					const { left, top, width, height } = each.getBoundingClientRect();
					const found = new Set<string>();
					for (let x = 2; x < width - 2; x += 3) {
						for (let y = 2; y < height - 2; y += 3) {
							const at = document.elementFromPoint(left + x, top + y);
							if (at?.closest("button, label, input") === null) {
								found.add(`${each.textContent}: ${at.outerHTML.slice(0, 60)}`);
							}
						}
					}
					return [...found];
				}),
			);
		expect(dead).toEqual([]);
	});

	test("řádek řekne, že část míst zůstane vidět; oko skryje zase všechna", async ({
		page,
	}) => {
		await openAgreement(page);
		await add(page, "Contoso s.r.o.", "Firma");
		const firm = panel(page).getByLabel("Skrýt údaj Contoso s.r.o.");
		const places = panel(page).locator(".hiding-place input");
		await expect(firm).toHaveAttribute(
			"title",
			"Skryje se. Kliknutím ho necháte vidět.",
		);
		await places.nth(1).uncheck();
		await expect(about(items(page))).toHaveText("FIRMA 1 · 2 ze 3 míst");
		await places.nth(0).uncheck();
		await places.nth(2).uncheck();
		// Nothing of it will be hidden, so the whole item says so.
		await expect(firm).not.toBeChecked();
		await expect(firm).toHaveAttribute(
			"title",
			"Zůstane vidět. Kliknutím ho skryjete.",
		);
		await expect(items(page)).toHaveClass(/is-visible/);
		await expect(total(page)).toHaveText("Skryje se 5 údajů · 5 míst");
		await firm.check();
		await expect(about(items(page))).toHaveText("FIRMA 1 · 3 místa");
		await expect(total(page)).toHaveText("Skryje se 6 údajů · 8 míst");
	});

	test("klik na vyznačené místo rozbalí jeho údaj, text jde označit i přes něj", async ({
		page,
	}) => {
		await openAgreement(page);
		await add(page, "Contoso s.r.o.", "Firma");
		await add(page, "Jana Nováková");
		const clickText = async (text: string): Promise<void> => {
			const box = await page.evaluate(placeOfText, text);
			await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
		};
		await clickText("CONTOSO");
		await expect(opened(page)).toHaveAttribute("title", "Contoso s.r.o.");
		const current = panel(page).locator(".hiding-go[aria-current]");
		await expect(current).toHaveText("Strana 1 · CONTOSO");
		await expect(field(page)).toHaveValue("");
		await clickText("Janě Novákové");
		await expect(opened(page)).toHaveAttribute("title", "Jana Nováková");
		await expect(current).toContainText("Janě Novákové");
		await expect(current).toBeInViewport();
		// Elsewhere nothing happens.
		await clickText("předem");
		await expect(current).toContainText("Janě Novákové");

		await markText(page, "Janě Novákové 18 000 Kč");
		await expect(field(page)).toHaveValue("Janě Novákové 18 000 Kč");

		await areaButton(page).click();
		await dragOver(page, [200, 60, 300, 100]);
		await expect(areas(page)).toHaveCount(1);
		const sheet = await page
			.locator('.page[data-page-number="1"] canvas')
			.boundingBox();
		await page.mouse.click(
			(sheet?.x ?? 0) + (250 / 400) * (sheet?.width ?? 0),
			(sheet?.y ?? 0) + (320 / 400) * (sheet?.height ?? 0),
		);
		await expect(page.locator(".hiding-mark.is-black.is-current")).toHaveCount(
			1,
		);
	});

	test("údaj má na stránce barvu svého druhu a text pod ní jde přečíst", async ({
		page,
	}) => {
		await openAgreement(page);
		await add(page, "Contoso s.r.o.", "Firma");
		await add(page, "Jana Nováková");
		await panel(page).getByLabel("Skrýt údaj 12345679").uncheck();
		for (const [look, count] of [
			["tone-company:not(.is-similar)", 2],
			["tone-person:not(.is-similar)", 2],
			["is-similar", 3],
			["tone-data.is-hidden", 4],
			["tone-data.is-visible", 1],
		] as const) {
			await expect(page.locator(`.hiding-mark.${look}`)).toHaveCount(count);
		}
		const colours = await marks(page).evaluateAll((all) => [
			...new Set(all.map((mark) => getComputedStyle(mark).backgroundColor)),
		]);
		// Three kinds, the similar ones and nothing over what stays visible.
		expect(colours).toHaveLength(5);
		for (const colour of colours) {
			const [red = 0, green = 0, blue = 0, alpha = 1] = (
				colour.match(/[\d.]+/g) ?? []
			).map(Number);
			// Black letters on a white page under the colour.
			const light = [red, green, blue].map(
				(part) => part * alpha + 255 * (1 - alpha),
			);
			const dark = [red, green, blue].map((part) => part * alpha);
			expect(contrast(rgbOf(dark), rgbOf(light)), colour).toBeGreaterThan(7);
		}
	});

	test("dlouhý údaj se v řádku zkrátí a celý je po najetí myší", async ({
		page,
	}) => {
		const long =
			"Společnost pro výrobu, prodej a opravy zahradní techniky Contoso";
		const { doc, page: write } = await newDocument();
		write({ x: 10, y: 350, size: 9, text: `Prodávající ${long}` });
		await gotoApp(page);
		await openBytes(page, NAME, await doc.save());
		await expectOpened(page, NAME, 1);
		await openPanel(page);
		await add(page, long, "Firma");
		const name = row(page, long).locator("b");
		await expect(name).toHaveText(long);
		const { width, whole, height } = await name.evaluate((each) => ({
			width: each.clientWidth,
			whole: each.scrollWidth,
			height: each.clientHeight,
		}));
		expect(whole).toBeGreaterThan(width);
		expect(height).toBeLessThan(30);
	});
});

test.describe("anglicky", () => {
	test.use({ locale: "en-US" });

	test("panel, souhrn, štítky a název souboru jsou anglicky", async ({
		page,
	}) => {
		await open(page);
		await page.getByRole("button", { name: "More options" }).click();
		await page.locator("#hide-data-button").click();
		await page.locator("#hiding-text").fill("Jan Novák");
		await page.locator("#hiding-add").click();
		await expect(about(items(page))).toHaveText("NAME 1 · 4 places");
		await expect(about(suggested(page))).toHaveText("EMAIL 1 · 1 place");
		// Its similar forms have opened it.
		await expect(page.locator(".hiding-label")).toHaveValue("[NAME 1]");
		await page.locator("#hiding-text").fill("Contoso Stavby");
		await page.locator("#hiding-area").press("Enter");
		const frame = page.locator(".hiding-area-frame");
		await expect(frame).toHaveAttribute("aria-label", /^A rectangle/);
		await expect(panel(page)).toContainText("Arrows move the rectangle");
		await frame.press("Enter");
		await expect(areas(page)).toContainText("Rectangle 1");
		/** Texts, tooltips and names for screen readers, without the document's own. */
		const written = (within: Locator): Promise<string> =>
			within.evaluate((root) =>
				[...root.querySelectorAll("*")]
					.flatMap((part) => [
						...(part.closest(".hiding-go, .hiding-form-chip") === null
							? [...part.childNodes]
									.filter((node) => node instanceof Text)
									.map((node) => node.data)
							: []),
						...["title", "aria-label", "placeholder"].map(
							(name) => part.getAttribute(name) ?? "",
						),
					])
					.join("\n")
					.replaceAll(/\p{L}*nov[áa]k\p{L}*/giu, ""),
			);
		const czech = /[ěščřžýáíéůúňťď]/i;
		expect(await written(panel(page))).toContain("Text to hide");
		expect(await written(panel(page))).not.toMatch(czech);
		await setNextSave(page, "copy.pdf");
		await page.locator("#hiding-save").click();
		expect(await written(summary(page))).not.toMatch(czech);
		await page.locator("#hiding-confirm").click();
		await expect(message(page)).toContainText("copy.pdf");
		expect(await fsState(page, "lastSuggestedName")).toMatch(
			/^Smlouva \[NAME 1\] – .+\.pdf$/,
		);
		const copy = await readSimulatedFile(page, "copy.pdf");
		expect(await textOf(copy ?? new Uint8Array())).toContain(
			"Prodávající [NAME 1], bytem",
		);
	});
});
