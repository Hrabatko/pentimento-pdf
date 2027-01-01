// Images (019) and several files at once in the desktop program itself
// (finding Z-009): the web version tests use simulated files, here the files
// are on the disk and go through the Windows side of the program.
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expectOpened } from "../e2e/helpers.ts";
import { numberedPdf, pageFacts, pageIds } from "../e2e/pdf-inspect.ts";
import { pngImage } from "../support/png.ts";
import {
	answerDialogs,
	dropFromDisk,
	launchAgain,
	launchProgram,
	type Program,
	tempFolder,
} from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

const RED = [220, 30, 30] as const;

let program: Program | null = null;
let folder: string;

test.beforeEach(async () => {
	folder = await tempFolder("obrazky");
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

async function start(files: readonly string[] = []): Promise<Program> {
	program = await launchProgram(files);
	await expect(program.window.locator("#app-title")).toBeVisible();
	return program;
}

async function onDisk(name: string, bytes: Uint8Array): Promise<string> {
	const path = join(folder, name);
	await writeFile(path, bytes);
	return path;
}

/** A photo-like JPG: Node.js can't make one, the program's window can. */
async function jpegOnDisk(page: Page, name: string): Promise<string> {
	const base64 = await page.evaluate(async () => {
		const canvas = new OffscreenCanvas(400, 300);
		const context = canvas.getContext("2d", { alpha: false });
		if (context === null) {
			throw new Error("No 2D canvas.");
		}
		context.fillStyle = "#1e1edc";
		context.fillRect(0, 0, 400, 300);
		const blob = await canvas.convertToBlob({ type: "image/jpeg" });
		return btoa(
			String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())),
		);
	});
	return onDisk(name, new Uint8Array(Buffer.from(base64, "base64")));
}

const saved = async (path: string): Promise<Uint8Array> =>
	new Uint8Array(await readFile(path));

async function createPdf(page: Page): Promise<void> {
	await page
		.getByRole("dialog", { name: "PDF z obrázků" })
		.getByRole("button", { name: "Vytvořit PDF" })
		.click();
}

test("Otevřít: JPG a PNG z disku se stanou novým PDF; uloží se na zvolené místo", async () => {
	const running = await start();
	const { window } = running;
	const png = await onDisk("vypis.png", pngImage(300, 400, RED));
	const jpg = await jpegOnDisk(window, "uctenka.jpg");
	const originals = await Promise.all([saved(png), saved(jpg)]);
	const target = join(folder, "doklady.pdf");
	await answerDialogs(running, { open: [png, jpg], save: target });

	await window.locator("#open-button").click();
	await createPdf(window);
	await expectOpened(window, "*uctenka.pdf", 2);
	await window.keyboard.press("Control+S");
	await expect(window).toHaveTitle("doklady.pdf – Pentimento PDF");

	// In the order of the names: the wide receipt, then the tall statement.
	const pages = await pageFacts(await saved(target));
	expect(pages.map((page) => page.width > page.height)).toEqual([true, false]);
	expect(await Promise.all([saved(png), saved(jpg)])).toEqual(originals);
});

test("Otevřít v programu: obrázek z Průzkumníku nabídne PDF, další se otevře v novém okně", async () => {
	const running = await start([
		await onDisk("prvni.png", pngImage(300, 400, RED)),
	]);
	await createPdf(running.window);
	await expectOpened(running.window, "*prvni.pdf", 1);

	const opened = running.app.waitForEvent("window");
	const second = await onDisk("druhy.png", pngImage(400, 300, RED));
	expect(await launchAgain(running, [second])).toBe(0);
	const window = await opened;
	await createPdf(window);
	await expectOpened(window, "*druhy.pdf", 1);
	await expectOpened(running.window, "*prvni.pdf", 1);

	// Let the program close at the end of the test (without saving).
	await running.app.evaluate(({ dialog }) => {
		Reflect.set(dialog, "showMessageBoxSync", () => 0);
	});
});

test("přetažené obrázky ze složky se stanou novým PDF", async () => {
	const running = await start();
	const { window } = running;
	await dropFromDisk(window, [
		await onDisk("b.png", pngImage(400, 300, RED)),
		await jpegOnDisk(window, "a.jpg"),
	]);
	await createPdf(window);
	await expectOpened(window, "*a.pdf", 2);
	await running.app.evaluate(({ dialog }) => {
		Reflect.set(dialog, "showMessageBoxSync", () => 0);
	});
});

test("Vložit z obrázku: stránka se přidá do otevřeného PDF a Ctrl+S ho uloží zpět", async () => {
	const path = await onDisk("cisla.pdf", await numberedPdf(2));
	const running = await start([path]);
	const { window } = running;
	await expectOpened(window, "cisla.pdf", 2);
	await answerDialogs(running, {
		open: [
			await onDisk("a.png", pngImage(300, 400, RED)),
			await jpegOnDisk(window, "b.jpg"),
		],
	});
	await window.getByRole("button", { name: "Vložit", exact: true }).click();
	await window.getByRole("menuitem", { name: "Z obrázku…" }).click();
	const dialog = window.getByRole("dialog", { name: "Vložit obrázky" });
	await dialog.getByLabel("Na konec").check();
	await dialog.getByRole("button", { name: "Vložit" }).click();
	await expect(window.locator("#page-count")).toHaveText("/ 4");
	await window.keyboard.press("Control+S");
	await expect(window).toHaveTitle("cisla.pdf – Pentimento PDF");
	const pages = await pageFacts(await saved(path));
	// The two original pages, then the images on A4 as they are turned.
	expect(pages.map((page) => Math.round(page.width))).toEqual([
		100, 101, 595, 842,
	]);
});

test("víc přetažených PDF: každé má záložku a Ctrl+S uloží jen do toho, které je vidět (015)", async () => {
	const first = await onDisk("prvni.pdf", await numberedPdf(3));
	const second = await onDisk("druhy.pdf", await numberedPdf(2));
	const untouched = await saved(second);
	const { window } = await start();
	await dropFromDisk(window, [first, second]);
	await expectOpened(window, "druhy.pdf", 2);
	await window.getByRole("button", { name: "prvni.pdf", exact: true }).click();
	await expectOpened(window, "prvni.pdf", 3);

	await window.locator('.thumb[data-index="0"]').click();
	await window
		.locator("#thumbnail-panel")
		.getByRole("button", { name: "Smazat", exact: true })
		.click();
	await expect(window).toHaveTitle("*prvni.pdf – Pentimento PDF");
	// The dropped file has its path: no dialog, straight back to the file.
	await window.keyboard.press("Control+S");
	await expect(window).toHaveTitle("prvni.pdf – Pentimento PDF");
	expect(await pageIds(await saved(first))).toEqual([1, 2]);
	expect(await saved(second)).toEqual(untouched);
});
