// Labels of pages (i, ii, 1, A-1) after changes of the pages (003, 004, 019;
// finding Z-045), read by pdf.js as a reader shows them. And article threads of
// deleted pages.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PDFDocument, PDFName, type PDFRef, PDFString } from "@cantoo/pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { readImageInfo } from "../../../src/core/images/image-info.ts";
import {
	insertImagePages,
	placeImage,
} from "../../../src/core/images/image-pages.ts";
import {
	deletePages,
	insertPages,
	movePages,
} from "../../../src/core/pdf-editing.ts";
import { withoutUnusedObjects } from "../../../src/core/unused-objects.ts";
import { pngImage } from "../../support/png.ts";
import { foundIn } from "../../support/whole-file.ts";
import { value } from "../text/helpers.ts";

type Ranges = ReadonlyArray<
	readonly [number, { S?: string; P?: string; St?: number }]
>;

async function pagesWith(
	count: number,
	ranges: Ranges | null,
	divided = false,
): Promise<Uint8Array> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	for (let i = 0; i < count; i++) {
		doc.addPage([200, 200]);
	}
	const { context } = doc;
	if (ranges !== null) {
		const items = ranges.map(([page, { P, ...rest }]) => [
			page,
			{ ...rest, ...(P === undefined ? {} : { P: PDFString.of(P) }) },
		]);
		doc.catalog.set(
			PDFName.of("PageLabels"),
			divided
				? context.obj({
						Kids: items.map((item) =>
							context.register(context.obj({ Nums: item })),
						),
					})
				: context.obj({ Nums: items.flat() }),
		);
	}
	return doc.save();
}

async function labels(bytes: Uint8Array): Promise<string[] | null> {
	const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
	try {
		return await (await task.promise).getPageLabels();
	} finally {
		await task.destroy();
	}
}

const BOOK: Ranges = [
	[0, { S: "r" }],
	[3, { S: "D" }],
	[6, { S: "D", P: "A-", St: 5 }],
	[8, { P: "Obálka" }],
];
const BOOK_LABELS = ["i", "ii", "iii", "1", "2", "3", "A-5", "A-6", "Obálka"];

describe("popisky stránek (Z-045)", () => {
	for (const divided of [false, true]) {
		it(`po smazání si zbylé stránky nechají svoje${divided ? " (rozdělený seznam)" : ""}`, async () => {
			const bytes = await pagesWith(9, BOOK, divided);
			assert.deepEqual(await labels(bytes), BOOK_LABELS);
			const deleted = value(await deletePages(bytes, [1, 3, 6]));
			assert.deepEqual(await labels(deleted), [
				"i",
				"iii",
				"2",
				"3",
				"A-6",
				"Obálka",
			]);
		});
	}

	it("příklad z revize: i, PREFIX-1, 1", async () => {
		const bytes = await pagesWith(3, [
			[0, { S: "r" }],
			[1, { S: "D", P: "PREFIX-" }],
			[2, { S: "D" }],
		]);
		assert.deepEqual(await labels(value(await deletePages(bytes, [1]))), [
			"i",
			"1",
		]);
	});

	it("po přesunu jdou se stránkou", async () => {
		const bytes = await pagesWith(9, BOOK);
		assert.deepEqual(await labels(value(await movePages(bytes, [8, 3], 1))), [
			"i",
			"1",
			"Obálka",
			"ii",
			"iii",
			"2",
			"3",
			"A-5",
			"A-6",
		]);
		const there = value(await movePages(bytes, [0], 4));
		assert.deepEqual(
			await labels(value(await movePages(there, [3], 0))),
			BOOK_LABELS,
		);
	});

	it("vložené stránky mají svoje, nebo žádné", async () => {
		const bytes = await pagesWith(3, [[0, { S: "D" }]]);
		const inserted = value(
			await insertPages(
				bytes,
				[await pagesWith(2, [[0, { S: "A" }]]), await pagesWith(1, null)],
				1,
			),
		);
		assert.deepEqual(await labels(inserted), ["1", "A", "B", "", "2", "3"]);
		const png = pngImage(20, 10, [255, 0, 0]);
		const info = value(readImageInfo(png, "obrazek.png"));
		const placement = placeImage(info, "a4");
		const withImage = value(
			await insertImagePages(
				bytes,
				[{ kind: "png", bytes: png, orientation: 1, placement }],
				2,
			),
		);
		assert.deepEqual(await labels(withImage), ["1", "2", "", "3"]);
	});

	it("dokument bez popisků žádné nedostane", async () => {
		const bytes = await pagesWith(3, null);
		const labelled = await pagesWith(2, [[0, { S: "r" }]]);
		for (const result of [
			await deletePages(bytes, [0]),
			await movePages(bytes, [0], 3),
			await insertPages(bytes, [labelled], 1),
		]) {
			assert.equal(await labels(value(result)), null);
		}
	});
});

describe("články přes více stránek po smazání stránky", () => {
	it("článek jen ze smazaných stránek zmizí, ostatní zůstanou", async () => {
		const doc = await PDFDocument.load(await pagesWith(3, null));
		const { context } = doc;
		const thread = (title: string, pages: readonly number[]): PDFRef => {
			const parts = pages.map(() => context.nextRef());
			for (const [i, ref] of parts.entries()) {
				context.assign(
					ref,
					context.obj({
						P: doc.getPage(pages[i] ?? 0).ref,
						N: parts[(i + 1) % parts.length] ?? ref,
						R: [0, 0, 10, 10],
					}),
				);
			}
			return context.register(
				context.obj({
					F: parts[0] ?? null,
					I: { Title: PDFString.of(title) },
				}),
			);
		};
		doc.catalog.set(
			PDFName.of("Threads"),
			context.obj([thread("Smazany", [1]), thread("Zbyly", [1, 2])]),
		);
		const titles = ["Smazany", "Zbyly"];
		const first = value(await deletePages(await doc.save(), [1]));
		assert.deepEqual(
			await foundIn(value(await withoutUnusedObjects(first)), titles),
			["Zbyly"],
		);
		const second = value(await deletePages(first, [1]));
		assert.deepEqual(
			await foundIn(value(await withoutUnusedObjects(second)), titles),
			[],
		);
	});
});
