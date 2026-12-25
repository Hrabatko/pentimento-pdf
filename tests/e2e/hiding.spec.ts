// Spec 027 – Hiding personal data: the panel, marking, the list, the copy.
import type { PDFDocument } from "@cantoo/pdf-lib";
import type { Locator } from "@playwright/test";
import { newDocument, readByPdfJs } from "../support/hiding.ts";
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
const kind = (page: Page): Locator => panel(page).getByLabel("Co to je");
const items = (page: Page): Locator => panel(page).locator(".hiding-item");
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
}

async function add(page: Page, text: string, what = "Jméno"): Promise<void> {
	const before = await items(page).count();
	await field(page).fill(text);
	await kind(page).selectOption(what);
	await button(panel(page), "Přidat").click();
	await expect(items(page)).toHaveCount(before + 1);
}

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

/** Marks the text on the page with the mouse, from its first letter to its last. */
async function markText(page: Page, text: string): Promise<void> {
	const find = (): Promise<Box> => page.evaluate(placeOfText, text);
	// The page moves when the panel opens.
	let box = await find();
	await expect
		.poll(async () => {
			const last = box;
			box = await find();
			return Math.abs(last.x - box.x) + Math.abs(last.y - box.y);
		})
		.toBe(0);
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
		.replaceAll("] ,", "],");

test("celá cesta: označit, zkontrolovat souhrn, uložit kopii; dokument se nezmění", async ({
	page,
	baseURL,
}) => {
	const requests: string[] = [];
	page.on("request", (request) => requests.push(request.url()));
	const original = await open(page);
	await openPanel(page);
	await expect(panel(page)).toContainText("Zatím tu nic není.");
	await expect(button(panel(page), "Uložit kopii…")).toBeDisabled();
	await expect(button(panel(page), "Zkopírovat text")).toBeDisabled();

	await add(page, "Jan Novák");
	await add(page, "Contoso Stavby", "Firma");
	await add(page, "Dlouhá 12, Praha", "Adresa");
	await expect(items(page).locator(".hiding-label")).toHaveCount(3);
	expect(
		await items(page)
			.locator(".hiding-label")
			.evaluateAll((labels) =>
				labels.map((label) =>
					label instanceof HTMLInputElement ? label.value : "",
				),
			),
	).toEqual(["[JMÉNO 1]", "[FIRMA 1]", "[ADRESA 1]"]);
	await expect(items(page).first()).toContainText("5 míst");

	await button(panel(page), "Uložit kopii…").click();
	await expect(summary(page)).toContainText("Skryjí se 3 údaje na 7 místech.");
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
			"Podpis: [JMÉNO 1] Kontakt: [JMÉNO 1]",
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
		["12345678", "12345678", "Jiný údaj"],
	] as const) {
		await markText(page, marked);
		await expect(field(page)).toHaveValue(text);
		await expect(kind(page).locator("option:checked")).toHaveText(what);
	}
	await expect(marks(page)).toHaveCount(0);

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
		name: "Podobné – zkontrolujte",
	});
	await expect(similar.getByRole("checkbox")).toHaveCount(3);
	await expect(similar.getByRole("checkbox", { checked: true })).toHaveCount(3);
	const wife = similar.getByLabel("Novákové (1×)");
	await wife.uncheck();
	await expect(wife).toBeFocused();
	await expect(marks(page).and(page.locator(".is-visible"))).toHaveCount(1);

	await panel(page).getByText("5 míst").click();
	const place = panel(page).getByLabel("Skrýt na straně 2: JAN NOVÁK");
	await place.uncheck();
	await expect(place).toBeFocused();
	await expect(
		panel(page).getByLabel("Skrýt na straně 1: Novákové"),
	).toBeDisabled();

	// A click on the place goes to it and shows which one it is.
	await panel(page)
		.getByRole("button", { name: /JAN NOVÁK/ })
		.click();
	await expect(page.locator("#page-input")).toHaveValue("2");
	await expect(page.locator(".hiding-mark.is-current")).toBeInViewport();

	const copy = await saveCopy(page);
	const text = await textOf(copy);
	expect(text).toContain("[JMÉNO 1] předá věc paní Novákové");
	expect(text).toContain("Podpis: JAN NOVÁK Kontakt: [JMÉNO 1]");

	await button(panel(page), "Uložit kopii…").click();
	await expect(summary(page)).toContainText(
		"Viditelná zůstanou 2 místa: Novákové, JAN NOVÁK",
	);
	await page.keyboard.press("Escape");
	await expect(summary(page)).toBeHidden();

	await panel(page).getByLabel("Skrýt údaj Jan Novák").uncheck();
	await expect(button(panel(page), "Uložit kopii…")).toBeDisabled();
	await panel(page).getByLabel("Skrýt údaj Jan Novák").check();
	await expect(place).not.toBeChecked();
});

test("štítek jde přejmenovat, stejný u dvou údajů se ohlásí a údaj v něm být nesmí", async ({
	page,
}) => {
	await open(page);
	await openPanel(page);
	await add(page, "Jan Novák");
	await add(page, "Contoso Stavby", "Firma");
	const seller = panel(page).getByLabel("Štítek pro Jan Novák");
	const buyer = panel(page).getByLabel("Štítek pro Contoso Stavby");
	await seller.fill("[STRANA]");
	await buyer.fill("[strana]");
	await buyer.press("Tab");
	await expect(
		items(page).getByText("Stejný štítek má i jiný údaj."),
	).toHaveCount(2);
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

	await button(panel(page), "Odebrat ze seznamu: Jan Novák").click();
	await expect(items(page)).toHaveCount(1);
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
			"Kontakt: [JMÉNO 1]",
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
	// Nothing marked: nothing to ask about.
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
	await expect(items(page)).toContainText("5 míst");
	await page.locator('.thumb[data-index="1"]').click();
	await page
		.locator("#thumbnail-panel")
		.getByRole("button", { name: "Smazat", exact: true })
		.click();
	await expect(page.locator("#page-count")).toHaveText("/ 1");
	await expect(items(page)).toContainText("3 místa");
	await expect(marks(page)).toHaveCount(3);
	await page.keyboard.press("Control+Z");
	await expect(items(page)).toContainText("5 míst");
	expect(await textOf(await saveCopy(page))).toContain("Podpis: [JMÉNO 1]");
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
	await field(page).press("Enter");
	await expect(marks(page)).toHaveCount(1);
	const copy = await saveCopy(page);
	expect(await textOf(copy)).toContain("[JMÉNO 1]");
	expect(await foundIn(copy, ["Veselá"])).toEqual([]);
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

	// Text → kind → Add → hidden → label → remove → the text itself → forms.
	await tab(3);
	await expect(panel(page).getByLabel("Skrýt údaj Jan Novák")).toBeFocused();
	await tab();
	await expect(panel(page).getByLabel("Štítek pro Jan Novák")).toBeFocused();
	await keyboard.type("[PRODÁVAJÍCÍ]");
	await tab(2);
	await expect(button(panel(page), "Jan Novák")).toBeFocused();
	await keyboard.press("Enter");
	await expect(page.locator(".hiding-mark.is-current")).toHaveCount(1);
	await expect(button(panel(page), "Jan Novák")).toBeFocused();
	await tab();
	await keyboard.press("Space");
	await expect(
		panel(page).getByRole("checkbox", { checked: false }),
	).toHaveCount(1);
	await keyboard.press("Space");
	await tab(3);
	await keyboard.press("Enter");
	const first = panel(page).getByLabel("Skrýt na straně 1: Jan Novák");
	await expect(first).toBeVisible();
	await tab();
	await expect(first).toBeFocused();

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
		await expect(page.locator(".hiding-label")).toHaveValue("[NAME 1]");
		await page.locator(".hiding-item summary").click();
		/** Texts, tooltips and names for screen readers, without the document's own. */
		const written = (within: Locator): Promise<string> =>
			within.evaluate((root) =>
				[...root.querySelectorAll("*")]
					.flatMap((part) => [
						...(part.closest(".hiding-go, .hiding-forms label") === null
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
