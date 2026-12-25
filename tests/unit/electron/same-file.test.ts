// Pozná se původní soubor, i když k němu vede jiná cesta (027)?
import assert from "node:assert/strict";
import { link, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { isSameFile } from "../../../electron/same-file.ts";

let folder: string;
const path = (name: string): string => join(folder, name);

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "pentimento-soubor-"));
	await writeFile(path("Smlouva.pdf"), "obsah");
});

afterEach(async () => {
	await rm(folder, { recursive: true, force: true });
});

describe("stejný soubor (027)", () => {
	it("jiná velikost písmen a cesta oklikou", async () => {
		for (const other of [
			path("Smlouva.pdf"),
			path("SMLOUVA.PDF"),
			`${folder}\\slozka\\..\\smlouva.pdf`,
			path("Smlouva.pdf").replaceAll("\\", "/"),
		]) {
			assert.equal(await isSameFile(path("Smlouva.pdf"), other), true, other);
		}
	});

	it("jiný název stejného souboru na disku", async () => {
		await link(path("Smlouva.pdf"), path("odkaz.pdf"));
		assert.equal(
			await isSameFile(path("Smlouva.pdf"), path("odkaz.pdf")),
			true,
		);
	});

	it("kopie se stejným obsahem a nový soubor jsou jiné soubory", async () => {
		await writeFile(path("kopie.pdf"), "obsah");
		for (const other of ["kopie.pdf", "novy.pdf"]) {
			assert.equal(
				await isSameFile(path("Smlouva.pdf"), path(other)),
				false,
				other,
			);
		}
	});
});
