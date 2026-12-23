// Hidden descriptions of a text (ActualText and others) must not keep the old
// text after rewriting (006; independent review 2026-12-23).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFString,
	StandardFonts,
} from "@cantoo/pdf-lib";
import { withoutUnusedObjects } from "../../../src/core/unused-objects.ts";
import { foundIn } from "../../support/whole-file.ts";
import { pageWith, pdfJsText, replace, value } from "./helpers.ts";

const name = (text: string): PDFName => PDFName.of(text);
const OLD = "Tajna cena 1500";
const NEW = "Cena dohodou";
const OTHER = "Popis jineho radku";

const show = (text: string, y = 300): string =>
	`BT /F1 12 Tf 50 ${y} Td (${text}) Tj ET`;

/** Rewrites OLD to NEW and returns the file as the app saves it. */
async function rewritten(bytes: Uint8Array, page = 0): Promise<Uint8Array> {
	const result = await replace(bytes, page, OLD, NEW);
	const saved = value(await withoutUnusedObjects(result.bytes));
	assert.match(await pdfJsText(saved, page + 1), /Cena dohodou/);
	return saved;
}

async function changed(
	bytes: Uint8Array,
	change: (doc: PDFDocument) => void,
): Promise<Uint8Array> {
	const doc = await PDFDocument.load(bytes, { updateMetadata: false });
	change(doc);
	return doc.save();
}

describe("po přepsání starý text nezůstane ani ve skrytém popisku", () => {
	const utf16 = PDFHexString.fromText(OLD).toString();
	const cases: ReadonlyArray<readonly [string, string]> = [
		["kolem textu", `/Span <</ActualText (${OLD})>> BDC ${show(OLD)} EMC`],
		["zapsaný v UTF-16", `/Span <</ActualText ${utf16}>> BDC ${show(OLD)} EMC`],
		[
			"uvnitř textového bloku",
			`BT /F1 12 Tf 50 300 Td /Span <</ActualText (${OLD})>> BDC (${OLD}) Tj EMC ET`,
		],
		[
			"v obalující značce",
			`/P <</ActualText (${OLD})>> BDC /Span <</Lang (cs)>> BDC ${show(OLD)} EMC EMC`,
		],
		[
			"jen u části řádku",
			`BT /F1 12 Tf 50 300 Td (Tajna cena ) Tj /Span <</ActualText (skryto 1500)>> BDC (1500) Tj EMC ET`,
		],
		["popis (Alt)", `/Span <</Alt (Text: ${OLD}.)>> BDC ${show(OLD)} EMC`],
		["vysvětlivka (E)", `/Span <</E (1500)>> BDC ${show(OLD)} EMC`],
	];
	for (const [title, content] of cases) {
		it(title, async () => {
			const saved = await rewritten(await pageWith(content));
			assert.deepEqual(await foundIn(saved, [OLD, "1500"]), []);
		});
	}

	it("popisek uložený mimo obsah stránky", async () => {
		const bytes = await changed(
			await pageWith(`/Span /MC0 BDC ${show(OLD)} EMC`),
			(doc) => {
				doc
					.getPage(0)
					.node.Resources()
					?.set(
						name("Properties"),
						doc.context.obj({
							MC0: doc.context.obj({ ActualText: PDFString.of(OLD) }),
						}),
					);
			},
		);
		assert.deepEqual(await foundIn(await rewritten(bytes), [OLD]), []);
	});

	it("popisek ve struktuře dokumentu, i u nadřazené části; ostatní zůstanou", async () => {
		const bytes = await changed(
			await pageWith(
				`/P <</MCID 0>> BDC ${show(OLD)} EMC /P <</MCID 1>> BDC ${show("Jiny radek", 200)} EMC`,
			),
			(doc) => {
				const { context } = doc;
				const [root, section, first, second] = [
					context.nextRef(),
					context.nextRef(),
					context.nextRef(),
					context.nextRef(),
				];
				const page = doc.getPage(0);
				page.node.set(name("StructParents"), context.obj(7));
				const element = (entries: Record<string, PDFString>, mcid: number) =>
					context.obj({
						Type: "StructElem",
						S: "P",
						P: section,
						Pg: page.ref,
						K: mcid,
						...entries,
					});
				context.assign(first, element({ ActualText: PDFString.of(OLD) }, 0));
				context.assign(second, element({ ActualText: PDFString.of(OTHER) }, 1));
				context.assign(
					section,
					context.obj({
						Type: "StructElem",
						S: "Sect",
						P: root,
						K: [first, second],
						ActualText: PDFString.of(`${OLD} Jiny radek`),
						Alt: PDFString.of("Smlouva s klientem"),
					}),
				);
				const numbers = context.register(
					context.obj({ Limits: [7, 7], Nums: [7, [first, second]] }),
				);
				context.assign(
					root,
					context.obj({
						Type: "StructTreeRoot",
						K: section,
						ParentTree: { Kids: [numbers] },
					}),
				);
				doc.catalog.set(name("StructTreeRoot"), root);
			},
		);
		assert.deepEqual(
			await foundIn(await rewritten(bytes), [
				OLD,
				OTHER,
				"Smlouva s klientem",
				"StructElem",
			]),
			[OTHER, "Smlouva s klientem", "StructElem"],
		);
	});

	it("popisky jiných řádků a popis, který text neobsahuje, zůstanou", async () => {
		const saved = await rewritten(
			await pageWith(
				`/Figure <</Alt (Obrazek smlouvy)>> BDC ${show(OLD)} EMC`,
				`/Span <</ActualText (${OTHER})>> BDC ${show("Jiny radek", 200)} EMC`,
			),
		);
		assert.deepEqual(await foundIn(saved, [OLD, OTHER, "Obrazek smlouvy"]), [
			OTHER,
			"Obrazek smlouvy",
		]);
	});

	it("text ve vnořeném objektu; na druhé stránce se nic nezmění", async () => {
		const doc = await PDFDocument.create();
		const font = await doc.embedFont(StandardFonts.Helvetica);
		await doc.flush();
		const form = doc.context.register(
			doc.context.stream(
				`/Span <</ActualText (${OLD})>> BDC ${show(OLD)} EMC`,
				{
					Type: "XObject",
					Subtype: "Form",
					BBox: [0, 0, 400, 400],
					Resources: { Font: { F1: font.ref } },
				},
			),
		);
		for (let i = 0; i < 2; i++) {
			const page = doc.addPage([400, 400]);
			const resources = page.node.Resources();
			assert.ok(resources instanceof PDFDict);
			resources.set(name("XObject"), doc.context.obj({ X1: form }));
			page.node.set(
				name("Contents"),
				doc.context.register(doc.context.stream("/X1 Do")),
			);
		}
		const both = await rewritten(await doc.save());
		assert.match(await pdfJsText(both, 2), /Tajna cena 1500/);
		assert.deepEqual(await foundIn(await rewritten(both, 1), [OLD]), []);
	});

	/** The text in an object in another object, on `pages` pages. */
	async function nested(
		pages: number,
		marks: { readonly page?: string; readonly outer?: string },
	): Promise<Uint8Array> {
		const doc = await PDFDocument.create();
		const font = await doc.embedFont(StandardFonts.Helvetica);
		await doc.flush();
		const { context } = doc;
		const form = (content: string, resources: PDFDict) =>
			context.register(
				context.stream(content, {
					Type: "XObject",
					Subtype: "Form",
					BBox: [0, 0, 400, 400],
					Resources: resources,
				}),
			);
		const inner = form(show(OLD), context.obj({ Font: { F1: font.ref } }));
		const outer = form(
			`${marks.outer ?? "/Artifact BMC"} q /Inner Do Q EMC`,
			context.obj({ XObject: { Inner: inner } }),
		);
		for (let i = 0; i < pages; i++) {
			const page = doc.addPage([400, 400]);
			page.node.set(
				name("Resources"),
				context.obj({ XObject: { Outer: outer }, Font: { F1: font.ref } }),
			);
			page.node.set(
				name("Contents"),
				context.register(
					context.stream(
						`${marks.page ?? "/Artifact BMC"} /Outer Do EMC ${show("Jiny radek", 200)}`,
					),
				),
			);
		}
		return doc.save();
	}

	const MARK = `/Span <</ActualText (${OLD})/MCID 3>> BDC`;
	for (const [title, marks] of [
		["na stránce", { page: MARK }],
		["v nadřazeném objektu", { outer: MARK }],
		["na stránce i v nadřazeném objektu", { page: MARK, outer: MARK }],
	] as const) {
		it(`popisek kolem celého vnořeného objektu: ${title} (Z-033)`, async () => {
			const saved = await rewritten(await nested(1, marks));
			assert.deepEqual(await foundIn(saved, [OLD]), []);
			const text = await pdfJsText(saved, 1);
			assert.match(text, /Jiny radek/);
			assert.doesNotMatch(text, /Tajna/);
		});

		it(`totéž u objektu na dvou stránkách; druhá se nezmění: ${title} (Z-033)`, async () => {
			const bytes = await nested(2, marks);
			const once = await rewritten(bytes);
			assert.match(await pdfJsText(once, 2), /Tajna cena 1500/);
			assert.match(await pdfJsText(once, 1), /Cena dohodou/);
			// With the second page rewritten too, nothing of the old text is left.
			const twice = await rewritten(once, 1);
			assert.deepEqual(await foundIn(twice, [OLD]), []);
			assert.match(await pdfJsText(twice, 1), /Cena dohodou/);
		});
	}
});
