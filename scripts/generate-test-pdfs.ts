// Creates sample PDFs for tests in tests/data/. No sensitive data, only
// made-up text. Run with `npm.cmd run testdata` (and automatically before
// `npm.cmd run verify`), so the data always matches this script.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fontkit from "@cantoo/fontkit";
import {
	decodePDFRawStream,
	degrees,
	PageSizes,
	PDFDict,
	PDFDocument,
	type PDFFont,
	type PDFForm,
	PDFHexString,
	PDFName,
	type PDFPage,
	PDFRawStream,
	PDFRef,
	PDFString,
	rgb,
	StandardFonts,
} from "@cantoo/pdf-lib";
import {
	BOOKMARKS,
	CONTENTS,
	CZECH_PAGES,
	DATA_FILES,
	FORM,
	LAYERS,
	LINE_PARTS,
	LONG_DOCUMENT_PAGES,
	MISSING_GLYPH,
	NESTED,
	ODDLY_WRITTEN,
	PAGE_LINK,
	SCAN,
	SCAN_TEXT,
	TEST_PASSWORD,
	TEXT_EDIT,
	ZERO_WIDTH,
} from "../tests/data/test-data.ts";
import { contractDocument } from "../tests/support/contract.ts";
import { fillableForm } from "../tests/support/fillable-form.ts";
import { withHiddenData } from "../tests/support/hidden-data.ts";
import { paragraphDocument } from "../tests/support/paragraph-document.ts";
import { markAsPdfA } from "../tests/support/pdfa.ts";
import { rasterizeText } from "./raster-text.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "tests", "data");
const fontDir = join(root, "node_modules", "@expo-google-fonts", "noto-sans");
const fontPath = join(fontDir, "400Regular", "NotoSans_400Regular.ttf");
const boldFontPath = join(fontDir, "700Bold", "NotoSans_700Bold.ttf");

async function newDocument(): Promise<{ doc: PDFDocument; font: PDFFont }> {
	const doc = await PDFDocument.create();
	doc.registerFontkit(fontkit);
	const font = await doc.embedFont(await readFile(fontPath), { subset: true });
	doc.setTitle("Testovací dokument");
	doc.setProducer("PDF editor – generátor testovacích dat");
	return { doc, font };
}

function writeLines(
	page: ReturnType<PDFDocument["addPage"]>,
	font: PDFFont,
	lines: readonly string[],
): void {
	const { height } = page.getSize();
	lines.forEach((line, index) => {
		page.drawText(line, {
			x: 50,
			y: height - 60 - index * 24,
			size: 14,
			font,
			color: rgb(0.1, 0.1, 0.1),
		});
	});
}

async function czechDocument(): Promise<Uint8Array> {
	const { doc, font } = await newDocument();
	for (const page of CZECH_PAGES) {
		const pdfPage = doc.addPage(page.size);
		writeLines(pdfPage, font, page.lines);
	}
	return doc.save();
}

async function longDocument(): Promise<Uint8Array> {
	const { doc, font } = await newDocument();
	for (let number = 1; number <= LONG_DOCUMENT_PAGES; number++) {
		writeLines(doc.addPage(PageSizes.A4), font, [
			`Strana ${number} z ${LONG_DOCUMENT_PAGES}`,
		]);
	}
	return doc.save();
}

async function passwordDocument(): Promise<Uint8Array> {
	const { doc, font } = await newDocument();
	writeLines(doc.addPage(PageSizes.A4), font, ["Tajný dokument (testovací)."]);
	doc.encrypt({ userPassword: TEST_PASSWORD, ownerPassword: TEST_PASSWORD });
	return doc.save();
}

// A document with a filled signature field. The signature isn't
// cryptographically valid (the app doesn't verify validity); it is enough that
// the field has a /V value as after signing.
async function signedDocument(): Promise<Uint8Array> {
	const { doc, font } = await newDocument();
	const page = doc.addPage(PageSizes.A4);
	writeLines(page, font, ["Podepsaný dokument (testovací).", "Druhý řádek."]);
	doc.addPage(PageSizes.A4);
	const signatureValue = doc.context.register(
		doc.context.obj({
			Type: "Sig",
			Filter: "Adobe.PPKLite",
			SubFilter: "adbe.pkcs7.detached",
			ByteRange: [0, 0, 0, 0],
			Contents: PDFHexString.of("00".repeat(16)),
		}),
	);
	const widget = doc.context.register(
		doc.context.obj({
			Type: "Annot",
			Subtype: "Widget",
			FT: "Sig",
			T: PDFString.of("Podpis1"),
			Rect: [0, 0, 0, 0],
			F: 132,
			P: page.ref,
			V: signatureValue,
		}),
	);
	page.node.addAnnot(widget);
	doc.catalog.set(
		PDFName.of("AcroForm"),
		doc.context.register(doc.context.obj({ Fields: [widget], SigFlags: 3 })),
	);
	return doc.save();
}

// Document for rewriting text (006), described in tests/data/test-data.ts.
async function textEditDocument(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	doc.setProducer("PDF editor – generátor testovacích dat");
	const helvetica = await doc.embedFont(StandardFonts.Helvetica);
	const times = await doc.embedFont(StandardFonts.TimesRoman);

	const page1 = doc.addPage(PageSizes.A4);
	const { page1: p1, page2: p2, page3: p3, page4: p4, page5: p5 } = TEXT_EDIT;
	page1.drawText(p1.title, { x: 50, y: 760, size: 18, font: helvetica });
	page1.drawText(p1.total, { x: 50, y: 720, size: 12, font: helvetica });
	page1.drawText(p1.paid, { x: 400, y: 720, size: 12, font: helvetica });
	page1.drawText(p1.serif, { x: 50, y: 680, size: 12, font: times });

	// Hand-written content: TJ with kerning, two Tj on one line, an apostrophe
	// (move to the next line), colour and a transformation in q…Q.
	const page2 = doc.addPage(PageSizes.A4);
	const f1 = page2.node.newFontDictionary("F1", helvetica.ref).decodeText();
	const content = [
		"q 0 0 0.6 rg 1 0 0 1 10 20 cm",
		`BT /${f1} 14 Tf 40 680 Td [(Hel) -20 (lo)] TJ ( world) Tj ET`,
		`BT /${f1} 12 Tf 14 TL 40 630 Td (${p2.first}) Tj (${p2.second}) ' ET`,
		"Q",
	].join("\n");
	page2.node.set(
		PDFName.of("Contents"),
		doc.context.register(doc.context.flateStream(content)),
	);

	const page3 = doc.addPage(PageSizes.A4);
	page3.drawText(p3.rotated, { x: 50, y: 760, size: 14, font: helvetica });
	page3.setRotation(degrees(90));

	// Page 4 as from PowerPoint: every word is a separate text object in q…Q with
	// clipping and a marked-content tag (BDC/EMC). A font with character widths.
	doc.registerFontkit(fontkit);
	const noto = await doc.embedFont(await readFile(fontPath), { subset: true });
	const page4 = doc.addPage(PageSizes.A4);
	const f4 = page4.node.newFontDictionary("F1", noto.ref).decodeText();
	const size = 24;
	let x = 50;
	const blocks = p4.words.map((word, index) => {
		const block = [
			`/Span <</MCID ${index}>> BDC q`,
			"0 0 595.28 841.89 re W* n",
			`BT /${f4} ${size} Tf 1 0 0 1 ${x.toFixed(2)} 700 Tm 0 g`,
			`${noto.encodeText(word).toString()} Tj`,
			"ET Q EMC",
		].join("\n");
		x += noto.widthOfTextAtSize(`${word} `, size);
		return block;
	});
	page4.node.set(
		PDFName.of("Contents"),
		doc.context.register(doc.context.flateStream(blocks.join("\n"))),
	);

	// Page 5: text only inside a nested page object (Form XObject).
	const page5 = doc.addPage(PageSizes.A4);
	const formFonts = doc.context.obj({ F1: helvetica.ref });
	const form = doc.context.flateStream(
		`BT /F1 18 Tf 50 600 Td (${p5.nested}) Tj ET`,
		{
			Type: "XObject",
			Subtype: "Form",
			BBox: [0, 0, 595.28, 841.89],
			Resources: { Font: formFonts },
		},
	);
	const formName = page5.node
		.newXObject("Meta", doc.context.register(form))
		.decodeText();
	page5.node.set(
		PDFName.of("Contents"),
		doc.context.register(
			doc.context.flateStream(`q 1 0 0 1 0 0 cm /${formName} Do Q`),
		),
	);
	return doc.save();
}

// Popis v tests/data/test-data.ts (MISSING_GLYPH).
async function missingGlyphDocument(): Promise<Uint8Array> {
	const { doc, font } = await newDocument();
	writeLines(doc.addPage(PageSizes.A4), font, [MISSING_GLYPH.line]);
	const loaded = await PDFDocument.load(await doc.save());
	const fonts = loaded
		.getPage(0)
		.node.Resources()
		?.lookup(PDFName.of("Font"), PDFDict);
	for (const [, ref] of fonts?.entries() ?? []) {
		const fontDict = loaded.context.lookup(ref, PDFDict);
		const toUnicodeRef = fontDict.get(PDFName.of("ToUnicode"));
		const stream = loaded.context.lookup(toUnicodeRef);
		if (
			!(toUnicodeRef instanceof PDFRef) ||
			!(stream instanceof PDFRawStream)
		) {
			continue;
		}
		const cmap = new TextDecoder("latin1").decode(
			decodePDFRawStream(stream).decode(),
		);
		// Code 0x0050 (glyph 80) isn't in the 4-character subset.
		const code = MISSING_GLYPH.unmappedChar.charCodeAt(0).toString(16);
		const patched = cmap.replace(
			"endcmap",
			`1 beginbfchar\n<0050> <00${code}>\nendbfchar\nendcmap`,
		);
		loaded.context.assign(toUnicodeRef, loaded.context.flateStream(patched));
	}
	return loaded.save();
}

// Popis v tests/data/test-data.ts (SCAN).
async function scanDocument(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const page = doc.addPage(PageSizes.A4);
	const [width, height] = PageSizes.A4;
	// 4 × 4 grey pixels are enough; a real scan is a large JPEG, that doesn't matter.
	const pixels = Uint8Array.from({ length: 16 }, (_, i) => 120 + i * 8);
	const image = doc.context.flateStream(pixels, {
		Type: "XObject",
		Subtype: "Image",
		Width: 4,
		Height: 4,
		ColorSpace: "DeviceGray",
		BitsPerComponent: 8,
	});
	const name = page.node
		.newXObject("Im", doc.context.register(image))
		.decodeText();
	const m = SCAN.margin;
	page.node.set(
		PDFName.of("Contents"),
		doc.context.register(
			doc.context.flateStream(
				`q ${width - 2 * m} 0 0 ${height - 2 * m} ${m} ${m} cm /${name} Do Q`,
			),
		),
	);
	return doc.save();
}

// Popis v tests/data/test-data.ts (NESTED).
async function nestedDocument(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const helvetica = await doc.embedFont(StandardFonts.Helvetica);
	const fullPage = [0, 0, ...PageSizes.A4];
	const form = (
		content: string,
		extra: Record<string, unknown> = {},
		withFont = true,
	): PDFRef =>
		doc.context.register(
			doc.context.flateStream(content, {
				Type: "XObject",
				Subtype: "Form",
				BBox: fullPage,
				...(withFont ? { Resources: { Font: { F1: helvetica.ref } } } : {}),
				...extra,
			}),
		);
	const text = (size: number, x: number, y: number, value: string): string =>
		`BT /F1 ${size} Tf ${x} ${y} Td (${value}) Tj ET`;
	const pageWith = (
		content: string,
		xObjects: Record<string, PDFRef>,
		font = false,
	): void => {
		const page = doc.addPage(PageSizes.A4);
		for (const [name, ref] of Object.entries(xObjects)) {
			page.node.setXObject(PDFName.of(name), ref);
		}
		if (font) {
			page.node.setFontDictionary(PDFName.of("F1"), helvetica.ref);
		}
		page.node.set(
			PDFName.of("Contents"),
			doc.context.register(doc.context.flateStream(content)),
		);
	};
	const resourcesWith = (child: PDFRef): Record<string, unknown> => ({
		Resources: { Font: { F1: helvetica.ref }, XObject: { Inner: child } },
	});
	const [l1, l2, l3] = NESTED.levels.map(({ text: value }) => value);
	// In object coordinates the text is always at (50, 600); scaling and offset
	// are done by the first object's /Matrix, further levels are moved via cm.
	const third = form(text(20, 50, 600, l3 ?? ""));
	const second = form(
		`${text(20, 50, 600, l2 ?? "")}\nq 1 0 0 1 0 -100 cm /Inner Do Q`,
		resourcesWith(third),
	);
	const first = form(
		`${text(20, 50, 600, l1 ?? "")}\nq 1 0 0 1 0 -100 cm /Inner Do Q`,
		{ ...resourcesWith(second), Matrix: [0.5, 0, 0, 0.5, 100, 300] },
	);
	pageWith("q /Fm1 Do Q", { Fm1: first });

	const { unique, shared, inherited, twice, broken, cycle } = NESTED;
	const sharedForm = form(text(12, shared.x, shared.y, shared.text));
	pageWith("q /Box Do Q\nq /Footer Do Q", {
		Box: form(text(12, unique.x, unique.y, unique.text)),
		Footer: sharedForm,
	});
	pageWith("q /Footer Do Q", { Footer: sharedForm });

	pageWith(
		"q /Fm1 Do Q",
		{
			Fm1: form(text(12, inherited.x, inherited.y, inherited.text), {}, false),
		},
		true,
	);

	const twiceForm = form(text(12, twice.x, twice.y, twice.text));
	pageWith(`q /T Do Q\nq 1 0 0 1 0 -${twice.offset} cm /T Do Q`, {
		T: twiceForm,
	});

	// An unterminated string: the object's content can't be read.
	pageWith("q /Bad Do Q", {
		Bad: form(`${text(12, broken.x, broken.y, broken.text)}\n(neukonceny`),
	});

	const cycleRef = doc.context.nextRef();
	doc.context.assign(
		cycleRef,
		doc.context.flateStream(
			`${text(12, cycle.x, cycle.y, cycle.text)}\nq 0.5 0 0 0.5 0 0 cm /Self Do Q`,
			{
				Type: "XObject",
				Subtype: "Form",
				BBox: fullPage,
				Resources: { Font: { F1: helvetica.ref }, XObject: { Self: cycleRef } },
			},
		),
	);
	pageWith("q /Fm1 Do Q", { Fm1: cycleRef });

	const { sharedParent } = NESTED;
	const child = form(
		text(12, sharedParent.x, sharedParent.y, sharedParent.text),
	);
	const parent = form("q /Inner Do Q", resourcesWith(child));
	pageWith("q /P Do Q", { P: parent });
	pageWith("q /P Do Q", { P: parent });

	const { rotated, clipped } = NESTED;
	pageWith("q /R Do Q", {
		R: form(text(12, 50, 50, rotated.text), {
			Matrix: [0, 1, -1, 0, 400, 100],
		}),
	});
	pageWith("q /C Do Q", {
		C: form(text(12, clipped.x, clipped.y, clipped.text), {
			BBox: [...clipped.bbox],
		}),
	});
	return doc.save();
}

// Popis v tests/data/test-data.ts (ZERO_WIDTH).
async function zeroWidthDocument(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const program = await readFile(fontPath);
	const created = fontkit.create(program);
	const metrics = "fonts" in created ? created.fonts[0] : created;
	if (metrics === undefined) {
		throw new Error("Písmo Noto Sans nejde přečíst.");
	}
	const scale = 1000 / metrics.unitsPerEm;
	const widths = Array.from({ length: 95 }, (_, i) => {
		const char = String.fromCharCode(32 + i);
		return char === ZERO_WIDTH.zeroWidthChar
			? 0
			: Math.round(
					(metrics.glyphForCodePoint(32 + i)?.advanceWidth ?? 0) * scale,
				);
	});
	const descriptor = doc.context.obj({
		Type: "FontDescriptor",
		FontName: "NotoSans",
		Flags: 32,
		FontBBox: [-600, -300, 2800, 1100],
		ItalicAngle: 0,
		Ascent: 1069,
		Descent: -293,
		CapHeight: 714,
		StemV: 80,
		FontFile2: doc.context.register(doc.context.flateStream(program)),
	});
	const font = doc.context.register(
		doc.context.obj({
			Type: "Font",
			Subtype: "TrueType",
			BaseFont: "NotoSans",
			FirstChar: 32,
			LastChar: 126,
			Widths: widths,
			Encoding: "WinAnsiEncoding",
			FontDescriptor: doc.context.register(descriptor),
		}),
	);
	const page = doc.addPage(PageSizes.A4);
	page.node.setFontDictionary(PDFName.of("F1"), font);
	page.node.set(
		PDFName.of("Contents"),
		doc.context.register(
			doc.context.flateStream(
				`BT /F1 24 Tf 50 700 Td (${ZERO_WIDTH.line}) Tj ET`,
			),
		),
	);
	return doc.save();
}

// Popis v tests/data/test-data.ts (SCAN_TEXT).
async function scanTextDocument(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const [pageWidth, pageHeight] = PageSizes.A4;
	const width = Math.round((pageWidth / 72) * SCAN_TEXT.dpi);
	const height = Math.round((pageHeight / 72) * SCAN_TEXT.dpi);
	const created = fontkit.create(await readFile(fontPath));
	const font = "fonts" in created ? created.fonts[0] : created;
	if (font === undefined) {
		throw new Error("Písmo Noto Sans nejde přečíst.");
	}
	const pixels = rasterizeText(
		font,
		width,
		height,
		SCAN_TEXT.lines.map((text, i) => ({
			text,
			x: 150,
			baseline: 250 + i * 90,
			size: SCAN_TEXT.size,
		})),
	);
	const image = doc.context.flateStream(pixels, {
		Type: "XObject",
		Subtype: "Image",
		Width: width,
		Height: height,
		ColorSpace: "DeviceGray",
		BitsPerComponent: 8,
	});
	const scan = doc.addPage(PageSizes.A4);
	scan.node.setXObject(PDFName.of("Im1"), doc.context.register(image));
	scan.node.set(
		PDFName.of("Contents"),
		doc.context.register(
			doc.context.flateStream(
				`q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Im1 Do Q`,
			),
		),
	);
	const helvetica = await doc.embedFont(StandardFonts.Helvetica);
	doc.addPage(PageSizes.A4).drawText(SCAN_TEXT.normalPage, {
		x: 50,
		y: 760,
		size: 14,
		font: helvetica,
	});
	doc.addPage(PageSizes.A4);
	return doc.save();
}

/**
 * For rectangles and scans when hiding personal data (027): a contract with
 * a logo and a signature drawn by one line, a page with the same logo and
 * a scan with a name, a birth number and a phone number (all made up).
 */
async function signatureAndScanDocument(): Promise<Uint8Array> {
	const { doc, font } = await newDocument();
	const created = fontkit.create(await readFile(fontPath));
	const letters = "fonts" in created ? created.fonts[0] : created;
	if (letters === undefined) {
		throw new Error("Písmo Noto Sans nejde přečíst.");
	}
	const { context } = doc;
	const picture = (
		width: number,
		height: number,
		lines: Parameters<typeof rasterizeText>[3],
	) =>
		context.register(
			context.flateStream(rasterizeText(letters, width, height, lines), {
				Type: "XObject",
				Subtype: "Image",
				Width: width,
				Height: height,
				ColorSpace: "DeviceGray",
				BitsPerComponent: 8,
			}),
		);
	const logo = picture(480, 140, [
		{ text: "CONTOSO", x: 20, baseline: 105, size: 96 },
	]);
	const [width, height] = PageSizes.A4;
	const pages = [
		[
			"SMLOUVA O DÍLO",
			"Objednatel: Jan Novák, bytem Dlouhá 12, 110 00 Praha 1",
			"Zhotovitel: Contoso Stavby, s.r.o.",
			"Zhotovitel opraví objednateli střechu domu.",
			"",
			"Podpis objednatele:",
		],
		["PŘEDÁVACÍ PROTOKOL", "Dílo převzal Jan Novák bez vad."],
	].map((rows) => {
		const page = doc.addPage(PageSizes.A4);
		for (const [i, text] of rows.entries()) {
			page.drawText(text, { x: 56, y: 660 - 30 * i, size: 13, font });
		}
		page.node.setXObject(PDFName.of("Logo"), logo);
		return page;
	});
	await doc.flush();
	const draw = (page: (typeof pages)[number], content: string): void =>
		page.node.addContentStream(context.register(context.stream(content)));
	for (const page of pages) {
		draw(page, "q 144 0 0 42 56 740 cm /Logo Do Q");
	}
	const [first] = pages;
	if (first !== undefined) {
		draw(
			first,
			"q 0.1 0.2 0.6 RG 1.8 w 200 505 m 215 570 240 480 255 520 c 265 545 275 500 290 512 c 310 530 320 495 340 515 c 355 525 370 505 385 512 c S Q",
		);
	}
	const scan = doc.addPage(PageSizes.A4);
	const dots = SCAN_TEXT.dpi / 72;
	const image = picture(
		Math.round(width * dots),
		Math.round(height * dots),
		[
			"Plná moc",
			"Zmocnitel: Jan Novák",
			"Rodné číslo: 855101/0006",
			"Telefon: 777 123 456",
		].map((text, i) => ({
			text,
			x: 150,
			baseline: 250 + i * 90,
			size: SCAN_TEXT.size,
		})),
	);
	scan.node.setXObject(PDFName.of("Sken"), image);
	scan.node.set(
		PDFName.of("Contents"),
		context.register(
			context.stream(`q ${width} 0 0 ${height} 0 0 cm /Sken Do Q`),
		),
	);
	return doc.save();
}

// Described in tests/data/test-data.ts (ODDLY_WRITTEN).
async function oddlyWrittenDocument(): Promise<Uint8Array> {
	const { doc, font } = await newDocument();
	const helvetica = await doc.embedFont(StandardFonts.Helvetica);
	const addPage = (content: string): void => {
		const page = doc.addPage(PageSizes.A4);
		page.node.setFontDictionary(PDFName.of("F1"), helvetica.ref);
		page.node.set(
			PDFName.of("Contents"),
			doc.context.register(doc.context.flateStream(content)),
		);
	};
	// 4 × 4 grey pixels; the middle ones are the characters " EI ".
	const pixels = "0@P`p EI 0@P`p0@";
	addPage(
		`q 80 0 0 80 50 640 cm BI /W 4 /H 4 /BPC 8 /CS /G ID ${pixels} EI Q ` +
			`BT /F1 14 Tf 50 760 Td (${ODDLY_WRITTEN.picture}) Tj ET`,
	);
	addPage(
		`q 0.5 0 0 0.5 0 0 cm q q BT /F1 28 Tf 100 1520 Td (${ODDLY_WRITTEN.zoomed}) Tj ET`,
	);
	writeLines(doc.addPage(PageSizes.A4), font, [ODDLY_WRITTEN.table]);

	// pdf-lib writes the font's table only when saving, so change it afterwards.
	const saved = await PDFDocument.load(await doc.save());
	for (const [, object] of saved.context.enumerateIndirectObjects()) {
		const table =
			object instanceof PDFDict ? object.get(PDFName.of("ToUnicode")) : null;
		if (object instanceof PDFDict && table instanceof PDFRef) {
			const stream = saved.context.lookup(table);
			if (!(stream instanceof PDFRawStream)) {
				throw new Error("Tabulka znaků písma chybí.");
			}
			const text = Buffer.from(decodePDFRawStream(stream).decode()).toString(
				"latin1",
			);
			const odd = text.replace(
				"begincmap",
				"begincmap\n/P { (}) pop } bind def",
			);
			if (odd === text) {
				throw new Error("Tabulka znaků písma nemá očekávaný začátek.");
			}
			object.set(
				PDFName.of("ToUnicode"),
				saved.context.register(saved.context.flateStream(odd)),
			);
		}
	}
	return saved.save();
}

// Described in tests/data/test-data.ts (PAGE_LINK).
async function pageLinkDocument(): Promise<Uint8Array> {
	const { doc, font } = await newDocument();
	const page = doc.addPage(PageSizes.A4);
	const size = 14;
	const [x, y] = [50, 760];
	page.drawText(PAGE_LINK.text, { x, y, size, font, color: rgb(0, 0, 0.8) });
	const width = font.widthOfTextAtSize(PAGE_LINK.text, size);
	page.node.set(
		PDFName.of("Annots"),
		doc.context.obj([
			{
				Type: "Annot",
				Subtype: "Link",
				Rect: [x, y - 4, x + width, y + size],
				Border: [0, 0, 0],
				A: { S: "URI", URI: PDFString.of(PAGE_LINK.url) },
			},
		]),
	);
	doc.setTitle(PAGE_LINK.title);
	doc.setAuthor(PAGE_LINK.author);
	return doc.save();
}

// Described in tests/data/test-data.ts (CONTENTS).
async function contentsDocument(): Promise<Uint8Array> {
	const { doc, font } = await newDocument();
	const [x, size] = [50, 14];
	const pages = CONTENTS.pages.map((title) => {
		const page = doc.addPage(PageSizes.A4);
		page.drawText(title, { x, y: 760, size: 20, font });
		page.drawText("Klient:", { x, y: 600, size, font });
		return page;
	});
	const [first, ...chapters] = pages;
	const links = chapters.map((page, i) => {
		const text = `Odkaz na stránku ${i + 2}`;
		const y = 720 - i * 30;
		first?.drawText(text, { x, y, size, font, color: rgb(0, 0, 0.8) });
		return doc.context.register(
			doc.context.obj({
				Type: "Annot",
				Subtype: "Link",
				Rect: [x, y - 4, x + font.widthOfTextAtSize(text, size), y + size],
				Border: [0, 0, 0],
				A: { S: "GoTo", D: [page.ref, "Fit"] },
			}),
		);
	});
	first?.node.set(PDFName.of("Annots"), doc.context.obj(links));
	const form = doc.getForm();
	for (const [i, page] of pages.entries()) {
		const field = form.createTextField(`klient.strana${i + 1}`);
		field.setText(CONTENTS.values[i]);
		field.addToPage(page, { x: 110, y: 594, width: 200, height: 22, font });
	}
	return doc.save();
}

// Described in tests/data/test-data.ts (BOOKMARKS).
async function bookmarksDocument(): Promise<Uint8Array> {
	const { doc, font } = await newDocument();
	const { context, catalog } = doc;
	const outline = context.nextRef();
	const items = BOOKMARKS.pages.map((title) => {
		const page = doc.addPage(PageSizes.A4);
		page.drawText(title, { x: 50, y: 760, size: 20, font });
		return { title, page: page.ref, ref: context.nextRef() };
	});
	items.forEach(({ title, page, ref }, i) => {
		const [previous, next] = [items[i - 1], items[i + 1]];
		context.assign(
			ref,
			context.obj({
				Title: PDFHexString.fromText(title),
				Parent: outline,
				Dest: [page, "Fit"],
				...(previous === undefined ? {} : { Prev: previous.ref }),
				...(next === undefined ? {} : { Next: next.ref }),
			}),
		);
	});
	const [first, last] = [items[0], items.at(-1)];
	if (first !== undefined && last !== undefined) {
		context.assign(
			outline,
			context.obj({
				Type: "Outlines",
				First: first.ref,
				Last: last.ref,
				Count: items.length,
			}),
		);
	}
	catalog.set(PDFName.of("Outlines"), outline);
	// Adobe Reader opens it with the bookmarks shown.
	catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
	markAsPdfA(doc, { part: 2, level: "B" });
	return doc.save();
}

// Described in tests/data/test-data.ts (LINE_PARTS).
async function linePartsDocument(): Promise<Uint8Array> {
	const { doc } = await newDocument();
	const font = await doc.embedFont(await readFile(fontPath));
	const bold = await doc.embedFont(await readFile(boldFontPath));
	const symbol = await doc.embedFont(StandardFonts.Symbol);
	const page = doc.addPage(PageSizes.A4);
	for (const [name, { ref }] of Object.entries({
		F1: font,
		F2: bold,
		F3: symbol,
	})) {
		page.node.setFontDictionary(PDFName.of(name), ref);
	}
	const show = (text: string, by = font): string =>
		`${by.encodeText(text).toString()} Tj`;
	/** Pieces with a shift between them (in thousandths of the font size). */
	const shifted = (pieces: readonly string[], shift: number): string =>
		`[${pieces.map((piece) => font.encodeText(piece).toString()).join(` -${shift} `)}] TJ`;

	const {
		doubled,
		bold: price,
		coloured,
		shifts,
		spacedOut,
		table,
	} = LINE_PARTS;
	const lines = [
		`BT /F1 20 Tf 50 770 Td ${show(doubled)} 0.4 0 Td ${show(doubled)} ET`,
		`BT /F1 14 Tf 50 720 Td ${show(price[0])} /F2 14 Tf ${show(price[1], bold)} /F1 14 Tf ${show(price[2])} ET`,
		`BT /F1 14 Tf 50 690 Td ${show(coloured[0])} 0.8 0 0 rg ${show(coloured[1])} 0 g ${show(coloured[2])} ET`,
		`BT /F1 14 Tf 50 660 Td ${shifted(shifts.split(" "), 260)} ET`,
		`BT /F1 14 Tf 50 630 Td ${shifted([...spacedOut], 190)} ET`,
		"BT /F3 14 Tf 50 600 Td (abc) Tj ET",
	];
	const columns = [50, 92, 113, 175];
	const [top, rowHeight] = [570, 22];
	table.forEach((row, r) => {
		const y = top - (r + 1) * rowHeight;
		row.forEach((cell, c) => {
			const [left = 0, right = 0] = columns.slice(c);
			const area = `${left} ${y} ${right - left} ${rowHeight} re`;
			const clip = r === 0 ? "" : `${area} W n `;
			lines.push(
				`0.5 G ${area} S`,
				`q ${clip}BT /F1 14 Tf ${left + 3} ${y + 6} Td ${show(cell)} ET Q`,
			);
		});
	});
	page.node.set(
		PDFName.of("Contents"),
		doc.context.register(doc.context.flateStream(lines.join("\n"))),
	);
	return doc.save();
}

// Described in tests/data/test-data.ts (LAYERS).
async function layersDocument(): Promise<Uint8Array> {
	const { doc } = await newDocument();
	const { context, catalog } = doc;
	const font = await doc.embedFont(await readFile(fontPath));
	const show = (text: string): string => `${font.encodeText(text)} Tj`;
	const off = context.register(
		context.obj({
			Type: "OCG",
			Name: PDFHexString.fromText("Interní poznámky"),
		}),
	);
	const { visible, hiddenNote, light, cells, last } = LAYERS;
	const pages = [
		`BT /F1 16 Tf 50 760 Td ${show(visible)} ET
/OC /Note BDC BT /F1 16 Tf 50 730 Td ${show(hiddenNote)} ET EMC`,
		`BT /F1 16 Tf 50 760 Td ${show(light[0])} /Light gs ${show(light[1])} /Full gs ${show(light[2])} ET`,
		"0.5 G 50 745 80 28 re S 130 745 50 28 re S q /Cells Do Q",
		`BT /F1 16 Tf 50 760 Td ${show(last)} ET`,
	];
	for (const content of pages) {
		const page = doc.addPage(PageSizes.A4);
		page.node.setFontDictionary(PDFName.of("F1"), font.ref);
		const resources = page.node.Resources();
		resources?.set(PDFName.of("Properties"), context.obj({ Note: off }));
		resources?.set(
			PDFName.of("ExtGState"),
			context.obj({ Light: { ca: 0.35 }, Full: { ca: 1 } }),
		);
		const table = context.flateStream(
			`BT /F1 16 Tf 62 754 Td ${show(cells[0])} 73 0 Td ${show(cells[1])} ET`,
			{
				Type: "XObject",
				Subtype: "Form",
				BBox: [0, 0, ...PageSizes.A4],
				Resources: { Font: { F1: font.ref } },
			},
		);
		resources?.set(
			PDFName.of("XObject"),
			context.obj({ Cells: context.register(table) }),
		);
		page.node.set(
			PDFName.of("Contents"),
			context.register(context.flateStream(content)),
		);
	}
	catalog.set(
		PDFName.of("OCProperties"),
		context.obj({ OCGs: [off], D: { OFF: [off], Order: [off] } }),
	);
	const prefix = PDFHexString.fromText("A-");
	catalog.set(
		PDFName.of("PageLabels"),
		context.obj({ Nums: [0, { S: "r" }, 2, { S: "D", P: prefix }] }),
	);
	return doc.save();
}

type Area = readonly [number, number, number, number];

/** What pdf-lib makes a dictionary of (its own type isn't exported). */
type DictLiteral = NonNullable<Parameters<PDFDocument["context"]["stream"]>[1]>;

/** Where pdf-lib puts a field. */
function placeOf([x0, y0, x1, y1]: Area) {
	return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

function addFields(
	form: PDFForm,
	page: PDFPage,
	font: PDFFont,
): { withoutLook: PDFDict[] } {
	const text = (id: string, value: string, box: Area) => {
		const field = form.createTextField(id);
		field.setText(value);
		field.addToPage(page, {
			...placeOf(box),
			font,
			borderWidth: 1,
			borderColor: rgb(0.5, 0.5, 0.5),
			backgroundColor: rgb(1, 1, 0.8),
		});
		field.setFontSize(12);
		return field;
	};
	text("jmeno", FORM.name.value, FORM.name.box);
	text("smlouva", FORM.readOnly.value, FORM.readOnly.box).enableReadOnly();
	const noLook = text("bezVzhledu", FORM.noLook.value, FORM.noLook.box);
	const hidden = text("skryte", FORM.hidden.value, FORM.hidden.box);
	for (const widget of hidden.acroField.getWidgets()) {
		// Hidden (ISO 32000-1, 12.5.3).
		widget.setFlag(2);
	}
	const choice = (id: string, value: string, box: Area) => {
		const field = form.createDropdown(id);
		field.addOptions(["Praha", "Brno", "Ostrava"]);
		field.select(value);
		field.addToPage(page, { ...placeOf(box), font });
		return field;
	};
	choice("mesto", FORM.choice.value, FORM.choice.box);
	const choiceNoLook = choice(
		"mestoBezVzhledu",
		FORM.choiceNoLook.value,
		FORM.choiceNoLook.box,
	);
	const list = form.createOptionList("platba");
	list.addOptions(["Ročně", "Měsíčně", "Týdně"]);
	list.select(FORM.list.value);
	list.addToPage(page, { ...placeOf(FORM.list.box), font });
	const checked = form.createCheckBox("souhlas");
	checked.addToPage(page, placeOf(FORM.checked.box));
	checked.check();
	form.createCheckBox("nesouhlas").addToPage(page, placeOf(FORM.unchecked.box));
	const radio = form.createRadioGroup("doprava");
	radio.addOptionToPage("posta", page, placeOf(FORM.radio.chosen));
	radio.addOptionToPage("osobne", page, placeOf(FORM.radio.other));
	radio.select("posta");
	const button = form.createButton("odeslat");
	button.addToPage(FORM.button.value, page, {
		...placeOf(FORM.button.box),
		font,
	});
	for (const widget of button.acroField.getWidgets()) {
		widget.dict.set(
			PDFName.of("A"),
			widget.dict.context.obj({
				S: "JavaScript",
				JS: PDFString.of('app.alert("Skript formuláře")'),
			}),
		);
	}
	return {
		withoutLook: [noLook, choiceNoLook].flatMap((field) =>
			field.acroField.getWidgets().map(({ dict }) => dict),
		),
	};
}

function addComments(page: PDFPage, font: PDFFont, target: PDFPage): void {
	const { context } = page.doc;
	const { comments, note, links } = FORM;
	const appearance = (box: Area, content: string) => {
		const { width, height } = placeOf(box);
		return {
			N: context.register(
				context.flateStream(content, {
					Type: "XObject",
					Subtype: "Form",
					BBox: [0, 0, width, height],
					Resources: { Font: { F1: font.ref } },
				}),
			),
		};
	};
	const show = (value: string): string => `${font.encodeText(value)} Tj`;
	const add = (Subtype: string, Rect: Area, rest: DictLiteral = {}): PDFRef =>
		context.register(
			context.obj({
				Type: "Annot",
				Subtype,
				Rect: [...Rect],
				F: 4,
				...rest,
			}),
		);
	/** The corners the way common programs write them. */
	const marked = ([x0, y0, x1, y1]: Area, color: readonly number[]) => ({
		QuadPoints: [x0, y1, x1, y1, x0, y0, x1, y0],
		C: [...color],
	});
	const { value, box } = comments.stamp;
	const annotations = [
		add(
			"Highlight",
			comments.highlight,
			marked(comments.highlight, [1, 0.9, 0]),
		),
		add("Underline", comments.underline, marked(comments.underline, [0, 0, 1])),
		add("StrikeOut", comments.strikeOut, marked(comments.strikeOut, [1, 0, 0])),
		add("FreeText", comments.freeText.box, {
			Contents: PDFHexString.fromText(comments.freeText.value),
			DA: PDFString.of("0 0 0 rg /Helv 12 Tf"),
			AP: appearance(
				comments.freeText.box,
				`1 g 0 0 180 30 re f 0 g BT /F1 14 Tf 6 9 Td ${show(comments.freeText.value)} ET`,
			),
		}),
		add("Stamp", box, {
			AP: appearance(
				box,
				`0 0 1 RG 0 0 1 rg 2 w 2 2 176 36 re S BT /F1 20 Tf 20 13 Td ${show(value)} ET`,
			),
		}),
		add("Square", comments.square, { C: [1, 0, 0], BS: { W: 2 } }),
		add("Ink", comments.ink, {
			C: [0, 0, 1],
			BS: { W: 2 },
			InkList: [[310, 490, 350, 530, 400, 490, 470, 530]],
		}),
		add("Square", comments.hidden, { C: [0, 0, 0], IC: [0, 0, 0], F: 2 }),
		add("Text", note.box, {
			Name: "Note",
			T: PDFHexString.fromText(note.author),
			Contents: PDFHexString.fromText(note.text),
			F: 28,
		}),
		add("Link", links.page, {
			Border: [0, 0, 0],
			A: { S: "GoTo", D: [target.ref, "Fit"] },
		}),
		add("Link", links.web.box, {
			Border: [0, 0, 0],
			A: { S: "URI", URI: PDFString.of(links.web.url) },
		}),
	];
	page.node.set(PDFName.of("Annots"), context.obj(annotations));
}

// Described in tests/data/test-data.ts (FORM).
async function formAndCommentsDocument(): Promise<Uint8Array> {
	const { doc } = await newDocument();
	// Embedded whole: the fields may show any letter.
	const font = await doc.embedFont(await readFile(fontPath));
	const [fields, comments, turned] = [0, 0, 90].map((angle) => {
		const page = doc.addPage(PageSizes.A4);
		page.setRotation(degrees(angle));
		return page;
	});
	if (fields === undefined || comments === undefined || turned === undefined) {
		throw new Error("no pages");
	}
	const size = 14;
	fields.drawText(FORM.line, { x: 50, y: 760, size, font });
	const labels = [
		["Jméno:", FORM.name.box],
		["Smlouva:", FORM.readOnly.box],
		["Poznámka:", FORM.noLook.box],
		["Pobočka:", FORM.choiceNoLook.box],
		["Město:", FORM.choice.box],
		["Platba:", FORM.list.box],
		["Souhlas:", FORM.checked.box],
		["Doprava:", FORM.radio.chosen],
	] as const;
	for (const [label, [, y]] of labels) {
		fields.drawText(label, { x: 50, y: y + 6, size, font });
	}
	const form = doc.getForm();
	const { withoutLook } = addFields(form, fields, font);
	for (const [, y] of [
		FORM.comments.highlight,
		FORM.comments.underline,
		FORM.comments.strikeOut,
	]) {
		comments.drawText(FORM.markedLine, { x: 50, y: y + 5, size, font });
	}
	comments.drawText("Odkaz na stránku 1", {
		x: 50,
		y: FORM.links.page[1] + 5,
		size,
		font,
	});
	comments.drawText("Odkaz na web", {
		x: 50,
		y: FORM.links.web.box[1] + 5,
		size,
		font,
	});
	addComments(comments, font, fields);
	turned.drawText("Otočená stránka", { x: 200, y: 440, size, font });
	const field = form.createTextField("otocene");
	field.setText(FORM.turned.value);
	field.addToPage(turned, { ...placeOf(FORM.turned.box), font });
	form.updateFieldAppearances(font);
	// Common programs name the font of such values here (it lacks Czech letters).
	const helvetica = await doc.embedFont(StandardFonts.Helvetica);
	form.acroForm.dict.set(
		PDFName.of("DR"),
		doc.context.obj({ Font: { Helv: helvetica.ref } }),
	);
	for (const widget of withoutLook) {
		widget.delete(PDFName.of("AP"));
		const field = widget.lookupMaybe(PDFName.of("Parent"), PDFDict) ?? widget;
		for (const dict of [field, widget]) {
			dict.set(PDFName.of("DA"), PDFString.of("/Helv 12 Tf 0 g"));
		}
	}
	return doc.save({ updateFieldAppearances: false });
}

function corruptedDocument(): Uint8Array {
	// A valid header, but the rest of the file is garbage.
	return new TextEncoder().encode(
		"%PDF-1.7\n1 0 obj << /Type /Catalog >> poškozená data bez konce",
	);
}

function notPdf(): Uint8Array {
	return new TextEncoder().encode("Toto je obyčejný text, ne PDF.\n");
}

async function main(): Promise<void> {
	await mkdir(outDir, { recursive: true });
	const files: Record<string, Uint8Array> = {
		[DATA_FILES.czech]: await czechDocument(),
		[DATA_FILES.long]: await longDocument(),
		[DATA_FILES.password]: await passwordDocument(),
		[DATA_FILES.corrupted]: corruptedDocument(),
		[DATA_FILES.notPdf]: notPdf(),
		[DATA_FILES.signed]: await signedDocument(),
		[DATA_FILES.textEdit]: await textEditDocument(),
		[DATA_FILES.missingGlyph]: await missingGlyphDocument(),
		[DATA_FILES.scan]: await scanDocument(),
		[DATA_FILES.nested]: await nestedDocument(),
		[DATA_FILES.zeroWidth]: await zeroWidthDocument(),
		[DATA_FILES.scanText]: await scanTextDocument(),
		[DATA_FILES.oddlyWritten]: await oddlyWrittenDocument(),
		[DATA_FILES.pageLink]: await pageLinkDocument(),
		[DATA_FILES.contents]: await contentsDocument(),
		[DATA_FILES.lineParts]: await linePartsDocument(),
		[DATA_FILES.bookmarks]: await bookmarksDocument(),
		[DATA_FILES.layers]: await layersDocument(),
		[DATA_FILES.formAndComments]: await formAndCommentsDocument(),
		[DATA_FILES.fillable]: await (
			await fillableForm({ pictured: true })
		).save(),
		[DATA_FILES.hiddenData]: await (await withHiddenData()).save(),
		[DATA_FILES.contract]: await (await contractDocument()).save(),
		[DATA_FILES.signatureAndScan]: await signatureAndScanDocument(),
		[DATA_FILES.paragraphs]: await (await paragraphDocument(root)).save(),
	};
	for (const [name, bytes] of Object.entries(files)) {
		await writeFile(join(outDir, name), bytes);
	}
	console.log(`Testovací PDF vytvořena v ${outDir}`);
}

await main();
