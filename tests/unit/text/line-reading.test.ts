// How a line is read from a page: spaces written as shifts, table cells,
// fonts with symbols (006; independent review 2026-12-23, points 4, 5 and 28).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fontkit from "@cantoo/fontkit";
import { PDFDocument, PDFName, StandardFonts } from "@cantoo/pdf-lib";
import { drawnChars, placeOf } from "./drawn-text.ts";
import {
	lines,
	loadFallback,
	pageWith,
	pageWithFonts,
	pdfJsText,
	replace,
} from "./helpers.ts";

const texts = async (bytes: Uint8Array): Promise<string[]> =>
	(await lines(bytes, 0)).map((line) => line.text);

describe("mezery zapsané jako posun (Z-016)", () => {
	const latex =
		"BT 50 300 Td /F1 12 Tf [(T)83(oto)-333(je)-222(v)28(eta)-333(z)-333(LaTeXu)]TJ ET";

	it("řádek se nabídne i zapíše s mezerami", async () => {
		const bytes = await pageWith(latex);
		assert.deepEqual(await texts(bytes), ["Toto je veta z LaTeXu"]);
		const result = await replace(
			bytes,
			0,
			"Toto je veta z LaTeXu",
			"Toto je nova veta",
		);
		assert.equal(result.usedFallbackFont, false);
		assert.deepEqual(await texts(result.bytes), ["Toto je nova veta"]);
		assert.match(await pdfJsText(result.bytes, 1), /Toto je nova veta/);
	});

	it("vyrovnání písmen a mezera zapsaná znakem další mezeru nepřidají", async () => {
		for (const [content, expected] of [
			["[(A)-60(V)-110(A)90(T)]TJ", "AVAT"],
			["[(Toto )-333(je)-333( veta)]TJ", "Toto je veta"],
			["[(Toto)-100(je)]TJ", "Totoje"],
		] as const) {
			const bytes = await pageWith(`BT 50 300 Td /F1 12 Tf ${content} ET`);
			assert.deepEqual(await texts(bytes), [expected]);
		}
	});

	it("rozpálený nápis: posun mezi všemi písmeny není mezera a po úpravě zůstane", async () => {
		const spaced = (shift: number): string =>
			[..."NADPIS X"].map((c) => `(${c})`).join(String(-shift));
		for (const [content, expected] of [
			[`[${spaced(190)}]TJ`, "NADPIS X"],
			// The space between words is only a wider shift.
			["[(N)-190(A)-190(D)-190(P)-520(I)-190(S)]TJ", "NADP IS"],
			// Every letter drawn separately (Chrome): N, A and D are 8.66 or 8 wide.
			[
				"(N)Tj 10.94 0 Td (A)Tj 10.28 0 Td (D)Tj 10.94 0 Td (P)Tj 10.28 0 Td (I)Tj 5.61 0 Td (S)Tj",
				"NADPIS",
			],
		] as const) {
			const bytes = await pageWith(`BT 50 300 Td /F1 12 Tf ${content} ET`);
			assert.deepEqual(await texts(bytes), [expected]);
			const result = await replace(bytes, 0, expected, "NADA");
			const [n, a, d] = await drawnChars(result.bytes);
			const [oldN, oldA, oldD] = await drawnChars(bytes);
			assert.ok(n && a && d && oldN && oldA && oldD);
			assert.ok(Math.abs(a.x - oldA.x) < 0.01, `${a.x} × ${oldA.x}`);
			assert.ok(Math.abs(d.x - oldD.x) < 0.01);
			assert.deepEqual(await texts(result.bytes), ["NADA"]);
		}
	});

	it("písmo bez znaku mezery: zůstane původní písmo, mezery budou posunem", async () => {
		const doc = await PDFDocument.create({ updateMetadata: false });
		doc.registerFontkit(fontkit);
		const page = doc.addPage([400, 400]);
		const font = await doc.embedFont(
			await loadFallback({ serif: true, bold: false, italic: false }),
			{ subset: true },
		);
		page.node.setFontDictionary(PDFName.of("F1"), font.ref);
		const [first, second, third] = ["Toto", "je", "ježek"].map((word) =>
			font.encodeText(word).toString(),
		);
		page.node.set(
			PDFName.of("Contents"),
			doc.context.register(
				doc.context.stream(
					`BT 50 300 Td /F1 12 Tf [${first}-300${second}-300${third}]TJ ET`,
				),
			),
		);
		const bytes = await doc.save();
		assert.deepEqual(await texts(bytes), ["Toto je ježek"]);
		const result = await replace(bytes, 0, "Toto je ježek", "ježek je to");
		assert.equal(result.usedFallbackFont, false);
		assert.deepEqual(await texts(result.bytes), ["ježek je to"]);
		const chars = await drawnChars(result.bytes);
		const end = placeOf(chars, "ježek")?.end.end ?? 0;
		const next = placeOf(chars, "jeto")?.start.x ?? 0;
		// The same width as the spaces in the original line.
		assert.ok(Math.abs(next - end - 3.6) < 0.05, `${next - end}`);
		// The outline of the new line (Undo, 009) counts with the spaces too.
		assert.ok(
			Math.abs((result.newBox?.[2] ?? 0) - (chars.at(-1)?.end ?? 0)) < 0.05,
		);
	});
});

describe("buňky tabulky (Z-017)", () => {
	const cell = (x: number, text: string): string =>
		`BT /F1 12 Tf ${x} 300 Td (${text})Tj ET`;

	it("buňky s vlastním ořezem jsou zvlášť a po úpravě je všechno vidět", async () => {
		const bytes = await pageWith(
			`q 50 295 40 16 re W n ${cell(60, "1500")} Q q 90 295 60 16 re W n ${cell(95, "Kc")} Q`,
		);
		assert.deepEqual(await texts(bytes), ["1500", "Kc"]);
		const result = await replace(bytes, 0, "1500", "1600");
		assert.equal(result.mayBeClipped, false);
		for (const char of await drawnChars(result.bytes)) {
			assert.ok(char.clip);
			assert.ok(char.x >= char.clip[0] && char.end <= char.clip[2]);
		}
	});

	it("text delší než ořez buňky: aplikace upozorní", async () => {
		const bytes = await pageWith(`q 50 295 40 16 re W n ${cell(60, "1500")} Q`);
		const long = await replace(bytes, 0, "1500", "1500 korun");
		assert.equal(long.mayBeClipped, true);
		// Text that ran out of the clip already before isn't worth a warning.
		const cut = await pageWith(`q 50 295 40 16 re W n ${cell(60, "150000")} Q`);
		const shorter = await replace(cut, 0, "150000", "15000");
		assert.equal(shorter.mayBeClipped, false);
	});

	for (const [name, border] of [
		["úzký vyplněný obdélník (Chrome)", "91 290 1 25 re f"],
		["vyplněný čtyřúhelník", "90 290 m 90 315 l 91 314 l 91 291 l f"],
		["tažená čára", "91 290 m 91 315 l S"],
		["víc čar najednou", "20 290 m 20 315 l 91 290 m 91 315 l 200 290 l S"],
		["rámeček buňky", "91 290 60 25 re S"],
		["zavřený obrys", "91 290 m 91 315 l 150 315 l 150 290 l s"],
		["čára v jiném měřítku", "q 0.5 0 0 0.5 0 0 cm 182 580 2 50 re f Q"],
	] as const) {
		it(`svislá čára mezi kusy textu řádek rozdělí: ${name}`, async () => {
			const both = `${cell(62, "1500")} ${cell(93, "Kc")}`;
			assert.deepEqual(await texts(await pageWith(both)), ["1500 Kc"]);
			// The lines of a table are drawn before the text, or after it.
			for (const content of [`${border} ${both}`, `${both} ${border}`]) {
				assert.deepEqual(await texts(await pageWith(content)), ["1500", "Kc"]);
			}
		});
	}

	it("jiné čáry řádek nerozdělí", async () => {
		const both = `${cell(62, "1500")} ${cell(93, "Kc")}`;
		for (const shape of [
			// Underline, highlight behind a word, a line lower, a line elsewhere,
			// a path that isn't drawn at all.
			"62 298 27 0.6 re f",
			"62 296 45 14 re f",
			"91 200 1 90 re f",
			"40 290 1 25 re f 130 290 1 25 re f",
			"91 290 1 25 re n",
		]) {
			assert.deepEqual(
				await texts(await pageWith(`${shape} ${both}`)),
				["1500 Kc"],
				shape,
			);
		}
	});

	it("stejný ořez kolem každého slova řádek nerozdělí (Word)", async () => {
		const run = (x: number, text: string): string =>
			`q 0.000008871 0 400 400 re W* n ${cell(x, text)} Q`;
		assert.deepEqual(
			await texts(await pageWith(run(62, "1500"), run(93, "Kc"))),
			["1500 Kc"],
		);
		// One word inside a clip of the whole page, the other without a clip.
		assert.deepEqual(
			await texts(await pageWith(run(62, "1500"), cell(93, "Kc"))),
			["1500 Kc"],
		);
	});
});

describe("čáry tabulky a text v různém obsahu stránky (Z-047)", () => {
	const cells =
		"BT /F1 12 Tf 60 300 Td (1500 Kc)Tj ET BT /F1 12 Tf 109 300 Td (ks)Tj ET";
	const border = "0.5 w 106 290 m 106 320 l S";

	/** The page draws `content` and in it the object X with `inner`. */
	async function withObject(
		content: string,
		inner: string,
		width = 400,
	): Promise<Uint8Array> {
		const doc = await PDFDocument.load(await pageWith(content));
		const page = doc.getPage(0);
		const fonts = page.node.Resources()?.get(PDFName.of("Font"));
		assert.ok(fonts);
		const form = doc.context.stream(inner, {
			Type: "XObject",
			Subtype: "Form",
			BBox: [0, 0, width, 400],
			Resources: { Font: fonts },
		});
		page.node.setXObject(PDFName.of("X"), doc.context.register(form));
		return doc.save();
	}

	it("čára na stránce rozdělí text ve vnořeném objektu", async () => {
		assert.deepEqual(await texts(await withObject(`${border} /X Do`, cells)), [
			"1500 Kc",
			"ks",
		]);
		assert.deepEqual(await texts(await withObject("/X Do", cells)), [
			"1500 Kc ks",
		]);
	});

	it("čára ve vnořeném objektu rozdělí text na stránce, jen když je vidět", async () => {
		assert.deepEqual(await texts(await withObject(`${cells} /X Do`, border)), [
			"1500 Kc",
			"ks",
		]);
		// The object is only 50 points wide: its line is cut off.
		assert.deepEqual(
			await texts(await withObject(`${cells} /X Do`, border, 50)),
			["1500 Kc ks"],
		);
		assert.deepEqual(
			await texts(await pageWith(`q 0 0 50 400 re W n ${border} Q ${cells}`)),
			["1500 Kc ks"],
		);
	});
});

describe("krajní případy se čtou rychle (Z-055)", () => {
	const readingTime = async (content: string): Promise<number> => {
		const bytes = await pageWith(content);
		const start = performance.now();
		await lines(bytes, 0);
		return performance.now() - start;
	};

	it("tisíce kusů textu nulové velikosti na jednom místě", async () => {
		const time = await readingTime(
			`BT /F1 0 Tf 50 300 Td ${"(a)Tj ".repeat(10_000)}ET`,
		);
		assert.ok(time < 1500, `${time.toFixed(0)} ms`);
	});

	it("řádek s tisíci samostatných mezer", async () => {
		const time = await readingTime(
			`BT /F1 12 Tf 0.01 0 0 1 50 300 Tm ${"( )Tj ".repeat(20_000)}(a)Tj ET`,
		);
		assert.ok(time < 1500, `${time.toFixed(0)} ms`);
	});
});

describe("mnoho stejných textů na stránce (Z-046)", () => {
	it("tisíce stejných buněk čtení nezdrží", async () => {
		const cell = (i: number): string =>
			`BT /F1 4 Tf ${(i % 80) * 5} ${Math.floor(i / 80) * 4} Td (0)Tj ET`;
		const bytes = await pageWith(
			Array.from({ length: 8000 }, (_, i) => cell(i)).join("\n"),
		);
		// The best of three: other tests running at the same time slow it down.
		const times: number[] = [];
		for (let i = 0; i < 3; i++) {
			const start = performance.now();
			const count = (await texts(bytes)).join("").replace(/\s/g, "").length;
			times.push(performance.now() - start);
			assert.equal(count, 8000);
		}
		// About 0.1 s; comparing every cell with all the others took 0.75 s.
		const took = times.map((time) => `${Math.round(time)} ms`).join(", ");
		assert.ok(Math.min(...times) < 500, took);
	});
});

describe("písma se symboly (Z-022)", () => {
	it("Symbol se čte jako řecká písmena a jde upravit stejným písmem", async () => {
		const bytes = await pageWithFonts(
			{ S: StandardFonts.Symbol },
			"BT 50 300 Td /S 12 Tf (abc \\266)Tj ET",
		);
		assert.deepEqual(await texts(bytes), ["αβχ ∂"]);
		const result = await replace(bytes, 0, "αβχ ∂", "γαβ");
		assert.equal(result.usedFallbackFont, false);
		assert.match(await pdfJsText(result.bytes, 1), /γαβ/);
		// A Latin letter isn't in the font.
		const latin = await replace(bytes, 0, "αβχ ∂", "abc");
		assert.equal(latin.usedFallbackFont, true);
	});

	it("ZapfDingbats se čte jako obrázkové znaky", async () => {
		const bytes = await pageWithFonts(
			{ Z: StandardFonts.ZapfDingbats },
			"BT 50 300 Td /Z 12 Tf (4)Tj ET",
		);
		assert.deepEqual(await texts(bytes), ["✔"]);
	});
});
