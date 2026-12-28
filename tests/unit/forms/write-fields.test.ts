// Zápis vyplněných hodnot do souboru (026): co uloží program, přečte pdf.js.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	PDFRawStream,
	PDFString,
} from "@cantoo/pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
	annotationsOf,
	appearanceOf,
	fieldName,
	isWidget,
} from "../../../src/core/forms/field-dicts.ts";
import { lookOf } from "../../../src/core/forms/field-look.ts";
import type { FieldLook } from "../../../src/core/forms/field-picture.ts";
import type { FieldValue } from "../../../src/core/forms/field-values.ts";
import {
	contentWith,
	type ShownField,
	shownField,
} from "../../../src/core/forms/shown-field.ts";
import { writeFields } from "../../../src/core/forms/write-fields.ts";
import { dictIn } from "../../../src/core/text/fonts.ts";
import { fillableForm, READ_ONLY_VALUE } from "../../support/fillable-form.ts";
import { loadFallback, value } from "../text/helpers.ts";

const text = (written: string): FieldValue => ({ kind: "text", text: written });
const choice = (...values: string[]): FieldValue => ({
	kind: "choice",
	values,
});

function box(field: ShownField | undefined) {
	assert.ok(field?.kind === "check" || field?.kind === "radio");
	return { id: field.id, state: field.state };
}

async function shown(bytes: Uint8Array): Promise<ShownField[]> {
	const task = getDocument({ data: bytes.slice(), verbosity: 0 });
	try {
		const pdf = await task.promise;
		const fields: ShownField[] = [];
		for (let number = 1; number <= pdf.numPages; number++) {
			const page = await pdf.getPage(number);
			const annotations: unknown[] = await page.getAnnotations();
			fields.push(
				...annotations.map(shownField).filter((field) => field !== null),
			);
		}
		return fields;
	} finally {
		await task.destroy();
	}
}

function named(fields: readonly ShownField[], name: string): ShownField {
	const field = fields.find((each) => each.name === name);
	assert.ok(field, `pole ${name}`);
	return field;
}

async function filled(
	values: Record<string, FieldValue>,
	change: (doc: PDFDocument) => void = () => undefined,
): Promise<{ bytes: Uint8Array; doc: PDFDocument; fields: ShownField[] }> {
	const doc = await fillableForm();
	change(doc);
	const bytes = value(
		await writeFields(
			await doc.save(),
			new Map(Object.entries(values)),
			loadFallback,
		),
	);
	return {
		bytes,
		doc: await PDFDocument.load(bytes, { updateMetadata: false }),
		fields: await shown(bytes),
	};
}

function widgets(doc: PDFDocument, name: string): PDFDict[] {
	return doc
		.getPages()
		.flatMap(annotationsOf)
		.filter((dict) => isWidget(dict) && fieldName(dict) === name);
}

/** Texts in the pictures of the fields on the first page, as pdf.js reads them. */
async function drawnTexts(bytes: Uint8Array): Promise<string[]> {
	const doc = await PDFDocument.load(bytes);
	// The pictures become pages of their own, whose text can be read.
	const texts: string[] = [];
	for (const name of ["cena", "celkem"]) {
		const [widget] = widgets(doc, name);
		const ref = widget === undefined ? null : appearanceOf(widget);
		assert.ok(ref);
		const alone = doc.addPage([200, 50]);
		alone.node.set(
			PDFName.of("Resources"),
			doc.context.obj({ XObject: { P: ref } }),
		);
		alone.node.set(
			PDFName.of("Contents"),
			doc.context.register(doc.context.stream("/P Do")),
		);
	}
	const task = getDocument({ data: await doc.save(), verbosity: 0 });
	try {
		const pdf = await task.promise;
		for (const number of [pdf.numPages - 1, pdf.numPages]) {
			const content = await (await pdf.getPage(number)).getTextContent();
			texts.push(
				content.items.map((item) => ("str" in item ? item.str : "")).join(""),
			);
		}
		return texts;
	} finally {
		await task.destroy();
	}
}

/** The picture of the value: what the reader draws. */
function picture(doc: PDFDocument, widget: PDFDict): string {
	const ref = appearanceOf(widget);
	const stream = ref === null ? undefined : doc.context.lookup(ref);
	assert.ok(stream instanceof PDFRawStream, "obrázek hodnoty");
	return new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode());
}

const values = (field: ShownField): readonly string[] =>
	field.kind === "choice" ? field.values : [];

const rounded = (look: FieldLook): unknown =>
	JSON.parse(
		JSON.stringify(look, (_, each) =>
			typeof each === "number" ? Math.round(each * 100) / 100 : each,
		),
	);

describe("zápis hodnot polí (026)", () => {
	test("vzhled pole čte program stejně ze souboru jako z obrazovky", async () => {
		const doc = await fillableForm();
		const fields = await shown(await doc.save());
		const form = dictIn(doc.catalog, "AcroForm");
		const byName = new Map(fields.map((field) => [field.id, field]));
		let compared = 0;
		for (const page of doc.getPages()) {
			for (const dict of annotationsOf(page)) {
				const ref = doc.context.getObjectRef(dict);
				const field = byName.get(`${ref?.objectNumber}R`);
				if (field !== undefined) {
					const look = lookOf(dict, form);
					assert.ok(look);
					assert.deepEqual(rounded(field.look), rounded(look), field.name);
					compared++;
				}
			}
		}
		// All but the button and the place to sign.
		assert.equal(compared, 20);
	});

	test("číslo s předepsaným tvarem: v souboru čisté, na obrázku s měnou", async () => {
		const { bytes, fields, doc } = await filled({
			cena: text("1234.5"),
			celkem: text("-3703.5"),
		});
		const price = named(fields, "cena");
		assert.ok(price.kind === "text");
		assert.equal(price.text, "1234.5");
		assert.deepEqual(contentWith(price, text(price.text)), {
			kind: "text",
			text: "1.234,50 Kč",
		});
		const [widget] = widgets(doc, "cena");
		assert.ok(widget);
		// Nothing of the form is lost, so Adobe Reader goes on with it.
		assert.ok(widget.has(PDFName.of("AA")));
		assert.deepEqual(await drawnTexts(bytes), ["1.234,50 Kč", "-3.703,50 Kč"]);
	});

	test("textová pole, víceřádkové pole a políčka po znaku", async () => {
		const { fields, doc } = await filled({
			jmeno: text("Žluťoučký kůň"),
			poznamka: text("První řádek\nDruhý řádek"),
			rodneCislo: text("8551010006"),
			nadpis: text("Přihláška"),
		});
		const read = (name: string) => {
			const field = named(fields, name);
			return field.kind === "text" ? field.text : null;
		};
		assert.equal(read("jmeno"), "Žluťoučký kůň");
		assert.equal(read("poznamka"), "První řádek\nDruhý řádek");
		assert.equal(read("rodneCislo"), "8551010006");
		assert.equal(read("nadpis"), "Přihláška");
		// Untouched fields stay as they were.
		assert.equal(read("castka"), "");
		assert.equal(read("smlouva"), READ_ONLY_VALUE);
		for (const name of ["jmeno", "poznamka", "rodneCislo", "nadpis"]) {
			const [widget] = widgets(doc, name);
			assert.ok(widget && appearanceOf(widget) !== null, name);
		}
		assert.equal(appearanceOf(widgets(doc, "castka")[0] as PDFDict), null);
		// The form's own font stays: Reader uses it when the value is changed.
		const da = widgets(doc, "jmeno")[0]?.lookup(PDFName.of("DA"));
		assert.equal(
			da instanceof PDFString ? da.asString() : null,
			"/Helv 12 Tf 0 g",
		);
	});

	test("seznamy: položka, vlastní hodnota a víc položek", async () => {
		const { fields, doc } = await filled({
			mesto: choice("Brno"),
			barva: choice("zelená"),
			dny: choice("ut", "ct"),
		});
		assert.deepEqual(values(named(fields, "mesto")), ["Brno"]);
		assert.deepEqual(values(named(fields, "barva")), ["zelená"]);
		assert.deepEqual(values(named(fields, "dny")), ["ut", "ct"]);
		const indices = widgets(doc, "dny")[0]?.lookup(PDFName.of("I"));
		assert.ok(indices instanceof PDFArray);
		assert.deepEqual(
			indices.asArray().map((item) => (item as PDFNumber).asNumber()),
			[1, 3],
		);
	});

	test("smazaná hodnota zmizí i s obrázkem", async () => {
		const once = await filled({
			jmeno: text("Klient A"),
			mesto: choice("Brno"),
		});
		const bytes = value(
			await writeFields(
				once.bytes,
				new Map([
					["jmeno", text("")],
					["mesto", choice()],
				]),
				loadFallback,
			),
		);
		const fields = await shown(bytes);
		const name = named(fields, "jmeno");
		assert.equal(name.kind === "text" && name.text, "");
		assert.deepEqual(values(named(fields, "mesto")), []);
		const doc = await PDFDocument.load(bytes);
		const [before] = widgets(once.doc, "jmeno");
		const [after] = widgets(doc, "jmeno");
		assert.ok(before && after);
		assert.ok(picture(once.doc, before).includes("Tj"));
		assert.ok(!picture(doc, after).includes("Tj"));
	});

	test("zaškrtávací políčko, i když soubor nemá obrázek zaškrtnutí", async () => {
		const start = await shown(await (await fillableForm()).save());
		const { fields, doc } = await filled({
			souhlas: { kind: "button", chosen: box(named(start, "souhlas")) },
			novinky: { kind: "button", chosen: box(named(start, "novinky")) },
		});
		for (const name of ["souhlas", "novinky"]) {
			const field = named(fields, name);
			assert.ok(field.kind === "check" && field.isOn, name);
			assert.ok(appearanceOf(widgets(doc, name)[0] as PDFDict), name);
		}
		// The form's own mark stays.
		assert.equal(
			widgets(doc, "souhlas")[0]?.lookup(PDFName.of("AS")),
			PDFName.of("Ano"),
		);
	});

	test("z přepínačů je vybraný jen jeden a jde ho změnit", async () => {
		const start = await shown(await (await fillableForm()).save());
		const buttons = start.filter(({ name }) => name === "doprava");
		assert.equal(buttons.length, 2);
		const chosen = async (bytes: Uint8Array) =>
			(await shown(bytes))
				.filter(({ name }) => name === "doprava")
				.map((field) => field.kind === "radio" && field.isOn);
		const first = await filled({
			doprava: { kind: "button", chosen: box(buttons[0]) },
		});
		assert.deepEqual(await chosen(first.bytes), [true, false]);
		const second = value(
			await writeFields(
				first.bytes,
				new Map([["doprava", { kind: "button", chosen: box(buttons[1]) }]]),
				loadFallback,
			),
		);
		assert.deepEqual(await chosen(second), [false, true]);
	});

	test("přepínač bez vlastního obrázku je kolečko, políčko čtverec", async () => {
		const doc = await fillableForm();
		for (const name of ["doprava", "souhlas"]) {
			for (const widget of widgets(doc, name)) {
				widget.delete(PDFName.of("AP"));
			}
		}
		const start = await doc.save();
		const fields = await shown(start);
		const on = (name: string): FieldValue => ({
			kind: "button",
			chosen: box(fields.find((field) => field.name === name)),
		});
		const written = await PDFDocument.load(
			value(
				await writeFields(
					start,
					new Map([
						["doprava", on("doprava")],
						["souhlas", on("souhlas")],
					]),
					loadFallback,
				),
			),
		);
		/** How far from the middle (8, 8) the picture reaches. */
		const reach = (name: string): number => {
			const widget = widgets(written, name).find(
				(each) => each.lookup(PDFName.of("AS")) !== PDFName.of("Off"),
			);
			assert.ok(widget, name);
			const points = picture(written, widget).matchAll(
				/(-?[\d.]+) (-?[\d.]+) [ml]\b/g,
			);
			return Math.max(
				...[...points].map(([, x, y]) =>
					Math.hypot(Number(x) - 8, Number(y) - 8),
				),
			);
		};
		assert.ok(Math.abs(reach("doprava") - 7.5) < 0.1);
		assert.ok(reach("souhlas") > 10);
	});

	test("přepínače bez obrázku: po novém otevření jde vybrat druhý, první zhasne", async () => {
		const doc = await fillableForm();
		for (const widget of widgets(doc, "doprava")) {
			widget.delete(PDFName.of("AP"));
		}
		let bytes: Uint8Array = await doc.save();
		for (const chosen of [0, 1, 0]) {
			const buttons = (await shown(bytes)).filter(
				({ name }) => name === "doprava",
			);
			bytes = value(
				await writeFields(
					bytes,
					new Map([
						["doprava", { kind: "button", chosen: box(buttons[chosen]) }],
					]),
					loadFallback,
				),
			);
			assert.deepEqual(
				(await shown(bytes))
					.filter(({ name }) => name === "doprava")
					.map((field) => field.kind === "radio" && field.isOn),
				[chosen === 0, chosen === 1],
			);
		}
	});

	test("pole jednoho jména na dvou stránkách, i otočené", async () => {
		const { fields, doc } = await filled({ klient: text("Klient Ž") });
		const same = fields.filter(({ name }) => name === "klient");
		assert.deepEqual(
			same.map((field) => field.kind === "text" && field.text),
			["Klient Ž", "Klient Ž"],
		);
		const [upright, turned] = widgets(doc, "klient");
		assert.ok(upright && turned);
		const matrix = (widget: PDFDict) => {
			const ref = appearanceOf(widget);
			const stream = ref === null ? undefined : doc.context.lookup(ref);
			assert.ok(stream instanceof PDFRawStream);
			const numbers = stream.dict.lookup(PDFName.of("Matrix"));
			return numbers instanceof PDFArray
				? numbers.asArray().map((item) => (item as PDFNumber).asNumber())
				: null;
		};
		assert.equal(matrix(upright), null);
		assert.deepEqual(matrix(turned), [0, 1, -1, 0, 22, 0]);
	});

	test("starší popis formuláře (XFA) se po vyplnění odstraní, prázdná změna ne", async () => {
		const withXfa = (doc: PDFDocument): void => {
			dictIn(doc.catalog, "AcroForm")?.set(
				PDFName.of("XFA"),
				PDFString.of("<xdp/>"),
			);
		};
		const { doc } = await filled({ jmeno: text("Klient A") }, withXfa);
		const form = dictIn(doc.catalog, "AcroForm");
		assert.ok(form instanceof PDFDict);
		assert.ok(!form.has(PDFName.of("XFA")));
	});

	test("poškozený soubor skončí chybou, ne výjimkou", async () => {
		const result = await writeFields(
			new TextEncoder().encode("%PDF-1.7 nic"),
			new Map([["jmeno", text("Klient A")]]),
			loadFallback,
		);
		assert.equal(result.ok, false);
	});

	test("číslo první položky seznamu se vejde do pole", async () => {
		const { doc } = await filled({ dny: choice("ct") });
		const top = widgets(doc, "dny")[0]?.lookup(PDFName.of("TI"));
		assert.ok(top instanceof PDFNumber && top.asNumber() >= 0);
	});
});
