// Helpers for tests of the desktop program itself (spec 014): the program is
// started from the project folder (like spustit.cmd) and loads the app built
// for tests (dist-e2e, built by the webServer in playwright.config.ts).
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	type ElectronApplication,
	_electron as electron,
	type Page,
} from "@playwright/test";
import { expect, programErrorWatch } from "./test.ts";

export interface Program {
	readonly app: ElectronApplication;
	readonly window: Page;
	/** The program's own storage (tests run in parallel). */
	readonly userData: string;
}

export const tempFolder = (prefix: string): Promise<string> =>
	mkdtemp(join(tmpdir(), `pentimento-${prefix}-`));

function programEnv(userData: string): Record<string, string> {
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (value !== undefined) {
			env[key] = value;
		}
	}
	env["PENTIMENTO_WEB_DIR"] = "dist-e2e";
	env["PENTIMENTO_USER_DATA"] = userData;
	return env;
}

/**
 * Starts the program (in Czech) and waits until it can be used; `files` = as
 * with "Open with".
 */
export async function launchProgram(
	files: readonly string[] = [],
): Promise<Program> {
	const userData = await tempFolder("data");
	const app = await electron.launch({
		args: [".", "--lang=cs", ...files],
		env: programEnv(userData),
	});
	programErrorWatch().watchProgram(app);
	const window = await app.firstWindow();
	// The title is there before the app's code runs. The version is filled in at
	// the end of it, when the window already reacts to clicks and dropped files
	// (a slow computer lost a file dropped earlier, 2026-12-24).
	await expect(window.locator("#app-version")).not.toBeEmpty({
		timeout: 15_000,
	});
	return { app, window, userData };
}

/** Ends the program, if it still runs, without its questions about changes. */
export async function endProgram(program: Program | null): Promise<void> {
	if (program === null || program.app.windows().length === 0) {
		return;
	}
	const { app } = program;
	await app.evaluate(({ webContents }) => {
		for (const contents of webContents.getAllWebContents()) {
			contents.on("will-prevent-unload", (event) => event.preventDefault());
		}
	});
	await app.close();
}

/** The cross of the window. */
export async function closeWindow({ app }: Program): Promise<void> {
	await app.evaluate(({ BrowserWindow }) => {
		BrowserWindow.getAllWindows()[0]?.close();
	});
}

/**
 * Answers the program's own question before closing with Cancel; returns what
 * it has asked so far.
 */
export async function watchClosingQuestions({
	app,
}: Program): Promise<() => Promise<string[]>> {
	await app.evaluate(({ dialog }) => {
		const asked: string[] = [];
		Reflect.set(globalThis, "closingQuestions", asked);
		Reflect.set(
			dialog,
			"showMessageBox",
			async (_window: unknown, { message }: Electron.MessageBoxOptions) => {
				asked.push(message);
				return { response: 1, checkboxChecked: false };
			},
		);
	});
	return () =>
		app.evaluate(() => {
			const list: unknown = Reflect.get(globalThis, "closingQuestions");
			return Array.isArray(list) ? list.map(String) : [];
		});
}

/**
 * A second start of the same program (another "Open with" from File
 * Explorer): hands the files over to the running program and ends right away.
 * Returns its exit code.
 */
export async function launchAgain(
	program: Program,
	files: readonly string[],
): Promise<number | null> {
	const executable = await program.app.evaluate(() => process.execPath);
	const child = spawn(executable, [".", "--lang=cs", ...files], {
		env: programEnv(program.userData),
		stdio: "ignore",
	});
	return new Promise((resolve, reject) => {
		child.once("error", reject);
		child.once("exit", resolve);
	});
}

export interface DialogAnswers {
	/** Picking files or a folder (Open, Insert, Split). */
	readonly open?: readonly string[];
	/** Save as. */
	readonly save?: string;
}

/**
 * Replaces Windows dialogs in the main process with the test's answers (a real
 * dialog would stop the test). Without an answer the dialog is "cancelled by
 * the user". Returns how many times the program has asked where to save.
 */
export async function answerDialogs(
	program: Program,
	answers: DialogAnswers,
): Promise<() => Promise<number>> {
	await program.app.evaluate(({ dialog }, { open, save }) => {
		let saves = 0;
		Reflect.set(globalThis, "savesAsked", () => saves);
		dialog.showOpenDialog = async () =>
			open === undefined
				? { canceled: true, filePaths: [] }
				: { canceled: false, filePaths: [...open] };
		dialog.showSaveDialog = async () => {
			saves++;
			return save === undefined
				? { canceled: true, filePath: "" }
				: { canceled: false, filePath: save };
		};
	}, answers);
	return () =>
		program.app.evaluate(() => {
			const asked: unknown = Reflect.get(globalThis, "savesAsked");
			return typeof asked === "function" ? Number(asked()) : 0;
		});
}

/**
 * Drops files from the disk into the window. The browser core gets them as
 * when dragged from File Explorer (path included), unlike an event made in the
 * page.
 */
export async function dropFromDisk(
	window: Page,
	paths: readonly string[],
): Promise<void> {
	const session = await window.context().newCDPSession(window);
	const data = { items: [], files: [...paths], dragOperationsMask: 1 };
	const { width, height } = await window.evaluate(() => ({
		width: innerWidth,
		height: innerHeight,
	}));
	for (const type of ["dragEnter", "dragOver", "drop"] as const) {
		await session.send("Input.dispatchDragEvent", {
			type,
			x: width / 2,
			y: height / 2,
			data,
		});
	}
	await session.detach();
}
