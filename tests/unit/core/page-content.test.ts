// What belongs to a page and what doesn't (independent review 2026-12-23):
// pages left out must not stay hidden in the file, links lead to the right
// page, and a page keeps its size, rotation and fonts wherever it is placed.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	type PDFObject,
	PDFPageLeaf,
	PDFPageTree,
	PDFRawStream,
	PDFRef,
	PDFString,
	StandardFonts,
} from "@cantoo/pdf-lib";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readImageInfo } from "../../../src/core/images/image-info.ts";
import {
	insertImagePages,
	type PageImage,
	placeImage,
} from "../../../src/core/images/image-pages.ts";
import {
	deletePages,
	extractPages,
	insertPages,
	movePages,
} from "../../../src/core/pdf-editing.ts";
import { withoutUnusedObjects } from "../../../src/core/unused-objects.ts";
import { DATA_FILES } from "../../data/test-data.ts";
import { pngImage } from "../../support/png.ts";
import { dataFile, pdfJsText, value } from "../text/helpers.ts";

type Entry = string | number | PDFObject | Entries | Entry[];
interface Entries {
	[key: string]: Entry;
}

const name = (text: string): PDFName => PDFName.of(text);
const PAGES = ["PRVNI", "DRUHA", "TRETI"];

/** Three pages with the texts of PAGES, changed by `setup`. */
async function threePages(
	setup: (doc: PDFDocument) => void = () => undefined,
): Promise<Uint8Array> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	const font = await doc.embedFont(StandardFonts.Helvetica);
	for (const text of PAGES) {
		doc
			.addPage([400, 400])
			.drawText(`${text} STRANA`, { x: 50, y: 300, size: 12, font });
	}
	setup(doc);
	return doc.save();
}

type Target = (doc: PDFDocument, to: number) => Entries;

/** Ways a link may give its target page. */
const LINKS: ReadonlyArray<readonly [string, Target]> = [
	["cíl přímo u odkazu", (doc, to) => ({ Dest: [doc.getPage(to).ref, "Fit"] })],
	[
		"akce GoTo",
		(doc, to) => ({ A: { S: "GoTo", D: [doc.getPage(to).ref, "Fit"] } }),
	],
	[
		"akce GoTo jako samostatný objekt",
		(doc, to) => ({
			A: doc.context.register(
				doc.context.obj({ S: "GoTo", D: [doc.getPage(to).ref, "Fit"] }),
			),
		}),
	],
	[
		"pojmenovaný cíl ve stromu jmen",
		(doc, to) => {
			const kid = doc.context.register(
				doc.context.obj({
					Limits: [PDFString.of("kapitola"), PDFString.of("kapitola")],
					Names: [
						PDFString.of("kapitola"),
						{ D: [doc.getPage(to).ref, "Fit"] },
					],
				}),
			);
			doc.catalog.set(
				name("Names"),
				doc.context.obj({ Dests: { Kids: [kid] } }),
			);
			return { Dest: PDFString.of("kapitola") };
		},
	],
	[
		"pojmenovaný cíl ve starším slovníku",
		(doc, to) => {
			doc.catalog.set(
				name("Dests"),
				doc.context.obj({ kapitola: [doc.getPage(to).ref, "Fit"] }),
			);
			return { A: { S: "GoTo", D: "kapitola" } };
		},
	],
];

function addLink(doc: PDFDocument, from: number, target: Entries): void {
	const link = doc.context.obj({
		Type: "Annot",
		Subtype: "Link",
		Rect: [50, 290, 150, 310],
		...target,
	});
	doc
		.getPage(from)
		.node.set(name("Annots"), doc.context.obj([doc.context.register(link)]));
}

const linked = (target: Target, from = 0, to = 1): Promise<Uint8Array> =>
	threePages((doc) => addLink(doc, from, target(doc, to)));

/** Everything written in the file, also what no page shows. */
async function wholeFile(
	bytes: Uint8Array,
): Promise<{ text: string; pages: number }> {
	const doc = await PDFDocument.load(bytes, { updateMetadata: false });
	let text = "";
	let pages = 0;
	for (const [, object] of doc.context.enumerateIndirectObjects()) {
		const dict = object instanceof PDFRawStream ? object.dict : object;
		if (dict instanceof PDFDict && dict.get(name("Type")) === name("Page")) {
			pages++;
		}
		text += `${dict.toString()}\n`;
		if (object instanceof PDFRawStream) {
			text += Buffer.from(decodePDFRawStream(object).decode()).toString(
				"latin1",
			);
		}
	}
	return { text: text.toLowerCase(), pages };
}

/** Which of the texts are in the file, written directly or as hex strings. */
async function foundIn(
	bytes: Uint8Array,
	texts: readonly string[],
): Promise<string[]> {
	const file = await wholeFile(bytes);
	const forms = (text: string): string[] => [
		text.toLowerCase(),
		Buffer.from(text, "latin1").toString("hex"),
		PDFHexString.fromText(text).asString().toLowerCase(),
	];
	return texts.filter((text) => forms(text).some((f) => file.text.includes(f)));
}

/** The file as the app writes it to disk. */
const saved = async (
	result: Parameters<typeof value<Uint8Array>>[0],
): Promise<Uint8Array> => value(await withoutUnusedObjects(value(result)));

async function inPdfJs<T>(
	bytes: Uint8Array,
	read: (doc: PDFDocumentProxy) => Promise<T>,
): Promise<T> {
	const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
	try {
		return await read(await task.promise);
	} finally {
		await task.destroy();
	}
}

/** Index of the page the first link of the page leads to; null = nowhere. */
const linkTarget = (bytes: Uint8Array, page: number): Promise<number | null> =>
	inPdfJs(bytes, async (doc) => {
		const [link] = await (await doc.getPage(page + 1)).getAnnotations();
		assert.ok(link, "stránka má odkaz");
		const dest =
			typeof link.dest === "string"
				? await doc.getDestination(link.dest)
				: link.dest;
		return Array.isArray(dest) ? doc.getPageIndex(dest[0]) : null;
	});

/** A form with one field per page, "form.pole1" = "TAJNYUDAJ1"… */
const FIELD_VALUES = ["TAJNYUDAJ1", "TAJNYUDAJ2", "TAJNYUDAJ3"];
const formPages = (
	setup: (doc: PDFDocument) => void = () => undefined,
): Promise<Uint8Array> =>
	threePages((doc) => {
		const form = doc.getForm();
		for (const [i, page] of doc.getPages().entries()) {
			const field = form.createTextField(`form.pole${i + 1}`);
			field.setText(FIELD_VALUES[i]);
			field.addToPage(page, { x: 50, y: 200, width: 100, height: 20 });
		}
		setup(doc);
	});

describe("vyjmutí a rozdělení: v souboru jsou jen vybrané stránky", () => {
	for (const [title, target] of LINKS) {
		it(`odkaz na nevybranou stránku ji nevezme s sebou (${title})`, async () => {
			const bytes = await linked(target);
			assert.equal(await linkTarget(bytes, 0), 1);
			const extracted = await saved(await extractPages(bytes, [0]));
			assert.equal((await wholeFile(extracted)).pages, 1);
			assert.deepEqual(await foundIn(extracted, PAGES), ["PRVNI"]);
			assert.equal(await linkTarget(extracted, 0), null);
		});

		it(`odkaz mezi vybranými stránkami vede na správnou (${title})`, async () => {
			const bytes = await linked(target, 0, 2);
			const extracted = await saved(await extractPages(bytes, [0, 2]));
			assert.equal(await linkTarget(extracted, 0), 1);
			assert.equal((await wholeFile(extracted)).pages, 2);
			const reversed = await saved(await extractPages(bytes, [2, 0]));
			assert.equal(await linkTarget(reversed, 1), 0);
		});
	}

	it("obsah s odkazy na všechny stránky se vyjme jako jedna stránka", async () => {
		const doc = await PDFDocument.create();
		const pages = Array.from({ length: 30 }, () => doc.addPage([200, 200]));
		const links = pages.map((page) =>
			doc.context.register(
				doc.context.obj({
					Type: "Annot",
					Subtype: "Link",
					Rect: [0, 0, 10, 10],
					A: { S: "GoTo", D: [page.ref, "Fit"] },
				}),
			),
		);
		doc.getPage(0).node.set(name("Annots"), doc.context.obj(links));
		const extracted = await saved(await extractPages(await doc.save(), [0]));
		assert.equal((await wholeFile(extracted)).pages, 1);
	});

	it("hodnoty polí formuláře z ostatních stránek v souboru nejsou, vlastní ano", async () => {
		const bytes = await formPages();
		const extracted = await saved(await extractPages(bytes, [1]));
		assert.deepEqual(await foundIn(extracted, FIELD_VALUES), ["TAJNYUDAJ2"]);
		assert.equal((await wholeFile(extracted)).pages, 1);
		const [field] = await inPdfJs(extracted, async (doc) =>
			(await doc.getPage(1)).getAnnotations(),
		);
		assert.equal(field?.fieldName, "form.pole2");
		assert.equal(field?.fieldValue, "TAJNYUDAJ2");
	});

	it("dvakrát vybraná stránka je v souboru dvakrát", async () => {
		const extracted = await saved(
			await extractPages(await threePages(), [1, 1]),
		);
		assert.match(await pdfJsText(extracted, 1), /DRUHA/);
		assert.match(await pdfJsText(extracted, 2), /DRUHA/);
		assert.equal((await wholeFile(extracted)).pages, 2);
	});

	it("program do souboru nezapíše sebe ani datum", async () => {
		const extracted = value(await extractPages(await threePages(), [0]));
		const doc = await PDFDocument.load(extracted, { updateMetadata: false });
		assert.equal(doc.getProducer(), undefined);
		assert.equal(doc.getCreator(), undefined);
		assert.equal(doc.getCreationDate(), undefined);
		assert.equal(doc.getModificationDate(), undefined);
	});

	it("neobvyklá jména písem nic neodstraní (FT, SD, Dest, B, Kids)", async () => {
		const names = ["FT", "SD", "Dest", "B", "Kids", "D", "A"];
		const doc = await PDFDocument.create();
		const font = await doc.embedFont(StandardFonts.Helvetica);
		await doc.flush();
		const page = doc.addPage([300, 300]);
		const fonts = doc.context.obj({ T: font.ref });
		for (const key of names) {
			fonts.set(name(key), font.ref);
		}
		page.node.set(
			name("Resources"),
			doc.context.register(
				doc.context.obj({ Font: doc.context.register(fonts) }),
			),
		);
		const extracted = value(await extractPages(await doc.save(), [0]));
		const copy = (await PDFDocument.load(extracted)).getPage(0);
		const copied = copy.node.Resources()?.lookup(name("Font"), PDFDict);
		assert.deepEqual(
			copied?.keys().map((key) => key.decodeText()),
			["T", ...names],
		);
	});

	it("chybějící objekt neposune ostatní položky seznamu", async () => {
		const bytes = await threePages((doc) => {
			doc
				.getPage(0)
				.node.set(name("Zkouska"), doc.context.obj([1, PDFRef.of(9999), 3]));
		});
		const extracted = value(await extractPages(bytes, [0]));
		const page = (await PDFDocument.load(extracted)).getPage(0);
		assert.equal(
			page.node.lookup(name("Zkouska"), PDFArray).toString(),
			"[ 1 null 3 ]",
		);
	});

	for (const file of [
		DATA_FILES.czech,
		DATA_FILES.textEdit,
		DATA_FILES.nested,
		DATA_FILES.oddlyWritten,
		DATA_FILES.scan,
		DATA_FILES.signed,
	]) {
		it(`vyjmuté stránky se kreslí stejně jako původní (${file})`, async () => {
			const bytes = await dataFile(file);
			const drawing = (data: Uint8Array) =>
				inPdfJs(data, async (doc) => {
					const pages = [];
					for (let i = 1; i <= doc.numPages; i++) {
						const page = await doc.getPage(i);
						const operators = await page.getOperatorList();
						const { items } = await page.getTextContent();
						pages.push({
							view: page.view,
							rotate: page.rotate,
							operators: operators.fnArray,
							text: items.map((item) => ("str" in item ? item.str : "")),
							annotations: (await page.getAnnotations()).length,
						});
					}
					return pages;
				});
			const original = await drawing(bytes);
			const extracted = value(await extractPages(bytes, [...original.keys()]));
			assert.deepEqual(await drawing(extracted), original);
		});
	}
});

describe("vložení PDF: odkazy a skrytý obsah", () => {
	for (const [title, target] of LINKS) {
		it(`odkaz vede na vloženou stránku a smazaná vložená stránka v souboru není (${title})`, async () => {
			const doc = await PDFDocument.create();
			doc.addPage([400, 400]);
			const inserted = value(
				await insertPages(await doc.save(), [await linked(target)], 1),
			);
			assert.equal(await linkTarget(inserted, 1), 2);
			assert.equal((await wholeFile(inserted)).pages, 4);
			const without = await saved(await deletePages(inserted, [2]));
			assert.deepEqual(await foundIn(without, PAGES), ["PRVNI", "TRETI"]);
			assert.equal((await wholeFile(without)).pages, 3);
		});
	}
});

describe("smazání stránky smaže i údaje jejího formuláře", () => {
	it("hodnota pole v souboru není, ostatní pole zůstanou", async () => {
		const without = await saved(await deletePages(await formPages(), [1]));
		assert.deepEqual(await foundIn(without, FIELD_VALUES), [
			"TAJNYUDAJ1",
			"TAJNYUDAJ3",
		]);
		const form = (await PDFDocument.load(without)).getForm();
		assert.deepEqual(
			form.getFields().map((field) => field.getName()),
			["form.pole1", "form.pole3"],
		);
	});

	it("s posledním polem zmizí i jeho skupina", async () => {
		const bytes = await formPages((doc) => {
			const field = doc.getForm().createTextField("rodne.cislo");
			field.setText("900101");
			field.addToPage(doc.getPage(2), { x: 50, y: 100 });
		});
		const without = await saved(await deletePages(bytes, [2]));
		assert.deepEqual(await foundIn(without, ["900101", "rodne", "cislo"]), []);
	});

	it("pole s políčkem i na jiné stránce zůstane", async () => {
		const bytes = await threePages((doc) => {
			const field = doc.getForm().createTextField("jmeno");
			field.setText("Klient A");
			field.addToPage(doc.getPage(0), { x: 50, y: 100 });
			field.addToPage(doc.getPage(1), { x: 50, y: 100 });
		});
		const without = await saved(await deletePages(bytes, [1]));
		const field = (await PDFDocument.load(without))
			.getForm()
			.getTextField("jmeno");
		assert.equal(field.getText(), "Klient A");
		assert.equal(field.acroField.getWidgets().length, 1);
	});

	it("smaže i políčko, které stránka sama neuvádí", async () => {
		const bytes = await formPages((doc) => {
			doc.getPage(1).node.delete(name("Annots"));
		});
		const without = await saved(await deletePages(bytes, [1]));
		assert.deepEqual(await foundIn(without, ["TAJNYUDAJ2"]), []);
	});

	it("políčko uvedené i na jiné stránce zůstane", async () => {
		const bytes = await formPages((doc) => {
			const annotations = doc.getPage(1).node.get(name("Annots"));
			assert.ok(annotations);
			doc.getPage(0).node.set(name("Annots"), annotations);
		});
		const without = await saved(await deletePages(bytes, [1]));
		const [field] = await inPdfJs(without, async (doc) =>
			(await doc.getPage(1)).getAnnotations(),
		);
		assert.equal(field?.fieldValue, "TAJNYUDAJ2");
	});
});

/**
 * Pages A1, A2 (300 × 400, Helvetica) and B1, B2 (600 × 200 with a smaller
 * visible part, rotated, Times). All of that only in the groups A and B.
 */
async function groupedPages(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const { context } = doc;
	const sans = await doc.embedFont(StandardFonts.Helvetica);
	const serif = await doc.embedFont(StandardFonts.TimesRoman);
	await doc.flush();
	const root = context.nextRef();
	const tree = (entries: Entries) =>
		PDFPageTree.fromMapWithContext(
			new Map(context.obj(entries).entries()),
			context,
		);
	const group = (texts: string[], own: Entries): PDFRef => {
		const ref = context.nextRef();
		const kids = texts.map((text) => {
			const content = `BT /F1 12 Tf 50 100 Td (${text}) Tj ET`;
			const page = PDFPageLeaf.fromMapWithContext(new Map(), context, false);
			page.set(name("Type"), name("Page"));
			page.set(name("Parent"), ref);
			page.set(name("Contents"), context.register(context.stream(content)));
			return context.register(page);
		});
		const entries = { Type: "Pages", Parent: root, Kids: kids, Count: 2 };
		context.assign(ref, tree({ ...entries, ...own }));
		return ref;
	};
	const kids = [
		group(["A1", "A2"], {
			MediaBox: [0, 0, 300, 400],
			Resources: { Font: { F1: sans.ref } },
		}),
		group(["B1", "B2"], {
			MediaBox: [0, 0, 600, 200],
			CropBox: [0, 0, 500, 150],
			Rotate: 90,
			Resources: { Font: { F1: serif.ref } },
		}),
	];
	context.assign(root, tree({ Type: "Pages", Kids: kids, Count: 4 }));
	doc.catalog.set(name("Pages"), root);
	return doc.save();
}

/** Text → size, rotation and font of the page. */
const looks = (bytes: Uint8Array): Promise<Array<[string, string]>> =>
	inPdfJs(bytes, async (doc) => {
		const found: Array<[string, string]> = [];
		for (let i = 1; i <= doc.numPages; i++) {
			const page = await doc.getPage(i);
			const { items, styles } = await page.getTextContent();
			const [item] = items;
			const font =
				item !== undefined && "fontName" in item
					? styles[item.fontName]?.fontFamily
					: "–";
			const text = items.map((each) => ("str" in each ? each.str : ""));
			found.push([
				text.join(""),
				`${page.view.join(" ")}, ${page.rotate}°, ${font}`,
			]);
		}
		return found;
	});

describe("stránka si drží velikost, otočení i písmo", () => {
	for (const [title, moved, target, order] of [
		["do skupiny s jinými vlastnostmi", [0], 3, ["A2", "B1", "A1", "B2"]],
		["na konec dokumentu", [0], 4, ["A2", "B1", "B2", "A1"]],
		["z konce na začátek", [3], 0, ["B2", "A1", "A2", "B1"]],
		["víc stránek najednou", [1, 2], 0, ["A2", "B1", "A1", "B2"]],
	] as const) {
		it(`po přesunu ${title}`, async () => {
			const bytes = await groupedPages();
			const original = new Map(await looks(bytes));
			assert.notEqual(original.get("A1"), original.get("B1"));
			const after = await looks(value(await movePages(bytes, moved, target)));
			assert.deepEqual(
				after.map(([text]) => text),
				order,
			);
			assert.deepEqual(new Map(after), original);
		});
	}

	it("po vložení PDF mezi otočené stránky", async () => {
		const bytes = await groupedPages();
		const plain = await threePages();
		const after = await looks(value(await insertPages(bytes, [plain], 3)));
		assert.deepEqual(after.slice(3, 6), await looks(plain));
		assert.deepEqual(
			[...after.slice(0, 3), ...after.slice(6)],
			await looks(bytes),
		);
	});

	it("po vložení obrázku mezi otočené stránky", async () => {
		const bytes = pngImage(40, 20, [200, 30, 30]);
		const info = value(readImageInfo(bytes, "obrazek.png"));
		const image: PageImage = {
			kind: "png",
			bytes,
			orientation: 1,
			placement: placeImage(info, "a4"),
		};
		const after = await looks(
			value(await insertImagePages(await groupedPages(), [image], 3)),
		);
		assert.match(after[3]?.[1] ?? "", /^0 0 841\.\d+ 595\.\d+, 0°/);
	});
});
