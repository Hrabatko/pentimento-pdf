// Spec 027 in the desktop program: the copy never replaces the original file
// and the text goes into the Windows clipboard through the program.
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DATA_FILES } from "../data/test-data.ts";
import { dataFile, expectOpened, fromMenu } from "../e2e/helpers.ts";
import { drawn, pageWithRows, readByPdfJs } from "../support/hiding.ts";
import {
	answerDialogs,
	launchProgram,
	type Program,
	tempFolder,
} from "./helpers.ts";
import { expect, test } from "./test.ts";

const NAME = "Smlouva Novák.pdf";
const COPY = "Smlouva [JMÉNO 1] – bez údajů.pdf";

let program: Program | null = null;
let folder: string;

test.beforeEach(async () => {
	folder = await tempFolder("skryti");
});

test.afterEach(async () => {
	await program?.app.close();
	for (const path of [folder, program?.userData]) {
		if (path !== undefined) {
			await rm(path, { recursive: true, force: true });
		}
	}
	program = null;
});

test("kopie se štítky vedle původního souboru a text ve schránce (027)", async () => {
	const path = join(folder, NAME);
	const original = Buffer.from(
		await pageWithRows(
			"Prodávající: Jan Novák, tel. 777 123 456",
			"podpis Novák",
		),
	);
	await writeFile(path, original);
	program = await launchProgram([path]);
	const { app, window } = program;
	await expectOpened(window, NAME, 1);
	// The user's own clipboard stays as it is.
	await app.evaluate(({ clipboard }) => {
		Reflect.set(clipboard, "writeText", (text: string) => {
			Reflect.set(globalThis, "copiedText", text);
		});
	});
	const panel = window.locator("#hiding-panel");
	const summary = window.locator("#hiding-dialog");
	const message = window.locator("#message-text");
	await (await fromMenu(window, "Skrýt citlivé údaje…")).click();
	await window.locator("#hiding-text").fill("Jan Novák");
	await window.locator("#hiding-text").press("Enter");
	await expect(panel.locator("#hiding-list .hiding-item")).toHaveCount(1);
	await expect(panel.locator("#hiding-suggested .hiding-label")).toHaveValue(
		"[TELEFON 1]",
	);

	// Another way to the original file is still the original file.
	await answerDialogs(program, { save: path.toUpperCase() });
	await window.locator("#hiding-save").click();
	await summary.locator("#hiding-confirm").click();
	const question = window.getByRole("dialog", {
		name: "Původní soubor nejde přepsat",
	});
	await expect(question).toBeVisible();
	await answerDialogs(program, { save: join(folder, COPY) });
	await question.getByRole("button", { name: "Vybrat jiný název" }).click();
	await expect(message).toHaveText(
		`Kopie „${COPY}“ je uložená. Otevřený dokument se nezměnil.`,
	);
	expect((await readdir(folder)).sort()).toEqual([NAME, COPY].sort());
	expect(await readFile(path)).toEqual(original);
	const copy = new Uint8Array(await readFile(join(folder, COPY)));
	// A label is narrower than the text was, so there may be a space after it.
	const written = (await readByPdfJs(copy)).flat().join("\n");
	expect(written.replaceAll("] ,", "],")).toBe(
		"Prodávající: [JMÉNO 1], tel. [TELEFON 1]\npodpis [JMÉNO 1]",
	);

	await window.locator("#hiding-copy").click();
	await summary.locator("#hiding-confirm").click();
	await expect(message).toHaveText("Text dokumentu se štítky je ve schránce.");
	expect(await app.evaluate(() => Reflect.get(globalThis, "copiedText"))).toBe(
		"--- Strana 1 ---\n\nProdávající: [JMÉNO 1], tel. [TELEFON 1]\npodpis [JMÉNO 1]\n",
	);
	await expect(window).toHaveTitle(`${NAME} – Pentimento PDF`);
});

test("sken: rozpoznaný údaj a obdélník jsou černé přímo v obrázku (027)", async () => {
	test.slow();
	const path = join(folder, NAME);
	const original = await readFile(dataFile(DATA_FILES.scanText));
	await writeFile(path, original);
	program = await launchProgram([path]);
	const { app, window } = program;
	// The recognised text isn't saved, so closing asks: close without saving.
	await app.evaluate(({ dialog }) => {
		Reflect.set(dialog, "showMessageBoxSync", () => 0);
	});
	await expectOpened(window, NAME, 3);
	const message = window.locator("#message-text");
	await (await fromMenu(window, "Skrýt citlivé údaje…")).click();
	await window.locator("#hiding-recognise").click();
	await expect(message).toContainText("Text je rozpoznaný", {
		timeout: 60_000,
	});
	await window.locator("#hiding-text").fill("Contoso s.r.o.");
	await window.locator("#hiding-text").press("Enter");
	await expect(window.locator(".hiding-mark")).toHaveCount(1);
	await window.locator("#hiding-area").press("Enter");
	await window.locator(".hiding-area-frame").press("Enter");
	await expect(window.locator(".hiding-mark.is-black")).toHaveCount(1);
	await answerDialogs(program, { save: join(folder, COPY) });
	await window.locator("#hiding-save").click();
	await window.locator("#hiding-confirm").click();
	await expect(message).toContainText(`Kopie „${COPY}“ je uložená.`);

	const copy = new Uint8Array(await readFile(join(folder, COPY)));
	const [first = []] = await readByPdfJs(copy);
	expect(first.join(" ")).toContain("[JMÉNO 1]");
	expect(first.join(" ")).not.toContain("Contoso");
	const dark = async (bytes: Uint8Array): Promise<number> =>
		(await drawn(bytes)).data.filter((part, i) => i % 4 === 0 && part < 60)
			.length;
	expect(await dark(copy)).toBeGreaterThan(
		2 * (await dark(new Uint8Array(original))),
	);
	expect(await readFile(path)).toEqual(original);
});
