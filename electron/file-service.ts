// File access in the program (spec 014): Windows dialogs, reading and writing.
// The page doesn't know paths on disk — it only gets a "token" for a file or
// folder the user picked (dialog, drag and drop, File Explorer). Writing is
// possible only through a token: nothing into any other file.
import { randomUUID } from "node:crypto";
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
	type BrowserWindow,
	dialog,
	type IpcMainInvokeEvent,
	ipcMain,
} from "electron";
import { isAppUrl } from "./app-files.ts";
import { isPlainFileName } from "./file-names.ts";
import { isOpenablePath } from "./launch-args.ts";

/** A file for the page: a token (to write back), the name and the content. */
export interface PickedFile {
	readonly token: string;
	readonly name: string;
	readonly bytes: Uint8Array;
}

/** A picked file the program couldn't read. */
export interface UnreadableFile {
	readonly name: string;
	readonly unreadable: true;
}

export type WriteResult = "ok" | "write-failed";

const PDF_FILTERS = [{ name: "PDF", extensions: ["pdf"] }];
const IMAGE_FILTERS = [
	{ name: "PNG, JPG", extensions: ["png", "jpg", "jpeg"] },
];
/** Open (019): PDFs and images together, or each kind on its own. */
const DOCUMENT_FILTERS = [
	{ name: "PDF, JPG, PNG", extensions: ["pdf", "png", "jpg", "jpeg"] },
	...PDF_FILTERS,
	...IMAGE_FILTERS,
];

/** Token → path. Only files and folders the user picked. */
const files = new Map<string, string>();
const folders = new Map<string, string>();

function fileToken(path: string): string {
	const token = randomUUID();
	files.set(token, path);
	return token;
}

/**
 * Loads a file and issues a token for it. When it can't be read (another
 * program holds it, it was moved meanwhile), the page gets at least its name
 * and tells the user (finding Z-030).
 */
export async function pickedFile(
	path: string,
): Promise<PickedFile | UnreadableFile> {
	const name = basename(path);
	try {
		if (!(await stat(path)).isFile()) {
			throw new Error("Není to soubor.");
		}
		const bytes = new Uint8Array(await readFile(path));
		return { token: fileToken(path), name, bytes };
	} catch (error) {
		console.error("Soubor se nepodařilo přečíst:", error);
		return { name, unreadable: true };
	}
}

/**
 * Writing through a temporary file and a rename: when writing fails (full
 * disk, the file open in another program), the original file stays intact.
 */
async function writeSafely(
	path: string,
	bytes: Uint8Array,
): Promise<WriteResult> {
	const temporary = join(
		dirname(path),
		`.${basename(path)}.${randomUUID()}.tmp`,
	);
	try {
		await writeFile(temporary, bytes);
		await rename(temporary, path);
		return "ok";
	} catch (error) {
		console.error("Soubor se nepodařilo zapsat:", error);
		await rm(temporary, { force: true }).catch(() => undefined);
		return "write-failed";
	}
}

/** Only the app's page may send a request (Electron recommendation). */
function fromApp(event: IpcMainInvokeEvent): boolean {
	return isAppUrl(event.senderFrame?.url ?? "");
}

function isBytes(value: unknown): value is Uint8Array {
	return value instanceof Uint8Array;
}

export type DialogLanguage = "cs" | "en";

/** Language of each window's dialogs: `of` reads it, `set` stores the page's choice. */
export interface DialogLanguages {
	of(event: IpcMainInvokeEvent): DialogLanguage;
	set(event: IpcMainInvokeEvent, language: DialogLanguage): void;
}

/** Registers handlers for the page's requests. `windowOf` = the sender's window. */
export function registerFileService(
	windowOf: (event: IpcMainInvokeEvent) => BrowserWindow | null,
	launchedFor: (event: IpcMainInvokeEvent) => readonly string[],
	languages: DialogLanguages,
): void {
	const handle = (
		channel: string,
		run: (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>,
	): void => {
		ipcMain.handle(channel, (event, ...args) => {
			if (!fromApp(event)) {
				throw new Error(`Požadavek „${channel}“ nepřišel ze stránky aplikace.`);
			}
			return run(event, ...args);
		});
	};
	const open = async (
		event: IpcMainInvokeEvent,
		options: Electron.OpenDialogOptions,
	): Promise<string[] | null> => {
		const window = windowOf(event);
		const result =
			window === null
				? await dialog.showOpenDialog(options)
				: await dialog.showOpenDialog(window, options);
		return result.canceled ? null : result.filePaths;
	};

	handle("files:pick-pdf", async (event, multiple) => {
		const paths = await open(event, {
			title: languages.of(event) === "cs" ? "Otevřít PDF" : "Open PDF",
			filters: PDF_FILTERS,
			properties:
				multiple === true ? ["openFile", "multiSelections"] : ["openFile"],
		});
		return paths === null ? null : Promise.all(paths.map(pickedFile));
	});

	handle("files:pick-documents", async (event) => {
		const paths = await open(event, {
			title: languages.of(event) === "cs" ? "Otevřít" : "Open",
			filters: DOCUMENT_FILTERS,
			properties: ["openFile", "multiSelections"],
		});
		return paths === null ? null : Promise.all(paths.map(pickedFile));
	});

	// Images (019, 012) are only read, never written, so without a token.
	const pickedImage = async (path: string) => {
		const file = await pickedFile(path);
		return "unreadable" in file ? file : { name: file.name, bytes: file.bytes };
	};

	handle("files:pick-images", async (event) => {
		const paths = await open(event, {
			filters: IMAGE_FILTERS,
			properties: ["openFile", "multiSelections"],
		});
		return paths === null ? null : Promise.all(paths.map(pickedImage));
	});

	handle("files:pick-image", async (event) => {
		const paths = await open(event, {
			filters: IMAGE_FILTERS,
			properties: ["openFile"],
		});
		const path = paths?.[0];
		return path === undefined ? null : pickedImage(path);
	});

	handle("files:pick-save", async (event, suggestedName) => {
		const window = windowOf(event);
		const options: Electron.SaveDialogOptions = {
			defaultPath:
				typeof suggestedName === "string" ? basename(suggestedName) : "",
			filters: PDF_FILTERS,
		};
		const result =
			window === null
				? await dialog.showSaveDialog(options)
				: await dialog.showSaveDialog(window, options);
		if (
			result.canceled ||
			result.filePath === undefined ||
			result.filePath === ""
		) {
			return null;
		}
		return {
			token: fileToken(result.filePath),
			name: basename(result.filePath),
		};
	});

	handle("files:write", async (_event, token, bytes) => {
		const path = typeof token === "string" ? files.get(token) : undefined;
		if (path === undefined || !isBytes(bytes)) {
			throw new Error("Zápis do souboru, který uživatel nevybral.");
		}
		return writeSafely(path, bytes);
	});

	handle("files:pick-folder", async (event) => {
		const paths = await open(event, {
			properties: ["openDirectory", "createDirectory"],
		});
		const path = paths?.[0];
		if (path === undefined) {
			return null;
		}
		const token = randomUUID();
		folders.set(token, path);
		return { token, name: basename(path) };
	});

	const inFolder = (token: unknown, name: unknown): string => {
		const folder = typeof token === "string" ? folders.get(token) : undefined;
		if (
			folder === undefined ||
			typeof name !== "string" ||
			!isPlainFileName(name)
		) {
			throw new Error("Zápis mimo složku, kterou uživatel vybral.");
		}
		return join(folder, name);
	};

	handle("files:exists", async (_event, token, name) => {
		try {
			await stat(inFolder(token, name));
			return true;
		} catch {
			return false;
		}
	});

	handle("files:write-into", async (_event, token, name, bytes) => {
		if (!isBytes(bytes)) {
			throw new Error("Neplatný obsah souboru.");
		}
		return writeSafely(inFolder(token, name), bytes);
	});

	// A dropped file: the bridge finds out the path (webUtils), the program checks
	// it is an existing PDF or image (019) and issues a token as for a dialog.
	handle("files:dropped", async (_event, path) => {
		if (typeof path !== "string" || !isOpenablePath(path)) {
			return null;
		}
		return pickedFile(path);
	});

	// The language chosen in the app (011) for the program's own dialogs.
	handle("files:dialog-language", async (event, language) => {
		if (language !== "cs" && language !== "en") {
			throw new Error("Neznámý jazyk dialogů.");
		}
		languages.set(event, language);
		return null;
	});

	handle("files:launched", (event) =>
		Promise.all(launchedFor(event).map(pickedFile)),
	);
}
