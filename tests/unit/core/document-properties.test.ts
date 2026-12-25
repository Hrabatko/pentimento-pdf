// What the document says about itself (spec 021): title, author, dates… The
// result of a change is read by pdf.js, not by the app's own code.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PDFDocument,
	PDFHexString,
	PDFName,
	type PDFObject,
	PDFString,
} from "@cantoo/pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
	changedItems,
	type DocumentProperties,
	parseDate,
} from "../../../src/core/document-properties.ts";
import {
	changeProperties,
	deletePages,
	extractPages,
	insertPages,
	movePages,
	prepareForEditing,
	readProperties,
	rotatePages,
} from "../../../src/core/pdf-editing.ts";
import { isPdfA } from "../../../src/core/pdfa.ts";
import {
	HIDDEN,
	setXmp,
	withHiddenData,
	xmpWith,
} from "../../support/hidden-data.ts";
import { pdfA } from "../../support/pdfa.ts";
import { foundIn } from "../../support/whole-file.ts";
import { pdfJsText, value } from "../text/helpers.ts";

const EMPTY = { title: "", author: "", subject: "", keywords: "" };
const DC = 'xmlns:dc="http://purl.org/dc/elements/1.1/"';
const PDF = 'xmlns:pdf="http://ns.adobe.com/pdf/1.3/"';

async function onePage(
	info: Readonly<Record<string, PDFObject>> = {},
	xmp?: string | Uint8Array,
): Promise<Uint8Array> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	doc.addPage([200, 200]);
	if (Object.keys(info).length > 0) {
		doc.context.trailerInfo.Info = doc.context.register(doc.context.obj(info));
	}
	if (xmp !== undefined) {
		setXmp(doc, xmp);
	}
	return doc.save();
}

const read = async (bytes: Uint8Array): Promise<DocumentProperties> =>
	value(await readProperties(bytes));

/** Items in both places, as pdf.js (Firefox) reads them. */
async function inPdfJs(bytes: Uint8Array): Promise<{
	info: Readonly<Record<string, unknown>>;
	xmp: ReadonlyMap<string, unknown>;
	raw: string | null;
}> {
	const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
	try {
		const { info, metadata } = await (await task.promise).getMetadata();
		const items = metadata === null ? [] : [...metadata];
		return {
			info: info as Readonly<Record<string, unknown>>,
			xmp: new Map(items as Array<[string, unknown]>),
			raw: metadata?.getRaw() ?? null,
		};
	} finally {
		await task.destroy();
	}
}

describe("čtení vlastností (021)", () => {
	it("z obou míst; když se liší, platí XMP", async () => {
		const properties = await read(await (await withHiddenData()).save());
		assert.deepEqual(
			{ ...properties, created: null, modified: null },
			{
				title: HIDDEN.title,
				author: HIDDEN.author,
				subject: HIDDEN.subject,
				keywords: HIDDEN.keywords,
				creator: HIDDEN.creator,
				producer: HIDDEN.producer,
				created: null,
				modified: null,
				pdfVersion: "1.7",
			},
		);
		assert.equal(
			properties.created?.date?.toISOString(),
			"2024-03-05T08:30:00.000Z",
		);
		assert.equal(
			properties.modified?.date?.toISOString(),
			"2024-03-06T12:00:00.000Z",
		);
	});

	it("dokument bez údajů má všechny prázdné", async () => {
		const { pdfVersion, ...properties } = await read(await onePage());
		assert.deepEqual(properties, {
			...EMPTY,
			creator: "",
			producer: "",
			created: null,
			modified: null,
		});
		assert.equal(pdfVersion, "1.7");
	});

	it("vyšší verze PDF zapsaná v katalogu platí, nižší ne", async () => {
		for (const [written, expected] of [
			["2.0", "2.0"],
			["1.4", "1.7"],
			["nesmysl", "1.7"],
		] as const) {
			const doc = await PDFDocument.load(await onePage());
			doc.catalog.set(PDFName.of("Version"), PDFName.of(written));
			assert.equal((await read(await doc.save())).pdfVersion, expected);
		}
	});

	it("české texty: UTF-16, UTF-8 (PDF 2.0) i nula na konci", async () => {
		const text = "Žluťoučký kůň";
		const utf8 = [...Buffer.from(`\ufeff${text}`, "utf8")]
			.map((byte) => byte.toString(16).padStart(2, "0"))
			.join("");
		const { title, author, subject } = await read(
			await onePage({
				Title: PDFHexString.fromText(text),
				Author: PDFHexString.of(utf8),
				Subject: PDFHexString.fromText(`${text}\0`),
			}),
		);
		assert.deepEqual([title, author, subject], [text, text, text]);
	});

	it("XMP psané různě: jiné předpony, atributy, víc autorů, jazyky", async () => {
		const xmp =
			xmpWith(`<rdf:Description rdf:about="" xmlns:a="http://purl.org/dc/elements/1.1/" xmlns:xap="http://ns.adobe.com/xap/1.0/" xap:CreatorTool='Program &quot;X&quot;'>
<!-- <a:title>poznámka</a:title> -->
<a:title><rdf:Alt><rdf:li xml:lang="en">Contract</rdf:li><rdf:li xml:lang="x-default">Smlouva &amp; dodatek &#269;. 1</rdf:li></rdf:Alt></a:title>
<a:creator><rdf:Seq><rdf:li>Osoba A</rdf:li><rdf:li>Osoba B</rdf:li></rdf:Seq></a:creator>
<a:subject><rdf:Bag><rdf:li>jedna</rdf:li><rdf:li>dva</rdf:li></rdf:Bag></a:subject>
<a:description><![CDATA[Předmět <1>]]></a:description>
</rdf:Description>`);
		const wide = Buffer.from(`\ufeff${xmp}`, "utf16le");
		for (const written of [xmp, wide, Buffer.from(wide).swap16()]) {
			const properties = await read(await onePage({}, written));
			assert.equal(properties.title, "Smlouva & dodatek č. 1");
			assert.equal(properties.author, "Osoba A; Osoba B");
			assert.equal(properties.keywords, "jedna; dva");
			assert.equal(properties.subject, "Předmět <1>");
			assert.equal(properties.creator, 'Program "X"');
		}
	});

	it("poškozené XMP se přeskočí a platí starší údaje", async () => {
		const title = `<dc:title ${DC}>Z XMP</dc:title>`;
		const description = `<rdf:Description rdf:about="">${title}</rdf:Description>`;
		assert.equal(
			(await read(await onePage({}, xmpWith(description)))).title,
			"Z XMP",
		);
		for (const damaged of [
			xmpWith(description).slice(0, -60),
			xmpWith(description.replace("</dc:title>", "")),
			xmpWith(description.replace('rdf:about=""', "rdf:about=")),
			xmpWith("<a>".repeat(100_000)),
			xmpWith("<a ".repeat(100_000)),
			"<!DOCTYPE x>",
			"",
		]) {
			const { title: found } = await read(
				await onePage({ Title: PDFString.of("Z Info") }, damaged),
			);
			assert.equal(found, "Z Info", damaged.slice(0, 200));
		}
	});

	it("co není text ani datum, se nepovažuje za údaj", async () => {
		const properties = await read(
			await onePage({
				Title: PDFName.of("Nazev"),
				CreationDate: PDFString.of("vcera"),
			}),
		);
		assert.equal(properties.title, "");
		assert.deepEqual(properties.created, { date: null, text: "vcera" });
	});
});

describe("datum v dokumentu (021)", () => {
	for (const [text, expected] of [
		["D:20240305093000+01'00'", "2024-03-05T08:30:00.000Z"],
		["D:20240305093000-05'30", "2024-03-05T15:00:00.000Z"],
		["D:20240305093000Z00'00'", "2024-03-05T09:30:00.000Z"],
		["20240305093000Z", "2024-03-05T09:30:00.000Z"],
		["2024-03-05T09:30:00.123+01:00", "2024-03-05T08:30:00.000Z"],
		["2024-03-05T09:30Z", "2024-03-05T09:30:00.000Z"],
	] as const) {
		it(text, () => {
			assert.equal(parseDate(text)?.toISOString(), expected);
		});
	}

	it("bez časového pásma je to místní čas, chybějící část začátek", () => {
		assert.deepEqual(
			parseDate("D:20240305093000"),
			new Date(2024, 2, 5, 9, 30, 0),
		);
		assert.deepEqual(parseDate("2024-03"), new Date(2024, 2, 1));
		assert.deepEqual(parseDate("2024"), new Date(2024, 0, 1));
	});

	it("nesmyslné datum není datum", () => {
		for (const text of [
			"",
			"vcera",
			"D:20241305",
			"D:20240230",
			"D:20240305250000",
		]) {
			assert.equal(parseDate(text), null, text);
		}
	});
});

describe("změna vlastností (021)", () => {
	it("zapíše se na obě místa a nic jiného se nezmění", async () => {
		const before = await (await withHiddenData()).save();
		const changes = {
			title: 'Dodatek <č. 1> & "nový"',
			keywords: "byt, nájem",
		};
		const bytes = value(await changeProperties(before, changes));
		const { info, xmp } = await inPdfJs(bytes);
		assert.equal(info["Title"], changes.title);
		assert.equal(info["Keywords"], changes.keywords);
		assert.equal(info["Author"], HIDDEN.author);
		assert.equal(info["ModDate"], "D:20240306120000Z");
		assert.equal(xmp.get("dc:title"), changes.title);
		assert.equal(xmp.get("pdf:keywords"), changes.keywords);
		assert.deepEqual(xmp.get("dc:subject"), ["byt", "nájem"]);
		assert.equal(xmp.get("pdf:producer"), HIDDEN.producer);
		const [old, changed] = [await read(before), await read(bytes)];
		assert.deepEqual(changed, { ...old, ...changes });
		assert.match(await pdfJsText(bytes, 1), /Prvni strana/);
	});

	it("dokument bez údajů je dostane, na obou místech", async () => {
		const bytes = value(
			await changeProperties(await onePage(), {
				title: "Název",
				author: "Klient A; Klient B",
			}),
		);
		const { info, xmp } = await inPdfJs(bytes);
		assert.equal(info["Title"], "Název");
		assert.equal(info["Author"], "Klient A; Klient B");
		assert.equal(xmp.get("dc:title"), "Název");
		assert.deepEqual(xmp.get("dc:creator"), ["Klient A; Klient B"]);
		// Nothing about the program, and no date of the change.
		assert.deepEqual(await foundIn(bytes, ["pdf-lib", "Pentimento"]), []);
		const { creator, producer, created, modified } = await read(bytes);
		assert.deepEqual(
			[creator, producer, created, modified],
			["", "", null, null],
		);
	});

	it("prázdné pole údaj odstraní z obou míst", async () => {
		const before = await (await withHiddenData()).save();
		const bytes = value(await changeProperties(before, EMPTY));
		const { info, xmp } = await inPdfJs(bytes);
		for (const key of ["Title", "Author", "Subject", "Keywords"]) {
			assert.equal(info[key], undefined, key);
		}
		assert.equal(xmp.get("dc:title"), undefined);
		assert.equal((await read(bytes)).producer, HIDDEN.producer);
		assert.deepEqual(await foundIn(bytes, [HIDDEN.title, HIDDEN.author]), []);
	});

	it("opakovaná změna nenechá v XMP zbytky", async () => {
		let bytes = await onePage();
		for (const title of ["První", "Druhý", "Třetí"]) {
			bytes = value(await changeProperties(bytes, { title, keywords: title }));
		}
		const { raw } = await inPdfJs(bytes);
		assert.equal(raw?.match(/<rdf:Description/g)?.length, 1);
		assert.equal(raw?.match(/Třetí/g)?.length, 3);
		assert.doesNotMatch(raw ?? "", /První|Druhý/);
	});

	it("údaj psaný v XMP jako atribut nebo dvakrát se nahradí celý", async () => {
		const xmp = xmpWith(
			`<rdf:Description rdf:about="uuid:1" ${PDF} pdf:Keywords="stare" pdf:Trapped="False"/>
<rdf:Description rdf:about="uuid:1" ${DC}><dc:subject><rdf:Bag><rdf:li>stare</rdf:li></rdf:Bag></dc:subject></rdf:Description>`,
		);
		const bytes = value(
			await changeProperties(await onePage({}, xmp), { keywords: "nove" }),
		);
		const { raw } = await inPdfJs(bytes);
		assert.doesNotMatch(raw ?? "", /stare/);
		assert.match(raw ?? "", /pdf:Trapped="False"/);
		assert.match(raw ?? "", /rdf:about="uuid:1"[^>]*><pdf:Keywords>nove/);
		assert.equal((await read(bytes)).keywords, "nove");
	});

	it("poškozené XMP nahradí nové, starý údaj v souboru nezůstane", async () => {
		const damaged = xmpWith(
			`<rdf:Description ${DC}><dc:title>Stary</dc:title>`,
		);
		const bytes = value(
			await changeProperties(await onePage({}, damaged), { title: "Novy" }),
		);
		assert.equal((await inPdfJs(bytes)).xmp.get("dc:title"), "Novy");
		assert.deepEqual(await foundIn(bytes, ["Stary"]), []);
	});

	it("PDF/A zůstane PDF/A", async () => {
		for (const attributes of [false, true]) {
			const before = await pdfA({ part: 2, level: "B", attributes });
			const bytes = value(await changeProperties(before, { title: "Nový" }));
			assert.equal(await isPdfA(bytes), true);
			assert.equal((await read(bytes)).title, "Nový");
		}
	});

	it("změněné jsou jen údaje, které uživatel přepsal", () => {
		const before = { ...EMPTY, title: "Název", author: "Klient A" };
		assert.deepEqual(changedItems(before, before), {});
		assert.deepEqual(changedItems(before, { ...before, title: " Název " }), {});
		assert.deepEqual(changedItems(before, { ...before, author: "  " }), {
			author: "",
		});
		assert.deepEqual(changedItems(before, { ...before, subject: "Byt" }), {
			subject: "Byt",
		});
	});
});

describe("vlastnosti při práci se stránkami (021)", () => {
	it("vyjmuté stránky převezmou údaje, ale ne celé XMP", async () => {
		const source = await withHiddenData();
		const before = await source.save();
		const bytes = value(await extractPages(before, [1]));
		const [original, taken] = [await read(before), await read(bytes)];
		assert.deepEqual(taken.created?.date, original.created?.date);
		assert.deepEqual(
			{ ...taken, created: null },
			{ ...original, created: null },
		);
		const { raw, info } = await inPdfJs(bytes);
		assert.equal(raw, null);
		assert.equal(info["Title"], HIDDEN.title);
		// The new file isn't PDF/A: the profile of colours isn't copied.
		const archived = await pdfA({ part: 2, level: "B" });
		assert.equal(await isPdfA(value(await extractPages(archived, [0]))), false);
	});

	it("otočení, přesun ani smazání stránky žádný údaj nezmění (ani datum změny)", async () => {
		const before = await (await withHiddenData()).save();
		const expected = await read(before);
		for (const edited of [
			await rotatePages(before, [0], 90),
			await movePages(before, [0], 2),
			await deletePages(before, [1]),
		]) {
			const bytes = value(edited);
			assert.deepEqual(await read(bytes), expected);
			assert.deepEqual(await foundIn(bytes, ["pdf-lib", "Pentimento"]), []);
		}
	});

	it("vložení stránek nechá údaje prvního dokumentu", async () => {
		const first = await onePage({ Title: PDFString.of("Prvni") });
		const second = await (await withHiddenData()).save();
		const merged = value(await insertPages(first, [second], 1));
		assert.deepEqual(await read(merged), await read(first));
		assert.deepEqual(await foundIn(merged, [HIDDEN.author, HIDDEN.title]), []);
	});

	it("u dokumentu s heslem se čtou a mění stejně", async () => {
		const doc = await withHiddenData({ properties: true });
		doc.encrypt({ userPassword: "heslo123", ownerPassword: "heslo123" });
		const opened = value(await prepareForEditing(await doc.save(), "heslo123"));
		assert.equal((await read(opened.bytes)).title, HIDDEN.title);
		assert.equal((await read(opened.bytes)).author, HIDDEN.author);
		const bytes = value(
			await changeProperties(opened.bytes, { author: "Klient B" }),
		);
		assert.equal((await inPdfJs(bytes)).info["Author"], "Klient B");
	});
});
