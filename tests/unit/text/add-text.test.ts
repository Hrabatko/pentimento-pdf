// Spec 020 – adding new text to a page.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	decodePDFRawStream,
	degrees,
	PDFArray,
	PDFDocument,
	PDFRawStream,
} from "@cantoo/pdf-lib";
import {
	ADDED_TEXT_TAG,
	addedTextBox,
	addText,
	DEFAULT_TEXT_FORMAT,
	lineMatrix,
	lineOrigin,
	type NewText,
	textLines,
	UNDERLINE_TAG,
	underlineRect,
} from "../../../src/core/text/add-text.ts";
import {
	fitUnderlines,
	removeAddedText,
} from "../../../src/core/text/added-texts.ts";
import { replaceTextLine } from "../../../src/core/text/text-edit.ts";
import { find, lines, loadFallback, pdfJsText, value } from "./helpers.ts";

async function blankPage(rotation = 0): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const page = doc.addPage([595, 842]);
	page.setRotation(degrees(rotation));
	return doc.save();
}

function newText(overrides: Partial<NewText> = {}): NewText {
	return {
		pageIndex: 0,
		at: [100, 700],
		text: "Jan Novák",
		format: DEFAULT_TEXT_FORMAT,
		id: "t1",
		...overrides,
	};
}

/** All page content streams joined (as a reader reads them). */
async function allContent(bytes: Uint8Array): Promise<string> {
	const doc = await PDFDocument.load(bytes);
	const contents = doc.getPage(0).node.Contents();
	const streams =
		contents instanceof PDFArray
			? contents.asArray().map((ref) => doc.context.lookup(ref))
			: [contents];
	return streams
		.filter((s): s is PDFRawStream => s instanceof PDFRawStream)
		.map((s) =>
			new TextDecoder("latin1").decode(decodePDFRawStream(s).decode()),
		)
		.join("\n");
}

describe("přidání textu (020)", () => {
	it("text je opravdový text stránky: pdf.js ho najde i s diakritikou", async () => {
		const added = value(
			await addText(
				await blankPage(),
				newText({ text: "Jan Novák, Šťastná 12" }),
				loadFallback,
			),
		);
		assert.match(await pdfJsText(added.bytes, 1), /Jan Novák, Šťastná 12/);
	});

	it("není to komentář: stránka nemá anotace, text je ve značce PentimentoText", async () => {
		const added = value(
			await addText(await blankPage(), newText(), loadFallback),
		);
		const doc = await PDFDocument.load(added.bytes);
		const annots = doc.getPage(0).node.Annots();
		assert.equal(annots?.size() ?? 0, 0);
		const content = await allContent(added.bytes);
		assert.match(
			content,
			new RegExp(`/${ADDED_TEXT_TAG} <</Id \\(t1\\)>> BDC`),
		);
		assert.match(content, /EMC/);
	});

	it("první řádek začíná v místě kliknutí; jde znovu upravit jako ostatní text (006)", async () => {
		const added = value(
			await addText(await blankPage(), newText(), loadFallback),
		);
		const line = find(await lines(added.bytes, 0), "Jan Novák");
		assert.ok(Math.abs(line.bbox[0] - 100) < 1, `x ${line.bbox[0]}`);
		// The top of the line box is close to the clicked point.
		assert.ok(Math.abs(line.bbox[3] - 700) < 3, `top ${line.bbox[3]}`);
		assert.ok(Math.abs(line.fontSize - 11) < 0.01);
		const edited = value(
			await replaceTextLine(
				added.bytes,
				0,
				line.index,
				"Jana Nováková",
				loadFallback,
			),
		);
		assert.match(await pdfJsText(edited.bytes, 1), /Jana Nováková/);
		assert.doesNotMatch(await pdfJsText(edited.bytes, 1), /Jan Novák(?!ová)/);
	});

	it("víc řádků: každý řádek pod předchozím, rámeček podle nejdelšího", async () => {
		const added = value(
			await addText(
				await blankPage(),
				newText({ text: "Jan\nNovák\n\n" }),
				loadFallback,
			),
		);
		const all = await lines(added.bytes, 0);
		const first = find(all, "Jan");
		const second = find(all, "Novák");
		assert.ok(Math.abs(first.bbox[1] - second.bbox[1] - 11 * 1.2) < 0.5);
		assert.ok(
			added.box[2] - added.box[0] >= second.bbox[2] - second.bbox[0] - 0.5,
		);
	});

	it("prázdný text se nevloží", async () => {
		const result = await addText(
			await blankPage(),
			newText({ text: "  \n " }),
			loadFallback,
		);
		assert.deepEqual(result, { ok: false, error: { kind: "empty-text" } });
	});

	it("text přes okraj stránky se vloží a nahlásí (Z-040)", async () => {
		const doc = await PDFDocument.create();
		const page = doc.addPage([400, 300]);
		// Only a part of the page is shown, and it is turned.
		const cropped = doc.addPage([400, 300]);
		cropped.setCropBox(50, 50, 200, 200);
		const turned = doc.addPage([400, 300]);
		turned.setRotation(degrees(90));
		const bytes = await doc.save();
		const format = { ...DEFAULT_TEXT_FORMAT, size: 20 };
		const offPage = async (
			pageIndex: number,
			at: readonly [number, number],
			text = "Pridano 7",
		): Promise<boolean> =>
			value(
				await addText(
					bytes,
					newText({ pageIndex, at, text, format }),
					loadFallback,
				),
			).placement.offPage;
		assert.equal(page.getWidth(), 400);
		assert.equal(await offPage(0, [100, 200]), false);
		assert.equal(await offPage(0, [340, 200]), true);
		assert.equal(await offPage(0, [340, 200], "ano  \nne"), false);
		// The second line is under the page.
		assert.equal(await offPage(0, [100, 25], "ano"), false);
		assert.equal(await offPage(0, [100, 25], "ano\nne"), true);
		assert.equal(await offPage(1, [180, 200]), true);
		assert.equal(await offPage(1, [100, 200]), false);
		// Read from the bottom to the top of the sheet.
		assert.equal(await offPage(2, [100, 250]), true);
		assert.equal(await offPage(2, [340, 100]), false);
	});

	it("otočená stránka: text je vodorovně pro uživatele", () => {
		// On a page rotated 90° clockwise the text runs "up" in PDF space.
		assert.deepEqual(lineMatrix([10, 20], 90), [0, 1, -1, 0, 10, 20]);
		assert.deepEqual(lineOrigin([100, 100], 10, 90, 0), [108, 100]);
		assert.deepEqual(lineOrigin([100, 100], 10, 0, 1), [100, 100 - 20]);
		assert.deepEqual(
			addedTextBox([100, 100], 10, 90, [50]),
			[100, 100, 110.5, 150],
		);
		assert.deepEqual(lineMatrix([10, 20], 180), [-1, 0, -0, -1, 10, 20]);
	});

	it("na otočené stránce pdf.js text najde a stránka se nezmění", async () => {
		const added = value(
			await addText(
				await blankPage(90),
				newText({ at: [300, 100] }),
				loadFallback,
			),
		);
		assert.match(await pdfJsText(added.bytes, 1), /Jan Novák/);
		const doc = await PDFDocument.load(added.bytes);
		assert.equal(doc.getPage(0).getRotation().angle, 90);
	});

	it("dva přidané texty na stejné stránce; původní obsah zůstane", async () => {
		const doc = await PDFDocument.create();
		const page = doc.addPage([595, 842]);
		page.drawText("Jmeno:", { x: 50, y: 700, size: 12 });
		const first = value(
			await addText(
				await doc.save(),
				newText({ at: [100, 710] }),
				loadFallback,
			),
		);
		const second = value(
			await addText(
				first.bytes,
				newText({ at: [100, 690], text: "1. 1. 1990", id: "t2" }),
				loadFallback,
			),
		);
		const text = await pdfJsText(second.bytes, 1);
		assert.match(text, /Jmeno:/);
		assert.match(text, /Jan Novák/);
		assert.match(text, /1\. 1\. 1990/);
	});

	it("podtržení: čára pod každým neprázdným řádkem ve značce, text zůstane textem (2026-12-20)", async () => {
		const added = value(
			await addText(
				await blankPage(),
				newText({
					text: "Jan\n\nNovák",
					format: { ...DEFAULT_TEXT_FORMAT, underline: true },
				}),
				loadFallback,
			),
		);
		const content = await allContent(added.bytes);
		const marked = content.slice(
			content.indexOf(`/${ADDED_TEXT_TAG}`),
			content.lastIndexOf("EMC"),
		);
		const underlines = [
			...marked.matchAll(
				new RegExp(
					`/${UNDERLINE_TAG} BMC\\s+q\\s+([-\\d. ]+) cm\\s+([-\\d. ]+) re f\\s+Q\\s+EMC`,
					"g",
				),
			),
		];
		assert.equal(underlines.length, 2);
		const all = await lines(added.bytes, 0);
		const first = find(all, "Jan");
		// Drawn in the space of the first line: its text matrix, just under the
		// baseline, as wide as the line.
		const baseline = 700 - 0.8 * 11;
		assert.equal(underlines[0]?.[1], `1 0 0 1 100 ${baseline}`);
		const [x, y, width, height] = (underlines[0]?.[2] ?? "")
			.split(" ")
			.map(Number);
		assert.deepEqual([x, y, height], [0, -1.65, 0.55]);
		assert.ok(Math.abs((width ?? 0) - (first.bbox[2] - first.bbox[0])) < 0.5);
		assert.match(await pdfJsText(added.bytes, 1), /Jan/);
		// Deleting the text deletes its underline too.
		const removed = value(await removeAddedText(added.bytes, 0, "t1"));
		assert.doesNotMatch(await allContent(removed.bytes), / re f/);
		// Without underline no rectangles.
		const plain = value(
			await addText(await blankPage(), newText(), loadFallback),
		);
		assert.doesNotMatch(await allContent(plain.bytes), / re f/);
	});

	it("podtržení na otočené stránce leží pod řádkem pro uživatele", async () => {
		const added = value(
			await addText(
				await blankPage(90),
				newText({
					at: [300, 100],
					format: { ...DEFAULT_TEXT_FORMAT, underline: true },
				}),
				loadFallback,
			),
		);
		// The underline uses the line's own (rotated) matrix: under the text for
		// the user, whatever the page rotation.
		const content = await allContent(added.bytes);
		const matrix = lineMatrix(lineOrigin([300, 100], 11, 90, 0), 90);
		assert.match(content, new RegExp(`${matrix.join(" ")} cm\\s+0 -1.65 `));
		assert.deepEqual(underlineRect(50, 10), [0, -1.5, 50, 0.5]);
	});

	it("po úpravě řádku dvojklikem (006) se podtržení zkrátí, prodlouží, nebo zmizí (oprava 2026-12-20)", async () => {
		const added = value(
			await addText(
				await blankPage(),
				newText({
					text: "Jan Novák\nPraha",
					format: { ...DEFAULT_TEXT_FORMAT, underline: true },
				}),
				loadFallback,
			),
		);
		const widthOf = async (bytes: Uint8Array): Promise<number[]> =>
			[
				...(await allContent(bytes)).matchAll(
					/0 [-\d.]+ ([\d.]+) [\d.]+ re f/g,
				),
			].map((match) => Number(match[1]));
		const edit = async (bytes: Uint8Array, from: string, to: string) => {
			const line = find(await lines(bytes, 0), from);
			const replaced = value(
				await replaceTextLine(bytes, 0, line.index, to, loadFallback),
			);
			return value(await fitUnderlines(replaced.bytes, 0));
		};
		const before = await widthOf(added.bytes);
		const shorter = await edit(added.bytes, "Jan Novák", "Jan");
		const jan = find(await lines(shorter, 0), "Jan");
		const [first, second] = await widthOf(shorter);
		assert.ok(Math.abs((first ?? 0) - (jan.bbox[2] - jan.bbox[0])) < 0.5);
		assert.ok((first ?? 0) < (before[0] ?? 0));
		assert.equal(second, before[1]);
		const longer = await edit(shorter, "Jan", "Jan Novák Nováček");
		assert.ok(((await widthOf(longer))[0] ?? 0) > (before[0] ?? 0));
		// The whole line deleted: its underline is gone, the other one stays.
		const emptied = await edit(longer, "Jan Novák Nováček", "");
		assert.deepEqual(await widthOf(emptied), [before[1]]);
		// Nothing to fit: the same bytes.
		assert.equal(value(await fitUnderlines(emptied, 0)), emptied);
	});

	it("řádky textu: konce řádků Windows i prázdné řádky na konci", () => {
		assert.deepEqual(textLines("a\r\nb\n\n  \n"), ["a", "b"]);
		assert.deepEqual(textLines("a\n\nb"), ["a", "", "b"]);
	});
});
