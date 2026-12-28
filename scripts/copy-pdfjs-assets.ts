// Copies pdf.js helper data (standard fonts, CMaps for Asian scripts, colour
// profiles, WebAssembly image decoders) into public/pdfjs/, so that the app
// loads them from its own address and never from the internet (spec 002).
// Left out is QuickJS, the engine pdf.js would run scripts of documents with:
// the app never runs them (spec 026), so it doesn't even contain it.
// Runs automatically before `npm run dev` and `npm run build`.
import { cp, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isScriptEngine } from "./script-engine.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "pdfjs-dist");
const target = join(root, "public", "pdfjs");

export const PDFJS_ASSET_DIRS = [
	"cmaps",
	"standard_fonts",
	"iccs",
	"wasm",
] as const;

await rm(target, { recursive: true, force: true });
for (const dir of PDFJS_ASSET_DIRS) {
	await cp(join(source, dir), join(target, dir), {
		recursive: true,
		filter: (path) => !isScriptEngine(basename(path)),
	});
}
console.log(`Data pdf.js zkopírována do ${target}`);
