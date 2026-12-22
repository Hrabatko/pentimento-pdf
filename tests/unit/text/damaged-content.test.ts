// Randomly damaged PDFs (finding Z-008): a few bytes changed, removed or
// repeated in the whole file or in one decompressed part of it. The app may
// refuse to edit such a file, but it must not crash, hang, or change a line
// other than the one being edited. The damage is repeatable: a failure names
// its seed, and the same seed damages the same file in the same way (the test
// files themselves differ only in their creation date).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PDFDocument,
	PDFName,
	type PDFObject,
	PDFRawStream,
	type PDFRef,
} from "@cantoo/pdf-lib";
import { findScanPages } from "../../../src/core/ocr/text-layer.ts";
import { prepareForEditing } from "../../../src/core/pdf-editing.ts";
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
import { formatOptions } from "../../../src/core/text/text-format.ts";
import { parseToUnicode } from "../../../src/core/text/to-unicode.ts";
import { DATA_FILES } from "../../data/test-data.ts";
import { Random } from "../../support/random.ts";
import { dataFile, loadFallback } from "./helpers.ts";

/** Damaged documents per file (about 20 ms each); more by the variable. */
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

/** Everything the app reads from an opened document and one rewritten line. */
async function use(bytes: Uint8Array, random: Random): Promise<void> {
	const prepared = await prepareForEditing(bytes);
	if (!prepared.ok) {
		return;
	}
	const { bytes: opened, pageCount } = prepared.value;
	const page = random.whole(0, pageCount - 1);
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
