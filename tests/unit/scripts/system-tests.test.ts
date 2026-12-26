import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import config from "../../../playwright.config.ts";

const TESTS = join(import.meta.dirname, "..", "..");

// msi.spec.ts and store.spec.ts only read built files, they run no app.
const WITHOUT_APP = ["msi.spec.ts", "store.spec.ts"];

describe("systémové testy", () => {
	it("každý test hlídá nečekané chyby aplikace (nebere test přímo z Playwrightu)", () => {
		const wrong = ["e2e", "program", "package"]
			.flatMap((folder) =>
				readdirSync(join(TESTS, folder)).map((name) => ({ folder, name })),
			)
			.filter(
				({ name }) => name.endsWith(".spec.ts") && !WITHOUT_APP.includes(name),
			)
			.filter(({ folder, name }) =>
				/import\s*\{[^}]*\btest\b[^}]*\}\s*from "@playwright\/test"/.test(
					readFileSync(join(TESTS, folder, name), "utf8"),
				),
			);
		assert.deepEqual(wrong, []);
	});

	it("test, který projde až napodruhé, celé ověření zastaví", () => {
		assert.equal(config.failOnFlakyTests, true);
	});
});
