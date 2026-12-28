// Values filled into a form as steps of Undo and unsaved changes (spec 026).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { textChange } from "../../../src/core/change-place.ts";
import { DocumentSession } from "../../../src/core/document-session.ts";
import type {
	FieldValue,
	FieldValues,
} from "../../../src/core/forms/field-values.ts";
import { type FormFacts, NO_FORM } from "../../../src/core/forms/form-facts.ts";
import { fail, ok } from "../../../src/core/result.ts";

const CHANGE = textChange(0, [0, 0, 100, 20], [0, 0, 100, 20]);
const text = (value: string): FieldValue => ({ kind: "text", text: value });

function session(form: FormFacts = NO_FORM): DocumentSession {
	return new DocumentSession(
		"formular.pdf",
		{
			bytes: new Uint8Array([1]),
			pageCount: 1,
			wasEncrypted: false,
			signed: false,
			form,
		},
		null,
	);
}

/** Adds the count of the values to the bytes. */
const write = (bytes: Uint8Array, values: FieldValues) =>
	Promise.resolve(ok(new Uint8Array([...bytes, values.size])));

describe("vyplněné hodnoty v dokumentu (026)", () => {
	it("každé pole je jeden krok Zpět a neuložená změna", () => {
		const document = session();
		document.fillField("jmeno", text("Jan"), CHANGE, false);
		document.fillField("mesto", text("Brno"), CHANGE, false);
		assert.ok(document.isDirty);
		assert.deepEqual(
			[...document.current.values],
			[
				["jmeno", text("Jan")],
				["mesto", text("Brno")],
			],
		);
		assert.deepEqual(
			[...(document.undo()?.values ?? [])],
			[["jmeno", text("Jan")]],
		);
		assert.equal(document.undo()?.values.size, 0);
		assert.ok(!document.isDirty);
		assert.equal(document.redo()?.values.size, 1);
	});

	it("dokud je uživatel v jednom poli, je to jeden krok", () => {
		const document = session();
		document.fillField("dny", text("po"), CHANGE, false);
		document.fillField("dny", text("po, ut"), CHANGE, true);
		assert.deepEqual(document.current.values.get("dny"), text("po, ut"));
		assert.equal(document.undo()?.values.size, 0);
		assert.ok(!document.canUndo);
	});

	it("přepočítaný součet patří do stejného kroku a Zpět ho vrátí", async () => {
		const document = session({
			...NO_FORM,
			calculations: [{ name: "celkem", operation: "SUM", sources: ["a", "b"] }],
			values: new Map([["b", "1"]]),
		});
		assert.deepEqual(
			[...document.fillField("a", text("2"), CHANGE, false)],
			[["celkem", text("3")]],
		);
		document.fillField("a", text("5"), CHANGE, true);
		assert.deepEqual(document.current.values.get("celkem"), text("6"));
		// The values are in the file now, the sum goes on from them.
		await document.writeValues(write);
		document.fillField("b", text("10"), CHANGE, false);
		assert.deepEqual(document.current.values.get("celkem"), text("15"));
		assert.equal(document.undo()?.values.size, 0);
		assert.equal(document.current.form.values.get("celkem"), "6");
		document.undo();
		assert.ok(!document.isDirty);
	});

	it("změna uloženého stavu je vždy nový krok", async () => {
		const document = session();
		document.fillField("dny", text("po"), CHANGE, false);
		document.markSaved();
		document.fillField("dny", text("ut"), CHANGE, true);
		assert.ok(document.isDirty);
		document.undo();
		assert.ok(!document.isDirty);
	});

	it("zápis hodnot do souboru není úprava: Zpět, Znovu i uložení zůstanou", async () => {
		const document = session();
		document.fillField("jmeno", text("Jan"), CHANGE, false);
		document.markSaved();
		document.fillField("mesto", text("Brno"), CHANGE, false);
		document.undo();
		assert.deepEqual(await document.writeValues(write), ok(undefined));
		assert.deepEqual([...document.current.bytes], [1, 1]);
		assert.equal(document.current.values.size, 0);
		assert.ok(!document.isDirty, "uložený stav zůstal uložený");
		assert.ok(document.canRedo, "Znovu zůstalo");
		const redone = document.redo();
		assert.equal(redone?.values.size, 2, "další krok má dál své hodnoty");
		assert.deepEqual([...(redone?.bytes ?? [])], [1]);
	});

	it("bez vyplněných hodnot se nic nezapisuje", async () => {
		const document = session();
		const never = () => Promise.reject(new Error("Nemá se zapisovat."));
		assert.deepEqual(await document.writeValues(never), ok(undefined));
	});

	it("když zápis selže, hodnoty zůstanou", async () => {
		const document = session();
		document.fillField("jmeno", text("Jan"), CHANGE, false);
		const result = await document.writeValues(() =>
			Promise.resolve(fail("save-failed" as const)),
		);
		assert.deepEqual(result, fail("save-failed"));
		assert.equal(document.current.values.size, 1);
	});
});
