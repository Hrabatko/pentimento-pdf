// Vzhled štítků v uložené kopii (028): světlé pole se zaoblenými rohy v barvě
// druhu. Stránky kreslí pdf.js do obrázku přímo v Node.js.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { MarkedKind } from "../../../src/core/hiding/patterns.ts";
import type { Pixels } from "../../../src/core/hiding/pictures.ts";
import { boxOfRange } from "../../../src/core/hiding/places.ts";
import { readingText } from "../../../src/core/hiding/reading-text.ts";
import {
	LABEL_COLORS,
	type Rgb,
	toneOf,
} from "../../../src/core/hiding/tones.ts";
import type { Box } from "../../../src/core/text/geometry.ts";
import { contrast, rgbOf } from "../../support/contrast.ts";
import {
	copyOf,
	drawn,
	item,
	pageWithRows,
	placesIn,
	searched,
} from "../../support/hiding.ts";
import { pageWith, value } from "../text/helpers.ts";

const SCALE = 4;
const WHITE: Rgb = [255, 255, 255];
const JAN = item("person", "Jan Novak", "[A]");

const sameColor = (a: Rgb, b: Rgb): boolean =>
	a.every((part, i) => Math.abs(part - (b[i] ?? 0)) <= 2);

/** The colour of the point (from the bottom left, as in the page). */
function colorAt(page: Pixels, x: number, y: number): Rgb {
	const row = page.height - 1 - Math.floor(y * SCALE);
	const at = 4 * (row * page.width + Math.floor(x * SCALE));
	const [red = 0, green = 0, blue = 0] = page.data.subarray(at, at + 3);
	return [red, green, blue];
}

function assertColor(actual: Rgb, expected: Rgb, where: string): void {
	assert.ok(sameColor(actual, expected), `${where}: ${actual} × ${expected}`);
}

/** Colours of all points in the box. */
function colorsIn(page: Pixels, [x0, y0, x1, y1]: Box): Rgb[] {
	const colors: Rgb[] = [];
	for (let x = x0; x <= x1; x += 1 / SCALE) {
		for (let y = y0; y <= y1; y += 1 / SCALE) {
			colors.push(colorAt(page, x, y));
		}
	}
	return colors;
}

/** Where the data were on the first page. */
async function boxesOf(
	bytes: Uint8Array,
	hidden: ReturnType<typeof item>,
): Promise<Box[]> {
	const flow = (await searched(bytes)).pages[0]?.flow;
	const [places = []] = await placesIn(bytes, hidden);
	assert.ok(flow != null && places.length > 0);
	return places.flatMap(({ ranges }) =>
		ranges.map((range) => boxOfRange(flow, range)),
	);
}

/** The field is light and has round corners, whatever is written in it. */
function assertField(page: Pixels, [x0, y0, x1, y1]: Box, field: Rgb): void {
	const [middleX, middleY] = [(x0 + x1) / 2, (y0 + y1) / 2];
	assertColor(colorAt(page, x0 + 0.5, middleY), field, "vlevo");
	assertColor(colorAt(page, x1 - 0.7, middleY), field, "vpravo");
	assertColor(colorAt(page, middleX, y0 + 0.5), field, "dole");
	assertColor(colorAt(page, middleX, y1 - 0.7), field, "nahoře");
	for (const x of [x0 + 0.3, x1 - 0.5]) {
		for (const y of [y0 + 0.3, y1 - 0.5]) {
			assertColor(colorAt(page, x, y), WHITE, "roh");
		}
	}
}

describe("vzhled štítků v kopii (028)", () => {
	for (const [kind, text] of [
		["person", "Jan Novák"],
		["company", "Contoso Stavby"],
		["address", "Dlouhá 12"],
		["other", "smlouva 2026/015"],
	] as const satisfies ReadonlyArray<readonly [MarkedKind, string]>) {
		test(`${kind}: světlé pole se zaoblenými rohy a tmavé písmo v barvě druhu`, async () => {
			const bytes = await pageWithRows(`Pan ${text}, dále jen strana`);
			const hidden = item(kind, text, "[ŠTÍTEK 1]");
			const copy = value(await copyOf(bytes, [hidden]));
			const page = await drawn(copy.bytes, 0, SCALE);
			const { field, letters } = LABEL_COLORS[toneOf(kind)];
			const [box] = await boxesOf(bytes, hidden);
			assert.ok(box);
			assertField(page, box, field);
			const colors = colorsIn(page, box);
			assert.ok(colors.some((color) => sameColor(color, letters)));
			// Nothing in it is darker than its letters.
			assert.ok(
				colors.every((color) =>
					color.every((part, i) => part >= (letters[i] ?? 0) - 2),
				),
			);
		});
	}

	test("písmo štítku jde dobře přečíst a druhy se liší", () => {
		const colors = Object.values(LABEL_COLORS);
		for (const { field, letters } of colors) {
			assert.ok(contrast(rgbOf(letters), rgbOf(field)) >= 4.5);
		}
		assert.equal(new Set(colors.map(({ field }) => rgbOf(field))).size, 3);
	});

	test("údaj přes dva řádky má světlá obě pole", async () => {
		const bytes = await pageWithRows(
			"Smlouvu podepsal a převzal pan Jan",
			"Novák v Praze.",
		);
		const hidden = item("person", "Jan Novák", "[JMÉNO 1]");
		const copy = value(await copyOf(bytes, [hidden]));
		const page = await drawn(copy.bytes, 0, SCALE);
		const boxes = await boxesOf(bytes, hidden);
		assert.equal(boxes.length, 2);
		for (const box of boxes) {
			assertField(page, box, LABEL_COLORS.person.field);
		}
	});

	test("čáry, barvy a průhlednost stránky vzhled štítku nezmění", async () => {
		const bytes = await pageWith(
			"9 w 0 j 2 J [3 5] 2 d 0 1 1 0 K 1 0 0 0 k BT /F1 12 Tf 20 300 Td (Pan Jan Novak zde) Tj ET 20 200 m 200 200 l S",
		);
		const copy = value(await copyOf(bytes, [JAN]));
		const [before, page] = [
			await drawn(bytes, 0, SCALE),
			await drawn(copy.bytes, 0, SCALE),
		];
		const [box] = await boxesOf(bytes, JAN);
		assert.ok(box);
		assertField(page, box, LABEL_COLORS.person.field);
		// The line drawn after the text has its own width, dashes and colour.
		const line: Box = [15, 190, 210, 210];
		assert.deepEqual(colorsIn(page, line), colorsIn(before, line));
		assert.ok(colorsIn(page, line).some((color) => !sameColor(color, WHITE)));
	});

	test("obdélník přes kus štítku nepřevede stránku na obrázek, ani v kopii kopie", async () => {
		const bytes = await pageWithRows("Pan Jan Novak zde podepsal");
		const [box] = await boxesOf(bytes, JAN);
		assert.ok(box);
		const middle = (box[0] + box[2]) / 2;
		const area: Box = [middle, box[1] - 5, box[2] - 4, box[3] + 5];
		const plain = value(await copyOf(bytes, [JAN]));
		for (const copy of [
			value(await copyOf(bytes, [JAN], undefined, { areas: [[area]] })),
			value(await copyOf(plain.bytes, [], undefined, { areas: [[area]] })),
		]) {
			assert.deepEqual(copy.pictures, []);
			const page = await drawn(copy.bytes, 0, SCALE);
			assertColor(colorAt(page, middle + 2, box[1] + 1), [0, 0, 0], "černá");
			assertColor(
				colorAt(page, box[0] + 0.5, (box[1] + box[3]) / 2),
				LABEL_COLORS.person.field,
				"štítek",
			);
		}
	});

	test("kopie z verze 1.3.0 se štítky v černém poli se čte dál stejně", async () => {
		const bytes = await pageWith(
			[
				"BT /F1 12 Tf 20 300 Td (Pan) Tj ET",
				"/Label BMC q 0 g 1 0 0 1 44 300 cm 0 -3 60 14 re f",
				"BT /F1 9 Tf 1 g 1 0 0 1 20 0 Tm ([A]) Tj ET Q EMC",
				"BT /F1 12 Tf 104 300 Td (, dale) Tj ET",
			].join(" "),
		);
		const flow = (await searched(bytes)).pages[0]?.flow;
		assert.ok(flow != null);
		assert.equal(readingText(flow), "Pan [A], dale");
	});
});
