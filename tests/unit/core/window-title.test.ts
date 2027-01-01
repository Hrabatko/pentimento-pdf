import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { windowTitle } from "../../../src/core/window-title.ts";

describe("titulek okna", () => {
	it("bez dokumentu je jen název aplikace", () => {
		assert.equal(windowTitle(null), "Pentimento PDF");
	});

	it("s dokumentem je název souboru a aplikace", () => {
		assert.equal(windowTitle("smlouva.pdf"), "smlouva.pdf – Pentimento PDF");
	});
});
