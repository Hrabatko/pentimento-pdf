import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	type PDFObject,
	PDFRef,
	PDFStream,
	PDFString,
} from "@cantoo/pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
	bytesForSaving,
	encryptDocument,
	validatePassword,
} from "../../../src/core/password.ts";
import { prepareForEditing } from "../../../src/core/pdf-editing.ts";
import { isPdfA } from "../../../src/core/pdfa.ts";
import { pdfA } from "../../support/pdfa.ts";
import { wholeFile } from "../../support/whole-file.ts";
import { cs } from "../czech.ts";

async function threePages(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	doc.addPage([200, 300]);
	doc.addPage([210, 300]);
	doc.addPage([220, 300]);
	return doc.save();
}

/** Opens a PDF in pdf.js (as Reader); returns the page count, or the error name. */
async function openInPdfJs(
	bytes: Uint8Array,
	password?: string,
): Promise<number | string> {
	const data = new Uint8Array(bytes);
	const task = getDocument(
		password === undefined ? { data } : { data, password },
	);
	try {
		return (await task.promise).numPages;
	} catch (error) {
		return error instanceof Error ? error.name : "chyba";
	} finally {
		await task.destroy();
	}
}

function value<T>(
	result: { ok: true; value: T } | { ok: false; error: unknown },
): T {
	if (!result.ok) {
		assert.fail(`Operace selhala: ${String(result.error)}`);
	}
	return result.value;
}

describe("PDF/A s heslem (Z-014)", () => {
	for (const [title, options] of [
		["1B", { part: 1, level: "B" }],
		["2A", { part: 2, level: "A" }],
		["2B zapsané jako atributy", { part: 2, level: "B", attributes: true }],
		["3U", { part: 3, level: "U" }],
		["4 bez úrovně", { part: 4 }],
	] as const) {
		it(`uloží se s heslem jako běžné PDF (${title})`, async () => {
			const bytes = await pdfA(options);
			assert.equal(await isPdfA(bytes), true);
			const encrypted = value(await encryptDocument(bytes, "heslo-123"));
			assert.equal(await openInPdfJs(encrypted, "heslo-123"), 2);
			const opened = value(await prepareForEditing(encrypted, "heslo-123"));
			assert.equal(await isPdfA(opened.bytes), false);
			const { text } = await wholeFile(opened.bytes);
			assert.ok(text.includes("smlouva klienta a"), "ostatní údaje zůstanou");
			assert.ok(!text.includes("pdfaid:part"));
			assert.ok(!text.includes("pdfaid:conformance"));
		});
	}

	it("běžný ani poškozený dokument se za PDF/A nepovažuje", async () => {
		assert.equal(await isPdfA(await threePages()), false);
		assert.equal(await isPdfA(new TextEncoder().encode("%PDF-1.7 nic")), false);
	});
});

describe("pravidla hesla", () => {
	it("aspoň 6 znaků; diakritika i mezery povolené, ř je jeden znak", () => {
		assert.deepEqual(validatePassword("řeřicha", "řeřicha"), {
			ok: true,
			value: "řeřicha",
		});
		assert.equal(validatePassword("a b c ", "a b c ").ok, true);
		assert.equal(validatePassword("žžžžžž", "žžžžžž").ok, true);
	});

	it("krátké heslo odmítne česky", () => {
		const result = validatePassword("12345", "12345");
		assert.equal(result.ok, false);
		if (!result.ok) {
			assert.match(cs(result.error), /aspoň 6 znaků/);
		}
	});

	it("neshodná hesla odmítne česky", () => {
		const result = validatePassword("heslo123", "heslo124");
		assert.equal(result.ok, false);
		if (!result.ok) {
			assert.match(cs(result.error), /neshodují/);
		}
	});
});

describe("šifrování dokumentu", () => {
	it("zašifrovaný dokument otevře pdf.js jen se správným heslem", async () => {
		const encrypted = value(
			await encryptDocument(await threePages(), "tajné heslo"),
		);
		assert.equal(await openInPdfJs(encrypted), "PasswordException");
		assert.equal(await openInPdfJs(encrypted, "špatné"), "PasswordException");
		assert.equal(await openInPdfJs(encrypted, "tajné heslo"), 3);
	});

	it("používá AES-256 (V 5, R 6)", async () => {
		const encrypted = value(
			await encryptDocument(await threePages(), "heslo123"),
		);
		const text = new TextDecoder("latin1").decode(encrypted);
		assert.match(text, /\/V 5/);
		assert.match(text, /\/R 6/);
		assert.match(text, /\/AESV3/);
	});

	it("obsah se šifrováním nemění", async () => {
		const original = await threePages();
		const encrypted = value(await encryptDocument(original, "heslo123"));
		const reopened = value(await prepareForEditing(encrypted, "heslo123"));
		const doc = await PDFDocument.load(reopened.bytes);
		assert.deepEqual(
			doc.getPages().map((p) => p.getWidth()),
			[200, 210, 220],
		);
	});

	it("bez hesla se bajty k uložení nemění", async () => {
		const original = await threePages();
		assert.equal(value(await bytesForSaving(original, null)), original);
	});

	it("heslo není v souboru čitelně", async () => {
		const encrypted = value(
			await encryptDocument(await threePages(), "NapadneHeslo42"),
		);
		const text = new TextDecoder("latin1").decode(encrypted);
		assert.equal(text.includes("NapadneHeslo42"), false);
	});
});

// pdf-lib encrypts only streams. Texts in objects it writes on their own (a
// page, the catalog…) stayed unencrypted: anyone could read them in the file
// and a reader "decrypted" them to nothing (finding Z-011).
describe("texty mimo obsah stránek (Z-011)", () => {
	const PASSWORD = "tajné heslo";
	const LINK = "https://example.com/faktura";
	const NOTE = "Poznamka ke smlouve";
	const TITLE = "Nazev dokumentu";
	const LANGUAGE = "cs-CZ";
	const CHANGED = "D:20261222120000";
	const REASON = "Souhlas s obsahem";
	const SIGNATURE = "0102030405060708";

	/** Every text sits in an object that isn't part of an object stream. */
	async function documentWithTexts(): Promise<Uint8Array> {
		const doc = await PDFDocument.create();
		const { context } = doc;
		const page = doc.addPage([300, 300]);
		const dict = (entries: Record<string, PDFObject | string | number[]>) => {
			const result = context.obj({});
			for (const [key, entry] of Object.entries(entries)) {
				result.set(
					PDFName.of(key),
					typeof entry === "string"
						? PDFName.of(entry)
						: Array.isArray(entry)
							? context.obj(entry)
							: entry,
				);
			}
			return result;
		};
		const link = dict({
			Type: "Annot",
			Subtype: "Link",
			Rect: [10, 10, 90, 30],
			A: dict({ S: "URI", URI: PDFString.of(LINK) }),
		});
		const note = dict({
			Type: "Annot",
			Subtype: "Text",
			Rect: [10, 50, 30, 70],
			Contents: PDFHexString.fromText(NOTE),
		});
		page.node.set(PDFName.of("Annots"), context.obj([link, note]));
		doc.catalog.set(PDFName.of("Lang"), PDFString.of(LANGUAGE));
		const info = PDFRef.of(50, 1);
		context.assign(info, dict({ Title: PDFString.of(TITLE) }));
		context.trailerInfo.Info = info;
		const drawing = context.stream("", { Type: "XObject", Subtype: "Form" });
		drawing.dict.set(PDFName.of("LastModified"), PDFString.of(CHANGED));
		doc.catalog.set(PDFName.of("TestDrawing"), context.register(drawing));
		const signature = dict({
			Type: "Sig",
			ByteRange: [0, 1, 2, 3],
			Contents: PDFHexString.of(SIGNATURE),
			Reason: PDFString.of(REASON),
		});
		doc.catalog.set(PDFName.of("TestSignature"), context.register(signature));
		return doc.save();
	}

	/** What a reader (pdf.js) shows. */
	async function readByPdfJs(bytes: Uint8Array, password?: string) {
		const data = new Uint8Array(bytes);
		const task = getDocument(
			password === undefined ? { data } : { data, password },
		);
		try {
			const doc = await task.promise;
			const { info } = await doc.getMetadata();
			const annotations = await (await doc.getPage(1)).getAnnotations();
			const found = info as { Title?: string; Language?: string };
			return {
				title: found.Title,
				language: found.Language,
				link: annotations[0]?.url,
				note: annotations[1]?.contentsObj?.str,
			};
		} finally {
			await task.destroy();
		}
	}
	const EXPECTED = {
		title: TITLE,
		language: LANGUAGE,
		link: LINK,
		note: NOTE,
	};

	it("odkaz, poznámka, název a jazyk: čtečka je s heslem ukáže správně", async () => {
		const source = await documentWithTexts();
		assert.deepEqual(await readByPdfJs(source), EXPECTED);
		const encrypted = value(await encryptDocument(source, PASSWORD));
		assert.deepEqual(await readByPdfJs(encrypted, PASSWORD), EXPECTED);
	});

	it("bez hesla je v souboru nikdo nepřečte", async () => {
		const encrypted = value(
			await encryptDocument(await documentWithTexts(), PASSWORD),
		);
		const file = Buffer.from(encrypted).toString("latin1").toLowerCase();
		const utf16 = Buffer.from(NOTE, "utf16le").swap16().toString("hex");
		for (const text of [LINK, NOTE, TITLE, LANGUAGE, CHANGED, REASON]) {
			assert.equal(file.includes(text.toLowerCase()), false, text);
			const hex = Buffer.from(text, "latin1").toString("hex");
			assert.equal(file.includes(hex), false, `${text} šestnáctkově`);
		}
		assert.equal(file.includes(utf16), false, "poznámka v UTF-16");
	});

	it("po novém otevření v programu a dalším uložení zůstanou stejné", async () => {
		let bytes = await documentWithTexts();
		for (let i = 0; i < 2; i++) {
			const encrypted = value(await encryptDocument(bytes, PASSWORD));
			bytes = value(await prepareForEditing(encrypted, PASSWORD)).bytes;
		}
		assert.deepEqual(await readByPdfJs(bytes), EXPECTED);
		const doc = await PDFDocument.load(bytes, { updateMetadata: false });
		const drawing = doc.catalog.lookup(PDFName.of("TestDrawing"), PDFStream);
		assert.equal(
			drawing.dict
				.lookup(PDFName.of("LastModified"), PDFHexString)
				.decodeText(),
			CHANGED,
		);
		const signature = doc.catalog.lookup(PDFName.of("TestSignature"), PDFDict);
		assert.equal(
			signature.lookup(PDFName.of("Reason"), PDFHexString).decodeText(),
			REASON,
		);
	});

	it("otisk elektronického podpisu se nešifruje (ISO 32000-1, 7.6.1)", async () => {
		const encrypted = value(
			await encryptDocument(await documentWithTexts(), PASSWORD),
		);
		const file = Buffer.from(encrypted).toString("latin1");
		assert.ok(file.includes(`<${SIGNATURE}>`));
	});

	it("vyplněné pole formuláře zůstane v pořádku", async () => {
		// Fields are in an object stream, which pdf-lib encrypts as a whole: their
		// texts must not be encrypted twice.
		const doc = await PDFDocument.load(await documentWithTexts());
		const field = doc.getForm().createTextField("jmeno");
		field.setText("Jan Vzor");
		field.addToPage(doc.getPage(0), { x: 100, y: 100 });
		const encrypted = value(await encryptDocument(await doc.save(), PASSWORD));
		const reopened = value(await prepareForEditing(encrypted, PASSWORD));
		const form = (await PDFDocument.load(reopened.bytes)).getForm();
		assert.equal(form.getTextField("jmeno").getText(), "Jan Vzor");
		const annotations = (await PDFDocument.load(reopened.bytes))
			.getPage(0)
			.node.lookup(PDFName.of("Annots"), PDFArray);
		assert.equal(annotations.size(), 3);
	});
});
