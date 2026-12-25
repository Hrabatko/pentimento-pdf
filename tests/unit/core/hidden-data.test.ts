// Removing hidden data (spec 021): descriptive data, attached files, scripts.
// What a reader would find is told by pdf.js, what stays written in the file by
// a search through all of it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNull,
	type PDFObject,
	PDFString,
} from "@cantoo/pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
	type HiddenData,
	withoutElements,
} from "../../../src/core/hidden-data.ts";
import {
	deletePages,
	findHiddenData,
	prepareForEditing,
	removeHiddenData,
} from "../../../src/core/pdf-editing.ts";
import { isPdfA } from "../../../src/core/pdfa.ts";
import { withoutUnusedObjects } from "../../../src/core/unused-objects.ts";
import {
	HIDDEN,
	PAGE_TEXT,
	type Parts,
	withHiddenData,
} from "../../support/hidden-data.ts";
import { pdfA } from "../../support/pdfa.ts";
import { unusedInFile } from "../../support/unused-in-file.ts";
import { foundIn, wholeFile } from "../../support/whole-file.ts";
import { pdfJsText, value } from "../text/helpers.ts";

const NOTHING: HiddenData = { properties: [], attachments: [], scripts: false };
const name = (text: string): PDFName => PDFName.of(text);

const PHOTOGRAPHER = "Autor Fotky";
const ALL_TEXTS = Object.values(HIDDEN).flat();

const cleaned = async (bytes: Uint8Array): Promise<Uint8Array> =>
	value(await removeHiddenData(bytes));
const found = async (bytes: Uint8Array): Promise<HiddenData> =>
	value(await findHiddenData(bytes));

/** What a reader (pdf.js) finds in the document besides its pages. */
async function inReader(bytes: Uint8Array): Promise<{
	attachments: string[];
	scripts: boolean;
	metadata: boolean;
	annotations: string[];
}> {
	const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
	try {
		const doc = await task.promise;
		const page = await doc.getPage(1);
		const annotations = await page.getAnnotations();
		const attachments = (await doc.getAttachments()) as unknown;
		return {
			attachments:
				attachments instanceof Map
					? [...attachments.keys()]
					: Object.keys(attachments ?? {}),
			scripts:
				(await doc.getJSActions()) !== null ||
				(await page.getJSActions()) !== null,
			metadata: (await doc.getMetadata()).metadata !== null,
			annotations: annotations.map(({ subtype }) => String(subtype)),
		};
	} finally {
		await task.destroy();
	}
}

/** A document with one page, changed by `change`. */
async function changed(
	change: (doc: PDFDocument) => void,
): Promise<Uint8Array> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	doc.addPage([200, 200]);
	change(doc);
	return doc.save();
}

const scriptIn = (doc: PDFDocument, next?: PDFObject): PDFDict => {
	const action = doc.context.obj({
		S: "JavaScript",
		JS: PDFString.of(HIDDEN.script),
	});
	if (next !== undefined) {
		action.set(name("Next"), next);
	}
	return action;
};

describe("odstranění skrytých údajů (021)", () => {
	it("řekne, co v dokumentu je, a nic v něm nezmění", async () => {
		const bytes = await (await withHiddenData()).save();
		const copy = Uint8Array.from(bytes);
		assert.deepEqual(await found(bytes), {
			properties: [
				"title",
				"author",
				"subject",
				"keywords",
				"creator",
				"producer",
				"created",
				"modified",
				"other",
			],
			attachments: HIDDEN.attachments,
			scripts: true,
		});
		assert.deepEqual(bytes, copy);
	});

	it("po odstranění není nic z toho v souboru, ani skryté", async () => {
		const bytes = await (await withHiddenData()).save();
		const before = await inReader(bytes);
		assert.equal(before.scripts, true);
		assert.equal(before.metadata, true);
		assert.ok(before.attachments.length > 0);
		assert.deepEqual(await foundIn(bytes, ALL_TEXTS), ALL_TEXTS);

		const result = await cleaned(bytes);
		assert.deepEqual(await found(result), NOTHING);
		assert.deepEqual(await foundIn(result, ALL_TEXTS), []);
		const { text } = await wholeFile(result);
		assert.doesNotMatch(text, /javascript|embeddedfile|filespec|pieceinfo/);
		assert.deepEqual(await inReader(result), {
			attachments: [],
			scripts: false,
			metadata: false,
			annotations: ["Text", "Link", "Link"],
		});
		// Also after what saving does with the document.
		const saved = value(await withoutUnusedObjects(result));
		assert.deepEqual(await foundIn(saved, ALL_TEXTS), []);
		assert.deepEqual(await unusedInFile(saved), []);
	});

	it("text, stránky, komentáře a odkazy na stránky zůstanou", async () => {
		const result = await cleaned(await (await withHiddenData()).save());
		for (const [index, text] of PAGE_TEXT.entries()) {
			assert.match(await pdfJsText(result, index + 1), new RegExp(text));
		}
		assert.deepEqual(await foundIn(result, ["Obycejny komentar"]), [
			"Obycejny komentar",
		]);
		const task = getDocument({ data: result, verbosity: 0 });
		try {
			const doc = await task.promise;
			const links = (await (await doc.getPage(1)).getAnnotations()).filter(
				({ subtype }) => subtype === "Link",
			);
			// The first one ran a script and then went to the second page.
			assert.equal(await doc.getPageIndex(links[0]?.dest?.[0]), 1);
			assert.equal(links[1]?.dest, undefined);
		} finally {
			await task.destroy();
		}
	});

	for (const [title, parts, expected] of [
		[
			"jen přílohy",
			{ attachments: true },
			{ ...NOTHING, attachments: HIDDEN.attachments },
		],
		["jen skripty", { scripts: true }, { ...NOTHING, scripts: true }],
		["nic", {}, NOTHING],
	] as const satisfies ReadonlyArray<readonly [string, Parts, HiddenData]>) {
		it(`dokument, který má ${title}`, async () => {
			const bytes = await (await withHiddenData(parts)).save();
			assert.deepEqual(await found(bytes), expected);
			assert.deepEqual(await found(await cleaned(bytes)), NOTHING);
		});
	}

	it("údaje jednoho obrázku a poznámky programu jsou „další údaje“", async () => {
		const picture = await changed((doc) => {
			const { context } = doc;
			const metadata = context.register(
				context.stream(`<x>${PHOTOGRAPHER}</x>`, {
					Type: "Metadata",
					Subtype: "XML",
				}),
			);
			const image = context.register(
				context.stream(new Uint8Array(3), {
					Type: "XObject",
					Subtype: "Image",
					Width: 1,
					Height: 1,
					ColorSpace: "DeviceRGB",
					BitsPerComponent: 8,
					Metadata: metadata,
				}),
			);
			doc.getPage(0).node.setXObject(name("Obr"), image);
		});
		assert.deepEqual(await found(picture), {
			...NOTHING,
			properties: ["other"],
		});
		const result = await cleaned(picture);
		assert.deepEqual(await foundIn(result, [PHOTOGRAPHER]), []);
		const page = (await PDFDocument.load(result)).getPage(0);
		const images = page.node.Resources()?.lookup(name("XObject"), PDFDict);
		assert.ok(images?.lookup(name("Obr")) !== undefined);
	});

	it("neobvyklá jména písem a obrázků nic neodstraní (AF, Metadata, JS)", async () => {
		const bytes = await changed((doc) => {
			const { context } = doc;
			const font = context.obj({
				Type: "Font",
				Subtype: "Type1",
				BaseFont: "Helvetica",
			});
			doc.getPage(0).node.set(
				name("Resources"),
				context.obj({
					Font: { AF: font, Metadata: font, PieceInfo: font, JS: font },
				}),
			);
		});
		assert.deepEqual(await found(bytes), NOTHING);
		const page = (await PDFDocument.load(await cleaned(bytes))).getPage(0);
		const fonts = page.node.Resources()?.lookup(name("Font"), PDFDict);
		assert.deepEqual(
			fonts?.keys().map((key) => key.decodeText()),
			["AF", "Metadata", "PieceInfo", "JS"],
		);
	});

	it("skripty v poli formuláře, záložce, přehrávání a mezi akcemi", async () => {
		const bytes = await changed((doc) => {
			const { context, catalog } = doc;
			const page = doc.getPage(0);
			const uri = (address: string): PDFDict =>
				context.obj({ S: "URI", URI: PDFString.of(address) });
			const field = context.register(
				context.obj({
					FT: "Tx",
					T: PDFString.of("castka"),
					V: PDFString.of("1500"),
					Type: "Annot",
					Subtype: "Widget",
					Rect: [10, 10, 60, 30],
					AA: { K: scriptIn(doc), C: scriptIn(doc) },
				}),
			);
			const link = context.obj({
				Type: "Annot",
				Subtype: "Link",
				Rect: [10, 50, 60, 70],
				A: scriptIn(
					doc,
					context.obj([
						uri("https://example.com/1"),
						scriptIn(doc),
						uri("https://example.com/2"),
					]),
				),
			});
			const media = context.obj({
				Type: "Annot",
				Subtype: "Screen",
				Rect: [10, 80, 60, 90],
				A: { S: "Rendition", OP: 0, JS: PDFString.of(HIDDEN.script) },
			});
			page.node.set(name("Annots"), context.obj([field, link, media]));
			catalog.set(name("AcroForm"), context.obj({ Fields: [field] }));
			const bookmark = context.register(
				context.obj({ Title: PDFString.of("Kapitola"), A: scriptIn(doc) }),
			);
			catalog.set(
				name("Outlines"),
				context.obj({ First: bookmark, Last: bookmark, Count: 1 }),
			);
		});
		assert.deepEqual(await found(bytes), { ...NOTHING, scripts: true });
		const result = await cleaned(bytes);
		assert.deepEqual(await foundIn(result, [HIDDEN.script]), []);
		assert.deepEqual(await found(result), NOTHING);
		assert.deepEqual(
			await foundIn(result, ["castka", "1500", "Kapitola", "Rendition"]),
			["castka", "1500", "Kapitola", "Rendition"],
		);
		// Both addresses stay, in their order.
		const page = (await PDFDocument.load(result)).getPage(0);
		const link = page.node
			.lookup(name("Annots"), PDFArray)
			.lookup(1, PDFDict)
			.lookup(name("A"), PDFDict);
		assert.match(link.toString(), /example\.com\/1/);
		assert.match(
			link.lookup(name("Next"), PDFArray).toString(),
			/example\.com\/2/,
		);
	});

	it("skripty ve starším popisu formuláře (XFA), formulář zůstane", async () => {
		const packet = `<template><field name="castka"><event><script contentType="application/x-javascript">${HIDDEN.script}</script></event><value>1500</value></field></template>`;
		const info = `<x:xmpmeta xmlns:x="adobe:ns:meta/">${HIDDEN.author}</x:xmpmeta>`;
		for (const inParts of [false, true]) {
			const bytes = await changed((doc) => {
				const { context, catalog } = doc;
				const stream = (text: string): PDFObject =>
					context.register(context.flateStream(text));
				const xfa = inParts
					? context.obj([
							PDFString.of("template"),
							stream(packet),
							PDFString.of("xmpmeta"),
							stream(info),
						])
					: stream(packet + info);
				const form = context.obj({ Fields: [] });
				form.set(name("XFA"), xfa);
				catalog.set(name("AcroForm"), form);
			});
			assert.deepEqual(await found(bytes), {
				...NOTHING,
				properties: ["other"],
				scripts: true,
			});
			const result = await cleaned(bytes);
			assert.deepEqual(
				await foundIn(result, [HIDDEN.script, HIDDEN.author]),
				[],
			);
			const kept = '<field name="castka"><event></event><value>1500</value>';
			assert.deepEqual(await foundIn(result, [kept]), [kept]);
			assert.deepEqual(await found(result), NOTHING);
		}
	});

	it("skripty odkazující na sebe v kruhu a hluboko za sebou", async () => {
		const circle = await changed((doc) => {
			const action = scriptIn(doc);
			const ref = doc.context.register(action);
			action.set(name("Next"), ref);
			doc.catalog.set(name("OpenAction"), ref);
		});
		const chain = (fromEnd: boolean): Promise<Uint8Array> =>
			changed((doc) => {
				const refs = Array.from({ length: 5000 }, () => doc.context.nextRef());
				const order = fromEnd ? refs.toReversed() : refs;
				for (const [i, ref] of order.entries()) {
					doc.context.assign(ref, scriptIn(doc, order[i + 1]));
				}
				doc.catalog.set(name("OpenAction"), order[0] ?? PDFNull);
			});
		for (const bytes of [circle, await chain(false), await chain(true)]) {
			const start = performance.now();
			const result = await cleaned(bytes);
			// Took minutes when every script went through all that follow it.
			assert.ok(performance.now() - start < 3000);
			assert.deepEqual(await foundIn(result, [HIDDEN.script]), []);
		}
	});

	it("co v dokumentu zbylo ze starší verze souboru, se nehlásí", async () => {
		const bytes = await changed((doc) => {
			doc.context.register(scriptIn(doc, scriptIn(doc)));
		});
		assert.deepEqual(await found(bytes), NOTHING);
	});

	it("heslo zůstane a údaje v otevřeném dokumentu nejsou", async () => {
		const doc = await withHiddenData();
		doc.encrypt({ userPassword: "heslo123", ownerPassword: "heslo123" });
		const opened = value(await prepareForEditing(await doc.save(), "heslo123"));
		assert.equal(opened.wasEncrypted, true);
		const result = await cleaned(opened.bytes);
		assert.deepEqual(await foundIn(result, ALL_TEXTS), []);
		assert.match(await pdfJsText(result, 1), /Prvni strana/);
	});

	it("PDF/A přestane být PDF/A", async () => {
		const bytes = await pdfA({ part: 3, level: "B" });
		assert.equal(await isPdfA(bytes), true);
		assert.equal(await isPdfA(await cleaned(bytes)), false);
	});

	it("soubor, který nejde načíst, vrátí chybu", async () => {
		const bytes = new TextEncoder().encode("%PDF-1.7 nic");
		for (const result of [
			await findHiddenData(bytes),
			await removeHiddenData(bytes),
		]) {
			assert.deepEqual(result, { ok: false, error: "load-failed" });
		}
	});

	it("z XML se odstraní jen daný prvek", () => {
		for (const [xml, expected] of [
			["<a><script>1</script><b/></a>", "<a><b/></a>"],
			["<a><script/><x:script a='1'>2</x:script></a>", "<a></a>"],
			["<a><scripts>3</scripts></a>", "<a><scripts>3</scripts></a>"],
			["<a><script>4", "<a>"],
			["bez prvků", "bez prvků"],
		] as const) {
			assert.equal(withoutElements(xml, "script"), expected, xml);
		}
	});

	it("popisné údaje nepřidá ani smazání stránky", async () => {
		const result = await cleaned(await (await withHiddenData()).save());
		const deleted = value(await deletePages(result, [1]));
		assert.deepEqual(await found(deleted), NOTHING);
	});
});
