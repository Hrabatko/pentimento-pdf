// Spec 016 – check before publishing (made-up private terms, never real ones).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	checkPublicFiles,
	checkUnpublishedCommits,
	type PublicFile,
	termPattern,
} from "../../../scripts/public-check.ts";

const text = (path: string, content = ""): PublicFile => ({
	path,
	bytes: new TextEncoder().encode(content),
});
const TERMS = ["Jan Novák", "jan.novak@example.com", "JNO"];

describe("kontrola před zveřejněním", () => {
	it("čistý projekt projde", () => {
		const files = [
			text("src/core/app-info.ts", 'export const APP_PUBLISHER = "Hrabatko";'),
			text("tests/data/test-data.ts", "export const DATA_FILES = {};"),
			text("LICENSE", "GNU GENERAL PUBLIC LICENSE"),
			{ path: "public/icons/icon.ico", bytes: new Uint8Array([0, 0, 1, 0]) },
			{
				path: "installer/appx/StoreLogo.png",
				bytes: new Uint8Array([137, 80]),
			},
		];
		assert.deepEqual(checkPublicFiles(files, TERMS), []);
	});

	it("skutečné dokumenty v tests/data/ neprojdou", () => {
		const violations = checkPublicFiles(
			[{ path: "tests/data/Faktura 2026.pdf", bytes: new Uint8Array([37]) }],
			TERMS,
		);
		assert.equal(violations.length, 1);
		assert.match(violations[0]?.reason ?? "", /tests\/data/);
	});

	it("obrázek mimo povolené ikony (např. fotka podpisu) neprojde", () => {
		const violations = checkPublicFiles(
			[{ path: "docs/podpis.jpg", bytes: new Uint8Array([255, 216]) }],
			TERMS,
		);
		assert.match(violations[0]?.reason ?? "", /binární/);
	});

	it("ve složce s obrázky do README projdou jen vyjmenované snímky", () => {
		const picture = (name: string): PublicFile => ({
			path: `docs/images/${name}`,
			bytes: new Uint8Array([137, 80]),
		});
		const shots = ["hide-data", "hidden-copy", "edit-text", "images"].flatMap(
			(name) => [picture(`cs-${name}.png`), picture(`en-${name}.png`)],
		);
		assert.deepEqual(checkPublicFiles(shots, TERMS), []);
		const other = checkPublicFiles([picture("cs-podpis.png")], TERMS);
		assert.match(other[0]?.reason ?? "", /binární/);
	});

	it("soukromý výraz v textu i v názvu souboru neprojde (bez ohledu na velikost písmen)", () => {
		const violations = checkPublicFiles(
			[
				text("docs/notes.md", "Autor: jan novák\nOK"),
				text("docs/jan.novak@example.com.md", ""),
			],
			TERMS,
		);
		assert.deepEqual(
			violations.map(({ path, reason }) => `${path}: ${reason}`),
			[
				"docs/notes.md: soukromý výraz na řádku 1",
				"docs/jan.novak@example.com.md: soukromý výraz v názvu souboru",
			],
		);
	});

	it("krátký výraz (iniciály) jen jako celé slovo, ne uvnitř jiného slova", () => {
		assert.equal(termPattern("JNO").test("Autor: JNO."), true);
		assert.equal(termPattern("JNO").test("pdf-editor-jno"), true);
		assert.equal(termPattern("JNO").test("jednoduchý"), false);
		assert.equal(termPattern("JNO").test("ajnostik"), false);
	});

	it("příliš krátké výrazy (méně než 3 znaky) se ignorují", () => {
		assert.deepEqual(checkPublicFiles([text("a.md", "ab ab")], ["ab"]), []);
	});
});

describe("kontrola toho, co by se nahrálo (Z-034)", () => {
	let root: string;
	const git = (...args: string[]): string =>
		execFileSync("git", args, { cwd: root, encoding: "utf8" });
	const commit = (message: string, author = "Hrabatko <a@example.com>") => {
		git("add", "-A");
		git("commit", "-q", "--allow-empty", `--author=${author}`, "-m", message);
	};
	/** Everything so far counts as already on GitHub. */
	const published = () => git("update-ref", "refs/remotes/origin/main", "HEAD");
	const found = () =>
		checkUnpublishedCommits(root, TERMS).map(
			({ path, reason }) =>
				`${path.replace(/commit [0-9a-f]{7}/, "commit")}: ${reason}`,
		);

	beforeEach(async () => {
		root = await mkdtemp(join(tmpdir(), "pentimento-git-"));
		git("init", "-q", "-b", "main");
		git("config", "user.name", "Hrabatko");
		git("config", "user.email", "a@example.com");
		git("config", "commit.gpgsign", "false");
		await writeFile(join(root, "README.md"), "Projekt");
		commit("Začátek");
	});

	afterEach(async () => {
		await rm(root, { recursive: true, force: true });
	});

	it("čisté commity projdou, s předchozím nahráním i bez něj", async () => {
		assert.deepEqual(found(), []);
		published();
		assert.deepEqual(found(), []);
		await writeFile(join(root, "žluťoučký kůň.md"), "Nový text");
		commit("Přidaný soubor");
		assert.deepEqual(found(), []);
	});

	it("najde soukromý výraz a dokument, které další commit zase odstranil", async () => {
		published();
		await writeFile(join(root, "README.md"), "Autor: Jan Novák");
		await mkdir(join(root, "tests", "data"), { recursive: true });
		await writeFile(join(root, "tests", "data", "Faktura č. 1.pdf"), "%PDF");
		commit("Rozpracováno");
		await writeFile(join(root, "README.md"), "Projekt");
		await rm(join(root, "tests"), { recursive: true });
		commit("Uklizeno");
		assert.deepEqual(found(), [
			"commit: README.md: soukromý výraz na řádku 1",
			"commit: tests/data/Faktura č. 1.pdf: soubor v tests/data/ (smí tam být jen test-data.ts)",
		]);
	});

	it("najde ho i ve zprávě, v autorovi a ve značce verze", () => {
		published();
		commit("Oprava podle JNO");
		commit("Oprava", "Jan Novák <b@example.com>");
		git("tag", "-a", "v1.0.0", "-m", "Verze pro Jan Novák");
		assert.deepEqual(found(), [
			"commit: zpráva nebo autor: soukromý výraz",
			"commit: zpráva nebo autor: soukromý výraz",
			"značka v1.0.0: název, zpráva nebo autor: soukromý výraz",
		]);
	});

	it("co už je na GitHubu, se znovu nekontroluje", () => {
		commit("Oprava podle JNO");
		published();
		assert.deepEqual(found(), []);
	});
});
