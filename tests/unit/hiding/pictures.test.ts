// Černá místa v kopii bez údajů (027): obrázky, kresby a text pod obdélníkem,
// skeny s rozpoznaným textem a stránky převedené na obrázek. Tajná část obrázků
// je purpurová, takže jde poznat v každém obrázku, který v kopii zůstal.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	PDFBool,
	type PDFContext,
	PDFDocument,
	PDFHexString,
	PDFName,
	type PDFPage,
	PDFRawStream,
	type PDFRef,
} from "@cantoo/pdf-lib";
import type { HidingCopy } from "../../../src/core/hiding/check-copy.ts";
import { type Pixels, readPicture } from "../../../src/core/hiding/pictures.ts";
import { boxOfRange } from "../../../src/core/hiding/places.ts";
import { letterBoxes } from "../../../src/core/hiding/under-black.ts";
import { addTextLayer } from "../../../src/core/ocr/text-layer.ts";
import { latin1 } from "../../../src/core/text/content-stream.ts";
import { streamBytes } from "../../../src/core/text/fonts.ts";
import type { Box } from "../../../src/core/text/geometry.ts";
import {
	addLink,
	copyOf,
	drawn,
	found,
	item,
	newDocument,
	pageWithRows,
	pictureTool,
	readByPdfJs,
	searched,
	type Writer,
} from "../../support/hiding.ts";
import { loadFallback, value } from "../text/helpers.ts";

const name = (text: string): PDFName => PDFName.of(text);
const JAN = item("person", "Jan Novák", "[JMÉNO 1]");

type Dict = NonNullable<Parameters<PDFContext["flateStream"]>[1]>;

type Color = readonly [number, number, number];
const MAGENTA: Color = [255, 0, 255];
const WHITE: Color = [255, 255, 255];
const BLACK: Color = [0, 0, 0];

const isMagenta = (color: readonly number[]): boolean => {
	const [r = 0, g = 0, b = 0] = color;
	return r > 120 && b > 120 && g < 100;
};

/** The colour of the point (from the bottom left, as in the page). */
function colorAt({ width, height, data }: Pixels, x: number, y: number) {
	const at = 4 * ((height - 1 - Math.floor(y)) * width + Math.floor(x));
	return [...data.slice(at, at + 3)];
}

/** A JPG isn't exact. */
function assertNear(actual: readonly number[], expected: Color): void {
	assert.ok(
		expected.every((part, i) => Math.abs(part - (actual[i] ?? 0)) < 12),
		`${actual} místo ${expected}`,
	);
}

/** Pictures of the document as anybody could read them, also the masks. */
async function picturesIn(bytes: Uint8Array): Promise<Pixels[]> {
	const doc = await PDFDocument.load(bytes);
	const pictures: Pixels[] = [];
	for (const [, object] of doc.context.enumerateIndirectObjects()) {
		if (
			object instanceof PDFRawStream &&
			object.dict.lookup(name("Subtype")) === name("Image")
		) {
			const picture = await readPicture(object, pictureTool);
			assert.ok(picture !== null, "Obrázek v kopii nejde přečíst.");
			pictures.push(picture);
		}
	}
	return pictures;
}

const hasSecret = ({ data }: Pixels): boolean => {
	for (let i = 0; i < data.length; i += 4) {
		if (isMagenta([...data.slice(i, i + 3)]) && data[i + 3] !== 0) {
			return true;
		}
	}
	return false;
};

async function assertNoSecret({ bytes }: HidingCopy): Promise<void> {
	for (const picture of await picturesIn(bytes)) {
		assert.ok(!hasSecret(picture), "V obrázku zůstala tajná část.");
	}
}

/** Everything drawn on the pages and in nested objects. */
async function contentsOf(bytes: Uint8Array): Promise<string> {
	const doc = await PDFDocument.load(bytes);
	return [...doc.context.enumerateIndirectObjects()]
		.flatMap(([, object]) =>
			object instanceof PDFRawStream &&
			object.dict.lookup(name("Subtype")) !== name("Image") &&
			!object.dict.has(name("Length1"))
				? [latin1(streamBytes(doc, object) ?? new Uint8Array())]
				: [],
		)
		.join("\n");
}

const SIZE = 40;

/** A square picture: white, with a secret square in the middle. */
const isSecret = (x: number, y: number): boolean =>
	x >= 10 && x < 30 && y >= 10 && y < 30;

/** Where the secret is when the picture is drawn as 200 × 200 from 100, 100. */
const SECRET: Box = [148, 148, 252, 252];
const PLACED = "200 0 0 200 100 100";

function bytesOf(
	components: number,
	value: (x: number, y: number) => readonly number[],
): Uint8Array {
	const bytes = new Uint8Array(SIZE * SIZE * components);
	for (let y = 0; y < SIZE; y++) {
		for (let x = 0; x < SIZE; x++) {
			bytes.set(value(x, y), (y * SIZE + x) * components);
		}
	}
	return bytes;
}

const rgbBytes = (rest: (x: number, y: number) => Color): Uint8Array =>
	bytesOf(3, (x, y) => (isSecret(x, y) ? MAGENTA : rest(x, y)));

const bits = (isOne: (x: number, y: number) => boolean): Uint8Array => {
	const row = Math.ceil(SIZE / 8);
	const bytes = new Uint8Array(row * SIZE);
	for (let y = 0; y < SIZE; y++) {
		for (let x = 0; x < SIZE; x++) {
			if (isOne(x, y)) {
				const at = y * row + (x >> 3);
				bytes[at] = (bytes[at] ?? 0) | (0x80 >> (x & 7));
			}
		}
	}
	return bytes;
};

function addImage(
	{ context }: PDFDocument,
	bytes: Uint8Array,
	dict: Dict,
): PDFRef {
	return context.register(
		context.flateStream(bytes, {
			Type: "XObject",
			Subtype: "Image",
			Width: SIZE,
			Height: SIZE,
			BitsPerComponent: 8,
			...dict,
		}),
	);
}

/** Draws on the page with the objects under their names. */
function draw(
	page: PDFPage,
	content: string,
	objects: Record<string, PDFRef> = {},
	resources: Dict = {},
): void {
	const { context } = page.doc;
	page.node.set(
		name("Contents"),
		context.register(context.flateStream(content)),
	);
	page.node.set(
		name("Resources"),
		context.obj({ XObject: objects, ...resources }),
	);
}

const fade = (x: number, y: number): Color => [6 * x, 180, 6 * y];

const KINDS: Readonly<
	Record<string, (doc: PDFDocument) => PDFRef | Promise<PDFRef>>
> = {
	"málo barev": (doc) =>
		addImage(
			doc,
			rgbBytes(() => WHITE),
			{ ColorSpace: "DeviceRGB" },
		),
	"hodně barev": (doc) =>
		addImage(doc, rgbBytes(fade), { ColorSpace: "DeviceRGB" }),
	JPG: async (doc) => {
		const data = new Uint8ClampedArray(
			bytesOf(4, (x, y) => [...(isSecret(x, y) ? MAGENTA : fade(x, y)), 255]),
		);
		const jpeg = await doc.embedJpg(
			await pictureTool.toJpeg({ width: SIZE, height: SIZE, data }),
		);
		await jpeg.embed();
		return jpeg.ref;
	},
	paleta: (doc) =>
		addImage(
			doc,
			bytesOf(1, (x, y) => [isSecret(x, y) ? 1 : 0]),
			{
				ColorSpace: [
					"Indexed",
					"DeviceRGB",
					1,
					PDFHexString.of("FFFFFFFF00FF"),
				],
			},
		),
	"s průhledností": (doc) =>
		addImage(doc, rgbBytes(fade), {
			ColorSpace: "DeviceRGB",
			SMask: addImage(
				doc,
				bytesOf(1, (x) => [x < 5 ? 0 : 255]),
				{ ColorSpace: "DeviceGray" },
			),
		}),
};

describe("obdélník přes obrázek (027)", () => {
	for (const [kind, add] of Object.entries(KINDS)) {
		test(`${kind}: černá je přímo v obrázku`, async () => {
			const doc = await PDFDocument.create();
			const page = doc.addPage([400, 400]);
			draw(page, `q ${PLACED} cm /Im Do Q`, { Im: await add(doc) });
			const bytes = await doc.save();
			assert.ok((await picturesIn(bytes)).some(hasSecret));

			const copy = value(
				await copyOf(bytes, [], undefined, { areas: [[SECRET]] }),
			);
			assert.deepEqual(copy.pictures, []);
			await assertNoSecret(copy);
			assert.equal(
				(await picturesIn(copy.bytes)).length,
				kind === "s průhledností" ? 2 : 1,
			);
			const [before, after] = [await drawn(bytes), await drawn(copy.bytes)];
			assertNear(colorAt(after, 200, 200), BLACK);
			assertNear(colorAt(after, 150, 250), BLACK);
			for (const [x, y] of [
				[122, 200],
				[282, 200],
				[200, 282],
				[108, 108],
				[292, 292],
				[50, 50],
			] as const) {
				const [then, now] = [colorAt(before, x, y), colorAt(after, x, y)];
				assert.ok(
					then.every((part, i) => Math.abs(part - (now[i] ?? 0)) < 24),
					`${x}, ${y}: ${then} → ${now}`,
				);
			}
		});
	}

	test("černobílý obrázek a jednobarevný tvar zůstanou malé", async () => {
		for (const [content, dict] of [
			["", { ColorSpace: "DeviceGray" }],
			["1 0 1 rg", { ImageMask: PDFBool.True }],
		] as const) {
			const doc = await PDFDocument.create();
			const page = doc.addPage([400, 400]);
			// 0 = black, or paint.
			const image = addImage(
				doc,
				bits((x, y) => !(isSecret(x, y) || x < 5)),
				{ BitsPerComponent: 1, ...dict },
			);
			draw(page, `q ${content} ${PLACED} cm /Im Do Q`, { Im: image });
			// The secret is black too, so a half of it is covered: it must go away
			// where the shape is, not only be drawn over.
			const half: Box = [148, 148, 200, 252];
			const copy = value(
				await copyOf(await doc.save(), [], undefined, { areas: [[half]] }),
			);
			const [picture] = await picturesIn(copy.bytes);
			assert.ok(picture);
			const inDoc = await PDFDocument.load(copy.bytes);
			const [stream] = [...inDoc.context.enumerateIndirectObjects()].flatMap(
				([, object]) =>
					object instanceof PDFRawStream &&
					object.dict.lookup(name("Subtype")) === name("Image")
						? [object]
						: [],
			);
			assert.equal(`${stream?.dict.lookup(name("BitsPerComponent"))}`, "1");
			const opacity = (x: number, y: number) =>
				picture.data[4 * (y * SIZE + x) + 3];
			if (content === "") {
				assertNear(colorAt(picture, 15, 20), BLACK);
				assertNear(colorAt(picture, 7, 20), WHITE);
			} else {
				// Nothing of the shape is left under the black.
				assert.equal(opacity(15, 20), 0);
				assert.equal(opacity(25, 20), 255);
				assert.equal(opacity(2, 20), 255);
			}
			const page1 = await drawn(copy.bytes);
			assertNear(colorAt(page1, 170, 200), BLACK);
			assert.equal(isMagenta(colorAt(page1, 225, 200)), content !== "");
		}
	});

	test("obrázek celý pod obdélníkem v kopii není", async () => {
		const doc = await PDFDocument.create();
		const page = doc.addPage([400, 400]);
		const image = addImage(doc, rgbBytes(fade), { ColorSpace: "DeviceRGB" });
		draw(page, `q ${PLACED} cm /Im Do Q`, { Im: image });
		const copy = value(
			await copyOf(await doc.save(), [], undefined, {
				areas: [[[99, 99, 301, 301]]],
			}),
		);
		assert.equal((await picturesIn(copy.bytes)).length, 0);
		assertNear(colorAt(await drawn(copy.bytes), 200, 200), BLACK);
	});

	test("otočená stránka, otočený obrázek i obrázek ve vnořeném objektu", async () => {
		const doc = await PDFDocument.create();
		const image = addImage(doc, rgbBytes(fade), { ColorSpace: "DeviceRGB" });
		const { context } = doc;
		const page = doc.addPage([400, 400]);
		page.node.set(name("Rotate"), context.obj(90));
		// Turned by 90°: the secret in the middle stays in the middle.
		draw(page, "q 0 200 -200 0 300 100 cm /Im Do Q", { Im: image });
		const inner = context.register(
			context.stream("q 100 0 0 100 0 0 cm /Im Do Q", {
				Type: "XObject",
				Subtype: "Form",
				BBox: [0, 0, 100, 100],
				Matrix: [2, 0, 0, 2, 100, 100],
				Resources: { XObject: { Im: image } },
			}),
		);
		draw(doc.addPage([400, 400]), "/Fm Do", { Fm: inner });
		const copy = value(
			await copyOf(await doc.save(), [], undefined, {
				areas: [[SECRET], [SECRET]],
			}),
		);
		await assertNoSecret(copy);
		for (const index of [0, 1]) {
			const page = await drawn(copy.bytes, index);
			assertNear(colorAt(page, 200, 200), BLACK);
			assert.notDeepEqual(colorAt(page, 120, 120), BLACK);
			assert.notDeepEqual(colorAt(page, 120, 120), WHITE);
		}
	});

	test("stejný obrázek na jiné stránce zůstane, jak je", async () => {
		const doc = await PDFDocument.create();
		const image = addImage(doc, rgbBytes(fade), { ColorSpace: "DeviceRGB" });
		for (let i = 0; i < 2; i++) {
			draw(doc.addPage([400, 400]), `q ${PLACED} cm /Im Do Q`, { Im: image });
		}
		const copy = value(
			await copyOf(await doc.save(), [], undefined, { areas: [[SECRET]] }),
		);
		assertNear(colorAt(await drawn(copy.bytes, 0), 200, 200), BLACK);
		assert.ok(isMagenta(colorAt(await drawn(copy.bytes, 1), 200, 200)));
	});

	test("kopie s nezačerněným obrázkem nevznikne", async () => {
		const doc = await PDFDocument.create();
		const page = doc.addPage([400, 400]);
		draw(page, `q ${PLACED} cm /Im Do Q`, {
			Im: addImage(doc, rgbBytes(fade), { ColorSpace: "DeviceRGB" }),
		});
		const data = new Uint8ClampedArray(
			bytesOf(4, (x, y) => [...(isSecret(x, y) ? MAGENTA : fade(x, y)), 255]),
		);
		const result = await copyOf(await doc.save(), [], undefined, {
			areas: [[SECRET]],
			pictures: {
				...pictureTool,
				toJpeg: () => pictureTool.toJpeg({ width: SIZE, height: SIZE, data }),
			},
		});
		assert.deepEqual(result, {
			ok: false,
			error: { kind: "still-there", page: 0 },
		});
	});

	test("obrázek, který nejde přečíst, z kopie zmizí i s okolím stránky v obrázku", async () => {
		const doc = await PDFDocument.create();
		const page = doc.addPage([400, 400]);
		const image = doc.context.register(
			doc.context.stream(Uint8Array.of(1, 2, 3), {
				Type: "XObject",
				Subtype: "Image",
				Width: SIZE,
				Height: SIZE,
				BitsPerComponent: 8,
				ColorSpace: "DeviceRGB",
				Filter: "DCTDecode",
			}),
		);
		draw(page, `0 1 0 rg 0 0 50 50 re f q ${PLACED} cm /Im Do Q`, {
			Im: image,
		});
		const copy = value(
			await copyOf(await doc.save(), [], undefined, { areas: [[SECRET]] }),
		);
		assert.deepEqual(copy.pictures, [0]);
		const after = await drawn(copy.bytes);
		assertNear(colorAt(after, 25, 25), [0, 255, 0]);
		assertNear(colorAt(after, 200, 200), BLACK);
	});
});

const AREA: Box = [100, 100, 200, 150];

const copyWithArea = async (
	content: string,
	areas: readonly Box[] = [AREA],
	resources: Dict = {},
): Promise<HidingCopy> => {
	const doc = await PDFDocument.create();
	draw(doc.addPage([400, 400]), content, {}, resources);
	return value(
		await copyOf(await doc.save(), [], undefined, { areas: [areas] }),
	);
};

describe("obdélník přes kresbu (027)", () => {
	const SIGNATURE = "110 110 m 120 170 130 90 140 120 c 150 140 l S";

	test("podpis nakreslený čarami zmizí, okolí zůstane", async () => {
		const copy = await copyWithArea(
			`q 1 0 0 RG ${SIGNATURE} 50 300 m 60 350 70 290 80 320 c S Q`,
		);
		assert.deepEqual(copy.pictures, []);
		const contents = await contentsOf(copy.bytes);
		assert.doesNotMatch(contents, /110 110|120 170|150 140/);
		assert.match(contents, /60 350 70 290 80 320 c/);
	});

	test("z jedné cesty zmizí jen část pod obdélníkem", async () => {
		const copy = await copyWithArea(
			"110 110 m 120 140 130 105 140 120 c 50 300 m 60 350 70 290 80 320 c S",
		);
		const contents = await contentsOf(copy.bytes);
		assert.doesNotMatch(contents, /110 110|120 140/);
		assert.match(contents, /50 300 m\s+60 350 70 290 80 320 c\s+S/);
	});

	test("rámeček a čára, které jen procházejí, zůstanou", async () => {
		const copy = await copyWithArea(
			"50 50 300 300 re S 0 125 m 400 125 l S 90 90 20 20 re f",
		);
		assert.deepEqual(copy.pictures, []);
		const contents = await contentsOf(copy.bytes);
		assert.match(contents, /50 50 300 300 re S 0 125 m 400 125 l S/);
	});

	test("podpis, který přesahuje, převede stránku na obrázek", async () => {
		const copy = await copyWithArea(
			"110 110 m 150 250 180 90 280 120 c S 0 1 0 rg 300 300 50 50 re f",
		);
		assert.deepEqual(copy.pictures, [0]);
		assert.doesNotMatch(await contentsOf(copy.bytes), /150 250/);
		const after = await drawn(copy.bytes);
		assertNear(colorAt(after, 150, 125), BLACK);
		assertNear(colorAt(after, 325, 325), [0, 255, 0]);
	});

	test("malý obrázek přímo v obsahu stránky", async () => {
		const image = (matrix: string) =>
			`q ${matrix} cm BI /W 1 /H 1 /CS /RGB /BPC 8 /F /AHx ID FF00FF> EI Q`;
		const gone = await copyWithArea(image("50 0 0 30 120 110"));
		assert.deepEqual(gone.pictures, []);
		assert.doesNotMatch(await contentsOf(gone.bytes), /FF00FF/);
		const drawnIn = await copyWithArea(image("150 0 0 30 120 110"));
		assert.deepEqual(drawnIn.pictures, [0]);
		assert.doesNotMatch(await contentsOf(drawnIn.bytes), /FF00FF/);
		const after = await drawn(drawnIn.bytes);
		assertNear(colorAt(after, 150, 125), BLACK);
		assert.ok(isMagenta(colorAt(after, 250, 125)));
	});

	test("ořez, který jen prochází, zůstane; výplň kresbou převede stránku", async () => {
		const clipped = await copyWithArea(
			"q 50 50 300 300 re W n 1 0 0 rg 0 0 60 60 re f Q",
		);
		assert.deepEqual(clipped.pictures, []);
		assert.match(await contentsOf(clipped.bytes), /50 50 300 300 re W n/);
		const patterned = await copyWithArea(
			"/Pattern cs /P1 scn 0 0 400 400 re f",
			[AREA],
			{ Pattern: { P1: { PatternType: 2, Shading: { ShadingType: 7 } } } },
		);
		assert.deepEqual(patterned.pictures, [0]);
	});
});

describe("text pod obdélníkem (027)", () => {
	/** The row starts at 40, 350. */
	const part: Box = [40, 340, 90, 365];

	test("zmizí z obsahu i z textu, zbytek řádku zůstane", async () => {
		const bytes = await pageWithRows("Tajemství firmy a zbytek řádku", "Další");
		const copy = value(await copyOf(bytes, [], undefined, { areas: [[part]] }));
		assert.doesNotMatch(copy.texts[0] ?? "", /Taj/);
		assert.match(copy.texts[0] ?? "", /zbytek řádku\nDalší$/);
		assert.doesNotMatch((await readByPdfJs(copy.bytes)).flat().join(), /Taj/);
	});

	test("údaj, který zůstává vidět, obdélník zakryje celý i zčásti", async () => {
		const bytes = await pageWithRows("Jan Novák a Jan Novák", "Jan Novák");
		for (const box of [part, [40, 340, 110, 365]] as const) {
			const copy = value(
				await copyOf(bytes, [JAN], ({ ranges }) => ranges[0]?.from === 0, {
					areas: [[box]],
				}),
			);
			assert.equal(copy.texts[0]?.match(/\[JMÉNO 1\]/g)?.length, 2);
			assert.doesNotMatch(copy.texts[0] ?? "", /Jan/);
		}
	});

	test("odkaz pod obdélníkem v kopii není", async () => {
		const { doc, page } = await newDocument();
		addLink(page(), "https://example.com/podpis");
		const area: Box = [30, 105, 60, 115];
		const annotations = async (areas: readonly Box[]): Promise<number> => {
			const copy = value(
				await copyOf(await doc.save(), [], undefined, { areas: [areas] }),
			);
			const [first] = (await PDFDocument.load(copy.bytes)).getPages();
			return first?.node.Annots()?.size() ?? 0;
		};
		assert.equal(await annotations([]), 1);
		assert.equal(await annotations([area]), 0);
	});
});

/** A scan with the name in magenta and its recognised text. */
async function scan(
	content: (image: string) => string,
	writer?: Writer,
): Promise<Uint8Array> {
	const { doc, page } = writer ?? (await newDocument());
	const written = page({ x: 100, y: 200, text: "Jan Novák", size: 24 });
	const image = addImage(doc, rgbBytes(fade), { ColorSpace: "DeviceRGB" });
	await doc.flush();
	const { context } = doc;
	const resources = written.node.Resources();
	resources?.set(name("XObject"), context.obj({ Im: image }));
	const text = written.node.Contents()?.toString().replace(/^/, "");
	assert.ok(text !== undefined);
	const streams = await contentsOf(await doc.save());
	const row = /BT[\s\S]*?ET/.exec(streams)?.[0] ?? "";
	written.node.set(
		name("Contents"),
		context.register(
			context.flateStream(
				content("q 400 0 0 400 0 0 cm /Im Do Q").replace("TEXT", row),
			),
		),
	);
	return doc.save();
}

describe("sken s rozpoznaným textem (027)", () => {
	for (const [order, content] of [
		["text po obrázku", (image: string) => `${image} q 3 Tr TEXT Q`],
		["text před obrázkem", (image: string) => `q 3 Tr TEXT Q ${image}`],
		["text zakrytý obrázkem", (image: string) => `q TEXT Q ${image}`],
	] as const) {
		test(`${order}: štítek je vidět a místo je černé i v obrázku`, async () => {
			const bytes = await scan(content);
			assert.ok(isMagenta(colorAt(await drawn(bytes), 150, 205)));
			const copy = value(await copyOf(bytes, [JAN]));
			assert.deepEqual(copy.pictures, []);
			assert.deepEqual(copy.texts, ["[JMÉNO 1]"]);
			assert.deepEqual((await readByPdfJs(copy.bytes)).flat(), ["[JMÉNO 1]"]);
			const [picture] = await picturesIn(copy.bytes);
			assert.ok(picture);
			assert.equal(picture.width, SIZE);
			// The text goes from 100 to about 220 and from 195 to 220.
			assertNear(colorAt(picture, 15, 20), BLACK);
			assertNear(colorAt(picture, 20, 20), BLACK);
			assert.ok(isMagenta(colorAt(picture, 15, 13)));
			const page = await drawn(copy.bytes, 0, 2);
			// White letters of the label on the black.
			const row = Array.from({ length: 200 }, (_, i) =>
				colorAt(page, 210 + i, 415),
			);
			assert.ok(row.some((color) => (color[1] ?? 0) > 200));
			assert.ok(row.some((color) => (color[0] ?? 0) < 20));
		});
	}

	test("slovo, které podle rozpoznání sahá přes další, jméno nerozdělí", async () => {
		const { doc, page } = await newDocument();
		page();
		const bytes = value(
			await addTextLayer(
				await doc.save(),
				[
					{
						pageIndex: 0,
						words: [
							{ text: "Zmocnitel:", box: [58, 200, 147, 212] },
							{ text: "Jan", box: [129, 199, 146, 213] },
							{ text: "Novák,", box: [151, 199, 192, 212] },
							{ text: "Praha", box: [197, 200, 240, 212] },
						],
					},
				],
				await loadFallback({ serif: false, bold: false, italic: false }),
			),
		);
		assert.deepEqual(await found(bytes, JAN), ["Jan Novák"]);
	});

	test("černá zakryje i to, co z písmen přesahuje rozpoznané místo (ocásek J)", async () => {
		const [page] = (await searched(await pageWithRows("Pan Jan Novák, Praha")))
			.pages;
		const flow = page?.flow;
		assert.ok(flow);
		const box = (from: number, to: number): Box => {
			const [found] = letterBoxes(flow, [{ from, to }]);
			assert.ok(found);
			return found;
		};
		const place = boxOfRange(flow, { from: 4, to: 13 });
		const [x0, y0, x1, y1] = box(4, 13);
		// In font sizes (12): the end of a word, and inside "Novák,".
		assert.ok(place[0] - x0 > 0.28 * 12 && place[0] - x0 < 0.4 * 12);
		assert.ok(x1 - place[2] > 0.45 * 12);
		assert.ok(y0 < place[1] && y1 > place[3]);
	});

	test("bez údaje ke skrytí zůstane sken, jak je", async () => {
		const bytes = await scan((image) => `${image} q 3 Tr TEXT Q`);
		const copy = value(await copyOf(bytes, [item("person", "Petr Malý")]));
		assert.deepEqual(copy.texts, ["Jan Novák"]);
		assert.ok(isMagenta(colorAt(await drawn(copy.bytes), 150, 205)));
	});
});

describe("stránka převedená na obrázek (027)", () => {
	const CURVES = "q 1 0 0 RG 110 110 m 150 250 180 90 280 120 c S Q";

	test("má text se štítky, který jde hledat i kopírovat", async () => {
		const { doc, page } = await newDocument();
		const first = page(
			{ x: 40, y: 350, text: "Prodávající Jan Novák, Praha" },
			{ x: 40, y: 330, text: "Druhý řádek" },
		);
		page({ x: 40, y: 350, text: "Druhá strana" });
		await doc.flush();
		const { context } = doc;
		first.node.addContentStream(context.register(context.stream(CURVES)));
		const copy = value(
			await copyOf(await doc.save(), [JAN], undefined, { areas: [[AREA]] }),
		);
		assert.deepEqual(copy.pictures, [0]);
		assert.deepEqual(copy.texts, [
			"Prodávající [JMÉNO 1], Praha\nDruhý řádek",
			"Druhá strana",
		]);
		assert.match(
			(await readByPdfJs(copy.bytes))[0]?.join("\n") ?? "",
			/Prodávající \[JMÉNO 1\] ?, Praha[\s\S]*Druhý řádek/,
		);
		assert.equal((await picturesIn(copy.bytes)).length, 1);
		assert.doesNotMatch(await contentsOf(copy.bytes), /150 250/);
		const [before, after] = [
			await drawn(await doc.save(), 0, 2),
			await drawn(copy.bytes, 0, 2),
		];
		assert.equal(after.width, before.width);
		assertNear(colorAt(after, 300, 250), BLACK);
		// Outside the black it looks the same (the end of the curve).
		assert.ok((colorAt(after, 530, 236)[0] ?? 0) > 150);
	});

	test("stránka, kterou nejde přečíst, se převede a údaje se hledají v rozpoznaném textu", async () => {
		const { doc, page } = await newDocument();
		const first = page();
		await doc.flush();
		draw(first, "1 0 1 rg 90 190 160 40 re f BT (nic ET");
		const asked: number[] = [];
		const recognise = async (_: Uint8Array, index: number) => {
			asked.push(index);
			return [
				{ text: "Jan", box: [100, 200, 140, 220] as const },
				{ text: "Novák,", box: [150, 200, 220, 220] as const },
				{ text: "Praha", box: [100, 100, 160, 120] as const },
			];
		};
		const bytes = await doc.save();
		const copy = value(await copyOf(bytes, [JAN], undefined, { recognise }));
		assert.deepEqual(asked, [0]);
		assert.deepEqual(copy.pictures, [0]);
		assert.deepEqual(copy.texts, ["[JMÉNO 1],\n\nPraha"]);
		const after = await drawn(copy.bytes);
		assert.ok(isMagenta(colorAt(after, 245, 210)));
		for (const x of [102, 145, 205]) {
			assert.ok(!isMagenta(colorAt(after, x, 210)), `${x}`);
		}
		const cancelled = await copyOf(bytes, [JAN], undefined, {
			recognise: async () => null,
		});
		assert.deepEqual(cancelled, { ok: false, error: { kind: "cancelled" } });
	});
});
