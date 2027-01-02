// Spec 014 – file access in the desktop program (batch 3): Windows dialogs,
// saving back without prompts, Save as, splitting into a folder and opening
// from File Explorer (also into the running program).
import { copyFile, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { t as translate } from "../../src/core/i18n/index.ts";
import { DATA_FILES } from "../data/test-data.ts";
import { dataFile, expectOpened, fromMenu } from "../e2e/helpers.ts";
import { numberedPdf, pageIds } from "../e2e/pdf-inspect.ts";
import { HIDDEN } from "../support/hidden-data.ts";
import { pngImage } from "../support/png.ts";
import { foundIn } from "../support/whole-file.ts";
import {
	answerDialogs,
	closeWindow,
	endProgram,
	launchAgain,
	launchProgram,
	type Program,
	tempFolder,
	watchClosingQuestions,
} from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

const NAME = "cisla.pdf";

let program: Program | null = null;
let folder: string;
/** The test's temporary folders; deleted after the test. */
const temporary: string[] = [];

test.beforeEach(async () => {
	folder = await tempFolder("soubory");
	temporary.push(folder);
});

test.afterEach(async () => {
	await endProgram(program);
	if (program !== null) {
		temporary.push(program.userData);
	}
	program = null;
	for (const path of temporary.splice(0)) {
		await rm(path, { recursive: true, force: true });
	}
});

/** A numbered PDF (pdf-inspect.ts) in the test folder; returns the path. */
async function numberedFile(count: number, name = NAME): Promise<string> {
	const path = join(folder, name);
	await writeFile(path, await numberedPdf(count));
	return path;
}

async function start(files: readonly string[] = []): Promise<Program> {
	program = await launchProgram(files);
	await expect(program.window.locator("#app-title")).toBeVisible();
	return program;
}

async function openThroughDialog(path: string): Promise<Program> {
	const running = await start();
	await answerDialogs(running, { open: [path] });
	await running.window.locator("#open-button").click();
	return running;
}

/** The names in the tab bar, with the asterisk of unsaved changes. */
const tabNames = (page: Page) => page.locator("#tab-list .tab-name");

async function rotateFirstPage(page: Page): Promise<void> {
	await page.locator('.thumb[data-index="0"]').click();
	await page
		.locator("#thumbnail-panel")
		.getByRole("button", { name: "Otočit vpravo", exact: true })
		.click();
	await expect(page).toHaveTitle(/^\*/);
}

test("dialogy programu mluví jazykem zvoleným v aplikaci, ne jazykem Windows (revize 2026-12-21)", async () => {
	const { app, window } = await start();
	// Records the program's dialogs instead of showing them.
	await app.evaluate(({ dialog }) => {
		const seen: string[] = [];
		Reflect.set(globalThis, "seenDialogs", seen);
		Reflect.set(
			dialog,
			"showOpenDialog",
			async (_window: unknown, { title }: Electron.OpenDialogOptions) => {
				seen.push(String(title));
				return { canceled: true, filePaths: [] };
			},
		);
	});
	const seen = (): Promise<string[]> =>
		app.evaluate(() => {
			const list: unknown = Reflect.get(globalThis, "seenDialogs");
			return Array.isArray(list) ? list.map(String) : [];
		});
	for (const [name, language, open] of [
		["English", "en", "Open"],
		["Čeština", "cs", "Otevřít"],
	] as const) {
		await window.locator("#more-button").click();
		await window.getByRole("menuitemradio", { name }).click();
		await expect(window.locator("html")).toHaveAttribute("lang", language);
		await window.locator("#open-button").click();
		await expect.poll(seen).toContain(open);
	}
});

test("zavření okna během rozpoznávání textu se zeptá, po něm už ne (Z-043)", async () => {
	const path = join(folder, DATA_FILES.scanText);
	await copyFile(dataFile(DATA_FILES.scanText), path);
	const running = await start([path]);
	const { app, window } = running;
	await expectOpened(window, DATA_FILES.scanText, 3);
	const questions = await watchClosingQuestions(running);
	const ocr = window.locator("#ocr-button");
	await expect(ocr).toHaveAttribute("aria-disabled", "false");
	await ocr.click();
	await expect(window.locator("#progress")).toBeVisible();
	await closeWindow(running);
	// The program's own question speaks the language of the app.
	const asked = [translate("cs", "program.closeUnsaved")];
	await expect.poll(questions).toEqual(asked);
	await window.locator("#more-button").click();
	await window.getByRole("menuitemradio", { name: "English" }).click();
	await closeWindow(running);
	asked.push(translate("en", "program.closeUnsaved"));
	await expect.poll(questions).toEqual(asked);
	// The work goes on; without unfinished work the window closes at once.
	await window.locator("#progress-cancel").click();
	await expect(window.locator("#progress")).toBeHidden();
	const closed = app.waitForEvent("close");
	await closeWindow(running);
	await closed;
	program = null;
});

test("Otevřít ukáže dialog Windows a otevře vybraný soubor", async () => {
	const path = join(folder, DATA_FILES.czech);
	await copyFile(dataFile(DATA_FILES.czech), path);
	const { window } = await openThroughDialog(path);
	await expectOpened(window, DATA_FILES.czech, 3);
});

test("zrušení dialogu Otevřít nic nezmění a nic nehlásí", async () => {
	const running = await start();
	await answerDialogs(running, {});
	await running.window.locator("#open-button").click();
	await running.window.waitForTimeout(300);
	await expect(running.window.locator("#empty-state")).toBeVisible();
	await expect(running.window.getByRole("alert")).toBeHidden();
});

test("Ctrl+S uloží do původního souboru bez dotazu; žádné dočasné soubory", async () => {
	const path = await numberedFile(2);
	const { window } = await openThroughDialog(path);
	await expectOpened(window, NAME, 2);
	// Save is inactive without changes and highlighted after a change (017).
	const save = window.locator("#save-button");
	await expect(save).toHaveAttribute("aria-disabled", "true");
	await rotateFirstPage(window);
	await expect(save).toHaveAttribute("aria-disabled", "false");
	await expect(save).toHaveClass(/\bprimary\b/);
	await window.keyboard.press("Control+S");
	await expect(window).toHaveTitle(`${NAME} – Pentimento PDF`);
	await expect(save).toHaveAttribute("aria-disabled", "true");
	const saved = new Uint8Array(await readFile(path));
	expect(await pageIds(saved)).toEqual([0, 1]);
	expect(saved).not.toEqual(await numberedPdf(2));
	expect(await readdir(folder)).toEqual([NAME]);
});

test("Ctrl+Shift+S uloží pod novým názvem; další Ctrl+S jde do nového souboru", async () => {
	const path = await numberedFile(2);
	const original = await readFile(path);
	const running = await openThroughDialog(path);
	const { window } = running;
	await expectOpened(window, NAME, 2);
	await rotateFirstPage(window);
	const copy = join(folder, "kopie.pdf");
	await answerDialogs(running, { save: copy });
	await window.keyboard.press("Control+Shift+S");
	await expect(window).toHaveTitle("kopie.pdf – Pentimento PDF");
	const first = await readFile(copy);

	await window.locator('.thumb[data-index="1"]').click();
	await window
		.locator("#thumbnail-panel")
		.getByRole("button", { name: "Smazat", exact: true })
		.click();
	await expect(window).toHaveTitle(/^\*/);
	await window.keyboard.press("Control+S");
	await expect(window).toHaveTitle("kopie.pdf – Pentimento PDF");
	expect(await pageIds(new Uint8Array(await readFile(copy)))).toEqual([0]);
	expect(await readFile(copy)).not.toEqual(first);
	// The original file stayed unchanged.
	expect(await readFile(path)).toEqual(original);
});

test("rozdělení uloží soubory do vybrané složky", async () => {
	const path = await numberedFile(3);
	const running = await openThroughDialog(path);
	const { window } = running;
	await expectOpened(window, NAME, 3);
	const output = await tempFolder("vystup");
	temporary.push(output);
	await answerDialogs(running, { open: [output] });
	await (await fromMenu(window, "Rozdělit")).click();
	await window
		.getByRole("dialog", { name: "Rozdělit dokument" })
		.getByRole("button", { name: "Vybrat složku a rozdělit" })
		.click();
	await expect(window.getByRole("alert")).toContainText("Uloženy 3 soubory");
	expect((await readdir(output)).sort()).toEqual([
		"cisla_1.pdf",
		"cisla_2.pdf",
		"cisla_3.pdf",
	]);
	const second = new Uint8Array(await readFile(join(output, "cisla_2.pdf")));
	expect(await pageIds(second)).toEqual([1]);
});

test("Otevřít v programu: soubor z příkazové řádky se otevře rovnou", async () => {
	const path = await numberedFile(2);
	const { window } = await start([path]);
	await expectOpened(window, NAME, 2);
});

test("další soubor z Průzkumníku se otevře v záložce běžícího programu a okno je vidět (015)", async () => {
	const first = await numberedFile(2);
	const running = await start([first]);
	const { app, window } = running;
	await expectOpened(window, NAME, 2);
	const isMinimized = (): Promise<boolean | undefined> =>
		app.evaluate(({ BrowserWindow }) =>
			BrowserWindow.getAllWindows()[0]?.isMinimized(),
		);
	await app.evaluate(({ BrowserWindow }) => {
		BrowserWindow.getAllWindows()[0]?.minimize();
	});
	await expect.poll(isMinimized).toBe(true);
	// The second start hands over the file and ends right away (no second program).
	const other = await numberedFile(3, "dalsi.pdf");
	expect(await launchAgain(running, [other])).toBe(0);
	await expectOpened(window, "dalsi.pdf", 3);
	expect(await isMinimized()).toBe(false);
	await expect(tabNames(window)).toHaveText([NAME, "dalsi.pdf"]);

	// A file that is open already, and a start without a file.
	expect(await launchAgain(running, [first])).toBe(0);
	await expectOpened(window, NAME, 2);
	expect(await launchAgain(running, [])).toBe(0);
	await expect(tabNames(window)).toHaveText([NAME, "dalsi.pdf"]);
	expect(app.windows()).toHaveLength(1);
});

test("víc souborů z Průzkumníku za sebou: každý má záložku a chyba jednoho zůstane vidět (015)", async () => {
	const running = await start();
	const { window } = running;
	const broken = join(folder, "neni-to.pdf");
	await writeFile(broken, "tohle není PDF");
	const files = await Promise.all(
		["a.pdf", "b.pdf", "c.pdf"].map((name) => numberedFile(2, name)),
	);
	// Windows starts the program once for every selected file.
	expect(await launchAgain(running, [broken])).toBe(0);
	await expect(window.getByRole("alert")).toContainText("neni-to.pdf");
	const ended = files.map((file) => launchAgain(running, [file]));
	expect(await Promise.all(ended)).toEqual([0, 0, 0]);
	await expect(tabNames(window)).toHaveCount(3);
	expect((await tabNames(window).allTextContents()).sort()).toEqual([
		"a.pdf",
		"b.pdf",
		"c.pdf",
	]);
	await expect(window.getByRole("alert")).toContainText("neni-to.pdf");
});

test("soubor z Průzkumníku během rozpoznávání textu počká a otevře se po něm (015)", async () => {
	const path = join(folder, DATA_FILES.scanText);
	await copyFile(dataFile(DATA_FILES.scanText), path);
	const running = await start([path]);
	const { window } = running;
	await expectOpened(window, DATA_FILES.scanText, 3);
	const ocr = window.locator("#ocr-button");
	await expect(ocr).toHaveAttribute("aria-disabled", "false");
	await ocr.click();
	await expect(window.locator("#progress")).toBeVisible();
	const other = await numberedFile(2);
	expect(await launchAgain(running, [other])).toBe(0);
	await expect(window.locator("#message-text")).toHaveText(
		translate("cs", "tabs.opensLater"),
	);
	await expect(window.locator("#progress")).toBeVisible();
	await expect(tabNames(window)).toHaveText([DATA_FILES.scanText]);
	await window.locator("#progress-cancel").click();
	await expectOpened(window, NAME, 2);
	await expect(tabNames(window)).toHaveText([DATA_FILES.scanText, NAME]);
});

test.describe("zavření okna s neuloženými dokumenty (015)", () => {
	const names = ["prvni.pdf", "druhy.pdf", "treti.pdf"] as const;
	let running: Program;
	let window: Page;
	let originals: Buffer[];

	const question = (name: string) =>
		window
			.getByRole("dialog", { name: "Neuložené změny" })
			.filter({ hasText: `„${name}“` });
	const answer = async (name: string, button: string): Promise<void> => {
		await expect(question(name)).toBeVisible();
		// The user is asked about the document they see.
		await expect(window).toHaveTitle(`*${name} – Pentimento PDF`);
		await question(name).getByRole("button", { name: button }).click();
	};
	const onDisk = (): Promise<Buffer[]> =>
		Promise.all(names.map((name) => readFile(join(folder, name))));

	test.beforeEach(async () => {
		const files: string[] = [];
		for (const name of names) {
			files.push(await numberedFile(2, name));
		}
		originals = await onDisk();
		running = await start(files);
		window = running.window;
		// The first and the last document are changed, the last one is seen.
		await expectOpened(window, "treti.pdf", 2);
		await rotateFirstPage(window);
		await window
			.getByRole("button", { name: "prvni.pdf", exact: true })
			.click();
		await expectOpened(window, "prvni.pdf", 2);
		await rotateFirstPage(window);
	});

	test("ptá se na jeden po druhém; Zrušit nechá všechno otevřené", async () => {
		await closeWindow(running);
		await answer("prvni.pdf", "Neukládat");
		await answer("treti.pdf", "Zrušit");
		await expect(tabNames(window)).toHaveText([
			"*prvni.pdf",
			"druhy.pdf",
			"*treti.pdf",
		]);
		await expect(window).toHaveTitle("*treti.pdf – Pentimento PDF");
		expect(await onDisk()).toEqual(originals);

		// The next time it asks about all of them again.
		const closed = running.app.waitForEvent("close");
		await closeWindow(running);
		await answer("prvni.pdf", "Uložit");
		await answer("treti.pdf", "Neukládat");
		await closed;
		program = null;
		const [first, second, third] = await onDisk();
		expect(first).not.toEqual(originals[0]);
		expect(await pageIds(new Uint8Array(first ?? []))).toEqual([0, 1]);
		expect([second, third]).toEqual(originals.slice(1));
	});

	test("rozepsaný text se před otázkou potvrdí; další zavření během otázky nic nepřidá", async () => {
		const asked = await watchClosingQuestions(running);
		await window
			.getByRole("button", { name: "druhy.pdf", exact: true })
			.click();
		await expectOpened(window, "druhy.pdf", 2);
		await window.getByRole("button", { name: "Upravit text" }).click();
		await window.getByRole("button", { name: "Přidat text" }).click();
		await window
			.locator(".page")
			.first()
			.click({ position: { x: 60, y: 90 } });
		await window.keyboard.type("Ano");
		await closeWindow(running);
		await expect(question("prvni.pdf")).toBeVisible();
		await closeWindow(running);
		await answer("prvni.pdf", "Neukládat");
		await answer("druhy.pdf", "Zrušit");
		await expect(tabNames(window)).toHaveText([
			"*prvni.pdf",
			"*druhy.pdf",
			"*treti.pdf",
		]);
		expect(await asked()).toEqual([]);
	});

	test("nový dokument z obrázku: zrušení Uložit jako zavírání zastaví", async () => {
		const image = join(folder, "foto.png");
		await writeFile(image, pngImage(300, 400, [220, 30, 30]));
		expect(await launchAgain(running, [image])).toBe(0);
		await window.getByRole("button", { name: "Vytvořit PDF" }).click();
		await expectOpened(window, "*foto.pdf", 1);
		const savesAsked = await answerDialogs(running, {});
		await closeWindow(running);
		await answer("prvni.pdf", "Neukládat");
		await answer("treti.pdf", "Neukládat");
		await answer("foto.pdf", "Uložit");
		// Not before the program has asked: it would get the next answer, save the
		// document and close (GitHub 2027-01-02).
		await expect.poll(savesAsked).toBe(1);
		await expect(tabNames(window)).toHaveCount(4);
		await expect(window).toHaveTitle("*foto.pdf – Pentimento PDF");

		const target = join(folder, "foto.pdf");
		await answerDialogs(running, { save: target });
		const closed = running.app.waitForEvent("close");
		// The first closing may be just ending; during it another one is ignored.
		await expect(async () => {
			await closeWindow(running);
			await expect(question("prvni.pdf")).toBeVisible({ timeout: 500 });
		}).toPass();
		await answer("prvni.pdf", "Neukládat");
		await answer("treti.pdf", "Neukládat");
		await answer("foto.pdf", "Uložit");
		await closed;
		program = null;
		expect((await readFile(target)).subarray(0, 5).toString()).toBe("%PDF-");
	});

	test("když se ukládání zasekne, další zavření nabídne zavřít okno bez uložení", async () => {
		const asked = await watchClosingQuestions(running);
		await running.app.evaluate(({ ipcMain }) => {
			ipcMain.removeHandler("files:write");
			ipcMain.handle("files:write", () => new Promise(() => undefined));
		});
		await closeWindow(running);
		await answer("prvni.pdf", "Uložit");
		await closeWindow(running);
		await window.waitForTimeout(500);
		expect(await asked()).toEqual([]);
		await window.waitForTimeout(5000);
		await closeWindow(running);
		await expect.poll(asked).toEqual([translate("cs", "program.closeUnsaved")]);
	});
});

test("stránka nesmí zapisovat mimo soubory vybrané uživatelem", async ({
	errorWatch,
}) => {
	errorWatch.allow(/Zápis (do souboru, který uživatel nevybral|mimo složku)/);
	const running = await start();
	const attempts = await running.window.evaluate(async () => {
		const bridge = (
			window as unknown as {
				pentimento: {
					files: {
						write(token: string, bytes: Uint8Array): Promise<unknown>;
						writeInto(
							token: string,
							name: string,
							bytes: Uint8Array,
						): Promise<unknown>;
					};
				};
			}
		).pentimento.files;
		const outcome = (promise: Promise<unknown>) =>
			promise.then(
				() => "zapsáno",
				() => "odmítnuto",
			);
		return [
			await outcome(bridge.write("neznamy-listek", new Uint8Array([1]))),
			await outcome(
				bridge.writeInto("neznamy-listek", "a.pdf", new Uint8Array([1])),
			),
		];
	});
	expect(attempts).toEqual(["odmítnuto", "odmítnuto"]);
});

test("přetažený soubor ze složky jde uložit zpět (most zná jeho cestu)", async () => {
	const path = await numberedFile(2);
	const running = await start();
	// A file from disk as when dragging: only the bridge finds out its path.
	await running.window.evaluate(() => {
		const input = document.createElement("input");
		input.type = "file";
		input.id = "test-file";
		document.body.append(input);
	});
	await running.window.locator("#test-file").setInputFiles(path);
	const dropped = await running.window.evaluate(async () => {
		const input = document.querySelector<HTMLInputElement>("#test-file");
		const file = input?.files?.[0];
		if (file === undefined) {
			return null;
		}
		const bridge = (
			window as unknown as {
				pentimento: { files: { dropped(file: File): Promise<unknown> } };
			}
		).pentimento.files;
		const value = await bridge.dropped(file);
		return typeof value === "object" && value !== null && "name" in value
			? value.name
			: null;
	});
	expect(dropped).toBe(NAME);
});

test("vlastnosti dokumentu: Ctrl+D, odstranění skrytých údajů a uložení zpět do souboru (021)", async () => {
	const path = join(folder, DATA_FILES.hiddenData);
	await copyFile(dataFile(DATA_FILES.hiddenData), path);
	const texts = Object.values(HIDDEN).flat();
	expect(await foundIn(await readFile(path), texts)).toEqual(texts);
	const { window } = await start([path]);
	await expectOpened(window, DATA_FILES.hiddenData, 2);
	await window.keyboard.press("Control+D");
	const dialog = window.locator("#properties-dialog");
	await expect(dialog).toBeVisible();
	await expect(dialog.getByLabel("Autor")).toHaveValue(HIDDEN.author);
	await dialog.getByRole("button", { name: "Odstranit skryté údaje…" }).click();
	await window
		.locator("#hidden-dialog")
		.getByRole("button", { name: "Odstranit", exact: true })
		.click();
	await expect(window.locator("#message-text")).toHaveText(
		"Odstraněno: popisné údaje, 3 přílohy, skripty.",
	);
	await window.keyboard.press("Control+S");
	await expect(window).toHaveTitle(`${DATA_FILES.hiddenData} – Pentimento PDF`);
	expect(await foundIn(await readFile(path), texts)).toEqual([]);
});
