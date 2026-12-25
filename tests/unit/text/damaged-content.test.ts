// Randomly damaged PDFs (finding Z-008): a few bytes changed, removed or
// repeated in the whole file or in one decompressed part of it. The app may
// refuse to edit such a file, but it must not crash, hang, or change a line
// other than the one being edited. The damage is repeatable: a failure names
// its seed, and the same seed damages the same file in the same way (the test
// files themselves differ only in their creation date).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isDeepStrictEqual } from "node:util";
import {
	PDFDocument,
	PDFName,
	type PDFObject,
	PDFRawStream,
	type PDFRef,
} from "@cantoo/pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { findScanPages } from "../../../src/core/ocr/text-layer.ts";
import { prepareForEditing } from "../../../src/core/pdf-editing.ts";
import {
	freezeSignatures,
	listSignatures,
	placeSignature,
} from "../../../src/core/signature/signature-pdf.ts";
import { addText } from "../../../src/core/text/add-text.ts";
import { listAddedTexts } from "../../../src/core/text/added-texts.ts";
import {
	ContentSyntaxError,
	parseContentStream,
} from "../../../src/core/text/content-stream.ts";
import { streamBytes } from "../../../src/core/text/fonts.ts";
import {
	listTextLines,
	replaceTextLine,
} from "../../../src/core/text/text-edit.ts";
import {
	DEFAULT_TEXT_FORMAT,
	formatOptions,
} from "../../../src/core/text/text-format.ts";
import { parseToUnicode } from "../../../src/core/text/to-unicode.ts";
import { withoutUnusedObjects } from "../../../src/core/unused-objects.ts";
import { DATA_FILES } from "../../data/test-data.ts";
import { Random } from "../../support/random.ts";
import { dataFile, loadFallback, value } from "./helpers.ts";

/** Damaged documents per file (about 60 ms each); more by the variable. */
const DOCUMENTS = Number(process.env["DAMAGED_DOCUMENTS"] ?? 60);
/** Damaged contents for the parser alone (fast). */
const CONTENTS = 3000;
/** Far above what reading takes; it only tells a hang from a slow computer. */
const TIME_LIMIT_MS = 5000;

const NEW_TEXT = "Xy";

const PIECES = [
	..."()<>[]{}%/\\\0-.",
	"<<",
	">>",
	" EI ",
	" BI ",
	" ID ",
	" q ",
	" Q ",
	" BT ",
	" ET ",
	" Tj ",
	" /F1 0 Tf ",
	" 1e9 ",
	" 99999999999 ",
];

function damage(source: Uint8Array, random: Random): Uint8Array {
	let bytes = Array.from(source);
	for (let i = random.whole(1, 4); i > 0; i--) {
		const at = random.whole(0, Math.max(0, bytes.length - 1));
		switch (random.whole(0, 4)) {
			case 0:
				bytes[at] = random.whole(0, 255);
				break;
			case 1:
				bytes.splice(at, random.whole(1, 20));
				break;
			case 2: {
				const piece = Array.from(random.pick(PIECES), (c) => c.charCodeAt(0));
				bytes.splice(at, 0, ...piece);
				break;
			}
			case 3:
				bytes = bytes.slice(0, at);
				break;
			default: {
				const copy = bytes.slice(at, at + random.whole(1, 40));
				bytes.splice(random.whole(0, bytes.length), 0, ...copy);
			}
		}
	}
	return Uint8Array.from(bytes);
}

/** One part of the document (page content, font, character table…) damaged. */
async function damagePart(
	source: Uint8Array,
	random: Random,
): Promise<Uint8Array> {
	const doc = await PDFDocument.load(source, { updateMetadata: false });
	const readable = doc.context
		.enumerateIndirectObjects()
		.flatMap(([ref, object]: [PDFRef, PDFObject]) => {
			const content = streamBytes(doc, object);
			return object instanceof PDFRawStream && content !== undefined
				? [{ ref, dict: object.dict, content }]
				: [];
		});
	const { ref, dict, content } = random.pick(readable);
	const plain = dict.clone(doc.context);
	plain.delete(PDFName.of("Filter"));
	plain.delete(PDFName.of("DecodeParms"));
	doc.context.assign(ref, PDFRawStream.of(plain, damage(content, random)));
	return doc.save();
}

// A 1 × 1 pixel PNG.
const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
	"base64",
);

/** Texts of the page's lines in alphabetical order; null = can't be read. */
async function texts(
	bytes: Uint8Array,
	page: number,
): Promise<string[] | null> {
	const result = await listTextLines(bytes, page);
	return result.ok ? result.value.lines.map((l) => l.text).toSorted() : null;
}

/** Does a reader (pdf.js) open the file at all? */
async function opens(bytes: Uint8Array): Promise<boolean> {
	const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
	try {
		await task.promise;
		return true;
	} catch {
		return false;
	} finally {
		await task.destroy();
	}
}

/**
 * Added text, a signature and the cleaning before saving (finding Z-013). The
 * page's own text must stay the same — in files a reader opens: the others
 * don't get as far as editing in the app.
 */
async function addAndClean(opened: Uint8Array, page: number): Promise<void> {
	const own = await texts(opened, page);
	const check = async (right: boolean, what: string) => {
		assert.ok(right || !(await opens(opened)), what);
	};
	const checkTexts = async (bytes: Uint8Array, added: string[], what: string) =>
		check(
			own === null ||
				isDeepStrictEqual(
					await texts(bytes, page),
					[...own, ...added].toSorted(),
				),
			what,
		);
	assert.ok((await listSignatures(opened)).ok);
	const cleaned = await withoutUnusedObjects(opened);
	if (cleaned.ok) {
		await checkTexts(cleaned.value, [], "úklid před uložením změnil text");
	}
	const added = await addText(
		opened,
		{
			id: "a",
			pageIndex: page,
			at: [100, 100],
			text: NEW_TEXT,
			format: DEFAULT_TEXT_FORMAT,
		},
		loadFallback,
	);
	if (added.ok) {
		await checkTexts(added.value.bytes, [NEW_TEXT], "přidání textu");
	}
	const signed = await placeSignature(
		opened,
		{ id: "s", pageIndex: page, box: [100, 100, 180, 140], rotation: 0 },
		PNG,
	);
	if (signed.ok) {
		const signatures = await listSignatures(signed.value.bytes);
		await check(
			signatures.ok && signatures.value.length === 1,
			"vložený podpis se nenašel",
		);
		const frozen = await freezeSignatures(signed.value.bytes);
		assert.ok(frozen.ok, "podpis nejde uložit");
		const saved = await withoutUnusedObjects(frozen.value);
		assert.ok(saved.ok, "dokument s podpisem nejde uložit");
		await checkTexts(saved.value, [], "vložení podpisu změnilo text");
	}
}

/** Everything the app reads from an opened document and one rewritten line. */
async function use(bytes: Uint8Array, random: Random): Promise<void> {
	const prepared = await prepareForEditing(bytes);
	if (!prepared.ok) {
		return;
	}
	const { bytes: opened, pageCount } = prepared.value;
	const page = random.whole(0, pageCount - 1);
	await addAndClean(opened, page);
	await findScanPages(opened);
	await listAddedTexts(opened, page);
	await formatOptions(opened, page, [100, 100]);
	const before = await listTextLines(opened, page);
	const editable = before.ok
		? before.value.lines.filter((line) => line.notEditable === null)
		: [];
	if (!before.ok || editable.length === 0) {
		return;
	}
	const line = random.pick(editable);
	const result = await replaceTextLine(
		opened,
		page,
		line.index,
		NEW_TEXT,
		loadFallback,
	);
	if (!result.ok) {
		return;
	}
	const after = await listTextLines(result.value.bytes, page);
	assert.ok(after.ok, "po úpravě stránka nejde přečíst");
	const others = before.value.lines.filter((l) => l.index !== line.index);
	assert.deepEqual(
		after.value.lines.map((l) => l.text).toSorted(),
		[...others.map((l) => l.text), NEW_TEXT].toSorted(),
		"změnil se jiný řádek než upravovaný",
	);
}

async function withinLimit(
	name: string,
	run: () => Promise<void> | void,
): Promise<void> {
	const start = performance.now();
	try {
		await run();
	} catch (error) {
		throw new Error(`${name}: ${String(error)}`, { cause: error });
	}
	const time = performance.now() - start;
	assert.ok(time < TIME_LIMIT_MS, `${name} trvá ${Math.round(time)} ms`);
}

const HELVETICA = { Type: "Font", Subtype: "Type1", BaseFont: "Helvetica" };
const FORM = { Type: "XObject", Subtype: "Form", BBox: [0, 0, 500, 500] };

/**
 * A line on each page and one text drawn `times` × `times` × … times: objects
 * lie eight deep and each draws the next one `times` times.
 */
async function repeatedObjects(
	pages: number,
	times: number,
): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const { context } = doc;
	const fonts = { F1: context.obj(HELVETICA) };
	let object = context.register(
		context.stream("BT /F1 8 Tf 10 10 Td (Porad dokola) Tj ET", {
			...FORM,
			Resources: { Font: fonts },
		}),
	);
	for (let depth = 0; depth < 8; depth++) {
		object = context.register(
			context.stream("/X Do ".repeat(times), {
				...FORM,
				Resources: { XObject: { X: object } },
			}),
		);
	}
	const contents = context.register(
		context.stream("BT /F1 12 Tf 50 300 Td (Radek stranky) Tj ET /X Do"),
	);
	for (let i = 0; i < pages; i++) {
		const { node } = doc.addPage([500, 500]);
		node.set(
			PDFName.of("Resources"),
			context.obj({ XObject: { X: object }, Font: fonts }),
		);
		node.set(PDFName.of("Contents"), contents);
	}
	return doc.save();
}

describe("náhodně poškozené PDF", () => {
	for (const file of [
		DATA_FILES.czech,
		DATA_FILES.missingGlyph,
		DATA_FILES.textEdit,
		DATA_FILES.nested,
		DATA_FILES.scanText,
	]) {
		it(`${file}: nic nespadne a nezmění se jiný řádek`, async () => {
			const source = await dataFile(file);
			for (let seed = 1; seed <= DOCUMENTS; seed++) {
				const random = new Random(seed);
				const bytes =
					seed % 2 === 0
						? damage(source, random)
						: await damagePart(source, random);
				await withinLimit(`${file}, poškození č. ${seed}`, () =>
					use(bytes, random),
				);
			}
		});
	}
});

describe("náhodně poškozený obsah stránky a tabulka znaků", () => {
	const text = (value: string): Uint8Array =>
		Uint8Array.from(value, (c) => c.charCodeAt(0));
	const content = text(
		"q 1 0 0 1 10 20 cm /P <</MCID 0 /A [1 (x) <41>]>> BDC BI /W 4 /H 1 ID a EI b EI Q\n" +
			"BT /F1 12 Tf 50 300 Td [(Hel) -20 (lo\\)) 3.5]TJ (a\\101) ' ET EMC % end\n/Fm1 Do Q",
	);
	const table = text(
		"/P {pop (}) } def 1 begincodespacerange <00> <ff> endcodespacerange\n" +
			"2 beginbfchar <01> <0041> <02> <00420043> endbfchar\n" +
			"2 beginbfrange <03> <05> <0044> <06> <07> [<0047> <0048>] endbfrange",
	);

	it("obsah: operace na svých místech, nebo odmítnutí", async () => {
		for (let seed = 1; seed <= CONTENTS; seed++) {
			const bytes = damage(content, new Random(seed));
			await withinLimit(`poškození č. ${seed}`, () => {
				let end = 0;
				try {
					for (const operation of parseContentStream(bytes)) {
						assert.ok(
							operation.start >= end && operation.end > operation.start,
						);
						end = operation.end;
					}
				} catch (error) {
					assert.ok(error instanceof ContentSyntaxError, String(error));
				}
				assert.ok(end <= bytes.length);
			});
		}
	});

	it("tabulka znaků: přečte se, nebo odmítne", async () => {
		for (let seed = 1; seed <= CONTENTS; seed++) {
			await withinLimit(`poškození č. ${seed}`, () => {
				parseToUnicode(damage(table, new Random(seed)));
			});
		}
	});

	it("malý soubor, který objekty kreslí pořád dokola, čtení nezdrží (Z-028)", async () => {
		const one = await repeatedObjects(1, 8);
		assert.ok(one.length < 10_000);
		await withinLimit("čtení stránky", async () => {
			const page = value(await listTextLines(one, 0));
			// The page's own text stays editable, the endless one is only marked.
			assert.deepEqual(
				page.lines.map((line) => line.text),
				["Radek stranky"],
			);
			assert.ok(page.nestedAreas.length > 0);
		});
		await withinLimit("přepsání řádku", async () => {
			value(await replaceTextLine(one, 0, 0, NEW_TEXT, loadFallback));
		});
		const many = await repeatedObjects(200, 5);
		await withinLimit("hledání skenů na 200 stranách", async () => {
			assert.deepEqual(value(await findScanPages(many)), []);
		});
	});

	it("symbol nakreslený na stránce mnohokrát se dál čte celý (Z-028)", async () => {
		const doc = await PDFDocument.create();
		const page = doc.addPage([500, 500]);
		const { context } = doc;
		const font = context.obj(HELVETICA);
		const symbol = context.register(
			context.stream("BT /F1 8 Tf 0 0 Td (Symbol) Tj ET", {
				...FORM,
				Resources: { Font: { F1: font } },
			}),
		);
		page.node.set(
			PDFName.of("Resources"),
			context.obj({ XObject: { S: symbol } }),
		);
		const COUNT = 10_000;
		const draw = Array.from(
			{ length: COUNT },
			(_, i) =>
				`q 1 0 0 1 ${(i % 100) * 5} ${Math.floor(i / 100) * 5} cm /S Do Q`,
		);
		page.node.set(
			PDFName.of("Contents"),
			context.register(context.flateStream(draw.join("\n"))),
		);
		const read = value(await listTextLines(await doc.save(), 0));
		assert.equal(read.lines.length, COUNT);
		assert.equal(read.nestedAreas.length, 0);
	});

	it("vstup schválně sestavený tak, aby čtení trvalo dlouho, se odmítne včas", async () => {
		for (const [name, slow] of [
			["falešné konce obrázku", `BI ID ${" EI (".repeat(100_000)}`],
			["falešné konce s platným začátkem", `BI ID ${" EI q x".repeat(80_000)}`],
			["neuzavřené závorky", "(".repeat(500_000)],
			["neuzavřené obrázky", "BI ID ".repeat(80_000)],
		] as const) {
			await withinLimit(name, () => {
				assert.throws(() => parseContentStream(text(slow)), ContentSyntaxError);
			});
		}
		await withinLimit("obrovské rozsahy znaků", () => {
			const range = "1 beginbfrange <0000> <ffff> <0041> endbfrange ";
			assert.equal(parseToUnicode(text(range.repeat(10_000))), null);
		});
	});
});
