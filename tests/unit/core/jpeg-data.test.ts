// Údaje schované uvnitř fotek JPG: datum a místo pořízení, fotoaparát (Z-058,
// 021 a 027). Obrázek sám se nesmí změnit ani o bod.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { deflateSync } from "node:zlib";
import { PDFName } from "@cantoo/pdf-lib";
import { withoutPhotoData } from "../../../src/core/images/jpeg-data.ts";
import {
	findHiddenData,
	removeHiddenData,
} from "../../../src/core/pdf-editing.ts";
import { drawn, newDocument, pictureTool } from "../../support/hiding.ts";
import { value } from "../text/helpers.ts";

const ascii = (text: string): number[] => [...Buffer.from(text, "latin1")];

const segment = (marker: number, text: string): number[] => {
	const data = ascii(text);
	const length = data.length + 2;
	return [0xff, marker, length >> 8, length & 255, ...data];
};

const SECRET = "Tajne misto";

/** A photo with a pattern where every change would be seen. */
async function photo(): Promise<Uint8Array> {
	const size = 48;
	const data = new Uint8ClampedArray(4 * size * size);
	for (let i = 0; i < size * size; i++) {
		const [x, y] = [i % size, Math.floor(i / size)];
		data.set([5 * x, 5 * y, (x * y) % 256, 255], 4 * i);
	}
	return new Uint8Array(
		await pictureTool.toJpeg({ width: size, height: size, data }),
	);
}

const withParts = (
	bytes: Uint8Array,
	parts: readonly number[],
	behind: readonly number[] = [],
): Uint8Array =>
	Uint8Array.from([
		...bytes.subarray(0, 2),
		...parts,
		...bytes.subarray(2),
		...behind,
	]);

const CARRIED: ReadonlyArray<readonly [string, number[], number[]?]> = [
	["údaje z fotoaparátu (EXIF)", segment(0xe1, `Exif\0\0${SECRET}`)],
	["popis XMP", segment(0xe1, `http://ns.adobe.com/xap/1.0/\0${SECRET}`)],
	["údaje Photoshopu", segment(0xed, `Photoshop 3.0\0${SECRET}`)],
	["komentář", segment(0xfe, SECRET)],
	["náhled v hlavičce", segment(0xe0, `JFXX\0${SECRET}`)],
	["další obrázky z telefonu", segment(0xe2, `MPF\0${SECRET}`)],
	["to, co je až za obrázkem", [], ascii(`\n${SECRET}`)],
	[
		"víc částí najednou",
		[...segment(0xe1, `Exif\0\0${SECRET}`), ...segment(0xfe, SECRET)],
		ascii(SECRET),
	],
];

/** Everything the picture is decoded from. */
const NEEDED = [
	...segment(0xe2, "ICC_PROFILE\0\x01\x01barvy"),
	...segment(0xee, "Adobe\0d\0\0\0\0\x01"),
];

const contains = (bytes: Uint8Array, text: string): boolean =>
	Buffer.from(bytes).includes(text, 0, "latin1");

/** A document with the photo; the photo may be packed once more. */
async function withPhoto(
	bytes: Uint8Array,
	isPacked = false,
): Promise<Uint8Array> {
	const { doc, page } = await newDocument();
	const { node } = page();
	const { context } = doc;
	const image = context.register(
		context.stream(isPacked ? new Uint8Array(deflateSync(bytes)) : bytes, {
			Type: "XObject",
			Subtype: "Image",
			Width: 48,
			Height: 48,
			ColorSpace: "DeviceRGB",
			BitsPerComponent: 8,
			Filter: isPacked ? ["FlateDecode", "DCTDecode"] : "DCTDecode",
			...(isPacked ? { DecodeParms: [null, { ColorTransform: 1 }] } : {}),
		}),
	);
	node.setXObject(PDFName.of("Foto"), image);
	node.set(
		PDFName.of("Contents"),
		context.register(context.stream("q 300 0 0 300 50 50 cm /Foto Do Q")),
	);
	return doc.save();
}

describe("údaje uvnitř fotek (Z-058)", () => {
	for (const [what, parts, behind] of CARRIED) {
		test(`zmizí ${what}, obrázek zůstane bajt po bajtu`, async () => {
			const clean = await photo();
			const result = withoutPhotoData(withParts(clean, parts, behind));
			assert.deepEqual(result, clean);
		});
	}

	test("fotka bez údajů se nemění; barvy, konec řádku a jiné soubory zůstanou", async () => {
		const clean = await photo();
		assert.equal(withoutPhotoData(clean), null);
		assert.equal(withoutPhotoData(withParts(clean, NEEDED, [10, 0])), null);
		// Any number of fill bytes may stand before a part.
		const filled = withoutPhotoData(
			withParts(clean, [0xff, 0xff, ...segment(0xfe, SECRET)]),
		);
		assert.deepEqual(filled, withParts(clean, [0xff, 0xff]));
		assert.equal(withoutPhotoData(new Uint8Array()), null);
		assert.equal(withoutPhotoData(Uint8Array.from(ascii(SECRET))), null);
	});

	test("poškozená fotka se vyčistí, kam až jde přečíst", async () => {
		const clean = await photo();
		const exif = segment(0xe1, `Exif\0\0${SECRET}`);
		const cut = withParts(clean.subarray(0, clean.length - 20), exif);
		assert.deepEqual(
			withoutPhotoData(cut),
			clean.subarray(0, clean.length - 20),
		);
		// The part says it is longer than the file.
		const long = Uint8Array.from([
			0xff,
			0xd8,
			0xff,
			0xe1,
			0xff,
			0xff,
			...ascii(SECRET),
		]);
		assert.deepEqual(withoutPhotoData(long), Uint8Array.from([0xff, 0xd8]));
	});

	for (const isPacked of [false, true]) {
		test(`odstranění skrytých údajů je najde a smaže${isPacked ? ", i když je fotka zabalená dvakrát" : ""}`, async () => {
			const clean = await photo();
			const bytes = await withPhoto(
				withParts(clean, segment(0xe1, `Exif\0\0${SECRET}`)),
				isPacked,
			);
			assert.equal(contains(bytes, SECRET), !isPacked);
			assert.deepEqual(value(await findHiddenData(bytes)).properties, [
				"other",
			]);
			const result = value(await removeHiddenData(bytes));
			assert.ok(contains(result, Buffer.from(clean).toString("latin1")));
			assert.deepEqual(value(await findHiddenData(result)).properties, []);
			const [before, after] = [await drawn(bytes), await drawn(result)];
			assert.deepEqual(after.data, before.data);
			assert.ok(after.data.some((part) => part !== 255));
		});
	}
});
