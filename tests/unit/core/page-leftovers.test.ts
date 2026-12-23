// What deleted and left out pages must not leave in the file (finding Z-032):
// drawings only they used from a list shared by the whole document, their
// descriptions in the document's structure and the values of an XFA form.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	type PDFObject,
	PDFRef,
	PDFString,
} from "@cantoo/pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
	deletePages,
	extractPages,
	insertPages,
} from "../../../src/core/pdf-editing.ts";
import { withoutUnusedObjects } from "../../../src/core/unused-objects.ts";
import { DATA_FILES } from "../../data/test-data.ts";
import { drawings } from "../../support/drawings.ts";
import { foundIn } from "../../support/whole-file.ts";
import { dataFile, value } from "../text/helpers.ts";

type Entry = string | number | PDFObject | Entries | Entry[];
interface Entries {
	[key: string]: Entry;
}

const name = (text: string): PDFName => PDFName.of(text);
const SECRETS = ["TAJNE1", "TAJNE2", "TAJNE3"];

/** The file as the app writes it to disk. */
const saved = async (
	result: Parameters<typeof value<Uint8Array>>[0],
): Promise<Uint8Array> => value(await withoutUnusedObjects(value(result)));

/** An object of the document made of a content and other entries. */
type Stream = (content: string, entries?: Entries) => PDFRef;

/** A nested object that draws a text. */
const formEntries: Entries = {
	Type: "XObject",
	Subtype: "Form",
	BBox: [0, 0, 300, 300],
};
const HELVETICA: Entries = {
	Type: "Font",
	Subtype: "Type1",
	BaseFont: "Helvetica",
};
const drawText = (text: string): string =>
	`BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;

/**
 * Three pages; page i draws `content(i)`. `resources` = the one list for all
 * of them, kept in the pages' group when `inherited`.
 */
async function sharedList(
	build: (
		stream: Stream,
		doc: PDFDocument,
	) => { resources: Entries; content: (index: number) => string },
	inherited = false,
): Promise<Uint8Array> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	const { context } = doc;
	const stream: Stream = (content, entries = {}) =>
		context.register(context.stream(content, entries));
	const { resources, content } = build(stream, doc);
	const list = context.register(context.obj(resources));
	for (let i = 0; i < 3; i++) {
		const page = doc.addPage([300, 300]);
		page.node.set(name("Contents"), stream(content(i)));
		if (inherited) {
			page.node.delete(name("Resources"));
		} else {
			page.node.set(name("Resources"), list);
		}
	}
	if (inherited) {
		doc.catalog.Pages().set(name("Resources"), list);
	}
	return doc.save();
}

/** SECRETS as nested objects X1, X2, X3 with their own fonts. */
const secretForms = (stream: Stream): Entries =>
	Object.fromEntries(
		SECRETS.map((secret, i) => [
			`X${i + 1}`,
			stream(drawText(secret), {
				...formEntries,
				Resources: { Font: { F1: HELVETICA } },
			}),
		]),
	);

/** Ways one list for the whole document may hold what the pages draw. */
const LISTS: ReadonlyArray<
	readonly [string, Parameters<typeof sharedList>[0], boolean?]
> = [
	[
		"vnořené objekty",
		(stream) => ({
			resources: { XObject: secretForms(stream) },
			content: (i) => `/X${i + 1} Do`,
		}),
	],
	[
		"seznam u skupiny stránek",
		(stream) => ({
			resources: { XObject: secretForms(stream) },
			content: (i) => `/X${i + 1} Do`,
		}),
		true,
	],
	[
		"obrázky",
		(stream) => ({
			resources: {
				XObject: Object.fromEntries(
					SECRETS.map((secret, i) => [
						`X${i + 1}`,
						stream(secret, {
							Type: "XObject",
							Subtype: "Image",
							Width: 6,
							Height: 1,
							ColorSpace: "DeviceGray",
							BitsPerComponent: 8,
						}),
					]),
				),
			},
			content: (i) => `q 100 0 0 20 10 10 cm /X${i + 1} Do Q`,
		}),
	],
	[
		"stejný seznam i uvnitř objektů",
		(stream, doc) => {
			const list = doc.context.register(
				doc.context.obj({ XObject: secretForms(stream) }),
			);
			return {
				resources: {
					XObject: Object.fromEntries(
						SECRETS.map((_, i) => [
							`Obal${i + 1}`,
							stream(`/X${i + 1} Do`, { ...formEntries, Resources: list }),
						]),
					),
				},
				content: (i) => `/Obal${i + 1} Do`,
			};
		},
	],
	[
		"objekty bez vlastního seznamu",
		(stream) => ({
			resources: {
				Font: { F1: HELVETICA },
				XObject: {
					...Object.fromEntries(
						SECRETS.map((secret, i) => [
							`X${i + 1}`,
							stream(drawText(secret), formEntries),
						]),
					),
					...Object.fromEntries(
						SECRETS.map((_, i) => [
							`Obal${i + 1}`,
							stream(`/X${i + 1} Do`, formEntries),
						]),
					),
				},
			},
			content: (i) => `/Obal${i + 1} Do`,
		}),
	],
	[
		"výplně vzorem",
		(stream) => ({
			resources: {
				ColorSpace: { Cs1: ["Pattern"] },
				Pattern: Object.fromEntries(
					SECRETS.map((secret, i) => [
						`P${i + 1}`,
						stream(drawText(secret), {
							PatternType: 1,
							PaintType: 1,
							TilingType: 1,
							BBox: [0, 0, 100, 100],
							XStep: 100,
							YStep: 100,
							Resources: { Font: { F1: HELVETICA } },
						}),
					]),
				),
			},
			content: (i) => `/Pattern cs /P${i + 1} scn 0 0 200 200 re f`,
		}),
	],
	[
		"průhlednost podle objektu",
		(stream) => ({
			resources: {
				ExtGState: Object.fromEntries(
					Object.entries(secretForms(stream)).map(([key, form]) => [
						`G${key}`,
						{ SMask: { Type: "Mask", S: "Luminosity", G: form } },
					]),
				),
			},
			content: (i) => `q /GX${i + 1} gs 0 0 200 200 re f Q`,
		}),
	],
	[
		"písma ze samých kreseb",
		(stream) => ({
			resources: {
				Font: Object.fromEntries(
					SECRETS.map((secret, i) => [
						`T${i + 1}`,
						{
							Type: "Font",
							Subtype: "Type3",
							FontBBox: [0, 0, 1000, 1000],
							FontMatrix: [0.001, 0, 0, 0.001, 0, 0],
							CharProcs: {
								a: stream(`1000 0 d0 0 0 500 500 re f % ${secret}`),
							},
							Encoding: { Type: "Encoding", Differences: [97, "a"] },
							FirstChar: 97,
							LastChar: 97,
							Widths: [1000],
							Resources: {},
						},
					]),
				),
			},
			content: (i) => `BT /T${i + 1} 20 Tf 10 10 Td (a) Tj ET`,
		}),
	],
	[
		"popisky textu",
		() => ({
			resources: {
				Font: { F1: HELVETICA },
				Properties: Object.fromEntries(
					SECRETS.map((secret, i) => [
						`MC${i + 1}`,
						{ ActualText: PDFString.of(secret) },
					]),
				),
			},
			content: (i) => `/Span /MC${i + 1} BDC ${drawText("Popis")} EMC`,
		}),
	],
	[
		"jména zapsaná různě",
		(stream) => ({
			resources: { XObject: secretForms(stream) },
			content: (i) => `/#58#3${i + 1} Do`,
		}),
	],
];

describe("ze společného seznamu zůstane jen to, co zbylé stránky kreslí (Z-032)", () => {
	for (const [title, build, inherited] of LISTS) {
		it(`po smazání stránky: ${title}`, async () => {
			const bytes = await sharedList(build, inherited);
			assert.deepEqual(await foundIn(bytes, SECRETS), SECRETS);
			const without = await saved(await deletePages(bytes, [1]));
			assert.deepEqual(await foundIn(without, SECRETS), ["TAJNE1", "TAJNE3"]);
			const [first, , third] = await drawings(bytes);
			assert.deepEqual(await drawings(without), [first, third]);
		});

		it(`ve vyjmuté stránce: ${title}`, async () => {
			const bytes = await sharedList(build, inherited);
			const extracted = await saved(await extractPages(bytes, [1]));
			assert.deepEqual(await foundIn(extracted, SECRETS), ["TAJNE2"]);
			const [, second] = await drawings(bytes);
			assert.deepEqual(await drawings(extracted), [second]);
		});
	}

	it("po smazání vložené stránky z ní nic nezůstane", async () => {
		const [, build] = LISTS[0] ?? [];
		assert.ok(build);
		const doc = await PDFDocument.create();
		doc.addPage([200, 200]);
		const inserted = value(
			await insertPages(await doc.save(), [await sharedList(build)], 1),
		);
		assert.deepEqual(await foundIn(inserted, SECRETS), SECRETS);
		const without = await saved(await deletePages(inserted, [2, 3]));
		assert.deepEqual(await foundIn(without, SECRETS), ["TAJNE1"]);
	});

	it("objekt, který kreslí jen poznámka na zbylé stránce, zůstane", async () => {
		const build = (withList: boolean) =>
			sharedList((stream, doc) => {
				const resources = { XObject: secretForms(stream) };
				const appearance = stream("/X3 Do", {
					...formEntries,
					...(withList ? { Resources: resources } : {}),
				});
				// The pages don't exist yet; the annotation gets it from here.
				doc.catalog.set(name("Zkouska"), appearance);
				return { resources, content: () => "/X1 Do" };
			});
		for (const withList of [true, false]) {
			const doc = await PDFDocument.load(await build(withList));
			const appearance = doc.catalog.get(name("Zkouska"));
			assert.ok(appearance);
			doc.catalog.delete(name("Zkouska"));
			doc.getPage(0).node.set(
				name("Annots"),
				doc.context.obj([
					doc.context.register(
						doc.context.obj({
							Type: "Annot",
							Subtype: "Stamp",
							Rect: [0, 0, 300, 300],
							AP: { N: { Zapnuto: appearance } },
							AS: "Zapnuto",
						}),
					),
				]),
			);
			const bytes = await doc.save();
			const without = await saved(await deletePages(bytes, [1]));
			assert.deepEqual(await foundIn(without, SECRETS), ["TAJNE1", "TAJNE3"]);
			const [first, , third] = await drawings(bytes);
			assert.deepEqual(await drawings(without), [first, third]);
		}
	});

	it("když obsah zbylé stránky nejde přečíst, její seznam zůstane celý", async () => {
		const doc = await PDFDocument.load(
			await sharedList((stream) => ({
				resources: { XObject: secretForms(stream) },
				content: (i) => `/X${i + 1} Do`,
			})),
		);
		const unreadable = doc.context.stream("nečitelné", {
			Filter: "NeznamaKomprese",
		});
		doc.getPage(0).node.set(name("Contents"), doc.context.register(unreadable));
		const without = await saved(await deletePages(await doc.save(), [1]));
		const names = (await PDFDocument.load(without)).getPages().map((page) =>
			page.node
				.Resources()
				?.lookup(name("XObject"), PDFDict)
				.keys()
				.map((key) => key.decodeText()),
		);
		assert.deepEqual(names, [["X1", "X2", "X3"], ["X3"]]);
	});

	it("výchozí barvy, které stránka nejmenuje, zůstanou", async () => {
		const bytes = await sharedList((stream) => ({
			resources: {
				ColorSpace: { DefaultGray: ["CalGray", { WhitePoint: [1, 1, 1] }] },
				XObject: secretForms(stream),
			},
			content: (i) => `/X${i + 1} Do`,
		}));
		const without = await saved(await deletePages(bytes, [1]));
		assert.deepEqual(await foundIn(without, ["DefaultGray"]), ["DefaultGray"]);
	});

	it("objekt, který kreslí sám sebe, úpravu nezastaví", async () => {
		const bytes = await sharedList((_, doc) => {
			const ref = doc.context.nextRef();
			const resources = { XObject: { X1: ref } };
			doc.context.assign(
				ref,
				doc.context.stream("/X1 Do", { ...formEntries, Resources: resources }),
			);
			return { resources, content: () => "/X1 Do" };
		});
		value(await deletePages(bytes, [1]));
		value(await extractPages(bytes, [1]));
	});

	for (const file of [
		DATA_FILES.czech,
		DATA_FILES.textEdit,
		DATA_FILES.nested,
		DATA_FILES.oddlyWritten,
		DATA_FILES.signed,
		DATA_FILES.contents,
		DATA_FILES.lineParts,
	]) {
		it(`zbylé stránky se po smazání kreslí stejně (${file})`, async () => {
			const bytes = await dataFile(file);
			const original = await drawings(bytes);
			// Only a document with more pages can lose one.
			const padded = value(await insertPages(bytes, [bytes], 0));
			for (const gone of original.keys()) {
				const without = value(await deletePages(padded, [gone]));
				assert.deepEqual(
					(await drawings(without)).map((page) => ({
						...page,
						annotations: 0,
					})),
					[...original, ...original]
						.toSpliced(gone, 1)
						.map((page) => ({ ...page, annotations: 0 })),
				);
			}
		});
	}
});

/** An element of the document's structure, with its reference to the parent. */
interface Element {
	readonly S: string;
	readonly T?: string;
	readonly Alt?: string;
	readonly ActualText?: string;
	readonly ID?: string;
	/** Index of the page the element says it lies on. */
	readonly page?: number;
	/** Elements in it; [page, id] = a marked text of that page. */
	readonly kids?: ReadonlyArray<Element | readonly [number, number] | number>;
}

/** Three pages with marked texts 0 and 1 and the given structure. */
async function tagged(structure: readonly Element[]): Promise<Uint8Array> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	const { context } = doc;
	const marks: Array<[number, number, PDFRef]> = [];
	const ids: Array<[string, PDFRef]> = [];
	for (let i = 0; i < 3; i++) {
		const page = doc.addPage([300, 300]);
		page.node.set(name("StructParents"), context.obj(i));
		page.node.set(name("Resources"), context.obj({ Font: { F1: HELVETICA } }));
		const text = [0, 1].map(
			(id) =>
				`/P <</MCID ${id}>> BDC BT /F1 12 Tf 20 ${200 - 50 * id} Td (Strana ${i}${id}) Tj ET EMC`,
		);
		page.node.set(
			name("Contents"),
			context.register(context.stream(text.join("\n"))),
		);
	}
	const root = context.nextRef();
	const register = (element: Element, parent: PDFRef): PDFRef => {
		const ref = context.nextRef();
		const dict = context.obj({ Type: "StructElem", S: element.S, P: parent });
		for (const key of ["T", "Alt", "ActualText", "ID"] as const) {
			const text = element[key];
			if (text !== undefined) {
				dict.set(name(key), PDFString.of(text));
			}
		}
		if (element.page !== undefined) {
			dict.set(name("Pg"), doc.getPage(element.page).ref);
		}
		if (element.ID !== undefined) {
			ids.push([element.ID, ref]);
		}
		if (element.kids !== undefined) {
			const kids = element.kids.map((kid) => {
				if (typeof kid === "number") {
					marks.push([element.page ?? 0, kid, ref]);
					return context.obj(kid);
				}
				if (!("S" in kid)) {
					marks.push([kid[0], kid[1], ref]);
					return context.obj({
						Type: "MCR",
						Pg: doc.getPage(kid[0]).ref,
						MCID: kid[1],
					});
				}
				return register(kid, ref);
			});
			const [only] = kids;
			dict.set(
				name("K"),
				kids.length === 1 && only !== undefined ? only : context.obj(kids),
			);
		}
		context.assign(ref, dict);
		return ref;
	};
	const kids = structure.map((element) => register(element, root));
	const [onlyKid] = kids;
	const numbers = [0, 1, 2].flatMap((page) => [
		page,
		[0, 1].map((id) => {
			const mark = marks.find(([p, m]) => p === page && m === id);
			return mark?.[2] ?? context.obj(null);
		}),
	]);
	context.assign(
		root,
		context.obj({
			Type: "StructTreeRoot",
			K: kids.length === 1 && onlyKid !== undefined ? onlyKid : kids,
			ParentTree: {
				Kids: [
					context.register(context.obj({ Limits: [0, 2], Nums: numbers })),
				],
			},
			IDTree: { Names: ids.flatMap(([id, ref]) => [PDFString.of(id), ref]) },
		}),
	);
	doc.catalog.set(name("StructTreeRoot"), root);
	return doc.save();
}

/** The structure of each page as a reader sees it (through pdf.js). */
async function structures(bytes: Uint8Array): Promise<string[]> {
	const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
	try {
		const doc = await task.promise;
		const trees: string[] = [];
		for (let i = 1; i <= doc.numPages; i++) {
			const tree = await (await doc.getPage(i)).getStructTree();
			// Marked texts have the number of their page object in the name.
			trees.push(JSON.stringify(tree).replace(/"id":"[^"]*_mc/g, '"id":"mc'));
		}
		return trees;
	} finally {
		await task.destroy();
	}
}

/** The structure as "S(T)[kids]"; numbers = marked texts. */
async function outline(bytes: Uint8Array): Promise<string> {
	const doc = await PDFDocument.load(bytes);
	const pages = doc.getPages().map((page) => page.ref);
	const describeKid = (value: PDFObject | undefined): string => {
		const kid = doc.context.lookup(value);
		if (!(kid instanceof PDFDict)) {
			return kid === undefined ? "chybí" : kid.toString();
		}
		if (kid.has(name("MCID"))) {
			const page = kid.get(name("Pg"));
			return `${page instanceof PDFRef ? pages.indexOf(page) : -1}:${kid.get(name("MCID"))}`;
		}
		const title = kid.lookup(name("T"));
		const label = title instanceof PDFString ? `(${title.asString()})` : "";
		const kids = kid.lookup(name("K"));
		const items =
			kids instanceof PDFArray ? kids.asArray() : [kid.get(name("K"))];
		const inside = items
			.filter((item) => item !== undefined)
			.map(describeKid)
			.join(" ");
		return `${kid.get(name("S"))?.toString().slice(1) ?? ""}${label}[${inside}]`;
	};
	return describeKid(doc.catalog.get(name("StructTreeRoot")));
}

describe("struktura dokumentu po smazání stránky (Z-032)", () => {
	it("části smazané stránky zmizí i s popisky, ostatní zůstanou", async () => {
		const bytes = await tagged([
			{
				S: "Document",
				kids: [
					{ S: "H1", T: "nadpis0", page: 0, kids: [0] },
					{
						S: "Figure",
						T: "nadpis1",
						Alt: "TAJNYPOPIS",
						ID: "TAJNEID",
						page: 1,
						kids: [0],
					},
					{ S: "P", T: "text1", ActualText: "TAJNYTEXT", page: 1, kids: [1] },
					{ S: "P", T: "text2", Alt: "popis2", page: 2, kids: [0, 1] },
				],
			},
		]);
		const without = await saved(await deletePages(bytes, [1]));
		assert.equal(
			await outline(without),
			"[Document[H1(nadpis0)[0] P(text2)[0 1]]]",
		);
		assert.deepEqual(
			await foundIn(without, [
				"TAJNYPOPIS",
				"TAJNEID",
				"TAJNYTEXT",
				"nadpis1",
				"nadpis0",
				"popis2",
			]),
			["nadpis0", "popis2"],
		);
		const [first, , third] = await structures(bytes);
		assert.match(first ?? "", /"role":"H1"/);
		assert.match(third ?? "", /"alt":"popis2"/);
		assert.deepEqual(await structures(without), [first, third]);
	});

	it("část přes dvě stránky zůstane jen se svou zbylou polovinou a bez popisku celku", async () => {
		const bytes = await tagged([
			{
				S: "Document",
				Alt: "TAJNYPOPIS",
				kids: [
					{
						S: "P",
						T: "pres",
						ActualText: "TAJNYTEXT",
						page: 0,
						kids: [1, [1, 0]],
					},
					{ S: "P", T: "dalsi", Alt: "popis", page: 2, kids: [0] },
				],
			},
		]);
		const kept = await saved(await deletePages(bytes, [1]));
		assert.equal(await outline(kept), "[Document[P(pres)[1] P(dalsi)[0]]]");
		assert.deepEqual(
			await foundIn(kept, ["TAJNYPOPIS", "TAJNYTEXT", "popis)"]),
			["popis)"],
		);
		// The page the element names itself: its own marks go, the other's stay.
		const other = await saved(await deletePages(bytes, [0]));
		assert.equal(await outline(other), "[Document[P(pres)[0:0] P(dalsi)[0]]]");
	});

	it("s posledním obsahem zmizí i tabulka s prázdnými buňkami", async () => {
		const bytes = await tagged([
			{
				S: "Table",
				T: "tabulka",
				kids: [
					{
						S: "TR",
						kids: [
							{ S: "TD", page: 1, kids: [0] },
							{ S: "TD", T: "prazdna" },
						],
					},
				],
			},
			{
				S: "TR",
				T: "zbyla",
				page: 2,
				kids: [
					0,
					{ S: "TD", T: "prazdna2" },
					{ S: "TD", T: "smazana", page: 1 },
				],
			},
		]);
		const without = await saved(await deletePages(bytes, [1]));
		assert.equal(await outline(without), "[TR(zbyla)[0 TD(prazdna2)[]]]");
	});

	it("odkaz ze struktury na obrázek smazané stránky ho v souboru neudrží", async () => {
		const doc = await PDFDocument.load(
			await tagged([{ S: "P", page: 0, kids: [0] }]),
		);
		const { context } = doc;
		const root = doc.catalog.lookup(name("StructTreeRoot"), PDFDict);
		const image = context.register(
			context.stream("TAJNYOBRAZEK", { Subtype: "Image" }),
		);
		const figure = context.obj({
			S: "Figure",
			P: doc.catalog.get(name("StructTreeRoot")),
			K: { Type: "OBJR", Pg: doc.getPage(1).ref, Obj: image },
		});
		root.set(
			name("K"),
			context.obj([root.get(name("K")) ?? null, context.register(figure)]),
		);
		const without = await saved(await deletePages(await doc.save(), [1]));
		assert.deepEqual(await foundIn(without, ["TAJNYOBRAZEK"]), []);
		assert.equal(await outline(without), "[P[0]]");
	});

	it("popisky zbylých stránek dál patří ke svým textům", async () => {
		const bytes = await tagged([
			{ S: "P", T: "a", page: 0, kids: [0] },
			{ S: "P", T: "b", page: 1, kids: [0] },
			{ S: "P", T: "c", page: 2, kids: [1] },
		]);
		const doc = await PDFDocument.load(
			await saved(await deletePages(bytes, [1])),
		);
		const root = doc.catalog.lookup(name("StructTreeRoot"), PDFDict);
		const [kid] = root
			.lookup(name("ParentTree"), PDFDict)
			.lookup(name("Kids"), PDFArray)
			.asArray();
		const numbers = doc.context
			.lookup(kid, PDFDict)
			.lookup(name("Nums"), PDFArray);
		const titles = [];
		for (let i = 0; i < numbers.size(); i += 2) {
			const items = numbers.lookup(i + 1, PDFArray).asArray();
			titles.push(
				`${numbers.get(i)}: ${items
					.map((item) => {
						const element = doc.context.lookup(item);
						return element instanceof PDFDict
							? element.lookup(name("T"), PDFString).asString()
							: "–";
					})
					.join(" ")}`,
			);
		}
		assert.deepEqual(titles, ["0: a –", "2: – c"]);
	});

	it("struktura zapsaná do kruhu nebo velmi hluboko úpravu nezastaví", async () => {
		const doc = await PDFDocument.load(
			await tagged([{ S: "P", page: 0, kids: [0] }]),
		);
		const { context } = doc;
		const root = doc.catalog.lookup(name("StructTreeRoot"), PDFDict);
		const kids = context.obj([root.get(name("K")) ?? null]);
		root.set(name("K"), kids);
		const cyclic = context.nextRef();
		context.assign(cyclic, context.obj({ S: "Div", K: [cyclic] }));
		kids.push(cyclic);
		let deep = context.obj({ S: "P", T: PDFString.of("dno"), K: 0 });
		deep.set(name("Pg"), doc.getPage(1).ref);
		for (let i = 0; i < 3_000; i++) {
			deep = context.obj({ S: "Div", K: context.register(deep) });
		}
		kids.push(context.register(deep));
		const without = await saved(await deletePages(await doc.save(), [1]));
		assert.deepEqual(await foundIn(without, ["dno"]), []);
	});
});

describe("formulář XFA po smazání stránky (Z-032)", () => {
	it("hodnoty z XFA v souboru nezůstanou, pole zbylých stránek ano", async () => {
		const doc = await PDFDocument.create();
		const form = doc.getForm();
		for (const secret of SECRETS) {
			const page = doc.addPage([300, 300]);
			const field = form.createTextField(`pole-${secret}`);
			field.setText(secret);
			field.addToPage(page, { x: 20, y: 20, width: 100, height: 20 });
		}
		// Added only now: pdf-lib removes it when it creates fields.
		const withXfa = await PDFDocument.load(await doc.save());
		const { catalog, context } = withXfa;
		const data = context.register(
			context.stream(`<data>${SECRETS.join(" ")}</data>`),
		);
		catalog
			.lookup(name("AcroForm"), PDFDict)
			.set(name("XFA"), context.obj([PDFString.of("datasets"), data]));
		catalog.set(name("NeedsRendering"), context.obj(true));
		const without = await saved(await deletePages(await withXfa.save(), [1]));
		assert.deepEqual(await foundIn(without, SECRETS), ["TAJNE1", "TAJNE3"]);
		const result = await PDFDocument.load(without);
		const fields = result.catalog.lookup(name("AcroForm"), PDFDict);
		assert.equal(fields.has(name("XFA")), false);
		assert.equal(result.catalog.has(name("NeedsRendering")), false);
		assert.equal(fields.lookup(name("Fields"), PDFArray).size(), 2);
	});
});
