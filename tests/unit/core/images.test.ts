import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { PDFDocument, PDFName, PDFRawStream } from "@cantoo/pdf-lib";
import {
	displaySize,
	type ImageInfo,
	readImageInfo,
} from "../../../src/core/images/image-info.ts";
import {
	A4,
	A4_MARGIN,
	createPdfFromImages,
	hasFewColors,
	imageMatrix,
	insertImagePages,
	type PageImage,
	parsePageSizeMode,
	pdfNameForImage,
	placeImage,
	printSize,
} from "../../../src/core/images/image-pages.ts";

// --- Test images (only headers — the core never decodes pixels) ----------------

function chunk(type: string, data: Uint8Array): Uint8Array {
	const body = new Uint8Array([...Buffer.from(type, "latin1"), ...data]);
	const out = new Uint8Array(12 + data.length);
	const view = new DataView(out.buffer);
	view.setUint32(0, data.length);
	out.set(body, 4);
	view.setUint32(8 + data.length, crc32(body));
	return out;
}

function u32(value: number): number[] {
	return [
		(value >>> 24) & 255,
		(value >>> 16) & 255,
		(value >>> 8) & 255,
		value & 255,
	];
}

/** A real (decodable) PNG: `width` × `height`, one colour. */
function png(
	width: number,
	height: number,
	options: { colorType?: number; ppm?: number; trns?: boolean } = {},
): Uint8Array {
	const colorType = options.colorType ?? 2;
	const channels = colorType === 6 ? 4 : colorType === 0 ? 1 : 3;
	const row = [0, ...new Array<number>(width * channels).fill(128)];
	const raw = new Uint8Array(Array.from({ length: height }, () => row).flat());
	const parts = [
		new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk(
			"IHDR",
			new Uint8Array([...u32(width), ...u32(height), 8, colorType, 0, 0, 0]),
		),
	];
	if (options.ppm !== undefined) {
		parts.push(
			chunk(
				"pHYs",
				new Uint8Array([...u32(options.ppm), ...u32(options.ppm), 1]),
			),
		);
	}
	if (options.trns === true) {
		parts.push(chunk("tRNS", new Uint8Array([0, 0, 0, 0, 0, 0])));
	}
	parts.push(chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array()));
	return Buffer.concat(parts);
}

function segment(marker: number, data: number[]): number[] {
	const length = data.length + 2;
	return [0xff, marker, length >> 8, length & 255, ...data];
}

const text = (value: string): number[] => [...Buffer.from(value, "latin1")];

/** EXIF (TIFF) with orientation and resolution, in either byte order. */
function exif(
	orientation: number,
	resolution: number | null,
	little: boolean,
): number[] {
	const w16 = (v: number) => (little ? [v & 255, v >> 8] : [v >> 8, v & 255]);
	const w32 = (v: number) => (little ? [...u32(v)].reverse() : u32(v));
	const entries = resolution === null ? 1 : 4;
	const ifdEnd = 8 + 2 + entries * 12 + 4;
	const entry = (tag: number, type: number, value: number[]) => [
		...w16(tag),
		...w16(type),
		...w32(1),
		...value,
	];
	const tiff = [
		...text(little ? "II" : "MM"),
		...w16(42),
		...w32(8),
		...w16(entries),
		...entry(0x0112, 3, [...w16(orientation), 0, 0]),
	];
	if (resolution !== null) {
		tiff.push(
			...entry(0x011a, 5, w32(ifdEnd)),
			...entry(0x011b, 5, w32(ifdEnd + 8)),
			...entry(0x0128, 3, [...w16(2), 0, 0]),
		);
	}
	tiff.push(...w32(0));
	if (resolution !== null) {
		tiff.push(...w32(resolution), ...w32(1), ...w32(resolution), ...w32(1));
	}
	return [...text("Exif\0\0"), ...tiff];
}

/** JPEG header: optional JFIF and EXIF, frame header, end. */
function jpeg(
	width: number,
	height: number,
	options: {
		jfif?: { units: number; density: number };
		exif?: number[];
		sof?: number;
	} = {},
): Uint8Array {
	const bytes = [0xff, 0xd8];
	if (options.jfif !== undefined) {
		const { units, density } = options.jfif;
		bytes.push(
			...segment(0xe0, [
				...text("JFIF\0"),
				1,
				2,
				units,
				density >> 8,
				density & 255,
				density >> 8,
				density & 255,
				0,
				0,
			]),
		);
	}
	if (options.exif !== undefined) {
		bytes.push(...segment(0xe1, options.exif));
	}
	bytes.push(
		...segment(options.sof ?? 0xc0, [
			8,
			height >> 8,
			height & 255,
			width >> 8,
			width & 255,
			3,
			1,
			0x22,
			0,
			2,
			0x11,
			1,
			3,
			0x11,
			1,
		]),
		0xff,
		0xd9,
	);
	return new Uint8Array(bytes);
}

function info(overrides: Partial<ImageInfo> = {}): ImageInfo {
	return {
		kind: "jpeg",
		width: 4000,
		height: 3000,
		orientation: 1,
		dpi: { x: 72, y: 72 },
		hasAlpha: false,
		...overrides,
	};
}

const close = (actual: number, expected: number, epsilon = 0.01) =>
	assert.ok(Math.abs(actual - expected) < epsilon, `${actual} ≠ ${expected}`);

// --- Tests ---------------------------------------------------------------------

describe("obrázky do PDF – formáty (019)", () => {
	it("PNG: rozměry, DPI z pHYs a průhlednost", () => {
		const plain = readImageInfo(png(3, 2, { ppm: 11811 }), "a.png");
		assert.deepEqual(plain, {
			ok: true,
			value: {
				kind: "png",
				width: 3,
				height: 2,
				orientation: 1,
				dpi: { x: 300, y: 300 },
				hasAlpha: false,
			},
		});
		const alpha = readImageInfo(png(2, 2, { colorType: 6 }), "a.png");
		assert.equal(alpha.ok && alpha.value.hasAlpha, true);
		const trns = readImageInfo(png(2, 2, { trns: true }), "a.png");
		assert.equal(trns.ok && trns.value.hasAlpha, true);
		const noDpi = readImageInfo(png(2, 2), "a.png");
		assert.equal(noDpi.ok && noDpi.value.dpi, null);
	});

	it("JPG: rozměry, DPI z JFIF (i v cm), natočení a DPI z EXIF v obou pořadích bajtů", () => {
		const jfif = readImageInfo(
			jpeg(640, 480, { jfif: { units: 1, density: 200 } }),
			"a.jpg",
		);
		assert.deepEqual(jfif.ok && jfif.value, {
			kind: "jpeg",
			width: 640,
			height: 480,
			orientation: 1,
			dpi: { x: 200, y: 200 },
			hasAlpha: false,
		});
		const cm = readImageInfo(
			jpeg(10, 10, { jfif: { units: 2, density: 118 } }),
			"a.jpg",
		);
		assert.deepEqual(cm.ok && cm.value.dpi, { x: 300, y: 300 });
		for (const little of [true, false]) {
			const photo = readImageInfo(
				jpeg(4032, 3024, { exif: exif(6, 72, little) }),
				"IMG_0001.JPG",
			);
			assert.equal(photo.ok && photo.value.orientation, 6);
			assert.deepEqual(photo.ok && photo.value.dpi, { x: 72, y: 72 });
			assert.deepEqual(photo.ok && displaySize(photo.value), {
				width: 3024,
				height: 4032,
			});
		}
		const aspectOnly = readImageInfo(
			jpeg(10, 10, { jfif: { units: 0, density: 1 } }),
			"a.jpg",
		);
		assert.equal(aspectOnly.ok && aspectOnly.value.dpi, null);
	});

	it("HEIC se pozná podle obsahu i přípony; jiné a poškozené soubory se odmítnou", () => {
		const heic = new Uint8Array([0, 0, 0, 24, ...text("ftypheic"), 0, 0, 0, 0]);
		assert.deepEqual(readImageInfo(heic, "fotka.bin"), {
			ok: false,
			error: "heic",
		});
		assert.deepEqual(readImageInfo(new Uint8Array(4), "IMG_1.HEIC"), {
			ok: false,
			error: "heic",
		});
		assert.deepEqual(
			readImageInfo(new Uint8Array([...text("GIF89a")]), "a.gif"),
			{
				ok: false,
				error: "unsupported",
			},
		);
		assert.deepEqual(readImageInfo(png(2, 2).subarray(0, 20), "a.png"), {
			ok: false,
			error: "corrupted",
		});
		assert.deepEqual(
			readImageInfo(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), "a.jpg"),
			{
				ok: false,
				error: "corrupted",
			},
		);
		assert.deepEqual(readImageInfo(jpeg(10, 10, { sof: 0xc9 }), "a.jpg"), {
			ok: false,
			error: "corrupted",
		});
	});
});

describe("obrázky do PDF – velikost stránky (019)", () => {
	it("A4: na šířku podle tvaru obrázku, s okrajem 10 mm, vystředěné, poměr stran zachovaný", () => {
		const landscape = placeImage(info(), "a4");
		close(landscape.pageWidth, A4.height);
		close(landscape.pageHeight, A4.width);
		// 4:3 on landscape A4 is limited by the height.
		close(landscape.height, A4.width - 2 * A4_MARGIN);
		close(landscape.width / landscape.height, 4000 / 3000);
		close(landscape.y, A4_MARGIN);
		close(landscape.x, (A4.height - landscape.width) / 2);
		// A wide panorama is limited by the width.
		const wide = placeImage(info({ width: 6000, height: 1000 }), "a4");
		close(wide.width, A4.height - 2 * A4_MARGIN);
		close(wide.x, A4_MARGIN);

		// A phone photo stored on its side (EXIF 6) is portrait.
		const portrait = placeImage(info({ orientation: 6 }), "a4");
		close(portrait.pageWidth, A4.width);
		close(portrait.width / portrait.height, 3000 / 4000);
	});

	it("A4: malý obrázek se nezvětší nad původní velikost", () => {
		const small = placeImage(info({ width: 96, height: 48, dpi: null }), "a4");
		close(small.width, 72);
		close(small.height, 36);
		close(small.x, (A4.height - 72) / 2);
	});

	it("podle obrázku: stránka má velikost obrázku podle DPI, jinak 96 DPI, bez okrajů", () => {
		const scan = placeImage(
			info({ kind: "png", width: 2480, height: 3508, dpi: { x: 300, y: 300 } }),
			"image",
		);
		close(scan.pageWidth, A4.width, 0.1);
		close(scan.pageHeight, A4.height, 0.1);
		assert.equal(scan.x, 0);
		assert.equal(scan.y, 0);
		const noDpi = placeImage(
			info({ width: 960, height: 480, dpi: null }),
			"image",
		);
		close(noDpi.pageWidth, 720);
		close(noDpi.pageHeight, 360);
	});

	it("uložená volba velikosti stránky: neznámá hodnota = A4", () => {
		assert.equal(parsePageSizeMode("image"), "image");
		assert.equal(parsePageSizeMode("a4"), "a4");
		assert.equal(parsePageSizeMode(null), "a4");
		assert.equal(parsePageSizeMode("letter"), "a4");
	});
});

describe("obrázky do PDF – kvalita (019)", () => {
	it("fotka 12 Mpx na A4 se zmenší na 300 DPI; menší obrázek zůstane", () => {
		const photo = info();
		const size = printSize(photo, placeImage(photo, "a4"));
		// The height limits it: 190 mm × 4/3 ≈ 253 mm at 300 DPI ≈ 2992 px.
		assert.ok(size !== null);
		assert.ok(Math.abs(size.width - 2992) <= 1, String(size.width));
		assert.ok(Math.abs(size.width / size.height - 4 / 3) < 0.01);

		const web = info({ width: 1200, height: 900 });
		assert.equal(printSize(web, placeImage(web, "a4")), null);
		// By the image at 72 DPI the photo is far below 300 DPI on its page.
		assert.equal(printSize(photo, placeImage(photo, "image")), null);
	});

	it("málo barev (sken textu) se pozná", () => {
		const twoColors = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
		assert.equal(hasFewColors(twoColors), true);
		const many = new Uint8ClampedArray(300 * 4).map((_, i) =>
			i % 4 === 3 ? 255 : Math.floor(i / 4) % 256,
		);
		assert.equal(hasFewColors(many, 100), false);
	});
});

describe("obrázky do PDF – natočení podle EXIF (019)", () => {
	const box = { x: 10, y: 20, width: 300, height: 400 };
	// Corners of the stored image: top left (u 0, v 1) etc. → where they are shown.
	const apply = (m: number[], u: number, v: number) => [
		(m[0] ?? 0) * u + (m[2] ?? 0) * v + (m[4] ?? 0),
		(m[1] ?? 0) * u + (m[3] ?? 0) * v + (m[5] ?? 0),
	];
	const left = 10;
	const right = 310;
	const bottom = 20;
	const top = 420;

	it("bez natočení: obrázek přesně do obdélníku", () => {
		assert.deepEqual(imageMatrix(1, box), [300, 0, 0, 400, 10, 20]);
	});

	it("každé natočení dá levý horní roh uloženého obrázku na správné místo", () => {
		const expected: Record<number, number[]> = {
			1: [left, top],
			2: [right, top],
			3: [right, bottom],
			4: [left, bottom],
			5: [left, top],
			6: [right, top],
			7: [right, bottom],
			8: [left, bottom],
		};
		for (const orientation of [1, 2, 3, 4, 5, 6, 7, 8] as const) {
			const m = imageMatrix(orientation, box);
			assert.deepEqual(
				apply(m, 0, 1),
				expected[orientation],
				`EXIF ${orientation}`,
			);
		}
		// Rotation 90° clockwise (6): the stored top right corner is bottom right.
		assert.deepEqual(apply(imageMatrix(6, box), 1, 1), [right, bottom]);
	});
});

describe("obrázky do PDF – stránky (019)", () => {
	const page = (
		bytes: Uint8Array,
		kind: "jpeg" | "png",
		orientation: 1 | 6 = 1,
	): PageImage => {
		const read = readImageInfo(bytes, "x");
		assert.ok(read.ok);
		return {
			kind,
			bytes,
			orientation,
			placement: placeImage({ ...read.value, orientation }, "a4"),
		};
	};

	it("nové PDF: jedna stránka A4 na obrázek, obrázek je na stránce jako obrázek", async () => {
		const created = await createPdfFromImages([
			page(jpeg(400, 300), "jpeg"),
			page(png(30, 40, { colorType: 6 }), "png"),
		]);
		assert.ok(created.ok);
		const doc = await PDFDocument.load(created.value, {
			updateMetadata: false,
		});
		assert.equal(doc.getPageCount(), 2);
		const [first, second] = doc.getPages();
		close(first?.getWidth() ?? 0, A4.height);
		close(second?.getWidth() ?? 0, A4.width);
		const xObjects = first?.node.Resources()?.lookup(PDFName.of("XObject"));
		assert.ok(xObjects !== undefined);
		// The program doesn't write itself into the new document.
		assert.equal(doc.getProducer(), undefined);
		assert.equal(doc.getCreator(), undefined);
		assert.equal(doc.getCreationDate(), undefined);
		assert.equal(doc.getModificationDate(), undefined);
	});

	it("JPG se vloží beze změny (bez nového překódování)", async () => {
		const original = jpeg(400, 300);
		const created = await createPdfFromImages([page(original, "jpeg")]);
		assert.ok(created.ok);
		const doc = await PDFDocument.load(created.value);
		const streams = [...doc.context.enumerateIndirectObjects()]
			.map(([, object]) => object)
			.filter(
				(object): object is PDFRawStream =>
					object instanceof PDFRawStream &&
					object.dict.get(PDFName.of("Filter"))?.toString() === "/DCTDecode",
			);
		assert.equal(streams.length, 1);
		assert.deepEqual([...(streams[0]?.contents ?? [])], [...original]);
	});

	it("vložení do dokumentu na zvolené místo, v daném pořadí", async () => {
		const base = await PDFDocument.create();
		base.addPage([100, 100]);
		base.addPage([200, 200]);
		const inserted = await insertImagePages(
			await base.save(),
			[page(jpeg(400, 300), "jpeg"), page(jpeg(300, 400), "jpeg")],
			1,
		);
		assert.ok(inserted.ok);
		const doc = await PDFDocument.load(inserted.value);
		assert.deepEqual(
			doc.getPages().map((p) => Math.round(p.getWidth())),
			[100, Math.round(A4.height), Math.round(A4.width), 200],
		);
	});

	it("poškozený obrázek = chyba, dokument se nezmění", async () => {
		const base = await PDFDocument.create();
		base.addPage();
		const broken: PageImage = {
			...page(jpeg(10, 10), "jpeg"),
			bytes: new Uint8Array([1, 2, 3]),
		};
		const result = await insertImagePages(await base.save(), [broken], 0);
		assert.equal(result.ok, false);
		assert.equal((await createPdfFromImages([])).ok, false);
	});

	it("název nového dokumentu podle prvního obrázku", () => {
		assert.equal(pdfNameForImage("uctenka.jpg"), "uctenka.pdf");
		assert.equal(pdfNameForImage("IMG.2026.PNG"), "IMG.2026.pdf");
		assert.equal(pdfNameForImage("bez-pripony"), "bez-pripony.pdf");
	});
});
