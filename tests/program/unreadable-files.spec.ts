// Finding Z-030: a file that can't be read (another program holds it, it was
// moved meanwhile) isn't skipped silently; the program says which one it was.
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expectOpened } from "../e2e/helpers.ts";
import { numberedPdf } from "../e2e/pdf-inspect.ts";
import { lockFile } from "../support/locked-file.ts";
import { pngImage } from "../support/png.ts";
import {
	answerDialogs,
	dropFromDisk,
	launchProgram,
	type Program,
	tempFolder,
} from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

const NAME = "cisla.pdf";
const LOCKED = "zamceny.pdf";
const NOT_READ = `„${LOCKED}“: Soubor se nepodařilo načíst z disku.`;

let folder: string;
let program: Program;
let release: () => Promise<void>;

test.beforeEach(async ({ errorWatch }) => {
	// The program writes the technical reason to its own output.
	errorWatch.allow(/Soubor se nepodařilo přečíst|EBUSY|ENOENT/);
	folder = await tempFolder("necitelne");
	await writeFile(join(folder, NAME), await numberedPdf(2));
	await writeFile(join(folder, LOCKED), await numberedPdf(3));
	release = await lockFile(join(folder, LOCKED));
});

test.afterEach(async () => {
	// Unsaved changes: close without saving (a real dialog would stop the test).
	await program.app.evaluate(({ dialog }) => {
		Reflect.set(dialog, "showMessageBoxSync", () => 0);
	});
	await program.app.close();
	await release();
	await rm(program.userData, { recursive: true, force: true });
	await rm(folder, { recursive: true, force: true });
});

const start = async (names: readonly string[] = []): Promise<Page> => {
	program = await launchProgram(names.map((name) => join(folder, name)));
	await expect(program.window.locator("#app-title")).toBeVisible();
	return program.window;
};

const pick = (...names: readonly string[]): Promise<void> =>
	answerDialogs(program, { open: names.map((name) => join(folder, name)) });

test("z Průzkumníku: řekne, že soubor nejde načíst", async () => {
	const window = await start([LOCKED]);
	await expect(window.getByRole("alert")).toContainText(NOT_READ);
	await expect(window).toHaveTitle("Pentimento PDF");
});

test("Otevřít víc souborů: otevře první čitelný a řekne, který nejde", async () => {
	const window = await start();
	await pick(LOCKED, NAME);
	await window.locator("#open-button").click();
	await expectOpened(window, NAME, 2);
	await expect(window.getByRole("alert")).toContainText(NOT_READ);

	// Moved or deleted meanwhile: the open document stays.
	await pick("neexistuje.pdf");
	await window.locator("#open-button").click();
	await expect(window.getByRole("alert")).toContainText(
		"„neexistuje.pdf“: Soubor se nepodařilo načíst z disku.",
	);
	await expect(window).toHaveTitle(`${NAME} – Pentimento PDF`);
});

test("přetažení: řekne, který soubor nejde načíst, a otevře ten čitelný", async () => {
	const window = await start();
	await dropFromDisk(window, [join(folder, LOCKED)]);
	await expect(window.getByRole("alert")).toContainText(NOT_READ);
	await dropFromDisk(window, [join(folder, LOCKED), join(folder, NAME)]);
	await expectOpened(window, NAME, 2);
	await expect(window.getByRole("alert")).toContainText(NOT_READ);
});

test("vložení PDF a obrázků: řekne, který soubor nejde načíst", async () => {
	const window = await start([NAME]);
	await expectOpened(window, NAME, 2);
	const insert = async (item: string): Promise<void> => {
		await window
			.locator("#thumbnail-panel")
			.getByRole("button", { name: "Vložit", exact: true })
			.click();
		await window.getByRole("menuitem", { name: item }).click();
	};
	await pick(LOCKED);
	await insert("Z PDF");
	await window
		.locator("#insert-dialog")
		.getByRole("button", { name: "Vložit" })
		.click();
	await expect(window.getByRole("alert")).toContainText(NOT_READ);
	await expect(window.locator("#page-count")).toHaveText("/ 2");

	const image = join(folder, "obrazek.png");
	await writeFile(image, pngImage(40, 20, [200, 30, 30]));
	await pick(LOCKED, "obrazek.png");
	await insert("Z obrázku");
	await window
		.getByRole("dialog")
		.getByRole("button", { name: "Vložit" })
		.click();
	await expect(window.locator("#page-count")).toHaveText("/ 3");
	await expect(window.getByRole("alert")).toContainText(NOT_READ);
});

test("obrázek podpisu: dialog řekne, že soubor nejde načíst", async () => {
	const window = await start([NAME]);
	await expectOpened(window, NAME, 2);
	await window.getByRole("button", { name: "Podepsat" }).click();
	await pick(LOCKED);
	const dialog = window.locator("#signature-dialog");
	await dialog.getByRole("button", { name: /Vybrat/ }).click();
	await expect(dialog).toContainText(NOT_READ);
});
