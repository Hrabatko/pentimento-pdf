// Uzamčená kopie formuláře (026): údaje jsou text stránky, formulář ani skripty
// v ní nejsou.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	PDFArray,
	PDFBool,
	type PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFString,
} from "@cantoo/pdf-lib";
import {
	annotationsOf,
	fieldName,
	isWidget,
} from "../../../src/core/forms/field-dicts.ts";
import type { FieldValue } from "../../../src/core/forms/field-values.ts";
import {
	lockedCopy,
	lockedFileName,
} from "../../../src/core/forms/locked-copy.ts";
import { writeFields } from "../../../src/core/forms/write-fields.ts";
import { dictIn } from "../../../src/core/text/fonts.ts";
import { DATA_FILES, FORM } from "../../data/test-data.ts";
import {
	fillableForm,
	RAN,
	READ_ONLY_VALUE,
} from "../../support/fillable-form.ts";
import { found, item } from "../../support/hiding.ts";
import { foundIn } from "../../support/whole-file.ts";
import {
	dataFile,
	loadFallback,
	pdfJsText,
	replace,
	value,
} from "../text/helpers.ts";

const name = (text: string): PDFName => PDFName.of(text);
const text = (written: string): FieldValue => ({ kind: "text", text: written });
const AS_IS = { updateFieldAppearances: false };

const locked = async (doc: PDFDocument): Promise<Uint8Array> =>
	value(await lockedCopy(await doc.save(AS_IS), loadFallback));

function widget(doc: PDFDocument, title: string): PDFDict {
	const field = doc
		.getPages()
		.flatMap(annotationsOf)
		.find((dict) => isWidget(dict) && fieldName(dict) === title);
	assert.ok(field, title);
	return field;
}

/** Nothing of a form and no script is left. */
async function assertNoForm(bytes: Uint8Array): Promise<PDFDocument> {
	const doc = await PDFDocument.load(bytes, { updateMetadata: false });
	assert.equal(doc.getPages().flatMap(annotationsOf).some(isWidget), false);
	for (const key of ["AcroForm", "Perms", "NeedsRendering"]) {
		assert.equal(doc.catalog.has(name(key)), false, key);
	}
	assert.deepEqual(
		await foundIn(bytes, ["/Widget", "/AcroForm", "/JavaScript", "/JS", RAN]),
		[],
	);
	return doc;
}

describe("uzamčená kopie (026)", () => {
	test("vyplněné hodnoty jsou text stránky, formulář a skripty zmizí", async () => {
		const form = await fillableForm({ scripts: true, xfa: true });
		const filled = value(
			await writeFields(
				await form.save(AS_IS),
				new Map([
					["jmeno", text("Žluťoučký kůň")],
					["poznamka", text("První řádek\nDruhý řádek")],
					["mesto", { kind: "choice", values: ["Ostrava"] }],
					["dny", { kind: "choice", values: ["ut", "ct"] }],
					["cena", text("1234.5")],
					["klient", text("Klient A")],
				]),
				loadFallback,
			),
		);
		const copy = value(await lockedCopy(filled, loadFallback));
		await assertNoForm(copy);
		const [first, second] = [
			await pdfJsText(copy, 1),
			await pdfJsText(copy, 2),
		];
		for (const expected of [
			"Žluťoučký kůň",
			"První řádek",
			"Druhý řádek",
			"Ostrava",
			"Úterý",
			"1.234,50 Kč",
			"Klient A",
			READ_ONLY_VALUE,
			"Odeslat",
		]) {
			assert.ok(first.includes(expected), `${expected} v: ${first}`);
		}
		assert.ok(second.includes("Klient A"), second);
	});

	test("hodnota v kopii jde přepsat i skrýt jako každý jiný text", async () => {
		const doc = await fillableForm();
		widget(doc, "jmeno").set(name("V"), PDFHexString.fromText("Jan Novak"));
		const copy = await locked(doc);
		const rewritten = await replace(copy, 0, "Jan Novak", "Eva Novak");
		const shown = await pdfJsText(rewritten.bytes, 1);
		assert.ok(shown.includes("Eva Novak"), shown);
		assert.deepEqual(await found(copy, item("person", "Jan Novak")), [
			"Jan Novak",
		]);
	});

	test("název kopie", () => {
		assert.equal(
			lockedFileName("Žádost.PDF", "uzamčeno"),
			"Žádost – uzamčeno.pdf",
		);
	});

	test("hodnota bez obrázku se nakreslí, i když si formulář o obrázky jen říká", async () => {
		const doc = await fillableForm({ filled: true });
		const { context } = doc;
		const field = widget(doc, "jmeno");
		field.set(name("V"), PDFHexString.fromText("Nová hodnota"));
		const old = context.register(
			context.flateStream("", {
				Type: "XObject",
				Subtype: "Form",
				BBox: [0, 0, 200, 22],
			}),
		);
		field.set(name("AP"), context.obj({ N: old }));
		dictIn(doc.catalog, "AcroForm")?.set(name("NeedAppearances"), PDFBool.True);
		const copy = await locked(doc);
		await assertNoForm(copy);
		const first = await pdfJsText(copy, 1);
		assert.ok(first.includes("Klient A"), first);
		assert.ok(first.includes("Nová hodnota"), first);
	});

	test("heslo ani skryté pole se do kopie nedostanou", async () => {
		const doc = await fillableForm();
		widget(doc, "heslo").set(name("V"), PDFString.of("tajne heslo"));
		const hidden = widget(doc, "jmeno");
		hidden.set(name("V"), PDFString.of("skryta hodnota"));
		hidden.set(name("F"), doc.context.obj(2));
		// A field no page lists; the reading order of the document leads to it.
		const lost = doc.context.register(
			doc.context.obj({
				FT: "Tx",
				Subtype: "Widget",
				T: PDFString.of("ztracene"),
				V: PDFString.of("ztracena hodnota"),
			}),
		);
		doc.catalog.set(
			name("StructTreeRoot"),
			doc.context.obj({
				Type: "StructTreeRoot",
				K: [{ Type: "OBJR", Obj: lost }],
			}),
		);
		const copy = await locked(doc);
		await assertNoForm(copy);
		assert.deepEqual(
			await foundIn(copy, ["tajne", "skryta hodnota", "ztracena"]),
			[],
		);
	});

	test("vnořená pole zmizí celá", async () => {
		const doc = await fillableForm();
		const { context } = doc;
		const part = (title: string, kids: readonly unknown[], note: string) =>
			context.register(
				context.obj({
					T: PDFString.of(title),
					TU: PDFString.of(note),
					...(kids.length > 0 ? { Kids: [...kids] } : {}),
				} as Parameters<typeof context.obj>[0] & object),
			);
		const deep = part("c", [], "poznamka c");
		const other = part("d", [], "poznamka d");
		const top = part("a", [part("b", [deep, other], "poznamka b")], "x");
		dictIn(doc.catalog, "AcroForm")
			?.lookup(name("Fields"), PDFArray)
			.insert(0, top);
		// Something else than the form refers to them.
		doc.catalog.set(name("Extra"), context.obj([top, deep, other]));
		const copy = await locked(doc);
		assert.deepEqual(await foundIn(copy, ["poznamka"]), []);
	});

	test("komentáře, odkazy a vlastnosti zůstanou, hodnoty jsou text", async () => {
		const original = await dataFile(DATA_FILES.formAndComments);
		const before = await PDFDocument.load(original, { updateMetadata: false });
		const copy = value(await lockedCopy(original, loadFallback));
		const doc = await assertNoForm(copy);
		const others = (each: PDFDocument): number =>
			each
				.getPages()
				.flatMap(annotationsOf)
				.filter((dict) => !isWidget(dict)).length;
		assert.ok(others(before) > 0);
		assert.equal(others(doc), others(before));
		assert.equal(doc.getTitle(), before.getTitle());
		assert.equal(doc.getPageCount(), before.getPageCount());
		const shown = (
			await Promise.all(doc.getPages().map((_, i) => pdfJsText(copy, i + 1)))
		).join("\n");
		for (const { value: expected } of [
			FORM.name,
			FORM.readOnly,
			FORM.noLook,
			FORM.choiceNoLook,
			FORM.choice,
			FORM.turned,
		]) {
			assert.ok(shown.includes(expected), `${expected} v: ${shown}`);
		}
		assert.ok(!shown.includes(FORM.hidden.value));
	});

	test("z elektronického podpisu zůstane jen obrázek", async () => {
		const doc = await fillableForm();
		const { context } = doc;
		const picture = context.register(
			context.flateStream("1 0 0 rg 0 0 200 36 re f", {
				Type: "XObject",
				Subtype: "Form",
				BBox: [0, 0, 200, 36],
			}),
		);
		const field = widget(doc, "podpis");
		const signature = context.register(
			context.obj({ Type: "Sig", Name: PDFString.of("Jan Novak") }),
		);
		field.set(name("V"), signature);
		field.set(name("AP"), context.obj({ N: picture }));
		doc.catalog.set(name("Perms"), context.obj({ DocMDP: signature }));
		const copy = await locked(doc);
		await assertNoForm(copy);
		assert.deepEqual(await foundIn(copy, ["Jan Novak"]), []);
		assert.deepEqual(await foundIn(copy, ["1 0 0 rg 0 0 200 36 re f"]), [
			"1 0 0 rg 0 0 200 36 re f",
		]);
	});

	test("poškozený soubor skončí chybou", async () => {
		assert.deepEqual(await lockedCopy(new Uint8Array([1, 2]), loadFallback), {
			ok: false,
			error: "load-failed",
		});
	});
});
