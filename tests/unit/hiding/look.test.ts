// Vzhled kopie bez údajů (027): mimo černá pole se stránka nesmí změnit ani
// o bod. Stránky kreslí pdf.js do obrázku přímo v Node.js.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { AnnotationMode, getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { SearchedPage } from "../../../src/core/hiding/hide-data.ts";
import { boxOfRange, type Place } from "../../../src/core/hiding/places.ts";
import { DATA_FILES } from "../../data/test-data.ts";
import {
	copyOf,
	item,
	pageWithRows,
	placesIn,
	searched,
} from "../../support/hiding.ts";
import { dataFile, value } from "../text/helpers.ts";

const SCALE = 2;
/** Points around a box that its smooth edge may touch. */
const EDGE = 3;
/** Difference of a point that can be seen (sum of three colours). */
const VISIBLE = 60;

interface Drawn {
	readonly width: number;
	readonly data: Uint8ClampedArray;
	toImage(x: number, y: number): readonly number[];
}

interface Canvas {
	readonly canvas: HTMLCanvasElement;
	readonly context: CanvasRenderingContext2D;
}

async function draw(bytes: Uint8Array): Promise<Drawn[]> {
	const task = getDocument({
		data: new Uint8Array(bytes),
		standardFontDataUrl: "node_modules/pdfjs-dist/standard_fonts/",
		verbosity: 0,
	});
	try {
		const pdf = await task.promise;
		const factory = pdf.canvasFactory as {
			create(width: number, height: number): Canvas;
		};
		const pages: Drawn[] = [];
		for (let number = 1; number <= pdf.numPages; number++) {
			const page = await pdf.getPage(number);
			const viewport = page.getViewport({ scale: SCALE });
			const [width, height] = [
				Math.ceil(viewport.width),
				Math.ceil(viewport.height),
			];
			const { canvas, context } = factory.create(width, height);
			await page.render({
				canvas,
				canvasContext: context,
				viewport,
				annotationMode: AnnotationMode.DISABLE,
			}).promise;
			pages.push({
				width,
				data: context.getImageData(0, 0, width, height).data,
				toImage: (x, y) => viewport.convertToViewportPoint(x, y),
			});
		}
		return pages;
	} finally {
		await task.destroy();
	}
}

/** How many points outside the hidden places are different. */
function changedPoints(
	before: Drawn,
	after: Drawn,
	places: readonly Place<string>[],
	{ flow }: SearchedPage,
): number {
	assert.ok(flow !== null);
	assert.equal(after.data.length, before.data.length);
	const boxes = places
		.flatMap(({ ranges, copies }) => [ranges, ...copies].flat())
		.map((range) => {
			const [x0, y0, x1, y1] = boxOfRange(flow, range);
			const [ax = 0, ay = 0] = before.toImage(x0, y0);
			const [bx = 0, by = 0] = before.toImage(x1, y1);
			return [
				Math.min(ax, bx) - EDGE,
				Math.min(ay, by) - EDGE,
				Math.max(ax, bx) + EDGE,
				Math.max(ay, by) + EDGE,
			] as const;
		});
	let changed = 0;
	for (let i = 0; i < before.data.length; i += 4) {
		const difference = [0, 1, 2].reduce(
			(sum, colour) =>
				sum +
				Math.abs(
					(before.data[i + colour] ?? 0) - (after.data[i + colour] ?? 0),
				),
			0,
		);
		const x = (i / 4) % before.width;
		const y = Math.floor(i / 4 / before.width);
		const isHidden = boxes.some(
			([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1,
		);
		if (difference > VISIBLE && !isHidden) {
			changed++;
		}
	}
	return changed;
}

async function changedAfterHiding(
	bytes: Uint8Array,
	words: readonly string[],
): Promise<{ places: number; changed: number }> {
	const items = words.map((word) => item("other", word));
	const places = await placesIn(bytes, ...items);
	const { pages } = await searched(bytes);
	const copy = value(await copyOf(bytes, items));
	const [before, after] = [await draw(bytes), await draw(copy.bytes)];
	let changed = 0;
	for (const [i, page] of before.entries()) {
		const [drawn, read] = [after[i], pages[i]];
		assert.ok(drawn !== undefined && read !== undefined);
		changed += changedPoints(page, drawn, places[i] ?? [], read);
	}
	return { places: places.flat().length, changed };
}

/** Two words from every page. */
async function wordsOf(bytes: Uint8Array): Promise<string[]> {
	const { pages } = await searched(bytes);
	return pages.flatMap(({ flow }) =>
		(flow?.segments ?? [])
			.flatMap(({ from, to }) => {
				let text = "";
				for (let i = from; i < to; i++) {
					text += `${flow?.spaces[i] === 1 ? " " : ""}${flow?.chars[i] ?? ""}`;
				}
				return text.split(/\s+/);
			})
			.filter((word) => /^\p{L}{4,}$/u.test(word))
			.slice(1, 3),
	);
}

describe("zbytek stránky se nezmění (027)", () => {
	for (const file of [
		DATA_FILES.czech,
		DATA_FILES.lineParts,
		DATA_FILES.oddlyWritten,
		DATA_FILES.textEdit,
		DATA_FILES.pageLink,
	]) {
		test(file, async () => {
			const bytes = await dataFile(file);
			const { places, changed } = await changedAfterHiding(
				bytes,
				await wordsOf(bytes),
			);
			assert.ok(places > 0);
			assert.equal(changed, 0);
		});
	}

	test("řádky smlouvy", async () => {
		const bytes = await pageWithRows(
			"Prodávající Jan Novák, bytem Dlouhá 12, a kupující",
			"Petr Svoboda uzavírají tuto smlouvu.",
		);
		assert.deepEqual(
			await changedAfterHiding(bytes, ["Jan Novák", "Petr Svoboda", "12"]),
			{ places: 3, changed: 0 },
		);
	});
});
