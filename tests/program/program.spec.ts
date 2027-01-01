// Spec 014 – the desktop program: startup and security (batch 2).
import { rm } from "node:fs/promises";
import { endProgram, launchProgram, type Program } from "./helpers.ts";
import { expect, test } from "./test.ts";

let program: Program;

test.afterEach(async () => {
	await endProgram(program);
	await rm(program.userData, { recursive: true, force: true });
});

// @vykon: measures time, runs after the other tests (playwright.config.ts).
test("program se spustí do 3 s s úvodní plochou aplikace @vykon", async () => {
	const start = Date.now();
	program = await launchProgram();
	const page = program.window;
	await expect(page.locator("#app-title")).toHaveText("Pentimento PDF");
	await expect(page.locator("#empty-state")).toBeVisible();
	expect(Date.now() - start).toBeLessThan(3000);
	await expect(page).toHaveTitle("Pentimento PDF");
	expect(page.url()).toBe("app://pentimento/index.html");
});

test("stránka nemá přístup k Node.js; most dává jen akce se soubory, zápis do schránky a otázku před zavřením", async () => {
	program = await launchProgram();
	const facts = await program.window.evaluate(() => {
		const bridge = (
			window as unknown as {
				pentimento: { runtime: string; files: Record<string, unknown> };
			}
		).pentimento;
		return {
			require: typeof (window as unknown as { require?: unknown }).require,
			process: typeof (window as unknown as { process?: unknown }).process,
			runtime: bridge.runtime,
			bridge: Object.keys(bridge).sort(),
			files: Object.entries(bridge.files)
				.map(([name, value]) => `${name}:${typeof value}`)
				.sort(),
		};
	});
	// Only individual actions, no general access to the program; the clipboard
	// can be written (027), never read.
	expect(facts).toEqual({
		require: "undefined",
		process: "undefined",
		runtime: "electron",
		bridge: ["askToClose", "copyText", "files", "runtime"],
		files: [
			// The language of the program's dialogs (011); the program checks the value.
			"dialogLanguage:function",
			"dropped:function",
			"exists:function",
			"launched:function",
			"onMoreLaunched:function",
			"pickDocuments:function",
			"pickFolder:function",
			"pickImage:function",
			"pickImages:function",
			"pickPdf:function",
			"pickSave:function",
			"same:function",
			"write:function",
			"writeInto:function",
		],
	});
});

test("okno nic nenačte z internetu, nejde přesměrovat ani otevřít nové", async ({
	errorWatch,
}) => {
	errorWatch.allow(/https:\/\/example\.com\//);
	program = await launchProgram();
	const page = program.window;
	await expect(page.locator("#app-title")).toBeVisible();
	const internet = await page.evaluate(() =>
		fetch("https://example.com/").then(
			() => "načteno",
			() => "zablokováno",
		),
	);
	expect(internet).toBe("zablokováno");
	expect(await page.evaluate(() => window.open("https://example.com/"))).toBe(
		null,
	);
	await page.evaluate(() => {
		window.location.href = "https://example.com/";
	});
	await page.waitForTimeout(500);
	expect(page.url()).toBe("app://pentimento/index.html");
	expect(program.app.windows()).toHaveLength(1);
});

test("soubory aplikace se načtou (i data pro rozpoznání a WebAssembly); nic mimo složku", async ({
	errorWatch,
}) => {
	// The file outside the folder.
	errorWatch.allow(/status of 404/);
	program = await launchProgram();
	const page = program.window;
	await expect(page.locator("#app-title")).toBeVisible();
	const responses = await page.evaluate(async () => {
		const check = async (url: string) => {
			const response = await fetch(url);
			return {
				status: response.status,
				type: response.headers.get("content-type"),
			};
		};
		return {
			lang: await check("/tesseract/lang/ces.traineddata.gz"),
			wasm: await check("/pdfjs/wasm/openjpeg.wasm"),
			// The licenses for "About" (016) are part of the program.
			licenses: await check("/third-party-licenses.txt"),
			license: await check("/LICENSE.txt"),
			outside: await check("/..%2Fpackage.json"),
		};
	});
	expect(responses.lang.status).toBe(200);
	expect(responses.wasm).toEqual({ status: 200, type: "application/wasm" });
	expect(responses.outside.status).toBe(404);
	expect(responses.licenses.status).toBe(200);
	expect(responses.license.status).toBe(200);
});

test("kontrola pravopisu je vypnutá (nestahuje slovníky)", async () => {
	program = await launchProgram();
	const spellcheck = await program.app.evaluate(({ BrowserWindow }) =>
		BrowserWindow.getAllWindows()[0]?.webContents.session.isSpellCheckerEnabled(),
	);
	expect(spellcheck).toBe(false);
});

test("když okno spadne, program to řekne a nabídne nové načtení nebo zavření (Z-034)", async ({
	errorWatch,
}) => {
	errorWatch.allow(/stránka spadla|Okno programu spadlo/);
	program = await launchProgram();
	const { app, window } = program;
	await expect(window.locator("#empty-state")).toBeVisible();
	await app.evaluate(({ dialog }) => {
		const seen: unknown[] = [];
		Reflect.set(globalThis, "seenDialogs", seen);
		// The first time reload, the second time close the window.
		Reflect.set(
			dialog,
			"showMessageBox",
			async (_window: unknown, options: Electron.MessageBoxOptions) => {
				seen.push([options.message, options.detail, options.buttons]);
				return { response: seen.length - 1, checkboxChecked: false };
			},
		);
	});
	const seen = () =>
		app.evaluate((): unknown => Reflect.get(globalThis, "seenDialogs"));
	const title = () =>
		app.evaluate(async ({ BrowserWindow }): Promise<unknown> => {
			const contents = BrowserWindow.getAllWindows()[0]?.webContents;
			return contents === undefined || contents.isCrashed()
				? null
				: contents.executeJavaScript(
						"document.querySelector('#app-title')?.textContent",
					);
		});
	const crash = () =>
		app.evaluate(({ BrowserWindow }) => {
			BrowserWindow.getAllWindows()[0]?.webContents.forcefullyCrashRenderer();
		});
	const expected = [
		"Okno programu přestalo fungovat.",
		"Změny od posledního uložení se ztratily. Soubor na disku zůstal, jak byl naposledy uložený.",
		["Načíst znovu", "Zavřít okno"],
	];
	await crash();
	await expect.poll(seen).toEqual([expected]);
	await expect.poll(title).toBe("Pentimento PDF");
	const closed = app.waitForEvent("close");
	await crash();
	// Closing the last window ends the program.
	await closed;
});
