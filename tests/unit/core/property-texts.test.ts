// How the document's properties and hidden data are told to the user (021).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HiddenData } from "../../../src/core/hidden-data.ts";
import { type Language, translate } from "../../../src/core/i18n/index.ts";
import {
	describeHiddenData,
	formatDate,
	formatFileSize,
	removedMessage,
} from "../../../src/core/property-texts.ts";

const NOTHING: HiddenData = { properties: [], attachments: [], scripts: false };

/** Intl writes spaces that don't break; here they only make reading hard. */
const plain = (text: string): string => text.replace(/\s/g, " ");

describe("texty vlastností dokumentu (021)", () => {
	it("velikost souboru podle jazyka", () => {
		for (const [bytes, cs, en] of [
			[0, "0 B", "0 B"],
			[1023, "1 023 B", "1,023 B"],
			[1536, "1,5 kB (1 536 B)", "1.5 kB (1,536 B)"],
			[1_310_720, "1,25 MB (1 310 720 B)", "1.25 MB (1,310,720 B)"],
			[3 * 1024 ** 3, "3 GB (3 221 225 472 B)", "3 GB (3,221,225,472 B)"],
		] as const) {
			assert.equal(plain(formatFileSize(bytes, "cs")), cs);
			assert.equal(plain(formatFileSize(bytes, "en")), en);
		}
	});

	it("datum v místním formátu; co není datum, se ukáže, jak je zapsané", () => {
		const written = { date: new Date(2024, 2, 5, 9, 30, 0), text: "" };
		assert.equal(plain(formatDate(written, "cs")), "5. 3. 2024 9:30:00");
		assert.equal(plain(formatDate(written, "en")), "5 Mar 2024, 09:30:00");
		assert.equal(formatDate({ date: null, text: "vcera" }, "cs"), "vcera");
	});

	it("co se odstranilo, se správnými tvary", () => {
		const said = (found: Partial<HiddenData>, language: Language): string =>
			translate(language, removedMessage({ ...NOTHING, ...found }));
		assert.equal(
			said(
				{ properties: ["author"], attachments: ["a", "b"], scripts: true },
				"cs",
			),
			"Odstraněno: popisné údaje, 2 přílohy, skripty.",
		);
		assert.equal(said({ attachments: ["a"] }, "cs"), "Odstraněno: 1 příloha.");
		assert.equal(
			said({ attachments: ["a", "b", "c", "d", "e"] }, "cs"),
			"Odstraněno: 5 příloh.",
		);
		assert.equal(said({ scripts: true }, "en"), "Removed: scripts.");
	});

	it("seznam toho, co v dokumentu je", () => {
		const listed = (found: Partial<HiddenData>): string[] =>
			describeHiddenData({ ...NOTHING, ...found }).map((text) =>
				translate("cs", text),
			);
		assert.deepEqual(listed({}), []);
		assert.deepEqual(
			listed({
				properties: ["author", "other"],
				attachments: ["{items}.xml", ""],
			}),
			[
				"Popisné údaje: autor, další údaje",
				"2 přílohy: „{items}.xml“, soubor bez názvu",
			],
		);
	});
});
