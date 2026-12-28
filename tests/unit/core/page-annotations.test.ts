// Spec 023 – where form fields and comments lie on a page: a double click on
// them explains itself and new text under a field is reported.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PDFDocument, PDFName, type PDFObject } from "@cantoo/pdf-lib";

import {
	annotationAreas,
	isUnderField,
} from "../../../src/core/page-annotations.ts";
import {
	moveSignature,
	placeSignature,
} from "../../../src/core/signature/signature-pdf.ts";
import {
	addText,
	DEFAULT_TEXT_FORMAT,
	placementNotice,
} from "../../../src/core/text/add-text.ts";
import {
	moveAddedText,
	removeAddedText,
} from "../../../src/core/text/added-texts.ts";
import {
	lineAt,
	listTextLines,
	noLineReason,
	textAbovePage,
	textEditErrorMessage,
} from "../../../src/core/text/text-edit.ts";
import { DATA_FILES, FORM } from "../../data/test-data.ts";
import { pngImage } from "../../support/png.ts";
import { cs } from "../czech.ts";
import { dataFile, loadFallback, value } from "../text/helpers.ts";

type Area = readonly [number, number, number, number];
/** What a dictionary is made of (pdf-lib doesn't export the type). */
type Literal = NonNullable<Parameters<PDFDocument["context"]["stream"]>[1]>;

const sample = () => dataFile(DATA_FILES.formAndComments);
const middle = ([x0, y0, x1, y1]: Area) =>
	[(x0 + x1) / 2, (y0 + y1) / 2] as const;

/** A page with the annotations given as in the file. */
async function pageWith(
	annotations: (doc: PDFDocument) => readonly (PDFObject | string)[],
) {
	const doc = await PDFDocument.create();
	const page = doc.addPage([400, 400]);
	page.node.set(
		PDFName.of("Annots"),
		doc.context.obj(annotations(doc) as PDFObject[]),
	);
	return page;
}

describe("pole a komentáře na stránce (023)", () => {
	it("najde viditelná pole; skryté ne", async () => {
		const doc = await PDFDocument.load(await sample());
		const boxes = annotationAreas(doc.getPage(0))
			.filter(({ kind }) => kind === "field")
			.map(({ box }) => box);
		// pdf-lib makes the box bigger by the width of the frame.
		const found = (box: Area): boolean =>
			boxes.some((other) =>
				other.every((side, i) => Math.abs(side - (box[i] ?? 0)) <= 1),
			);
		for (const { box } of [
			FORM.name,
			FORM.readOnly,
			FORM.noLook,
			FORM.choice,
			FORM.list,
			FORM.checked,
			FORM.unchecked,
			FORM.button,
		]) {
			assert.ok(found(box), box.join(" "));
		}
		assert.ok(!found(FORM.hidden.box));
	});

	it("u komentářů odliší text na stránce od razítka a poznámky; značky textu a odkazy vynechá", async () => {
		const doc = await PDFDocument.load(await sample());
		const areas = annotationAreas(doc.getPage(1)).map(
			({ kind, hasText, box }) => `${kind} ${hasText} ${box.join(" ")}`,
		);
		assert.deepEqual(areas.toSorted(), [
			`comment false ${FORM.comments.stamp.box.join(" ")}`,
			`comment false ${FORM.note.box.join(" ")}`,
			`comment true ${FORM.comments.freeText.box.join(" ")}`,
		]);
	});

	it("zvládne rohy v opačném pořadí, zápis přímo ve stránce i poškozené položky", async () => {
		const page = await pageWith(({ context }) => [
			context.obj({ Subtype: "Widget", Rect: [200, 60, 100, 40] }),
			context.obj({ Subtype: "Widget", Rect: [10, 10, 10, 10] }),
			context.obj({ Subtype: "Widget", Rect: [10, 10] }),
			context.obj({ Subtype: "Widget" }),
			context.obj({ Rect: [0, 0, 50, 50] }),
			context.obj({ Subtype: "Widget", Rect: [0, 0, 50, 50], F: 32 }),
			context.obj(7),
		]);
		assert.deepEqual(annotationAreas(page), [
			{ kind: "field", box: [100, 40, 200, 60], hasText: true },
		]);
		const empty = await PDFDocument.create();
		assert.deepEqual(annotationAreas(empty.addPage()), []);
	});

	it("text hned nad polem ještě není pod ním", async () => {
		const page = await pageWith(({ context }) => [
			context.obj({ Subtype: "Widget", Rect: [100, 100, 200, 120] }),
			context.obj({ Subtype: "FreeText", Rect: [100, 200, 200, 220] }),
		]);
		assert.equal(isUnderField(page, [100, 119, 200, 131]), false);
		assert.equal(isUnderField(page, [100, 112, 200, 124]), true);
		assert.equal(isUnderField(page, [150, 105, 400, 115]), true);
		// Only fields are filled in; a comment can be moved in Reader.
		assert.equal(isUnderField(page, [100, 200, 200, 220]), false);
	});
});

describe("dvojklik na pole a komentář (023)", () => {
	it("pole a text komentáře mají přednost před řádkem pod nimi, zvýraznění ne", async () => {
		const bytes = await sample();
		const fields = value(await listTextLines(bytes, 0));
		assert.equal(
			textAbovePage(fields, ...middle(FORM.name.box))?.kind,
			"field",
		);
		assert.equal(textAbovePage(fields, 60, 765), null);
		assert.equal(lineAt(fields.lines, 60, 765)?.text, FORM.line);

		const comments = value(await listTextLines(bytes, 1));
		const at = (area: Area) => textAbovePage(comments, ...middle(area))?.kind;
		assert.equal(at(FORM.comments.freeText.box), "comment");
		assert.equal(at(FORM.comments.highlight), undefined);
		assert.equal(at(FORM.comments.stamp.box), undefined);
		assert.equal(
			lineAt(comments.lines, ...middle(FORM.comments.highlight))?.text,
			FORM.markedLine,
		);
	});

	it("kde není řádek, hláška řekne, že jde o pole nebo komentář a kde ho upravit", async () => {
		const bytes = await sample();
		const reason = async (index: number, area: Area) => {
			const page = value(await listTextLines(bytes, index));
			return noLineReason(page, ...middle(area));
		};
		const field = await reason(0, FORM.name.box);
		const stamp = await reason(1, FORM.comments.stamp.box);
		assert.deepEqual(field, { kind: "field" });
		assert.deepEqual(stamp, { kind: "comment" });
		assert.deepEqual(await reason(1, FORM.comments.hidden), {
			kind: "no-such-line",
		});
		const text = (error: typeof field) => cs(textEditErrorMessage(error));
		assert.match(text(field), /pole formuláře vyplnit nejde/);
		assert.match(text(stamp), /komentář.*Adobe Readeru/);
	});
});

describe("text a podpis pod polem formuláře (023)", () => {
	const add = async (at: readonly [number, number], pageIndex = 0) =>
		value(
			await addText(
				await sample(),
				{ pageIndex, at, text: "Jan", format: DEFAULT_TEXT_FORMAT, id: "a" },
				loadFallback,
			),
		);

	it("přidaný text: vloží se a program ví, že ho pole může zakrýt", async () => {
		const [x, , , top] = FORM.name.box;
		const added = await add([x + 5, top - 3]);
		assert.equal(added.placement.underField, true);
		const notice = placementNotice(added.placement);
		assert.ok(notice);
		assert.match(cs(notice), /pole formuláře.*zakrýt/);
		// Moved into the empty space beside it, and back.
		const aside = value(await moveAddedText(added.bytes, 0, "a", 250, 0));
		assert.equal(aside.placement?.underField, false);
		const back = value(await moveAddedText(aside.bytes, 0, "a", -250, 0));
		assert.equal(back.placement?.underField, true);
		const removed = value(await removeAddedText(back.bytes, 0, "a"));
		assert.equal(removed.placement, null);
	});

	it("vedle pole ani na skrytém poli se nic nehlásí", async () => {
		assert.equal(placementNotice((await add([60, 200])).placement), null);
		const [x, y] = middle(FORM.hidden.box);
		assert.equal(placementNotice((await add([x, y])).placement), null);
	});

	it("pod polem na otočené stránce", async () => {
		const [x, y] = middle(FORM.turned.box);
		assert.equal((await add([x, y], 2)).placement.underField, true);
		assert.equal((await add([500, 100], 2)).placement.underField, false);
	});

	it("mimo stránku a pod polem najednou: hlásí obojí", () => {
		const notice = placementNotice({ offPage: true, underField: true });
		assert.ok(notice);
		const text = cs(notice);
		assert.match(text, /mimo stránku/);
		assert.match(text, /pole formuláře/);
	});

	it("prázdné místo pro podpis nic nezakryje, s podkladem nebo podepsané ano (026)", async () => {
		const under = async (more: Literal) =>
			isUnderField(
				await pageWith((doc) => [
					doc.context.obj({
						Subtype: "Widget",
						FT: "Sig",
						Rect: [100, 100, 200, 140],
						...more,
					}),
				]),
				[110, 105, 190, 135],
			);
		assert.equal(await under({}), false);
		assert.equal(await under({ MK: { BC: [0], BG: [] } }), false);
		assert.equal(await under({ MK: { BG: [1, 1, 0.8] } }), true);
		assert.equal(await under({ V: { Type: "Sig" } }), true);
	});

	it("podpis: vložení i posunutí", async () => {
		const png = pngImage(20, 10, [0, 0, 120]);
		const place = { id: "p", pageIndex: 0, rotation: 0 } as const;
		const over = value(
			await placeSignature(
				await sample(),
				{ ...place, box: [250, 690, 350, 740] },
				png,
			),
		);
		assert.equal(over.underField, true);
		const aside = value(
			await moveSignature(over.bytes, "p", 0, [420, 690, 520, 740]),
		);
		assert.equal(aside.underField, false);
	});
});
