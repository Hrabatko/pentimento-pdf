// A damaged PDF that lists the same page twice (finding Z-027).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	type PDFRef,
	StandardFonts,
} from "@cantoo/pdf-lib";
import {
	deletePages,
	movePages,
	prepareForEditing,
	rotatePages,
} from "../../../src/core/pdf-editing.ts";
import { withoutUnusedObjects } from "../../../src/core/unused-objects.ts";
import { drawings } from "../../support/drawings.ts";
import { value } from "../text/helpers.ts";

const name = (text: string): PDFName => PDFName.of(text);

async function lettered(letters: string): Promise<PDFDocument> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	const font = await doc.embedFont(StandardFonts.Helvetica);
	for (const letter of letters) {
		doc.addPage([200, 200]).drawText(letter, { x: 50, y: 50, font });
	}
	return doc;
}

/** Pages A, B, A: the first one is listed again at the end. */
async function repeatedPage(): Promise<Uint8Array> {
	const doc = await lettered("AB");
	const pages = doc.catalog.Pages();
	const kids = pages.lookup(name("Kids"), PDFArray);
	kids.push(kids.get(0));
	pages.set(name("Count"), PDFNumber.of(3));
	return doc.save();
}

/** Pages A, B, A, B: a whole group of pages is listed twice; it is rotated. */
async function repeatedGroup(): Promise<Uint8Array> {
	const doc = await lettered("AB");
	const { context, catalog } = doc;
	const groupRef = catalog.get(name("Pages")) as PDFRef;
	const root = context.obj({
		Type: "Pages",
		Kids: [groupRef, groupRef],
		Count: 4,
	});
	const rootRef = context.register(root);
	const group = context.lookup(groupRef, PDFDict);
	group.set(name("Parent"), rootRef);
	group.set(name("Rotate"), PDFNumber.of(90));
	catalog.set(name("Pages"), rootRef);
	return doc.save();
}

const open = async (bytes: Uint8Array): Promise<Uint8Array> => {
	const prepared = value(await prepareForEditing(bytes));
	return prepared.bytes;
};

/** Letters and rotations as a reader shows them in the file written to disk. */
const shown = async (bytes: Uint8Array): Promise<string[]> =>
	(await drawings(value(await withoutUnusedObjects(bytes)))).map(
		({ text, rotate }) => `${text.join("")}${rotate}`,
	);

describe("stránka uvedená v PDF dvakrát (Z-027)", () => {
	it("po smazání jedné druhá zůstane čitelná", async () => {
		const bytes = await open(await repeatedPage());
		assert.deepEqual(await shown(bytes), ["A0", "B0", "A0"]);
		const withoutFirst = value(await deletePages(bytes, [0]));
		assert.deepEqual(await shown(withoutFirst), ["B0", "A0"]);
		const withoutLast = value(await deletePages(bytes, [2]));
		assert.deepEqual(await shown(withoutLast), ["A0", "B0"]);
	});

	it("po přesunu jedné zůstanou všechny", async () => {
		const bytes = await open(await repeatedPage());
		const moved = value(await movePages(bytes, [0], 2));
		assert.deepEqual(await shown(moved), ["B0", "A0", "A0"]);
	});

	it("otočí se jen ta vybraná", async () => {
		const bytes = await open(await repeatedPage());
		const rotated = value(await rotatePages(bytes, [2], 90));
		assert.deepEqual(await shown(rotated), ["A0", "B0", "A90"]);
	});

	it("totéž platí pro dvakrát uvedenou skupinu stránek", async () => {
		const bytes = await open(await repeatedGroup());
		assert.deepEqual(await shown(bytes), ["A90", "B90", "A90", "B90"]);
		const deleted = value(await deletePages(bytes, [0, 3]));
		assert.deepEqual(await shown(deleted), ["B90", "A90"]);
	});

	it("dokument bez opakovaných stránek se při otevření nemění", async () => {
		const bytes = await (await lettered("AB")).save();
		assert.equal(await open(bytes), bytes);
	});
});
