// Vyplněná pole formuláře v kopii bez údajů (027): hodnota je obyčejný text,
// najde se a skryje stejně jako text stránky.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	PDFBool,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFString,
} from "@cantoo/pdf-lib";
import {
	annotationsOf,
	isWidget,
} from "../../../src/core/forms/field-dicts.ts";
import { DATA_FILES, FORM } from "../../data/test-data.ts";
import { fillableForm } from "../../support/fillable-form.ts";
import {
	copyOf,
	found,
	item,
	placesIn,
	readByPdfJs,
	searched,
} from "../../support/hiding.ts";
import { foundIn } from "../../support/whole-file.ts";
import { dataFile, pageWith, value } from "../text/helpers.ts";

const form = () => dataFile(DATA_FILES.formAndComments);

describe("pole a komentáře v kopii (027)", () => {
	test("hodnoty polí se najdou i bez hotového vzhledu, skrytá pole ne", async () => {
		const texts = await found(
			await form(),
			item("company", FORM.name.value),
			item("other", FORM.noLook.value),
			item("other", FORM.choice.value),
			item("other", FORM.choiceNoLook.value),
			item("other", FORM.readOnly.value),
			item("other", FORM.turned.value),
			item("other", FORM.hidden.value),
		);
		assert.deepEqual(texts.toSorted(), [
			"Brno",
			"Klient A",
			"Klient C",
			"Praha",
			"Smlouva 2026-001",
			"Žluťoučký kůň",
		]);
	});

	test("hodnota se najde, i když si formulář o její obrázek jen říká (026)", async () => {
		const doc = await fillableForm();
		const { context } = doc;
		const [field] = annotationsOf(doc.getPage(0));
		const form = doc.catalog.lookup(PDFName.of("AcroForm"), PDFDict);
		field?.set(PDFName.of("V"), PDFHexString.fromText("Klient A"));
		// The picture is there, but nobody shows it: the form says it isn't valid.
		const old = context.flateStream("", {
			Type: "XObject",
			Subtype: "Form",
			BBox: [0, 0, 200, 22],
		});
		field?.set(PDFName.of("AP"), context.obj({ N: context.register(old) }));
		form.set(PDFName.of("NeedAppearances"), PDFBool.True);
		const bytes = await doc.save({ updateFieldAppearances: false });
		assert.deepEqual(await found(bytes, item("company", "Klient A")), [
			"Klient A",
		]);
	});

	test("kopie nemá pole ani komentáře a hodnoty mají štítky", async () => {
		const bytes = await form();
		const before = await searched(bytes);
		// The comments with an author or a text, not the links and the fields.
		assert.equal(before.comments, 9);
		const copy = value(
			await copyOf(bytes, [
				item("company", FORM.name.value, "[FIRMA 1]"),
				item("other", FORM.noLook.value, "[ÚDAJ 1]"),
				item("company", FORM.turned.value, "[FIRMA 2]"),
			]),
		);
		assert.deepEqual(
			await foundIn(copy.bytes, [
				FORM.name.value,
				FORM.noLook.value,
				FORM.turned.value,
				FORM.hidden.value,
				FORM.note.author,
				"doplnit datum",
				FORM.comments.stamp.value,
				"javascript",
			]),
			[],
		);
		const doc = await PDFDocument.load(copy.bytes);
		assert.equal(doc.getPages().flatMap(annotationsOf).some(isWidget), false);
		assert.equal(doc.catalog.has(PDFName.of("AcroForm")), false);
		const pages = (await readByPdfJs(copy.bytes)).map((page) => page.join(""));
		assert.match(pages[0] ?? "", /\[FIRMA 1\]/);
		assert.match(pages[0] ?? "", /\[ÚDAJ 1\]/);
		assert.match(pages[0] ?? "", new RegExp(FORM.readOnly.value));
		assert.match(copy.texts[0] ?? "", /Jméno:\t\[FIRMA 1\]/);
		assert.match(copy.texts[0] ?? "", /Město:\tPraha/);
	});

	test("heslo se do kopie nedostane, podpis se spočítá", async () => {
		const doc = await PDFDocument.load(await pageWith());
		const { context } = doc;
		const page = doc.getPage(0);
		const field = (entries: Record<string, unknown>) =>
			context.register(
				context.obj({
					Type: "Annot",
					Subtype: "Widget",
					Rect: [50, 50, 200, 70],
					F: 4,
					...entries,
				} as Parameters<typeof context.obj>[0] & object),
			);
		const fields = [
			field({
				FT: "Tx",
				T: PDFString.of("heslo"),
				Ff: 1 << 13,
				V: PDFString.of("tajne heslo"),
			}),
			field({
				FT: "Sig",
				T: PDFString.of("podpis"),
				V: { Type: "Sig", Name: PDFString.of("Jan Novak") },
			}),
		];
		page.node.set(PDFName.of("Annots"), context.obj(fields));
		doc.catalog.set(PDFName.of("AcroForm"), context.obj({ Fields: fields }));
		const bytes = await doc.save();
		assert.equal((await searched(bytes)).signatures, 1);
		const copy = value(await copyOf(bytes, [item("person", "Jan Novak")]));
		assert.deepEqual(copy.texts, [""]);
		assert.deepEqual(await foundIn(copy.bytes, ["Novak", "tajne"]), []);
	});

	test("místo v poli leží uvnitř pole", async () => {
		const [first] = await placesIn(
			await form(),
			item("company", FORM.name.value),
		);
		const { flow } = (await searched(await form())).pages[0] ?? {};
		const at = first?.[0]?.ranges[0]?.from ?? -1;
		assert.ok(flow != null && at >= 0);
		const [x, y] = [flow.boxes[4 * at] ?? 0, flow.boxes[4 * at + 1] ?? 0];
		const [x0, y0, x1, y1] = FORM.name.box;
		assert.ok(x >= x0 && x <= x1 && y >= y0 - 2 && y <= y1, `${x} ${y}`);
	});
});
