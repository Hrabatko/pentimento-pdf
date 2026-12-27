// Štítek údaje, který je v dokumentu rozdělený do víc řádků (028): v kopii je
// jen jednou a po zbytku údaje nezůstane prázdné černé pole. Stránky kreslí
// pdf.js do obrázku přímo v Node.js.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Pixels } from "../../../src/core/hiding/pictures.ts";
import { boxOfRange } from "../../../src/core/hiding/places.ts";
import type { Box } from "../../../src/core/text/geometry.ts";
import {
	copyOf,
	drawn,
	item,
	pageWithRows,
	placesIn,
	searched,
} from "../../support/hiding.ts";
import { value } from "../text/helpers.ts";

const SCALE = 4;
const DARK = 60;

/** Parts of the box that are black and white (0 to 1). */
function shares(
	{ width, height, data }: Pixels,
	[x0, y0, x1, y1]: Box,
): { black: number; white: number } {
	let [black, white, all] = [0, 0, 0];
	for (let x = Math.ceil(x0 * SCALE); x < Math.floor(x1 * SCALE); x++) {
		for (let y = Math.ceil(y0 * SCALE); y < Math.floor(y1 * SCALE); y++) {
			const at = 4 * ((height - 1 - y) * width + x);
			const colour = data.subarray(at, at + 3);
			black += colour.every((part) => part < DARK) ? 1 : 0;
			white += colour.every((part) => part === 255) ? 1 : 0;
			all++;
		}
	}
	return { black: black / all, white: white / all };
}

/** Which rows of the data are black in the copy, and its text. */
async function rowsInCopy(
	rows: readonly string[],
	hidden: ReturnType<typeof item>,
): Promise<{ black: boolean[]; text: string | undefined }> {
	const bytes = await pageWithRows(...rows);
	const flow = (await searched(bytes)).pages[0]?.flow;
	const [places = []] = await placesIn(bytes, hidden);
	assert.ok(flow != null && places.length === 1);
	const copy = value(await copyOf(bytes, [hidden]));
	const page = await drawn(copy.bytes, 0, SCALE);
	const black = places.flatMap(({ ranges }) =>
		ranges.map((range) => {
			const share = shares(page, boxOfRange(flow, range));
			// Either a black box with a label, or an empty place.
			assert.ok(share.black > 0.4 || share.white === 1);
			return share.black > 0.4;
		}),
	);
	return { black, text: copy.texts[0] };
}

const NAME = item("person", "Jana Nováková", "[JMÉNO 1]");

describe("štítek údaje rozděleného do řádků (028)", () => {
	test("je v posledním řádku, po začátku údaje nic nezůstane", async () => {
		assert.deepEqual(
			await rowsInCopy(
				[
					"Dílo převezme v jeho nepřítomnosti Jana",
					"Nováková. O převzetí sepíší",
				],
				NAME,
			),
			{
				black: [false, true],
				text: "Dílo převezme v jeho nepřítomnosti\n[JMÉNO 1]. O převzetí sepíší",
			},
		);
	});

	test("je v posledním řádku, i když je tam o něco menší", async () => {
		assert.deepEqual(
			await rowsInCopy(
				["oprávněn za společnost Contoso", "Stavby jednat samostatně."],
				item("company", "Contoso Stavby", "[FIRMA 1]"),
			),
			{
				black: [false, true],
				text: "oprávněn za společnost\n[FIRMA 1] jednat samostatně.",
			},
		);
	});

	test("zůstane v širším řádku, když by v posledním nešel přečíst", async () => {
		assert.deepEqual(
			await rowsInCopy(
				["Zboží převzal pan Bartoloměj", "Li a podepsal ho."],
				item("person", "Bartoloměj Li", "[JMÉNO 1]"),
			),
			{
				black: [true, false],
				text: "Zboží převzal pan [JMÉNO 1]\na podepsal ho.",
			},
		);
	});

	test("údaj ve třech řádcích má jeden štítek", async () => {
		const { black, text } = await rowsInCopy(
			["Bydliště: Dlouhá 12,", "110 00", "Praha 1, Česko"],
			item("address", "Dlouhá 12, 110 00 Praha 1", "[ADRESA 1]"),
		);
		assert.deepEqual(black, [false, false, true]);
		assert.equal(text?.match(/\[ADRESA 1\]/g)?.length, 1);
	});
});
