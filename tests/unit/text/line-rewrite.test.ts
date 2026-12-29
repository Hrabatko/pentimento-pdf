// What must not change when a line is rewritten: the text around it, the
// place, the colour (006; independent review 2026-12-23, points 3 and 11–14).
// Everything is checked by what pdf.js really draws.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PDFDict, PDFDocument, PDFName, StandardFonts } from "@cantoo/pdf-lib";
import { replaceTextLine } from "../../../src/core/text/text-edit.ts";
import { withoutUnusedObjects } from "../../../src/core/unused-objects.ts";
import { foundIn } from "../../support/whole-file.ts";
import { type DrawnChar, drawnChars, placeOf } from "./drawn-text.ts";
import {
	contentParts,
	lines,
	loadFallback,
	pageWithFonts,
	replace,
	value,
} from "./helpers.ts";

const FONTS = {
	F1: StandardFonts.Helvetica,
	F2: StandardFonts.HelveticaBold,
	F3: StandardFonts.TimesRoman,
	F4: StandardFonts.Courier,
};

const page = (content: string): Promise<Uint8Array> =>
	pageWithFonts(FONTS, content);

const textOf = (chars: readonly DrawnChar[]): string =>
	chars.map(({ char }) => char).join("");

function place(chars: readonly DrawnChar[], text: string): DrawnChar {
	const found = placeOf(chars, text);
	assert.ok(found, `„${text}“ není nakreslený: ${textOf(chars)}`);
	return found.start;
}

function assertSamePlace(actual: DrawnChar, expected: DrawnChar): void {
	assert.ok(
		Math.abs(actual.x - expected.x) < 0.02 &&
			Math.abs(actual.y - expected.y) < 0.02,
		`„${expected.char}“ se posunulo: ${expected.x}, ${expected.y} → ${actual.x}, ${actual.y}`,
	);
}

/**
 * Rewrites one line; the new text must start where the old one did and the
 * `kept` texts must stay as they are (place and colour).
 */
async function assertRewrite(
	content: string,
	oldText: string,
	newText: string,
	kept: readonly string[],
): Promise<Uint8Array> {
	const bytes = await page(content);
	const before = await drawnChars(bytes);
	const { bytes: edited } = await replace(bytes, 0, oldText, newText);
	const after = await drawnChars(edited);
	for (const text of kept) {
		assertSamePlace(place(after, text), place(before, text));
		assert.equal(place(after, text).color, place(before, text).color, text);
	}
	if (newText !== "") {
		assertSamePlace(place(after, newText), place(before, oldText));
		assert.equal(
			place(after, newText).color,
			place(before, oldText).color,
			"barva nového textu",
		);
	}
	return edited;
}

describe("po úpravě části řádku zůstane zbytek na místě (Z-015)", () => {
	const three =
		"BT 50 300 Td /F1 12 Tf (Cena: )Tj /F2 12 Tf (1500)Tj /F1 12 Tf ( Kc bez DPH)Tj ET";

	for (const [oldText, newText, kept] of [
		["Cena: ", "Nova cena: ", ["1500", "Kc bez DPH"]],
		["Cena: ", "", ["1500", "Kc bez DPH"]],
		["1500", "9", ["Cena:", "Kc bez DPH"]],
		["1500", "", ["Cena:", "Kc bez DPH"]],
		[" Kc bez DPH", " EUR", ["Cena:", "1500"]],
	] as const) {
		it(`tři části různým písmem: „${oldText}“ → „${newText}“`, async () => {
			await assertRewrite(three, oldText, newText.trimEnd(), kept);
		});
	}

	it("řádek zapsaný apostrofem a uvozovkami", async () => {
		await assertRewrite(
			"BT 12 TL 50 312 Td /F1 12 Tf (Prvni)' /F2 12 Tf (druhy)Tj /F1 12 Tf (dalsi)' ET",
			"Prvni",
			"Zmena radku",
			["druhy", "dalsi"],
		);
		await assertRewrite(
			"BT 12 TL 50 312 Td /F1 12 Tf 3 0.5 (Prvni cast)\" /F2 12 Tf (druha cast)Tj (dalsi cast)' ET",
			"Prvni cast",
			"Zmena",
			["druha cast", "dalsi cast"],
		);
	});

	it("rozpaly, zúžené písmo a posunutá účaří", async () => {
		await assertRewrite(
			"BT 50 300 Td /F1 12 Tf 1 Tc 4 Tw 80 Tz 3 Ts (Prvni cast )Tj /F2 12 Tf (druha cast)Tj 0 -20 Td (dalsi radek)Tj ET",
			"Prvni cast ",
			"Zmena",
			["druha cast", "dalsi radek"],
		);
	});

	it("řádek z částí s různými rozpaly: další text si nechá svoje", async () => {
		await assertRewrite(
			"BT 50 300 Td /F1 12 Tf 2 Tw (prvni cast )Tj 5 Tw 0.3 Tc (druha cast )Tj /F2 12 Tf (treti cast)Tj 0 -20 Td (dalsi radek)Tj ET",
			"prvni cast druha cast ",
			"zmena",
			["treti cast", "dalsi radek"],
		);
	});

	it("další řádky zapsané posunem od upraveného", async () => {
		await assertRewrite(
			"BT /F1 12 Tf 1 0 0 1 50 300 Tm 14 TL (Prvni)Tj ( radek)Tj T* (Druhy radek)Tj 10 -20 Td (Treti radek)Tj ET",
			"Prvni radek",
			"Zmena",
			["Druhy radek", "Treti radek"],
		);
	});

	it("náhradní písmo: další text zůstane původním písmem na místě", async () => {
		const edited = await assertRewrite(
			"BT 50 300 Td /F1 12 Tf (Cena )Tj /F2 12 Tf (1500)Tj /F1 12 Tf ( Kc)Tj ET",
			"1500",
			"čtyři",
			["Cena", "Kc"],
		);
		const [first] = await lines(edited, 0);
		assert.equal(first?.style.bold, false);
	});

	it("vzdálený sloupec zapsaný ve stejném příkazu zůstane na místě", async () => {
		const content =
			"BT 50 300 Td /F1 12 Tf [(Vlevo) -8000 (Vpra) 20 (vo)]TJ /F2 12 Tf (dal)Tj ET";
		const texts = (await lines(await page(content), 0)).map((l) => l.text);
		assert.deepEqual(texts, ["Vlevo", "Vpravo", "dal"]);
		await assertRewrite(content, "Vlevo", "Leva strana", ["Vpravo", "dal"]);
		await assertRewrite(content, "Vpravo", "Prava", ["Vlevo", "dal"]);
		await assertRewrite(content, "Vlevo", "", ["Vpravo", "dal"]);
	});
});

describe("poloha upraveného textu", () => {
	it("text za jiným textem standardním písmem bez šířek (Z-019)", async () => {
		await assertRewrite(
			"BT 50 300 Td /F1 12 Tf (iiiiiiiiiiiiiiii: )Tj /F2 12 Tf (konec)Tj ET",
			"konec",
			"Konec",
			["iiii"],
		);
	});

	it("rámeček řádku sedí u všech standardních písem (Z-019)", async () => {
		const text = "Willi: AVATAR, 100 % (iiii)";
		for (const font of Object.values(StandardFonts)) {
			if (font === "Symbol" || font === "ZapfDingbats") {
				continue;
			}
			const bytes = await pageWithFonts(
				{ F1: font },
				`BT 50 300 Td /F1 20 Tf (${text.replace(/[()]/g, "\\$&")})Tj ET`,
			);
			const [line] = await lines(bytes, 0);
			const last = (await drawnChars(bytes)).at(-1);
			assert.ok(line && last);
			assert.ok(
				Math.abs(line.bbox[2] - last.end) < 0.5,
				`${font}: ${line.bbox[2]} × ${last.end}`,
			);
		}
	});

	it("řádek, který začíná posunem, neuskočí (Z-020)", async () => {
		await assertRewrite(
			"BT 50 300 Td /F1 12 Tf [-3000(posunuto)]TJ 0 -20 Td (dalsi)Tj ET",
			"posunuto",
			"Posunuto",
			["dalsi"],
		);
	});
});

describe("barva textu (Z-018)", () => {
	const colored =
		"BT 50 300 Td /F1 12 Tf (Cena )Tj 1 0 0 rg (1500)Tj 0 g ( Kc)Tj ET";

	it("barevná část řádku se upravuje zvlášť a barvy zůstanou", async () => {
		await assertRewrite(colored, "1500", "1600", ["Cena", "Kc"]);
		await assertRewrite(colored, "Cena ", "Nova cena", ["1500", "Kc"]);
	});

	it("výchozí černá nepřevezme barvu nastavenou až za řádkem", async () => {
		await assertRewrite(
			"BT /F1 12 Tf 50 300 Td (Prvni radek)Tj 1 0 0 rg 0 -20 Td (Cerveny radek)Tj ET",
			"Prvni radek",
			"Novy radek",
			["Cerveny radek"],
		);
	});

	it("stejná barva zapsaná jinak řádek nerozdělí", async () => {
		const bytes = await page(
			"BT 50 300 Td /F1 12 Tf (Je)Tj 0 g (den)Tj 0 0 0 rg ( ra)Tj 0.0 G (dek)Tj ET",
		);
		assert.deepEqual(
			(await lines(bytes, 0)).map((l) => l.text),
			["Jeden radek"],
		);
	});

	it("barva obrysu a způsob kreslení zůstanou původní", async () => {
		const { bytes } = await replace(
			await page(
				"BT /F1 24 Tf 50 300 Td 1 Tr (Obrys)Tj 0 1 0 RG 0 Tr 0 -30 Td (Dalsi)Tj ET",
			),
			0,
			"Obrys",
			"Novy",
		);
		const chars = await drawnChars(bytes);
		assert.equal(place(chars, "Novy").render, 1);
		assert.equal(place(chars, "Dalsi").render, 0);
		const doc = await PDFDocument.load(bytes);
		assert.ok(doc.getPageCount() === 1);
	});

	it("text ve vnořeném objektu si nechá barvu zděděnou ze stránky", async () => {
		const doc = await PDFDocument.create({ updateMetadata: false });
		const sheet = doc.addPage([400, 400]);
		const font = await doc.embedFont(StandardFonts.Helvetica);
		const form = doc.context.stream(
			"BT /F1 12 Tf 50 300 Td (Zdedena)Tj 0 0 1 rg 0 -20 Td (Modra)Tj ET",
			{
				Type: "XObject",
				Subtype: "Form",
				BBox: [0, 0, 400, 400],
				Resources: { Font: { F1: font.ref } },
			},
		);
		sheet.node.setXObject(PDFName.of("X"), doc.context.register(form));
		sheet.node.set(
			PDFName.of("Contents"),
			doc.context.register(doc.context.stream("1 0 0 rg /X Do")),
		);
		const { bytes } = await replace(await doc.save(), 0, "Zdedena", "Nova");
		const chars = await drawnChars(bytes);
		assert.equal(place(chars, "Nova").color, "#ff0000");
		assert.equal(place(chars, "Modra").color, "#0000ff");
	});
});

describe("jinak nakreslená část řádku (Z-042)", () => {
	/** A page with two graphics states: G1 is transparent, G2 is as usual. */
	async function pageWithStates(content: string): Promise<Uint8Array> {
		const doc = await PDFDocument.load(await page(content));
		const states = doc.context.obj({
			G1: { ca: 0.3 },
			G2: { ca: 1, BM: "Normal", SMask: "None" },
			G3: { ca: 1, BM: ["Multiply", "Normal"] },
			G4: { CA: 0.3 },
		});
		doc.getPage(0).node.Resources()?.set(PDFName.of("ExtGState"), states);
		return doc.save();
	}
	const read = async (content: string): Promise<string[]> =>
		(await lines(await pageWithStates(content), 0)).map(({ text }) => text);
	const START = "BT /F1 14 Tf 50 300 Td";

	for (const [what, content] of [
		["průhlednost", `${START} (Plny )Tj /G1 gs (jiny)Tj ET`],
		["prolínání barev", `${START} (Plny )Tj /G3 gs (jiny)Tj ET`],
		["barva obrysu", `1 Tr 1 0 0 RG ${START} (Plny )Tj 0 0 1 RG (jiny)Tj ET`],
		["průhlednost obrysu", `1 Tr ${START} (Plny )Tj /G4 gs (jiny)Tj ET`],
		["horní index", `${START} (Plny )Tj 4 Ts (jiny)Tj ET`],
		["rozestupy písmen", `${START} (Plny )Tj 4 Tc (jiny)Tj ET`],
		["zúžené písmo", `${START} (Plny )Tj 60 Tz (jiny)Tj ET`],
		[
			"zúžení maticí",
			"BT /F1 1 Tf 14 0 0 14 50 300 Tm (Plny )Tj 9 0 0 14 86 300 Tm (jiny)Tj ET",
		],
		[
			"velikost maticí",
			"BT /F1 1 Tf 14 0 0 14 50 300 Tm (Plny )Tj 20 0 0 20 86 300 Tm (jiny)Tj ET",
		],
	] as const) {
		it(`${what}: část se upravuje zvlášť a druhá zůstane beze změny`, async () => {
			const bytes = await pageWithStates(content);
			assert.deepEqual(
				(await lines(bytes, 0)).map(({ text }) => text),
				["Plny ", "jiny"],
			);
			const { bytes: edited } = await replace(bytes, 0, "Plny ", "Novy ");
			const [before, after] = [
				await drawnChars(bytes),
				await drawnChars(edited),
			];
			// Everything pdf.js knows about the letters of the other part.
			const look = (chars: readonly DrawnChar[]): unknown[] =>
				chars.slice(-4).map((char) => ({
					...char,
					x: char.x.toFixed(2),
					end: char.end.toFixed(2),
				}));
			assert.deepEqual(look(after), look(before));
			// The new text is written before the change of the look.
			const [written = ""] = await contentParts(edited, 0);
			const change = /\/G\d gs|0 0 1 RG/.exec(written);
			assert.ok(change === null || written.lastIndexOf("Tm", change.index) > 0);
		});
	}

	it("malé rozdíly, mezery a stejné hodnoty řádek nerozdělí", async () => {
		for (const content of [
			`/G2 gs ${START} (Stale )Tj /G2 gs (stejny)Tj ET`,
			`${START} (Stale )Tj /G2 gs (stejny)Tj ET`,
			// Without outlines their colour can't be seen.
			`${START} (Stale )Tj 0 0 1 RG /G4 gs (stejny)Tj ET`,
			`${START} (Stale )Tj 0.2 Tc 97 Tz 0.3 Ts (stejny)Tj ET`,
			// Word writes the spaces between spaced-out words without the spacing.
			`${START} 3 Tc (Stale)Tj 0 Tc ( )Tj 3 Tc (stejny)Tj ET`,
		]) {
			assert.deepEqual(await read(content), ["Stale stejny"], content);
		}
	});

	it("nový text má vzhled prvního písmene, ne mezery před ním", async () => {
		const { bytes } = await replace(
			await page(`${START} 4 Tc ( )Tj 0 Tc (Nadpis)Tj ET`),
			0,
			" Nadpis",
			"Text",
		);
		const [first, second] = await drawnChars(bytes);
		assert.ok(first && second);
		// Helvetica: T is 0.611 of the size wide.
		assert.ok(Math.abs(second.x - first.x - 0.611 * 14) < 0.1);
	});
});

describe("písmo s více podobami stejného znaku (např. kapitálky)", () => {
	/** Helvetica whose capital letters stand for small capitals "a", "b"… */
	async function smallCapitals(content: string): Promise<Uint8Array> {
		const doc = await PDFDocument.load(await page(content));
		const fonts = doc.getPage(0).node.Resources()?.lookup(PDFName.of("Font"));
		assert.ok(fonts instanceof PDFDict);
		const font = fonts.lookup(PDFName.of("F1"));
		assert.ok(font instanceof PDFDict);
		const table = [..."abcdef"].flatMap((char) => {
			const hex = (text: string): string =>
				text.charCodeAt(0).toString(16).padStart(2, "0");
			const unicode = `<00${hex(char)}>`;
			return [
				`<${hex(char.toUpperCase())}> ${unicode}`,
				`<${hex(char)}> ${unicode}`,
			];
		});
		const stream = doc.context.stream(
			`1 begincodespacerange <00> <ff> endcodespacerange ${table.length} beginbfchar ${table.join(" ")} endbfchar`,
		);
		font.set(PDFName.of("ToUnicode"), doc.context.register(stream));
		return doc.save();
	}
	const content =
		"BT /F1 12 Tf 50 300 Td (abcd)Tj 0 -20 Td (ABCDE)Tj 0 -20 Td (eef)Tj ET";

	it("nový text dostane stejnou podobu, jakou má upravovaný řádek", async () => {
		const bytes = await smallCapitals(content);
		for (const [index, codes] of [
			[0, "64636261"],
			[1, "44434241"],
		] as const) {
			const result = value(
				await replaceTextLine(bytes, 0, index, "dcba", loadFallback),
			);
			assert.equal(result.usedFallbackFont, false);
			assert.match(
				(await contentParts(result.bytes, 0)).join("\n"),
				new RegExp(`<${codes}> Tj`),
			);
		}
	});

	it("slova, která se nezměnila, si nechají svou podobu (Z-050)", async () => {
		const bytes = await smallCapitals(
			"BT /F1 12 Tf 50 300 Td (ab CD ef AB cd)Tj ET",
		);
		const result = value(
			await replaceTextLine(bytes, 0, 0, "ab cd fe ab cda", loadFallback),
		);
		assert.equal(result.usedFallbackFont, false);
		const written = (await contentParts(result.bytes, 0)).join("\n");
		// ab CD fe AB cda: the new letters look like those next to them.
		assert.match(written, /<616220434420666520414220636461> Tj/);
	});

	it("znak, který v řádku není, dostane v dokumentu nejčastější podobu", async () => {
		const bytes = await smallCapitals(content);
		const result = value(
			await replaceTextLine(bytes, 0, 0, "ef", loadFallback),
		);
		assert.match((await contentParts(result.bytes, 0)).join("\n"), /<6566> Tj/);
	});
});

describe("slova, která se nezměnila, zůstanou, jak byla (Z-051)", () => {
	/** Distances between the starts of neighbouring letters of a text. */
	const steps = (chars: readonly DrawnChar[], text: string): number[] => {
		const from = chars.indexOf(place(chars, text));
		const word = chars.slice(from, from + text.length);
		return word.slice(1).map(({ x }, i) => x - (word[i]?.x ?? 0));
	};
	function assertSameSteps(
		after: readonly DrawnChar[],
		before: readonly DrawnChar[],
		text: string,
	): void {
		const [now, old] = [steps(after, text), steps(before, text)];
		assert.ok(
			now.every((step, i) => Math.abs(step - (old[i] ?? 0)) < 0.02),
			`rozestupy v „${text}“: ${old} → ${now}`,
		);
	}
	const TITLE = "[(R) -300 (O) -300 (Z) -300 (T) -300 (A) -300 (H)]TJ";

	it("roztažené slovo uprostřed řádku a vyrovnané dvojice písmen", async () => {
		const bytes = await page(
			`BT /F1 12 Tf 50 300 Td (Zde )Tj ${TITLE} [( T) 120 (AVA) 80 (T konec)]TJ ET`,
		);
		const before = await drawnChars(bytes);
		for (const [newText, drawn, kept] of [
			[
				"Tady R O Z T A H TAVAT konec",
				"Tady ROZTAH TAVAT konec",
				"ROZTAH TAVAT konec",
			],
			[
				"Zde R O Z T A H TAVAT a dost",
				"Zde ROZTAH TAVAT a dost",
				"Zde ROZTAH TAVAT ",
			],
			["Zde R O Z T A H slovo konec", "Zde ROZTAH slovo konec", "Zde ROZTAH "],
		] as const) {
			const { bytes: edited } = await replace(
				bytes,
				0,
				"Zde R O Z T A H TAVAT konec",
				newText,
			);
			const after = await drawnChars(edited);
			assert.equal(textOf(after), drawn);
			assertSameSteps(after, before, kept);
		}
	});

	it("řádek zarovnaný do bloku: mezery mezi slovy zůstanou", async () => {
		const bytes = await page(
			"BT /F1 12 Tf 50 300 Td [(jedna) -900 (dva) -900 (tri) -900 (ctyri)]TJ ET",
		);
		const before = await drawnChars(bytes);
		const { bytes: edited } = await replace(
			bytes,
			0,
			"jedna dva tri ctyri",
			"jedna dva pet ctyri",
		);
		const after = await drawnChars(edited);
		assertSamePlace(place(after, "dva"), place(before, "dva"));
		assertSamePlace(place(after, "pet"), place(before, "tri"));
		const gap = (chars: readonly DrawnChar[], a: string, b: string): number =>
			place(chars, b).x - (placeOf(chars, a)?.end.end ?? 0);
		assert.ok(
			Math.abs(gap(after, "pet", "ctyri") - gap(before, "tri", "ctyri")) < 0.02,
		);
	});

	it("každé slovo zapsané zvlášť a trochu jinak: nic neuskočí", async () => {
		const content =
			"BT /F1 12 Tf 1 0 0 1 50 300 Tm (jedna )Tj 0.2 Tc 1 0 0 1 86 300 Tm (dva )Tj 0 Tc 98 Tz 1 0 0 1 112 300 Tm (tri )Tj 1 0 0 1 131 300 Tm (ctyri)Tj ET";
		const bytes = await page(content);
		const before = await drawnChars(bytes);
		const { bytes: edited } = await replace(
			bytes,
			0,
			"jedna dva tri ctyri",
			"jedna dva tri pet",
		);
		const after = await drawnChars(edited);
		for (const word of ["jedna", "dva", "tri"]) {
			assertSamePlace(place(after, word), place(before, word));
		}
		assertSamePlace(place(after, "pet"), place(before, "ctyri"));
	});

	it("obě vrstvy napodobeného tučného písma mají stejné rozestupy", async () => {
		const bytes = await page(
			`BT /F1 12 Tf 50 300 Td (Zde )Tj ${TITLE} ET BT /F1 1 Tf 12 0 0 12 50.3 300 Tm (Zde )Tj ${TITLE} ET`,
		);
		const text = "Zde R O Z T A H";
		assert.deepEqual(
			(await lines(bytes, 0)).map((line) => line.text),
			[text],
		);
		const { bytes: edited } = await replace(bytes, 0, text, `X${text}`);
		const after = await drawnChars(edited);
		const half = after.length / 2;
		assert.equal(half, 11);
		for (let i = 0; i < half; i++) {
			const shift: number = (after[half + i]?.x ?? 0) - (after[i]?.x ?? 0);
			assert.ok(Math.abs(shift - 0.3) < 0.02, `${i}: ${shift}`);
		}
	});
});

describe("řádek, který začíná jinak velkou mezerou (Z-052)", () => {
	it("nový text má velikost písmen, ne té mezery", async () => {
		const bytes = await page(
			"BT /F1 1 Tf 30 0 0 30 50 300 Tm ( )Tj 12 0 0 12 58.34 300 Tm (Nadpis)Tj ET",
		);
		const [line] = await lines(bytes, 0);
		assert.ok(line);
		assert.equal(line.text, " Nadpis");
		assert.ok(Math.abs(line.fontSize - 12) < 0.01);
		assert.ok(line.bbox[3] - line.bbox[1] < 15, "výška rámečku");
		const { bytes: edited } = await replace(bytes, 0, " Nadpis", " Nadpisy");
		const chars = await drawnChars(edited);
		assert.ok(chars.every(({ size }) => Math.abs(size - 12) < 0.01));
		assertSamePlace(
			place(chars, "Nadpisy"),
			place(await drawnChars(bytes), "Nadpis"),
		);
	});
});

describe("text nakreslený dvakrát (Z-021)", () => {
	async function assertBothChanged(
		content: string,
		oldText: string,
		newText: string,
		words: readonly string[],
	): Promise<DrawnChar[]> {
		const bytes = await page(content);
		assert.deepEqual(
			(await lines(bytes, 0)).map((l) => l.text),
			[oldText],
		);
		const { bytes: edited } = await replace(bytes, 0, oldText, newText);
		const chars = await drawnChars(edited);
		assert.equal(textOf(chars), newText + newText);
		const saved = value(await withoutUnusedObjects(edited));
		assert.deepEqual(await foundIn(saved, words), []);
		return chars;
	}

	it("napodobené tučné písmo: změní se obě kopie", async () => {
		const chars = await assertBothChanged(
			"BT /F1 12 Tf 50 300 Td (Nadpis)Tj 0.3 0 Td (Nadpis)Tj ET",
			"Nadpis",
			"Titulek",
			["Nadpis"],
		);
		assert.ok(Math.abs((chars[0]?.x ?? 0) - 50) < 0.01);
		assert.ok(Math.abs((chars[7]?.x ?? 0) - 50.3) < 0.01);
	});

	it("po slovech, každé hned dvakrát", async () => {
		await assertBothChanged(
			"BT /F1 12 Tf 50 300 Td (Velky )Tj ET BT /F1 12 Tf 50.3 300 Td (Velky )Tj ET BT /F1 12 Tf 87 300 Td (nadpis)Tj ET BT /F1 12 Tf 87.3 300 Td (nadpis)Tj ET",
			"Velky nadpis",
			"Titulek",
			["Velky", "nadpis"],
		);
	});

	it("stín jinou barvou zůstane stínem", async () => {
		const chars = await assertBothChanged(
			"0.7 g BT /F1 12 Tf 51 299 Td (Nad)Tj (pis)Tj ET 0 g BT /F1 12 Tf 50 300 Td (Nad)Tj (pis)Tj ET",
			"Nadpis",
			"Titulek",
			["Nad", "pis"],
		);
		assert.notEqual(chars[0]?.color, chars[7]?.color);
	});

	it("každá vrstva rozdělená na kusy jinak (Z-044)", async () => {
		for (const [first, second] of [
			["(Dve slova)Tj", "(Dve )Tj (slova)Tj"],
			["(Dve )Tj (slova)Tj", "(Dve slova)Tj"],
			["(Dve )Tj (slova)Tj", "(Dve sl)Tj (ova)Tj"],
			["(Dve)Tj 24.67 0 Td (slova)Tj", "[(Dve )(sl)(ova)]TJ"],
		]) {
			await assertBothChanged(
				`BT /F1 12 Tf 50 300 Td ${first} ET BT /F1 12 Tf 50.3 300 Td ${second} ET`,
				"Dve slova",
				"Titulek",
				["Dve", "slova"],
			);
		}
	});

	it("tři vrstvy, dvě z nich rozdělené stejně", async () => {
		const bytes = await page(
			"BT /F1 12 Tf 50 300 Td (Dve slova)Tj ET BT /F1 12 Tf 50.2 300 Td (Dve )Tj (slova)Tj ET BT /F1 12 Tf 50.4 300 Td (Dve slova)Tj ET",
		);
		const { bytes: edited } = await replace(bytes, 0, "Dve slova", "Nove");
		assert.equal(textOf(await drawnChars(edited)), "NoveNoveNove");
	});

	it("jen jedno slovo dvakrát: zbytek řádku se nezdvojí", async () => {
		const edited = await assertRewrite(
			"BT /F1 12 Tf 50 300 Td (Cena )Tj (1500)Tj ET BT /F1 12 Tf 82.31 300 Td (1500)Tj ET BT /F1 12 Tf 109 300 Td (Kc)Tj ET",
			"1500",
			"99",
			["Cena", "Kc"],
		);
		assert.equal(textOf(await drawnChars(edited)), "Cena 9999Kc");
	});

	it("dvě stejná písmena vedle sebe nejsou kopie", async () => {
		const bytes = await page(
			"BT /F1 12 Tf 50 300 Td (i)Tj (l)Tj (l)Tj (l)Tj (i)Tj (i)Tj ET",
		);
		assert.deepEqual(
			(await lines(bytes, 0)).map((l) => l.text),
			["illlii"],
		);
	});
});

/** Numbers that look random but are the same in every run. */
function randomFrom(seed: number): (limit: number) => number {
	let state = seed;
	return (limit) => {
		state = (state * 48271) % 2147483647;
		return state % limit;
	};
}

const WORDS = ["alfa", "beta ", " gama", "delta", "eta", "theta ", "jota"];

/** A page of short texts written in all the ways the format allows. */
function randomContent(random: (limit: number) => number): string {
	const pick = <T>(items: readonly T[]): T => {
		const item = items[random(items.length)];
		assert.ok(item !== undefined);
		return item;
	};
	const out = ["BT 50 380 Td /F1 12 Tf 15 TL"];
	for (let i = 0; i < 24; i++) {
		// Every text is unique, so that it can be found after the edit.
		const text = `${pick(WORDS)}${i.toString().padStart(2, "0")}`;
		out.push(
			pick(
				[
					"",
					"",
					() => `/F${1 + random(4)} ${pick([9, 12])} Tf`,
					() => pick(["1 0 0 rg", "0 g", "0 0 1 rg"]),
					() => `${pick([0, 0.5, 1])} Tc`,
					() => `${pick([0, 2])} Tw`,
					() => `${pick([100, 90])} Tz`,
					() => `${pick([0, 2])} Ts`,
					() => `${random(40)} -${15 + random(4)} Td`,
					() => `1 0 0 1 ${50 + random(60)} ${40 + random(300)} Tm`,
					() => "ET BT 60 20 Td",
				].map((item) => (typeof item === "string" ? item : item())),
			),
		);
		out.push(
			pick([
				`(${text})Tj`,
				`(${text})Tj`,
				`(${text})'`,
				`1 0.2 (${text})"`,
				`[-${random(900)}(${text.slice(0, 3)}) 40 (${text.slice(3)})]TJ`,
				`[(${text}) -${random(600)}]TJ`,
			]),
		);
	}
	return [...out, "ET"].join("\n");
}

describe("náhodně složený obsah", () => {
	it("po připsání znaku zůstanou původní písmena řádku, jak byla", async () => {
		let checked = 0;
		for (let seed = 1; seed <= 60; seed++) {
			const random = randomFrom(seed + 1000);
			const content = randomContent(random);
			const bytes = await page(content);
			const before = await drawnChars(bytes);
			const all = await lines(bytes, 0);
			const line = all[random(all.length)];
			assert.ok(line);
			const atEnd = random(2) === 0;
			const newText = atEnd ? `${line.text}X` : `X${line.text}`;
			const result = value(
				await replaceTextLine(bytes, 0, line.index, newText, () =>
					Promise.reject(new Error("náhradní písmo není potřeba")),
				),
			);
			const after = await drawnChars(result.bytes);
			const label = `seed ${seed}, „${line.text}“ → „${newText}“\n${content}`;
			// Spaces made by a shift aren't drawn; those at the ends are.
			const drawn = (text: string): string => text.replaceAll(" ", "");
			const find = (chars: readonly DrawnChar[]): DrawnChar[] => {
				const visible = chars.filter(({ char }) => char.trim() !== "");
				const at = textOf(visible).indexOf(drawn(line.text));
				assert.ok(at !== -1, label);
				return visible.slice(at, at + drawn(line.text).length);
			};
			const [old, now] = [find(before), find(after)];
			const shift = (now[0]?.x ?? 0) - (old[0]?.x ?? 0);
			assert.ok(atEnd ? Math.abs(shift) < 0.05 : shift > 1, label);
			for (const [i, char] of old.entries()) {
				const moved = (now[i]?.x ?? 0) - char.x;
				assert.ok(
					Math.abs(moved - shift) < 0.05 &&
						Math.abs((now[i]?.y ?? 0) - char.y) < 0.6,
					`${char.char}: ${moved} místo ${shift}\n${label}`,
				);
				checked++;
			}
		}
		assert.ok(checked > 300);
	});

	it("po úpravě libovolného řádku se ostatní text nepohne a nezmění barvu", async () => {
		for (let seed = 1; seed <= 60; seed++) {
			const random = randomFrom(seed);
			const content = randomContent(random);
			const bytes = await page(content);
			const before = await drawnChars(bytes);
			const all = await lines(bytes, 0);
			const line = all[random(all.length)];
			assert.ok(line);
			const newText = random(4) === 0 ? "" : "NOVY";
			const result = value(
				await replaceTextLine(bytes, 0, line.index, newText, () =>
					Promise.reject(new Error("náhradní písmo není potřeba")),
				),
			);
			const after = await drawnChars(result.bytes);
			const label = `seed ${seed}, „${line.text}“ → „${newText}“\n${content}`;
			// What was drawn, without the edited line and with the new text left out.
			const numbers = new Set(line.text.match(/\d\d/g) ?? []);
			const groups = (
				chars: readonly DrawnChar[],
			): Map<string, DrawnChar[]> => {
				const map = new Map<string, DrawnChar[]>();
				const text = textOf(chars);
				for (const match of text.matchAll(/[a-z]+ ?\d\d/g)) {
					const number = match[0].slice(-2);
					if (!numbers.has(number)) {
						map.set(
							number,
							chars.slice(match.index, match.index + match[0].length),
						);
					}
				}
				return map;
			};
			const old = groups(before);
			const now = groups(after);
			assert.deepEqual([...now.keys()], [...old.keys()], label);
			for (const [number, chars] of old) {
				chars.forEach((char, i) => {
					const other = now.get(number)?.[i];
					assert.ok(other, label);
					assert.equal(other.char, char.char, label);
					assert.equal(other.color, char.color, label);
					assert.ok(
						Math.abs(other.x - char.x) < 0.05 &&
							Math.abs(other.y - char.y) < 0.05 &&
							Math.abs(other.end - char.end) < 0.05,
						`${number}: ${char.x}, ${char.y} → ${other.x}, ${other.y}\n${label}`,
					);
				});
			}
			if (newText !== "") {
				// The first character of the old line, found by its number.
				const [number = ""] = line.text.match(/\d\d/) ?? [];
				const text = textOf(before);
				const letters = text.slice(0, text.indexOf(number)).search(/[a-z]+ ?$/);
				const first = before[line.text.startsWith(" ") ? letters - 1 : letters];
				const written = placeOf(after, "NOVY")?.start;
				assert.ok(first && written, label);
				assert.ok(Math.abs(first.x - written.x) < 0.05, label);
				assert.ok(Math.abs(first.y - written.y) < 0.05, label);
				assert.equal(first.color, written.color, label);
			}
		}
	});
});
