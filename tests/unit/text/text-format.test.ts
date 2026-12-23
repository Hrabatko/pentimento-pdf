// Spec 020, batch 2 – format of added text.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fontkit from "@cantoo/fontkit";
import { PDFDocument, rgb, StandardFonts } from "@cantoo/pdf-lib";
import { addText } from "../../../src/core/text/add-text.ts";
import {
	DEFAULT_TEXT_FORMAT,
	fontLabel,
	formatOptions,
	parseFillColor,
	parseSize,
} from "../../../src/core/text/text-format.ts";
import { loadFallback, pageWith, pdfJsText, value } from "./helpers.ts";

/** A page with "Jméno:" (Helvetica 14 red) and a line in an embedded Noto Serif. */
async function formPdf(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	doc.registerFontkit(fontkit);
	const page = doc.addPage([595, 842]);
	const helvetica = await doc.embedFont(StandardFonts.Helvetica);
	page.drawText("Jmeno:", {
		x: 50,
		y: 700,
		size: 14,
		font: helvetica,
		color: rgb(1, 0, 0),
	});
	const serif = await doc.embedFont(
		await loadFallback({ serif: true, bold: false, italic: false }),
		{ subset: false },
	);
	page.drawText("Příjmení a ěščřžýáíéůúňťď ĚŠČŘŽÝÁÍÉŮÚŇŤĎ", {
		x: 50,
		y: 400,
		size: 9,
		font: serif,
	});
	return doc.save();
}

describe("formát přidaného textu (020)", () => {
	it("velikost: číslo v rozsahu, i s čárkou; jinak nic", () => {
		assert.equal(parseSize("12"), 12);
		assert.equal(parseSize(" 10,5 "), 10.5);
		assert.equal(parseSize("0"), null);
		assert.equal(parseSize("abc"), null);
		assert.equal(parseSize("1000"), null);
	});

	it("barva z operací obsahu: RGB, šedá, CMYK, neznámá = černá", () => {
		assert.deepEqual(parseFillColor(["1 0 0 rg"]), [1, 0, 0]);
		assert.deepEqual(parseFillColor(["0.5 g"]), [0.5, 0.5, 0.5]);
		assert.deepEqual(parseFillColor(["/DeviceRGB cs", "0 0 1 sc"]), [0, 0, 1]);
		assert.deepEqual(parseFillColor(["0 0 0 1 k"]), [0, 0, 0]);
		assert.deepEqual(parseFillColor(["/P0 scn"]), [0, 0, 0]);
		assert.deepEqual(parseFillColor([]), [0, 0, 0]);
	});

	it("název písma pro lidi bez předpony podmnožiny", () => {
		assert.equal(fontLabel("ABCDEF+Calibri-Bold"), "Calibri Bold");
		assert.equal(fontLabel("Helvetica"), "Helvetica");
	});

	it("výchozí formát podle nejbližšího textu; písmo bez češtiny → Noto", async () => {
		const options = value(await formatOptions(await formPdf(), 0, [200, 705]));
		assert.equal(options.defaultFormat.size, 14);
		assert.deepEqual(options.defaultFormat.color, [1, 0, 0]);
		// Helvetica (WinAnsi) has no "ě": the default is Noto Sans.
		assert.equal(options.defaultFormat.documentFont, null);
		assert.equal(options.defaultFormat.style.serif, false);
		const helvetica = options.fonts.find((f) => f.label === "Helvetica");
		assert.ok(helvetica);
		assert.equal(helvetica.supports("Jan Novak"), true);
		assert.equal(helvetica.supports("Jan Novák ř"), false);
	});

	it("vedle textu platí jeho formát, i když je nadpis nad ním o kousek blíž", async () => {
		const bytes = await pageWith(
			"BT /F1 18 Tf 50 300 Td (Dlouhy nadpis nad tabulkou)Tj /F1 12 Tf 0 -30 Td (Celkem)Tj ET",
		);
		const options = value(await formatOptions(bytes, 0, [125, 276]));
		assert.equal(options.defaultFormat.size, 12);
	});

	it("u textu v písmu s češtinou je výchozí písmo dokumentu", async () => {
		const options = value(await formatOptions(await formPdf(), 0, [60, 395]));
		assert.equal(options.defaultFormat.size, 9);
		assert.notEqual(options.defaultFormat.documentFont, null);
		const font = options.fonts.find(
			(f) => f.name === options.defaultFormat.documentFont,
		);
		assert.match(font?.label ?? "", /NotoSerif/);
	});

	it("prázdná stránka: Noto Sans 11 bodů černě", async () => {
		const doc = await PDFDocument.create();
		doc.addPage();
		const options = value(await formatOptions(await doc.save(), 0, [10, 10]));
		assert.deepEqual(options.defaultFormat, DEFAULT_TEXT_FORMAT);
		assert.deepEqual(options.fonts, []);
	});

	it("zápis písmem dokumentu; chybějící znak = chyba a dokument se nezmění", async () => {
		const bytes = await formPdf();
		const options = value(await formatOptions(bytes, 0, [200, 705]));
		const helvetica = options.fonts.find((f) => f.label === "Helvetica");
		assert.ok(helvetica);
		const format = {
			...DEFAULT_TEXT_FORMAT,
			size: 14,
			documentFont: helvetica.name,
		};
		const added = value(
			await addText(
				bytes,
				{ pageIndex: 0, at: [120, 712], text: "Jan Novak", format, id: "a" },
				loadFallback,
			),
		);
		assert.match(await pdfJsText(added.bytes, 1), /Jan Novak/);
		const refused = await addText(
			bytes,
			{ pageIndex: 0, at: [120, 712], text: "Jan Řezník", format, id: "b" },
			loadFallback,
		);
		assert.equal(refused.ok, false);
		assert.equal(!refused.ok && refused.error.kind, "not-editable");
	});

	it("Noto: tučné, kurzíva, patkové, barva a velikost se zapíší", async () => {
		const doc = await PDFDocument.create();
		doc.addPage();
		const added = value(
			await addText(
				await doc.save(),
				{
					pageIndex: 0,
					at: [50, 700],
					text: "Šťastný",
					format: {
						size: 20,
						color: [0, 0.4, 0.85],
						style: { serif: true, bold: true, italic: true },
						documentFont: null,
						underline: false,
					},
					id: "c",
				},
				loadFallback,
			),
		);
		const options = value(await formatOptions(added.bytes, 0, [60, 690]));
		assert.equal(options.defaultFormat.size, 20);
		assert.deepEqual(options.defaultFormat.color, [0, 0.4, 0.85]);
		assert.deepEqual(options.defaultFormat.style, {
			serif: true,
			bold: true,
			italic: true,
		});
	});
});
