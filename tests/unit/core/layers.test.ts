// The layers of the app (CLAUDE.md, "Struktura projektu", finding Z-005): the
// core knows nothing about the UI or the desktop program, the UI nothing about
// Node.js and Electron. The compiler checks the globals (tsconfig.core.json,
// tsconfig.ui.json); this test checks what imports what.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { describe, it } from "node:test";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const CORE = join(ROOT, "src", "core");
const UI = join(ROOT, "src", "ui");

/** Libraries that work without a browser and without Node.js. */
const CORE_LIBRARIES = new Set(["@cantoo/pdf-lib", "@cantoo/fontkit"]);

const IMPORT =
	/\b(?:from|import)\s*\(?\s*["']([^"']+)["']|\brequire\(\s*["']([^"']+)["']/g;

interface Import {
	/** Path of the file from the project folder. */
	readonly file: string;
	readonly target: string;
	/** Full path of an imported project file; null = a library. */
	readonly path: string | null;
}

function importsIn(file: string, source: string): Import[] {
	return [...source.matchAll(IMPORT)].map((match) => {
		const target = match[1] ?? match[2] ?? "";
		return {
			file: relative(ROOT, file),
			target,
			path: target.startsWith(".") ? resolve(dirname(file), target) : null,
		};
	});
}

async function importsOf(folder: string): Promise<Import[]> {
	const names = await readdir(folder, { recursive: true });
	const files = names
		.filter((name) => name.endsWith(".ts"))
		.map((name) => join(folder, name));
	assert.ok(files.length > 5, `ve složce ${folder} není co kontrolovat`);
	const all = await Promise.all(
		files.map(async (file) => importsIn(file, await readFile(file, "utf8"))),
	);
	return all.flat();
}

const inside = (path: string | null, folder: string): boolean =>
	path?.startsWith(folder + sep) === true;

const describeAll = (imports: readonly Import[]): string[] =>
	imports.map(({ file, target }) => `${file} → ${target}`);

describe("oddělení jádra a rozhraní", () => {
	it("jádro importuje jen jádro a knihovny na PDF a písma", async () => {
		const wrong = (await importsOf(CORE)).filter(({ target, path }) =>
			path === null ? !CORE_LIBRARIES.has(target) : !inside(path, CORE),
		);
		assert.deepEqual(describeAll(wrong), []);
	});

	it("rozhraní neimportuje program (Electron) ani funkce Node.js", async () => {
		const wrong = (await importsOf(UI)).filter(({ target, path }) =>
			path === null
				? target.startsWith("node:") || target === "electron"
				: !inside(path, UI) && !inside(path, CORE),
		);
		assert.deepEqual(describeAll(wrong), []);
	});

	it("kontrola pozná všechny způsoby importu", () => {
		const file = join(CORE, "example.ts");
		const targets = importsIn(
			file,
			[
				'import { a } from "../ui/a.ts";',
				'import type { B } from "../ui/b.ts";',
				'export * from "../ui/c.ts";',
				'import "../ui/d.ts";',
				'const e = await import("../ui/e.ts");',
				'const f = require("electron");',
			].join("\n"),
		);
		assert.deepEqual(
			targets.map(({ target }) => target),
			[
				"../ui/a.ts",
				"../ui/b.ts",
				"../ui/c.ts",
				"../ui/d.ts",
				"../ui/e.ts",
				"electron",
			],
		);
		assert.ok(targets.slice(0, 5).every(({ path }) => inside(path, UI)));
	});
});
