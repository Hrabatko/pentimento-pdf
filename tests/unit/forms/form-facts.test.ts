// Co program ví o celém formuláři (026): výpočty, pořadí polí pro Tab, skripty
// a formuláře jen pro Adobe Reader.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	degrees,
	PDFDict,
	PDFDocument,
	PDFName,
	type PDFRef,
	PDFString,
} from "@cantoo/pdf-lib";
import {
	recalculated,
	withValues,
} from "../../../src/core/forms/calculations.ts";
import { pdfJsId } from "../../../src/core/forms/field-dicts.ts";
import type { FieldValue } from "../../../src/core/forms/field-values.ts";
import {
	type FormFacts,
	formFactsOf,
	NO_FORM,
} from "../../../src/core/forms/form-facts.ts";
import { FILLABLE, fillableForm } from "../../support/fillable-form.ts";

const text = (written: string): FieldValue => ({ kind: "text", text: written });

interface Sample {
	readonly name: string;
	readonly at?: readonly [number, number];
	readonly value?: string;
	/** Scripts by the events of the field. */
	readonly scripts?: Readonly<Record<string, string>>;
	readonly more?: Readonly<Record<string, string | number>>;
}

interface SampleForm {
	readonly tabs?: string;
	readonly rotation?: number;
	/** Names of the calculated fields in their order. */
	readonly order?: readonly string[];
}

/** A page with fields 100 × 20 points large. */
async function form(
	fields: readonly Sample[],
	{ tabs, rotation = 0, order = [] }: SampleForm = {},
): Promise<{ doc: PDFDocument; names: ReadonlyMap<string, string> }> {
	const doc = await PDFDocument.create();
	const { context } = doc;
	const page = doc.addPage([600, 800]);
	page.setRotation(degrees(rotation));
	const refs: [string, PDFRef][] = [];
	for (const {
		name,
		at: [x, y] = [50, 50],
		value: v,
		scripts,
		more,
	} of fields) {
		const AA = Object.fromEntries(
			Object.entries(scripts ?? {}).map(([event, script]) => [
				event,
				{ S: "JavaScript", JS: PDFString.of(script) },
			]),
		);
		refs.push([
			name,
			context.register(
				context.obj({
					Subtype: "Widget",
					FT: "Tx",
					T: PDFString.of(name),
					Rect: [x, y, x + 100, y + 20],
					AA,
					...(v === undefined ? {} : { V: PDFString.of(v) }),
					...more,
				}),
			),
		]);
	}
	const Fields = refs.map(([, ref]) => ref);
	page.node.set(PDFName.of("Annots"), context.obj(Fields));
	if (tabs !== undefined) {
		page.node.set(PDFName.of("Tabs"), PDFName.of(tabs));
	}
	const CO = order.flatMap((wanted) =>
		refs.filter(([name]) => name === wanted).map(([, ref]) => ref),
	);
	doc.catalog.set(PDFName.of("AcroForm"), context.obj({ Fields, CO }));
	return {
		doc,
		names: new Map(refs.map(([name, ref]) => [pdfJsId(ref), name])),
	};
}

const facts = async (
	fields: readonly Sample[],
	options?: SampleForm,
): Promise<FormFacts> => formFactsOf((await form(fields, options)).doc);

const sum = (operation: string, ...names: string[]) => ({
	C: `AFSimple_Calculate("${operation}", ${JSON.stringify(names)});`,
});

const results = (
	known: FormFacts,
	values: Readonly<Record<string, string>> = {},
): Record<string, string> =>
	Object.fromEntries(
		[
			...recalculated(
				known,
				new Map(Object.entries(values).map(([k, v]) => [k, text(v)])),
			),
		].map(([name, result]) => [
			name,
			result.kind === "text" ? result.text : "",
		]),
	);

describe("běžné výpočty ve formuláři (026)", () => {
	const numbers = [
		{ name: "a", value: "10" },
		{ name: "b", value: "2.5" },
		{ name: "c" },
	];

	for (const [operation, expected] of [
		["SUM", "12.5"],
		["PRD", "0"],
		["AVG", "4.166667"],
		["MIN", "0"],
		["MAX", "10"],
	] as const) {
		test(`${operation}: prázdné pole se počítá jako nula, stejně jako v Acrobatu`, async () => {
			const known = await facts([
				...numbers,
				{ name: "vysledek", scripts: sum(operation, "a", "b", "c") },
			]);
			assert.deepEqual(results(known), { vysledek: expected });
			assert.ok(!known.hasOtherScripts);
		});
	}

	test("výpočet z výsledku jiného výpočtu jde v pořadí, které určuje formulář", async () => {
		const known = await facts(
			[
				{ name: "celkem", scripts: sum("SUM", "zaklad", "dan") },
				{ name: "zaklad", scripts: sum("PRD", "pocet", "cena") },
				{ name: "pocet", value: "3" },
				{ name: "cena", value: "100" },
				{ name: "dan", value: "63" },
			],
			{ order: ["zaklad", "celkem"] },
		);
		assert.deepEqual(results(known), { zaklad: "300", celkem: "363" });
		assert.deepEqual(results(known, { pocet: "1" }), {
			zaklad: "100",
			celkem: "163",
		});
	});

	test("název skupiny znamená všechna pole v ní", async () => {
		const known = await facts([
			{ name: "ceny.1", value: "1" },
			{ name: "ceny.2", value: "2" },
			{ name: "cenyJine", value: "100" },
			{ name: "celkem", scripts: sum("SUM", "ceny") },
		]);
		assert.deepEqual(results(known), { celkem: "3" });
	});

	test("výsledek, který už v poli je, se nemění", async () => {
		const known = await facts([
			{ name: "a", value: "5" },
			{ name: "celkem", value: "5.00", scripts: sum("SUM", "a") },
		]);
		assert.deepEqual(results(known), {});
		assert.deepEqual(results(known, { a: "6" }), { celkem: "6" });
	});

	test("když v poli není číslo, je výsledek prázdný, ne špatný", async () => {
		const known = await facts([
			{ name: "a", value: "5" },
			{ name: "b", value: "3" },
			{ name: "celkem", value: "8", scripts: sum("SUM", "a", "b") },
		]);
		assert.deepEqual(results(known, { b: "nevím" }), { celkem: "" });
	});

	test("výpočet s polem, které ve formuláři není, program nepočítá a ví o tom", async () => {
		const known = await facts([
			{ name: "a", value: "5" },
			{ name: "celkem", scripts: sum("SUM", "a", "chybi") },
		]);
		assert.deepEqual(results(known), {});
		assert.ok(known.hasOtherScripts);
	});

	test("zaškrtnuté políčko má hodnotu, kterou mu dal formulář", async () => {
		const known = await facts([
			{ name: "pojisteni", more: { FT: "Btn", V: "150" } },
			{ name: "darek", more: { FT: "Btn", V: "Ano" } },
			{ name: "celkem", scripts: sum("SUM", "pojisteni", "darek") },
		]);
		assert.deepEqual(results(known), { celkem: "150" });
		const off = new Map([
			["pojisteni", { kind: "button", chosen: null } as const],
		]);
		assert.deepEqual(recalculated(known, off).get("celkem"), text("0"));
	});

	test("po zápisu do souboru se počítá dál z nových hodnot", async () => {
		const known = await facts([
			{ name: "a", value: "5" },
			{ name: "b", value: "1" },
			{ name: "celkem", scripts: sum("SUM", "a", "b") },
		]);
		const written = withValues(
			known,
			new Map([
				["a", text("10")],
				["celkem", text("11")],
			]),
		);
		assert.deepEqual(results(written), {});
		assert.deepEqual(results(written, { b: "2" }), { celkem: "12" });
	});
});

describe("skripty, které program nezná (026)", () => {
	test("tvar čísla a jeho kontrolu při psaní zná, ostatní ne", async () => {
		const other = async (scripts: Sample["scripts"]) =>
			(await facts([{ name: "a", scripts: scripts ?? {} }])).hasOtherScripts;
		assert.ok(
			!(await other({
				F: 'AFNumber_Format(2, 3, 0, 0, "", true);',
				K: 'AFNumber_Keystroke(2, 3, 0, 0, "", true);',
			})),
		);
		for (const scripts of [
			{ C: "event.value = 1;" },
			{ F: 'AFDate_FormatEx("dd.mm.yyyy");' },
			{ K: 'AFDate_KeystrokeEx("dd.mm.yyyy");' },
			{ V: "AFRange_Validate(true, 0, true, 10);" },
			{ Bl: "spocti();" },
			{ U: "skryjPole();" },
		]) {
			assert.ok(await other(scripts), JSON.stringify(scripts));
		}
		// Only help for the mouse.
		assert.ok(!(await other({ E: "napoveda();", X: "napoveda();" })));
	});

	test("najde skript i u dalšího přepínače ve skupině a u políčka", async () => {
		const known = await facts([
			{ name: "platba", more: { FT: "Btn" } },
			{
				name: "platba",
				more: { FT: "Btn" },
				scripts: { U: "prepniPlatbu();" },
			},
		]);
		assert.ok(known.hasOtherScripts);
		const { doc } = await form([{ name: "sleva", more: { FT: "Btn" } }]);
		const [ref] = doc.getPage(0).node.Annots()?.asArray() ?? [];
		assert.ok(!formFactsOf(doc).hasOtherScripts);
		doc.context
			.lookup(ref, PDFDict)
			.set(
				PDFName.of("A"),
				doc.context.obj({ S: "JavaScript", JS: PDFString.of("spocti();") }),
			);
		assert.ok(formFactsOf(doc).hasOtherScripts);
	});

	test("skript na tlačítku není výpočet", async () => {
		const known = await facts([
			{
				name: "vymazat",
				more: { FT: "Btn", Ff: 1 << 16 },
				scripts: { U: "this.resetForm();" },
			},
		]);
		assert.ok(!known.hasOtherScripts);
	});
});

describe("pořadí polí pro Tab (026)", () => {
	/** Written out of order; "vedle" is a bit higher than "vlevo". */
	const FIELDS = [
		{ name: "dole", at: [50, 100] },
		{ name: "vedle", at: [300, 706] },
		{ name: "vlevo", at: [50, 700] },
		{ name: "uprostred", at: [300, 400] },
	] as const;

	async function order(options: SampleForm): Promise<(string | undefined)[]> {
		const { doc, names } = await form(FIELDS, options);
		return (formFactsOf(doc).order[0] ?? []).map((id) => names.get(id));
	}

	test("po řádcích, i když pole nejsou úplně v rovině", async () => {
		assert.deepEqual(await order({ tabs: "R" }), [
			"vlevo",
			"vedle",
			"uprostred",
			"dole",
		]);
	});

	test("po sloupcích", async () => {
		assert.deepEqual(await order({ tabs: "C" }), [
			"vlevo",
			"dole",
			"vedle",
			"uprostred",
		]);
	});

	test("na otočené stránce podle toho, co je vidět", async () => {
		assert.deepEqual(await order({ tabs: "R", rotation: 180 }), [
			"dole",
			"uprostred",
			"vedle",
			"vlevo",
		]);
		// Turned clockwise: the left bottom corner is now the left top one.
		assert.deepEqual(await order({ tabs: "R", rotation: 90 }), [
			"dole",
			"vlevo",
			"uprostred",
			"vedle",
		]);
		assert.deepEqual(await order({ tabs: "R", rotation: 270 }), [
			"vedle",
			"uprostred",
			"vlevo",
			"dole",
		]);
	});

	test("bez určení tak, jak jsou pole zapsaná na stránce", async () => {
		assert.deepEqual(
			await order({}),
			FIELDS.map(({ name }) => name),
		);
	});

	test("podle struktury dokumentu; co v ní není, je na konci", async () => {
		const { doc, names } = await form(FIELDS, { tabs: "S" });
		const { context } = doc;
		const ref = (wanted: string) =>
			doc
				.getPage(0)
				.node.Annots()
				?.asArray()
				.find((_, i) => FIELDS[i]?.name === wanted);
		const part = (wanted: string) =>
			context.obj({
				S: "Form",
				K: context.obj({ Type: "OBJR", Obj: ref(wanted) ?? null }),
			});
		doc.catalog.set(
			PDFName.of("StructTreeRoot"),
			context.obj({
				K: [
					context.obj({ S: "Sect", K: [part("uprostred"), 5] }),
					part("vlevo"),
				],
			}),
		);
		assert.deepEqual(
			(formFactsOf(doc).order[0] ?? []).map((id) => names.get(id)),
			["uprostred", "vlevo", "dole", "vedle"],
		);
	});
});

describe("zvláštní formuláře (026)", () => {
	test("vzorový formulář: násobí, má tlačítko a pole na obou stránkách", async () => {
		const known = formFactsOf(await fillableForm());
		assert.deepEqual(known.calculations, [
			{ name: "celkem", operation: "PRD", sources: ["pocet", "cena"] },
		]);
		assert.deepEqual([...known.captions.values()], [FILLABLE.button.label]);
		assert.ok(!known.hasOtherScripts);
		assert.equal(known.order.length, 2);
		const withScripts = formFactsOf(await fillableForm({ scripts: true }));
		assert.ok(withScripts.hasOtherScripts);
	});

	test("dokument bez formuláře", async () => {
		const doc = await PDFDocument.create();
		doc.addPage();
		assert.equal(formFactsOf(doc), NO_FORM);
	});
});
