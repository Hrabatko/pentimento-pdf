// Layers of a document that are switched off (003, 004, 006; finding Z-041).
// Whether something is visible is decided by pdf.js, not by the app's own code.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PDFDict,
	PDFDocument,
	PDFName,
	type PDFObject,
	type PDFRef,
	PDFString,
	StandardFonts,
} from "@cantoo/pdf-lib";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { findScanPages } from "../../../src/core/ocr/text-layer.ts";
import {
	deletePages,
	extractPages,
	insertPages,
} from "../../../src/core/pdf-editing.ts";
import { listTextLines } from "../../../src/core/text/text-edit.ts";
import { foundIn, wholeFile } from "../../support/whole-file.ts";
import { drawnChars } from "../text/drawn-text.ts";
import { lines, replace, value } from "../text/helpers.ts";

const name = (text: string): PDFName => PDFName.of(text);

/** What pdf-lib makes a dictionary of (its own type isn't exported). */
type DictLiteral = NonNullable<Parameters<PDFDocument["context"]["stream"]>[1]>;

interface Layered {
	readonly doc: PDFDocument;
	readonly layers: Readonly<Record<string, PDFRef>>;
}

const at = (y: number, text: string): string =>
	`BT /F1 14 Tf 20 ${y} Td (${text})Tj ET`;
const inLayer = (layer: string, content: string): string =>
	`/OC /${layer} BDC ${content} EMC`;

/**
 * Pages with the contents; the layers A, B and C can be used on each of them.
 * `settings` = the default settings of layers in the document.
 */
async function layered(
	contents: readonly string[],
	settings: (layers: Layered["layers"]) => DictLiteral,
	marks: (made: Layered) => Record<string, PDFObject> = () => ({}),
): Promise<Layered> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	const font = await doc.embedFont(StandardFonts.Helvetica);
	const { context } = doc;
	const layers = Object.fromEntries(
		["A", "B", "C"].map((letter) => [
			letter,
			context.register(
				context.obj({ Type: "OCG", Name: PDFString.of(`Vrstva ${letter}`) }),
			),
		]),
	);
	const made = { doc, layers };
	const properties = context.obj({ ...layers, ...marks(made) });
	for (const content of contents) {
		const page = doc.addPage([400, 400]);
		page.node.setFontDictionary(name("F1"), font.ref);
		page.node.Resources()?.set(name("Properties"), properties);
		page.node.set(name("Contents"), context.register(context.stream(content)));
	}
	doc.catalog.set(
		name("OCProperties"),
		context.obj({
			OCGs: Object.values(layers),
			D: settings(layers),
		}),
	);
	return made;
}

/** Text a reader shows on the page. */
async function shown(bytes: Uint8Array, pageNumber: number): Promise<string> {
	const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
	try {
		const pdf = await task.promise;
		const layers = await pdf.getOptionalContentConfig();
		const page = await pdf.getPage(pageNumber);
		const { fnArray, argsArray } = await page.getOperatorList();
		const marks: boolean[] = [];
		let text = "";
		fnArray.forEach((fn, i) => {
			const args: readonly unknown[] = argsArray[i] ?? [];
			if (fn === OPS.beginMarkedContentProps) {
				marks.push(args[0] !== "OC" || layers.isVisible(args[1]));
			} else if (fn === OPS.beginMarkedContent) {
				marks.push(true);
			} else if (fn === OPS.endMarkedContent) {
				marks.pop();
			} else if (fn === OPS.showText && marks.every((on) => on)) {
				const glyphs = Array.isArray(args[0]) ? args[0] : [];
				text += `${glyphs.map((glyph) => glyph?.unicode ?? "").join("")} `;
			}
		});
		return text.trim().replace(/\s+/g, " ");
	} finally {
		await task.destroy();
	}
}

const plain = async (text: string): Promise<Uint8Array> =>
	(await layered([at(80, text)], () => ({}))).doc.save();

const NOTE = `${at(80, "Verejny")} ${inLayer("A", at(40, "SKRYTA"))}`;

describe("vypnutá vrstva zůstane vypnutá (Z-041)", () => {
	const off = (): Promise<Uint8Array> =>
		layered([NOTE, at(80, "Druha")], ({ A }) => ({ OFF: [A] })).then(
			({ doc }) => doc.save(),
		);

	it("po vyjmutí a rozdělení", async () => {
		const bytes = await off();
		assert.equal(await shown(bytes, 1), "Verejny");
		const extracted = value(await extractPages(bytes, [0]));
		assert.equal(await shown(extracted, 1), "Verejny");
	});

	it("po vložení do dokumentu bez vrstev i s vrstvami", async () => {
		const bytes = await off();
		const into = value(await insertPages(await plain("Cil"), [bytes], 1));
		assert.deepEqual(
			[await shown(into, 1), await shown(into, 2), await shown(into, 3)],
			["Cil", "Verejny", "Druha"],
		);
		// The other document has its own layer switched off, and gets the same
		// pages twice.
		const twice = value(await insertPages(bytes, [bytes, bytes], 2));
		for (const page of [1, 3, 5]) {
			assert.equal(await shown(twice, page), "Verejny", `strana ${page}`);
		}
	});

	it("po smazání jiné stránky", async () => {
		const bytes = value(await deletePages(await off(), [1]));
		assert.equal(await shown(bytes, 1), "Verejny");
	});

	it("zapnuté vrstvy zůstanou zapnuté, i když jsou jinak všechny vypnuté", async () => {
		const content = `${inLayer("A", at(80, "Zapnuta"))} ${inLayer("B", at(40, "VYPNUTA"))}`;
		const { doc } = await layered([content], ({ A }) => ({
			BaseState: "OFF",
			ON: [A],
		}));
		const bytes = await doc.save();
		assert.equal(await shown(bytes, 1), "Zapnuta");
		assert.equal(
			await shown(value(await extractPages(bytes, [0])), 1),
			"Zapnuta",
		);
		const both = value(await insertPages(bytes, [bytes], 1));
		assert.deepEqual(
			[await shown(both, 1), await shown(both, 2)],
			["Zapnuta", "Zapnuta"],
		);
	});

	it("přenesou se jen vrstvy vybraných stránek a jejich seznam", async () => {
		const { doc } = await layered(
			[NOTE, inLayer("B", at(40, "Jina"))],
			({ A, B, C }) => ({
				OFF: [A, B],
				Order: [PDFString.of("Poznamky"), [A, B], C],
				Locked: [B, A],
				RBGroups: [[B, C]],
				AS: [{ Event: "Print", Category: ["Print"], OCGs: [A, B] }],
			}),
		);
		const extracted = value(await extractPages(await doc.save(), [0]));
		assert.deepEqual(
			await foundIn(extracted, ["Vrstva A", "Vrstva B", "Vrstva C", "Jina"]),
			["Vrstva A"],
		);
		const result = await PDFDocument.load(extracted);
		const settings = result.catalog
			.lookup(name("OCProperties"), PDFDict)
			.lookup(name("D"), PDFDict);
		const [only] = result.context
			.enumerateIndirectObjects()
			.filter(
				([, object]) =>
					object instanceof PDFDict && object.get(name("Type")) === name("OCG"),
			)
			.map(([ref]) => ref.toString());
		assert.deepEqual(
			["OFF", "Order", "Locked", "RBGroups", "AS"].map((key) =>
				settings.get(name(key))?.toString().replace(/\s+/g, " "),
			),
			[
				`[ ${only} ]`,
				`[ (Poznamky) [ ${only} ] ]`,
				`[ ${only} ]`,
				undefined,
				`[ << /Event /Print /OCGs [ ${only} ] /Category [ /Print ] >> ]`,
			],
		);
	});

	it("dokument bez vrstev žádné nastavení nedostane", async () => {
		const doc = await PDFDocument.create({ updateMetadata: false });
		doc.addPage([400, 400]);
		const extracted = value(await extractPages(await doc.save(), [0]));
		assert.doesNotMatch((await wholeFile(extracted)).text, /ocproperties/);
	});
});

describe("text ve vypnuté vrstvě se nenabízí k úpravě (Z-041)", () => {
	const texts = async (bytes: Uint8Array): Promise<string[]> =>
		(await lines(bytes, 0)).map(({ text }) => text);

	it("nabídne se jen to, co je vidět, a skrytý text úprava nezmění", async () => {
		const content = `BT /F1 14 Tf 20 80 Td (Verejny)Tj /OC /A BDC ( SKRYTA)Tj EMC ( konec)Tj 0 -20 Td (Dalsi)Tj ET`;
		const { doc } = await layered([content], ({ A }) => ({ OFF: [A] }));
		const bytes = await doc.save();
		assert.deepEqual(await texts(bytes), ["Verejny", " konec", "Dalsi"]);
		const { bytes: edited } = await replace(bytes, 0, "Verejny", "Novy");
		assert.equal(await shown(edited, 1), "Novy konec Dalsi");
		assert.deepEqual(await foundIn(edited, ["SKRYTA"]), ["SKRYTA"]);
		const place = async (from: Uint8Array): Promise<number | undefined> =>
			(await drawnChars(from)).find(({ char }) => char === "k")?.x;
		const [before, after] = [await place(bytes), await place(edited)];
		assert.ok(
			before !== undefined &&
				after !== undefined &&
				Math.abs(before - after) < 0.01,
		);
	});

	it("zapnutá vrstva a text mimo ni se upravují zvlášť", async () => {
		const { doc } = await layered(
			[`BT /F1 14 Tf 20 80 Td (Mimo )Tj /OC /A BDC (uvnitr)Tj EMC ET`],
			() => ({}),
		);
		assert.deepEqual(await texts(await doc.save()), ["Mimo ", "uvnitr"]);
	});

	it("podmínky z více vrstev se vyhodnotí stejně jako v prohlížeči", async () => {
		// A is on, B and C are off.
		const conditions: Record<
			string,
			(layers: Layered["layers"]) => Record<string, unknown>
		> = {
			anyOn: ({ A, B }) => ({ OCGs: [A, B] }),
			anyOnOff: ({ B, C }) => ({ OCGs: [B, C], P: "AnyOn" }),
			allOn: ({ A, B }) => ({ OCGs: [A, B], P: "AllOn" }),
			anyOff: ({ A, B }) => ({ OCGs: [A, B], P: "AnyOff" }),
			allOff: ({ A, B }) => ({ OCGs: [A, B], P: "AllOff" }),
			allOffOff: ({ B, C }) => ({ OCGs: [B, C], P: "AllOff" }),
			single: ({ B }) => ({ OCGs: B }),
			not: ({ B }) => ({ VE: ["Not", B] }),
			and: ({ A, B }) => ({ VE: ["And", A, ["Not", B]] }),
			or: ({ B, C }) => ({ VE: ["Or", B, C] }),
			nested: ({ A, B, C }) => ({
				VE: ["Or", ["And", A, B], ["Not", ["Or", B, C]]],
			}),
			empty: () => ({ OCGs: [] }),
		};
		const keys = Object.keys(conditions);
		const { doc } = await layered(
			[keys.map((key, i) => inLayer(key, at(380 - 20 * i, key))).join(" ")],
			({ B, C }) => ({ OFF: [B, C] }),
			(made) =>
				Object.fromEntries(
					keys.map((key) => [
						key,
						made.doc.context.obj({
							Type: "OCMD",
							...conditions[key]?.(made.layers),
						}),
					]),
				),
		);
		const bytes = await doc.save();
		const visible = (await texts(bytes)).join(" ");
		// pdf.js hides an empty condition; ISO 32000-1 (table 99) says it has no
		// effect.
		assert.equal(visible.replace(/ empty$/, ""), await shown(bytes, 1));
		assert.equal(visible, "anyOn anyOff allOffOff not and nested empty");
	});

	it("vypnutý objekt a obrázek na stránce", async () => {
		const { doc, layers } = await layered(
			[`${at(80, "Verejny")} /X Do q 100 0 0 100 0 200 cm /I Do Q`],
			({ A }) => ({ OFF: [A] }),
		);
		const { context } = doc;
		const page = doc.getPage(0);
		const form = context.stream(at(40, "SKRYTA"), {
			Type: "XObject",
			Subtype: "Form",
			BBox: [0, 0, 400, 400],
			OC: layers["A"],
		});
		const image = context.stream(Uint8Array.of(0), {
			Type: "XObject",
			Subtype: "Image",
			Width: 1,
			Height: 1,
			ColorSpace: "DeviceGray",
			BitsPerComponent: 8,
			OC: layers["A"],
		});
		page.node.setXObject(name("X"), context.register(form));
		page.node.setXObject(name("I"), context.register(image));
		const bytes = await doc.save();
		assert.equal(await shown(bytes, 1), "Verejny");
		const read = value(await listTextLines(bytes, 0));
		assert.deepEqual(
			read.lines.map(({ text }) => text),
			["Verejny"],
		);
		assert.deepEqual(read.imageAreas, []);
		// Nothing visible to recognise either.
		assert.deepEqual(value(await findScanPages(bytes)), []);
	});
});

describe("název vrstvy smazané stránky v souboru nezůstane (Z-054)", () => {
	const NAMES = ["Vrstva A", "Vrstva B", "Vrstva C"];
	/** Page 1 uses the layers A and B, page 2 B and C. */
	const twoPages = (
		settings: Parameters<typeof layered>[1],
	): Promise<Uint8Array> =>
		layered(
			[
				`${at(80, "Prvni")} ${inLayer("A", at(60, "JEDNA"))} ${inLayer("B", at(40, "OBE"))}`,
				`${at(80, "Druha")} ${inLayer("B", at(60, "OBE"))} ${inLayer("C", at(40, "DVE"))}`,
			],
			settings,
		).then(({ doc }) => doc.save());

	it("zmizí i z nastavení, ostatní vrstvy a jejich nastavení zůstanou", async () => {
		const bytes = await twoPages(({ A, B, C }) => ({
			OFF: [A, C],
			Order: [PDFString.of("Nadpis"), A, [B, [C, A]]],
			RBGroups: [[A, C]],
			Locked: [A, B],
			AS: [{ Event: "View", OCGs: [A, B, C], Category: ["View"] }],
		}));
		assert.deepEqual(await foundIn(bytes, NAMES), NAMES);
		assert.equal(await shown(bytes, 2), "Druha OBE");

		const withoutFirst = value(await deletePages(bytes, [0]));
		assert.deepEqual(await foundIn(withoutFirst, NAMES), NAMES.slice(1));
		assert.equal(await shown(withoutFirst, 1), "Druha OBE");

		const withoutSecond = value(await deletePages(bytes, [1]));
		assert.deepEqual(await foundIn(withoutSecond, NAMES), NAMES.slice(0, 2));
		assert.equal(await shown(withoutSecond, 1), "Prvni OBE");
	});

	it("vrstva, kterou smazaná stránka nepoužívala, zůstane", async () => {
		const bytes = await layered(
			[at(80, "Prvni"), inLayer("A", at(60, "JEDNA"))],
			() => ({}),
		).then(({ doc }) => doc.save());
		// The other page is deleted; no page uses the layers B and C at all.
		const result = value(await deletePages(bytes, [0]));
		assert.ok((await foundIn(result, NAMES)).includes("Vrstva A"));
	});

	it("vrstva na stránce, kam vede jen odkaz, se nepočítá", async () => {
		const { doc } = await layered(
			[inLayer("A", at(60, "JEDNA")), at(80, "Druha"), at(80, "Treti")],
			() => ({}),
		);
		const [first, second] = doc.getPages();
		assert.ok(first !== undefined && second !== undefined);
		const link = doc.context.obj({
			Type: "Annot",
			Subtype: "Link",
			Rect: [0, 0, 9, 9],
			Dest: [first.ref, "Fit"],
		});
		second.node.set(name("Annots"), doc.context.obj([link]));
		const result = value(await deletePages(await doc.save(), [1]));
		assert.ok((await foundIn(result, NAMES)).includes("Vrstva A"));
		assert.equal(await shown(result, 1), "JEDNA");
	});
});
