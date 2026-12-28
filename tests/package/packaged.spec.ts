// Spec 014 – the built program (what the installer installs): it starts without
// Node.js and Chrome, carries the whole app with it, opens a PDF from the
// command line as from File Explorer, and nothing in it can be redirected.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
	type ElectronApplication,
	_electron as electron,
} from "@playwright/test";
import { APP_VERSION } from "../../src/core/app-info.ts";
import { expectOpened } from "../e2e/helpers.ts";
import { numberedPdf } from "../e2e/pdf-inspect.ts";
import { expect, programErrorWatch, test } from "../program/test.ts";
import { BUILD } from "./build-folder.ts";

const UNPACKED = join(BUILD, "win-unpacked");
const EXECUTABLE = join(UNPACKED, "Pentimento PDF.exe");

let app: ElectronApplication | null = null;
const temporary: string[] = [];

async function tempFolder(prefix: string): Promise<string> {
	const folder = await mkdtemp(join(tmpdir(), `pentimento-${prefix}-`));
	temporary.push(folder);
	return folder;
}

/** Starts the built program with its own storage (not with the user's storage). */
async function launch(
	args: readonly string[] = [],
	extraEnv: Record<string, string> = {},
): Promise<ElectronApplication> {
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (value !== undefined) {
			env[key] = value;
		}
	}
	env["PENTIMENTO_USER_DATA"] = await tempFolder("data");
	app = await electron.launch({
		executablePath: EXECUTABLE,
		args: ["--lang=cs", ...args],
		env: { ...env, ...extraEnv },
	});
	programErrorWatch().watchProgram(app);
	return app;
}

test.afterEach(async () => {
	await app?.close();
	app = null;
	for (const folder of temporary.splice(0)) {
		await rm(folder, { recursive: true, force: true });
	}
});

test("program obsahuje jen sestavenou aplikaci (žádné zdrojové kódy ani tests/data)", async () => {
	const program = await launch();
	// The app folder of the program (resources/app; no app.asar, spec 014).
	const topLevel = await program.evaluate(({ app }) => {
		const fs = process.getBuiltinModule("node:fs");
		return fs.readdirSync(app.getAppPath()).sort();
	});
	expect(topLevel).toEqual(["dist", "dist-electron", "package.json"]);
});

test("program neobsahuje nic, čím by šlo spustit skript z dokumentu (026)", async () => {
	const program = await launch();
	const dist = await program.evaluate(({ app }) => {
		const fs = process.getBuiltinModule("node:fs");
		const path = process.getBuiltinModule("node:path");
		const folder = path.join(app.getAppPath(), "dist");
		return {
			folder,
			files: fs.readdirSync(folder, { recursive: true }).map(String),
		};
	});
	// The parts of pdf.js that run scripts are the sandbox and QuickJS.
	expect(dist.files.filter((file) => /quickjs|sandbox/i.test(file))).toEqual(
		[],
	);
	// The decoders of images from the same folder are there.
	expect(dist.files.map((file) => basename(file))).toContain("openjpeg.wasm");
	const licenses = await readFile(
		join(dist.folder, "third-party-licenses.txt"),
		"utf8",
	);
	expect(licenses).toContain("wasm/LICENSE_OPENJPEG");
	expect(licenses).not.toMatch(/quickjs/i);
	// Nor is the engine bundled in the code; it loads its own file by this name.
	const hasEngine = async (path: string): Promise<boolean> =>
		(await readFile(path, "utf8")).includes("quickjs-eval");
	expect(
		await hasEngine("node_modules/pdfjs-dist/build/pdf.sandbox.min.mjs"),
	).toBe(true);
	const code = dist.files.filter((file) => /\.m?js$/.test(file));
	expect(code.length).toBeGreaterThan(1);
	for (const file of code) {
		expect(await hasEngine(join(dist.folder, file)), file).toBe(false);
	}
});

test("sestavený program se spustí s aplikací a verzí", async () => {
	const program = await launch();
	const window = await program.firstWindow();
	await expect(window.locator("#app-title")).toHaveText("Pentimento PDF");
	await expect(window.locator("#empty-state")).toBeVisible();
	await expect(window.locator("#app-version")).toContainText(APP_VERSION);
	expect(await program.evaluate(({ app }) => app.isPackaged)).toBe(true);
	// The data folder is named after this (%APPDATA%\Pentimento PDF):
	// signatures and settings survive uninstalling and a new version.
	expect(await program.evaluate(({ app }) => app.getName())).toBe(
		"Pentimento PDF",
	);
});

test("PDF z příkazové řádky (Otevřít v programu) se otevře i s pdf.js z programu", async () => {
	const folder = await tempFolder("soubory");
	const path = join(folder, "cisla.pdf");
	await writeFile(path, await numberedPdf(2));
	const program = await launch([path]);
	await expectOpened(await program.firstWindow(), "cisla.pdf", 2);
});

test("nainstalovaný program si nenechá podstrčit jinou složku aplikace", async () => {
	const folder = await tempFolder("podvrh");
	await writeFile(join(folder, "index.html"), "<title>Podvrh</title>");
	const program = await launch([], { PENTIMENTO_WEB_DIR: folder });
	const window = await program.firstWindow();
	await expect(window.locator("#app-title")).toHaveText("Pentimento PDF");
});
