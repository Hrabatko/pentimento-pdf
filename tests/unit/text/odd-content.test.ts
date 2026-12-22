// Oddly written but valid page content and character tables (findings Z-002,
// Z-003 and Z-008): other programs write PDFs in ways our own test documents
// don't. The app must read them the way a reader does — or refuse.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	type PDFPage,
	PDFRawStream,
	PDFRef,
} from "@cantoo/pdf-lib";
import { findScanPages } from "../../../src/core/ocr/text-layer.ts";
import { listAddedTexts } from "../../../src/core/text/added-texts.ts";
import {
	ContentSyntaxError,
	parseContentStream,
} from "../../../src/core/text/content-stream.ts";
import { listTextLines } from "../../../src/core/text/text-edit.ts";
import { formatOptions } from "../../../src/core/text/text-format.ts";
import { parseToUnicode } from "../../../src/core/text/to-unicode.ts";
import {
	contentParts,
	lines,
	pageWith,
	pdfJsText,
	replace,
} from "./helpers.ts";

const bytes = (text: string): Uint8Array =>
	Uint8Array.from(text, (c) => c.charCodeAt(0));

const operators = (content: string): string[] =>
	parseContentStream(bytes(content)).map((o) => o.operator);

describe("obrázek vložený přímo do obsahu stránky (Z-003)", () => {
	const image = (data: string, dict = "/W 4 /H 4 /BPC 8 /CS /G"): string =>
		`q BI ${dict} ID ${data} EI Q BT ET`;
	const expected = ["q", "BI", "Q", "BT", "ET"];

	it("„EI“ v datech mezi mezerami, konci řádků nebo nulovými bajty", () => {
		for (const data of [
			"ab EI cd",
			"ab\nEI\ncd ef",
			"\x00EI\x00\x01\x02\xff\xfe",
			"a EI (b",
			"a EI <zz",
			"a EI EI b",
			"a EI\x00\x00\x00\x00",
			"a EI Q\x80",
			"a EI 12 34 cd",
		]) {
			assert.deepEqual(operators(image(data)), expected, JSON.stringify(data));
		}
	});

	it("víc falešných konců za sebou a víc obrázků na stránce", () => {
		assert.deepEqual(operators(image("x EI y ".repeat(50))), expected);
		assert.deepEqual(operators(`${image("a EI b")}\n${image("c EI d")}`), [
			...expected,
			...expected,
		]);
	});

	it("obrázek končí obsah stránky", () => {
		assert.deepEqual(operators("q BI /W 1 /H 1 ID a EI b EI"), ["q", "BI"]);
		assert.deepEqual(operators("q BI /W 1 /H 1 ID a EI b EI\n"), ["q", "BI"]);
	});

	it("délka obrázku uvedená v souboru (/L, PDF 2.0) platí, i když data vypadají jako konec", () => {
		const data = "a EI Q q BT ET";
		for (const key of ["/L", "/Length"]) {
			assert.deepEqual(
				operators(image(data, `/W 14 /H 1 ${key} ${data.length}`)),
				expected,
			);
		}
	});

	it("délka platí i po dvouznakovém konci řádku za „ID“ (Z-012)", () => {
		const data = "a EI Q q BT ET";
		const drawn = (separator: string, content: string, before: string) =>
			operators(
				`q BI /W 14 /H 1 /L ${content.length} ID${separator}${content}${before}EI Q BT ET`,
			);
		for (const separator of [" ", "\n", "\r", "\r\n"]) {
			for (const before of ["", "\n", "\r\n"]) {
				assert.deepEqual(
					drawn(separator, data, before),
					expected,
					JSON.stringify([separator, before]),
				);
			}
		}
		// Data that themselves start with a line feed: only one character
		// separates them, the second one is already theirs.
		assert.deepEqual(drawn("\r", `\n${data}`, ""), expected);
		assert.deepEqual(drawn("\n", `\n${data}`, "\n"), expected);
	});

	it("chybná délka se nepoužije a konec se najde", () => {
		for (const length of ["0", "3", "99999", "-5", "2.5", "/X", "null"]) {
			assert.deepEqual(
				operators(image("a EI b", `/W 6 /H 1 /L ${length}`)),
				expected,
				length,
			);
		}
	});

	it("textově zapsaná data bez mezery před „EI“ (ASCII85)", () => {
		assert.deepEqual(
			operators("q BI /W 1 /H 1 /F /A85 ID 5sdq~>EI Q BT ET"),
			expected,
		);
	});

	it("bez platného konce se stránka odmítne", () => {
		for (const content of [
			"q BI /W 1 /H 1 ID abc",
			"q BI /W 1 /H 1 ID a EI\x80 b",
			"q BI /W 1 /H 1",
		]) {
			assert.throws(() => operators(content), ContentSyntaxError, content);
		}
	});

	it("přepsání řádku za takovým obrázkem: obrázek zůstane bajt po bajtu", async () => {
		const drawing = image("\x00EI\x00\x01 EI (\xff\xfe\x00\x07");
		const source = await pageWith(
			`${drawing}\nBT /F1 12 Tf 50 300 Td (Before) Tj 0 -20 Td (After) Tj ET`,
		);
		const result = await replace(source, 0, "Before", "Changed");
		const [content] = await contentParts(result.bytes, 0);
		assert.ok(content?.includes(drawing));
		const texts = (await lines(result.bytes, 0)).map((line) => line.text);
		assert.deepEqual(texts.toSorted(), ["After", "Changed"]);
	});
});

describe("tabulka znaků písma se závorkami (Z-002)", () => {
	const chars = "2 beginbfchar <01> <0041> <02> <0042> endbfchar";
	const text = (table: string): string | null => {
		const parsed = parseToUnicode(bytes(table));
		return parsed === null
			? null
			: `${parsed.map.get(1) ?? "?"}${parsed.map.get(2) ?? "?"}`;
	};

	it("bloky {…} se přeskočí a znaky se přečtou", () => {
		for (const table of [
			`/P {pop} def ${chars}`,
			`${chars} {end}`,
			`/P { {1 add} {2 sub} ifelse } bind def\n${chars}`,
			`/P { (}) pop } def ${chars}`,
			`/P { % } comment\n pop } def ${chars}`,
			`/P {} def ${chars}`,
		]) {
			assert.equal(text(table), "AB", table);
		}
	});

	it("blok {…} jako hodnota ve slovníku nerozhodí další položky (Z-012)", () => {
		for (const table of [
			`<< /P { pop } /CMapName /Foo >> pop ${chars}`,
			`<< /P { pop } >> pop ${chars}`,
			`<< /A 1 /P % comment\n { pop } /B 2 >> pop ${chars}`,
			`<< /P {1} /Q {2} /R << /S {3} >> >> pop ${chars}`,
			`[ {pop} 1 ] pop ${chars}`,
		]) {
			assert.equal(text(table), "AB", table);
		}
		const [operation] = parseContentStream(
			bytes("<< /P { pop } /Name /Foo >> x"),
			{ skipProcedures: true },
		);
		const [dict] = operation?.operands ?? [];
		assert.ok(dict?.kind === "dict");
		assert.deepEqual(
			[...dict.entries],
			[
				["P", { kind: "null" }],
				["Name", { kind: "name", value: "Foo" }],
			],
		);
	});

	it("neuzavřený blok: tabulka se odmítne", () => {
		assert.equal(text(`<< /P {pop >> pop ${chars}`), null);
		assert.equal(text(`<< /P >> pop ${chars}`), null);
		assert.equal(text(`/P {pop def ${chars}`), null);
		assert.equal(text(`/P pop} def ${chars}`), null);
	});

	it("v obsahu stránky zůstávají složené závorky chybou", () => {
		assert.throws(() => operators("q {pop} Q"), ContentSyntaxError);
	});
});

describe("podivně zapsaný, ale platný obsah", () => {
	it("komentáře uvnitř polí a slovníků", () => {
		const ops = parseContentStream(
			bytes(
				"/A <</K % >> )\n 1>> BDC [(a) % ] konec (\r 5 (b)]TJ EMC % bez konce řádku",
			),
		);
		assert.deepEqual(
			ops.map((o) => o.operator),
			["BDC", "TJ", "EMC"],
		);
		const array = ops[1]?.operands[0];
		assert.equal(array?.kind === "array" && array.items.length, 3);
	});

	it("operátory a operandy bez mezer", () => {
		assert.deepEqual(operators("q[1 2]0 d/F1 12 Tf(a)Tj<41>Tj[(b)]TJ Q"), [
			"q",
			"d",
			"Tf",
			"Tj",
			"Tj",
			"TJ",
			"Q",
		]);
	});

	it("extrémně zanořený zápis se odmítne, čtení nespadne", () => {
		for (const content of [
			"[".repeat(200_000),
			`${"[".repeat(50_000)}${"]".repeat(50_000)} TJ`,
			"<</A".repeat(100_000),
			"[<</A".repeat(100_000),
		]) {
			assert.throws(() => operators(content), ContentSyntaxError);
		}
		// The usual nesting is read.
		assert.deepEqual(operators(`${"[".repeat(20)}1${"]".repeat(20)} TJ`), [
			"TJ",
		]);
	});

	it("obsah rozdělený na části uprostřed operace", async () => {
		const source = await pageWith(
			"q BT /F1 12 Tf 50 300",
			"Td (Split) Tj 0 -20 Td (Other) Tj",
			"ET Q",
		);
		const result = await replace(source, 0, "Split", "Joined");
		const texts = (await lines(result.bytes, 0)).map((line) => line.text);
		assert.deepEqual(texts.toSorted(), ["Joined", "Other"]);
		const seen = await pdfJsText(result.bytes, 1);
		assert.match(seen, /Joined/);
		assert.doesNotMatch(seen, /Split/);
	});

	it("neuzavřené q a přebytečné Q: řádek se přepíše na svém místě", async () => {
		for (const [before, after] of [
			["q 1 0 0 1 10 10 cm q", ""],
			["Q Q 1 0 0 1 10 10 cm", "Q Q"],
		] as const) {
			const source = await pageWith(
				before,
				`BT /F1 12 Tf 40 290 Td (Before) Tj ET ${after}`,
			);
			const [old] = await lines(source, 0);
			const result = await replace(source, 0, "Before", "Changed");
			const [changed] = await lines(result.bytes, 0);
			assert.equal(changed?.text, "Changed");
			assert.deepEqual(
				changed.bbox.slice(0, 2).map(Math.round),
				old?.bbox.slice(0, 2).map(Math.round),
			);
		}
	});
});

describe("poškozené části dokumentu", () => {
	const damaged = async (
		change: (stream: PDFRawStream) => PDFRawStream,
	): Promise<Uint8Array> => {
		const doc = await PDFDocument.load(
			await pageWith("BT /F1 12 Tf 50 300 Td (Text) Tj ET"),
		);
		const contents = doc.getPage(0).node.get(PDFName.of("Contents"));
		assert.ok(contents instanceof PDFArray);
		const ref = contents.get(0);
		const stream = doc.context.lookup(ref);
		assert.ok(ref instanceof PDFRef && stream instanceof PDFRawStream);
		doc.context.assign(ref, change(stream));
		return doc.save();
	};
	const cases = {
		"poškozená data": (stream: PDFRawStream) =>
			PDFRawStream.of(
				stream.dict,
				stream.contents.map((byte) => byte ^ 0x5a),
			),
		"neznámá komprese": (stream: PDFRawStream) => {
			const dict = stream.dict.clone();
			dict.set(PDFName.of("Filter"), PDFName.of("UnknownDecode"));
			return PDFRawStream.of(dict, stream.contents);
		},
	};

	it("písmo, zdroje nebo zařazení stránky ve špatném tvaru: nic nespadne", async () => {
		for (const damage of [
			(page: PDFPage) =>
				page.node.Resources()?.set(PDFName.of("Font"), PDFNumber.of(1)),
			(page: PDFPage) =>
				page.node
					.Resources()
					?.lookup(PDFName.of("Font"), PDFDict)
					.set(PDFName.of("F1"), PDFNumber.of(1)),
			(page: PDFPage) =>
				page.node.set(PDFName.of("Resources"), PDFNumber.of(1)),
			(page: PDFPage) => {
				page.node.delete(PDFName.of("Resources"));
				page.node.set(PDFName.of("Parent"), PDFNumber.of(1));
			},
		]) {
			const doc = await PDFDocument.load(
				await pageWith("BT /F1 12 Tf 50 300 Td (Text) Tj ET"),
			);
			damage(doc.getPage(0));
			const bytes = await doc.save();
			// Without the font the text can't be read, so no line is offered.
			assert.deepEqual(await lines(bytes, 0), []);
			assert.equal((await findScanPages(bytes)).ok, true);
			assert.equal((await formatOptions(bytes, 0, [10, 10])).ok, true);
		}
	});

	for (const [name, change] of Object.entries(cases)) {
		it(`${name}: úprava textu se odmítne, nic nespadne`, async () => {
			const bytes = await damaged(change);
			assert.deepEqual(await listTextLines(bytes, 0), {
				ok: false,
				error: { kind: "page-not-readable" },
			});
			assert.deepEqual(await findScanPages(bytes), { ok: true, value: [] });
			assert.equal((await listAddedTexts(bytes, 0)).ok, true);
			assert.equal((await formatOptions(bytes, 0, [10, 10])).ok, true);
		});
	}
});
