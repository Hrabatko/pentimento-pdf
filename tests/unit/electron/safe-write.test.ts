// Spec 014 – writing a document to disk (findings Z-029 and Z-034).
import assert from "node:assert/strict";
import {
	mkdir,
	mkdtemp,
	open,
	readdir,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { writeSafely } from "../../../electron/safe-write.ts";

const OLD = new TextEncoder().encode("původní obsah");
const NEW = new TextEncoder().encode("nový obsah");

let folder: string;

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "pentimento-zapis-"));
	// The failures below are caused on purpose; the program logs them.
	mock.method(console, "error", () => undefined);
});

afterEach(async () => {
	mock.restoreAll();
	await rm(folder, { recursive: true, force: true });
});

/** Replaces waiting for the disk; returns the calls. */
async function mockSync(result: () => Promise<void>) {
	const probe = await open(join(folder, "probe"), "w");
	const prototype: { sync(): Promise<void> } = Object.getPrototypeOf(probe);
	await probe.close();
	await rm(join(folder, "probe"));
	return mock.method(prototype, "sync", result).mock;
}

const failWith = (code: string) => () =>
	Promise.reject(Object.assign(new Error(code), { code }));

describe("bezpečný zápis souboru", () => {
	it("přepíše soubor a nenechá po sobě nic navíc", async () => {
		const path = join(folder, "smlouva.pdf");
		await writeFile(path, OLD);
		assert.equal(await writeSafely(path, NEW), "ok");
		assert.deepEqual(new Uint8Array(await readFile(path)), NEW);
		assert.deepEqual(await readdir(folder), ["smlouva.pdf"]);
	});

	it("soubor s dlouhým názvem jde přepsat (Z-029)", async () => {
		const name = `${"a".repeat(236)}.pdf`;
		await writeFile(join(folder, name), OLD);
		assert.equal(await writeSafely(join(folder, name), NEW), "ok");
		assert.deepEqual(await readdir(folder), [name]);
		assert.deepEqual(new Uint8Array(await readFile(join(folder, name))), NEW);
	});

	it("původní soubor nahradí, až když jsou data opravdu na disku (Z-034)", async () => {
		const path = join(folder, "smlouva.pdf");
		await writeFile(path, OLD);
		let before: Uint8Array | null = null;
		const sync = await mockSync(async () => {
			before = new Uint8Array(await readFile(path));
		});
		assert.equal(await writeSafely(path, NEW), "ok");
		assert.equal(sync.callCount(), 1);
		assert.deepEqual(before, OLD);
	});

	it("když disk zápis nepotvrdí, původní soubor zůstane celý", async () => {
		const path = join(folder, "smlouva.pdf");
		await writeFile(path, OLD);
		await mockSync(failWith("EIO"));
		assert.equal(await writeSafely(path, NEW), "write-failed");
		assert.deepEqual(new Uint8Array(await readFile(path)), OLD);
		assert.deepEqual(await readdir(folder), ["smlouva.pdf"]);
	});

	it("disk, který potvrzení neumí (např. síťový), uložení nebrání", async () => {
		const path = join(folder, "smlouva.pdf");
		await mockSync(failWith("ENOTSUP"));
		assert.equal(await writeSafely(path, NEW), "ok");
		assert.deepEqual(new Uint8Array(await readFile(path)), NEW);
	});

	it("když soubor nejde nahradit, nezůstane dočasný soubor", async () => {
		const path = join(folder, "slozka.pdf");
		await mkdir(path);
		assert.equal(await writeSafely(path, NEW), "write-failed");
		assert.deepEqual(await readdir(folder), ["slozka.pdf"]);
	});
});
