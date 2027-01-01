// Spec 019 – images to PDF: inserting images as pages and a new PDF from images.

import { PDFDocument, PDFName, PDFNumber, PDFRawStream } from "@cantoo/pdf-lib";
import { expectSameInWindows } from "../support/windows-reader.ts";
import {
	fsState,
	readSimulatedFile,
	seedFile,
	setNextOpen,
	setNextSave,
} from "./fs-mock.ts";
import { expectOpened, gotoApp, openBytes } from "./helpers.ts";
import { numberedPdf, pageFacts } from "./pdf-inspect.ts";
import { expect, type Page, test } from "./test.ts";

interface ImageSpec {
	readonly name: string;
	readonly width: number;
	readonly height: number;
	readonly type?: "image/jpeg" | "image/png";
	/** EXIF orientation written into the JPG (1–8). */
	readonly orientation?: number;
	/** Random noise — a photo-like file that doesn't compress (size tests). */
	readonly noise?: boolean;
	/** Other names with the same content (no need to draw again). */
	readonly copies?: readonly string[];
}

/**
 * Draws an image in the page (top half red, bottom half blue — orientation is
 * then visible) and puts it on the simulated disk.
 */
async function seedImage(page: Page, spec: ImageSpec): Promise<void> {
	await page.evaluate(async (spec) => {
		const canvas = new OffscreenCanvas(spec.width, spec.height);
		// Opaque, as a photo or a scan (a PNG then has no alpha channel).
		const context = canvas.getContext("2d", { alpha: false });
		if (context === null) {
			throw new Error("No 2D canvas.");
		}
		context.fillStyle = "#ff0000";
		context.fillRect(0, 0, spec.width, spec.height / 2);
		context.fillStyle = "#0000ff";
		context.fillRect(0, spec.height / 2, spec.width, spec.height / 2);
		if (spec.noise === true) {
			const data = context.getImageData(0, 0, spec.width, spec.height);
			for (let i = 0; i < data.data.length; i += 4) {
				data.data[i + 1] = Math.floor(Math.random() * 256);
			}
			context.putImageData(data, 0, 0);
		}
		const type = spec.type ?? "image/jpeg";
		const blob = await canvas.convertToBlob({ type, quality: 0.92 });
		let bytes = new Uint8Array(await blob.arrayBuffer());
		if (spec.orientation !== undefined) {
			// APP1 Exif with one IFD entry: Orientation (big-endian TIFF).
			const o = spec.orientation;
			const tiff = [
				0x4d,
				0x4d,
				0,
				42,
				0,
				0,
				0,
				8,
				0,
				1,
				0x01,
				0x12,
				0,
				3,
				0,
				0,
				0,
				1,
				0,
				o,
				0,
				0,
				0,
				0,
				0,
				0,
			];
			const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
			const length = payload.length + 2;
			const app1 = [0xff, 0xe1, length >> 8, length & 255, ...payload];
			bytes = new Uint8Array([
				...bytes.subarray(0, 2),
				...app1,
				...bytes.subarray(2),
			]);
		}
		const fs = (
			window as unknown as { __testFs: { files: Map<string, Uint8Array> } }
		).__testFs;
		for (const name of [spec.name, ...(spec.copies ?? [])]) {
			fs.files.set(name, bytes);
		}
	}, spec);
}

const imagesDialog = (page: Page, name: string) =>
	page.getByRole("dialog", { name });

async function insertImages(page: Page, names: string[]): Promise<void> {
	await setNextOpen(page, names);
	await page.getByRole("button", { name: "Vložit", exact: true }).click();
	await page.getByRole("menuitem", { name: "Z obrázku…" }).click();
}

async function openImages(page: Page, names: string[]): Promise<void> {
	await setNextOpen(page, names);
	await page.locator("#open-button").click();
}

async function saveAs(page: Page, name: string): Promise<Uint8Array> {
	await setNextSave(page, name);
	await page.keyboard.press("Control+S");
	await expect(page).toHaveTitle(`${name} – Pentimento PDF`);
	const bytes = await readSimulatedFile(page, name);
	if (bytes === null) {
		throw new Error(`${name} se neuložil.`);
	}
	await expectSameInWindows(page, bytes);
	return bytes;
}

/** Pixel size of the images in a PDF (without PNG alpha masks), and whether they are JPG. */
async function embeddedImages(
	bytes: Uint8Array,
): Promise<Array<{ width: number; height: number; jpeg: boolean }>> {
	const doc = await PDFDocument.load(bytes);
	const images = [...doc.context.enumerateIndirectObjects()].filter(
		(entry): entry is [(typeof entry)[0], PDFRawStream] =>
			entry[1] instanceof PDFRawStream &&
			entry[1].dict.get(PDFName.of("Subtype"))?.toString() === "/Image",
	);
	const masks = new Set(
		images.map(([, stream]) =>
			stream.dict.get(PDFName.of("SMask"))?.toString(),
		),
	);
	const number = (stream: PDFRawStream, key: string) => {
		const value = stream.dict.get(PDFName.of(key));
		return value instanceof PDFNumber ? value.asNumber() : 0;
	};
	return images
		.filter(([ref]) => !masks.has(ref.toString()))
		.map(([, stream]) => ({
			width: number(stream, "Width"),
			height: number(stream, "Height"),
			jpeg: stream.dict.get(PDFName.of("Filter"))?.toString() === "/DCTDecode",
		}));
}

/** Colour of the drawn first page at a point (fractions of its width and height). */
async function colorAt(
	page: Page,
	x: number,
	y: number,
): Promise<"red" | "blue" | "other"> {
	return page.evaluate(
		({ x, y }) => {
			const canvas = document.querySelector<HTMLCanvasElement>(".page canvas");
			const context = canvas?.getContext("2d");
			if (canvas == null || context == null) {
				return "other";
			}
			const [r = 0, , b = 0] = context.getImageData(
				Math.floor(canvas.width * x),
				Math.floor(canvas.height * y),
				1,
				1,
			).data;
			return r > 180 && b < 90 ? "red" : b > 180 && r < 90 ? "blue" : "other";
		},
		{ x, y },
	);
}

const A4_SHORT = 595;
const A4_LONG = 842;

test.beforeEach(async ({ page }) => {
	await gotoApp(page);
});

test.describe("vložení obrázků do dokumentu (019)", () => {
	test("Vložit → Z obrázku: obrázky jako nové stránky na zvolené místo, podle názvu; neuložená změna; Zpět a Znovu", async ({
		page,
	}) => {
		await openBytes(page, "cisla.pdf", await numberedPdf(2));
		await expectOpened(page, "cisla.pdf", 2);
		await seedImage(page, { name: "b.jpg", width: 300, height: 400 });
		await seedImage(page, {
			name: "a.png",
			width: 400,
			height: 300,
			type: "image/png",
		});
		await insertImages(page, ["b.jpg", "a.png"]);
		const dialog = imagesDialog(page, "Vložit obrázky");
		await expect(dialog).toContainText("a.png, b.jpg");
		await expect(dialog.getByLabel("Za vybranou stránku")).toBeChecked();
		await expect(
			dialog.getByLabel("A4 (obrázek se vejde s okraji)"),
		).toBeChecked();
		await expect(
			dialog.getByLabel("Zachovat původní kvalitu"),
		).not.toBeChecked();
		await dialog.getByLabel("Na konec").check();
		await dialog.getByRole("button", { name: "Vložit" }).click();
		await expect(page.locator("#page-count")).toHaveText("/ 4");
		await expect(page).toHaveTitle("*cisla.pdf – Pentimento PDF");

		await page.keyboard.press("Control+Z");
		await expect(page.locator("#page-count")).toHaveText("/ 2");
		await page.keyboard.press("Control+Y");
		await expect(page.locator("#page-count")).toHaveText("/ 4");

		await page.keyboard.press("Control+S");
		await expect(page).toHaveTitle("cisla.pdf – Pentimento PDF");
		const saved = await readSimulatedFile(page, "cisla.pdf");
		expect(saved).not.toBeNull();
		const facts = await pageFacts(saved ?? new Uint8Array());
		expect(facts.map((f) => [f.width, f.height])).toEqual([
			[100, 300],
			[101, 300],
			[A4_LONG, A4_SHORT],
			[A4_SHORT, A4_LONG],
		]);
	});

	test("pravé tlačítko na náhledu: Vložit z obrázku…", async ({ page }) => {
		await openBytes(page, "cisla.pdf", await numberedPdf(2));
		await expectOpened(page, "cisla.pdf", 2);
		await seedImage(page, { name: "a.jpg", width: 300, height: 400 });
		await setNextOpen(page, ["a.jpg"]);
		await page.locator(".thumb").first().click({ button: "right" });
		await page.getByRole("menuitem", { name: "Vložit z obrázku…" }).click();
		await imagesDialog(page, "Vložit obrázky")
			.getByRole("button", { name: "Vložit" })
			.click();
		await expect(page.locator("#page-count")).toHaveText("/ 3");
	});

	test("nepodporovaný, poškozený a HEIC soubor: hláška s názvem, ostatní se vloží", async ({
		page,
	}) => {
		await openBytes(page, "cisla.pdf", await numberedPdf(1));
		await expectOpened(page, "cisla.pdf", 1);
		await seedImage(page, { name: "dobry.jpg", width: 300, height: 400 });
		await seedFile(
			page,
			"pokazeny.png",
			new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]),
		);
		await seedFile(
			page,
			"IMG_0001.HEIC",
			new Uint8Array([
				0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63,
			]),
		);
		await seedFile(page, "poznamky.txt", new TextEncoder().encode("text"));
		await insertImages(page, [
			"dobry.jpg",
			"pokazeny.png",
			"IMG_0001.HEIC",
			"poznamky.txt",
		]);
		await imagesDialog(page, "Vložit obrázky")
			.getByRole("button", { name: "Vložit" })
			.click();
		await expect(page.locator("#page-count")).toHaveText("/ 2");
		const alert = page.getByRole("alert");
		await expect(alert).toContainText("„pokazeny.png“: Obrázek je poškozený");
		await expect(alert).toContainText("„IMG_0001.HEIC“: Fotky HEIC z iPhonu");
		await expect(alert).toContainText("„Nejvíce kompatibilní“");
		await expect(alert).toContainText(
			"„poznamky.txt“: Soubor není obrázek JPG ani PNG",
		);
	});
});

test.describe("nové PDF z obrázků (019)", () => {
	test("Otevřít obrázky: nový neuložený dokument, stránka na obrázek, název podle prvního; Uložit = Uložit jako", async ({
		page,
	}) => {
		await seedImage(page, { name: "uctenka.jpg", width: 400, height: 300 });
		await seedImage(page, {
			name: "vypis.png",
			width: 300,
			height: 400,
			type: "image/png",
		});
		await openImages(page, ["vypis.png", "uctenka.jpg"]);
		const dialog = imagesDialog(page, "PDF z obrázků");
		await expect(
			dialog.getByRole("group", { name: "Kam vložit" }),
		).toBeHidden();
		await dialog.getByRole("button", { name: "Vytvořit PDF" }).click();
		await expect(page).toHaveTitle("*uctenka.pdf – Pentimento PDF");
		await expect(page.locator("#page-count")).toHaveText("/ 2");
		await expect(page.locator("#save-button")).toHaveAttribute(
			"aria-disabled",
			"false",
		);

		const saved = await saveAs(page, "uctenka.pdf");
		expect(await fsState(page, "lastSuggestedName")).toBe("uctenka.pdf");
		const facts = await pageFacts(saved);
		expect(facts.map((f) => [f.width, f.height])).toEqual([
			[A4_LONG, A4_SHORT],
			[A4_SHORT, A4_LONG],
		]);
		// The images on disk don't change.
		expect((await readSimulatedFile(page, "uctenka.jpg"))?.[0]).toBe(0xff);
	});

	test("přetažení obrázku do okna vytvoří PDF", async ({ page }) => {
		await page.evaluate(async () => {
			const canvas = new OffscreenCanvas(200, 100);
			const context = canvas.getContext("2d");
			if (context !== null) {
				context.fillStyle = "#00ff00";
				context.fillRect(0, 0, 200, 100);
			}
			const blob = await canvas.convertToBlob({ type: "image/png" });
			const transfer = new DataTransfer();
			transfer.items.add(new File([blob], "sken.png", { type: "image/png" }));
			const init = { dataTransfer: transfer, bubbles: true, cancelable: true };
			window.dispatchEvent(new DragEvent("dragover", init));
			window.dispatchEvent(new DragEvent("drop", init));
		});
		await imagesDialog(page, "PDF z obrázků")
			.getByRole("button", { name: "Vytvořit PDF" })
			.click();
		await expectOpened(page, "*sken.pdf", 1);
	});

	test("rozpracovaný dokument zůstane, nové PDF má vlastní záložku (015)", async ({
		page,
	}) => {
		await openBytes(page, "cisla.pdf", await numberedPdf(2));
		await expectOpened(page, "cisla.pdf", 2);
		await page.getByRole("button", { name: "Smazat", exact: true }).click();
		await expect(page).toHaveTitle("*cisla.pdf – Pentimento PDF");
		await seedImage(page, { name: "a.jpg", width: 300, height: 400 });
		await openImages(page, ["a.jpg"]);
		const dialog = imagesDialog(page, "PDF z obrázků");
		await dialog.getByRole("button", { name: "Zrušit" }).click();
		await expect(page).toHaveTitle("*cisla.pdf – Pentimento PDF");

		await openImages(page, ["a.jpg"]);
		await dialog.getByRole("button", { name: "Vytvořit PDF" }).click();
		await expect(page).toHaveTitle("*a.pdf – Pentimento PDF");
		await expect(page.locator(".tab-name")).toHaveText([
			"*cisla.pdf",
			"*a.pdf",
		]);
	});
});

test.describe("velikost stránky a kvalita (019)", () => {
	test("podle obrázku: stránka má velikost obrázku (96 DPI); volba se pamatuje", async ({
		page,
	}) => {
		await seedImage(page, {
			name: "a.png",
			width: 960,
			height: 480,
			type: "image/png",
		});
		await openImages(page, ["a.png"]);
		const dialog = imagesDialog(page, "PDF z obrázků");
		await dialog.getByLabel("Podle obrázku (bez okrajů)").check();
		await dialog.getByRole("button", { name: "Vytvořit PDF" }).click();
		await expect(page).toHaveTitle("*a.pdf – Pentimento PDF");
		const facts = await pageFacts(await saveAs(page, "a.pdf"));
		expect(facts.map((f) => [f.width, f.height])).toEqual([[720, 360]]);

		await openImages(page, ["a.png"]);
		await expect(dialog.getByLabel("Podle obrázku (bez okrajů)")).toBeChecked();
	});

	test("velká fotka se zmenší na 300 DPI jako JPG; se „zachovat kvalitu“ zůstane beze změny", async ({
		page,
	}) => {
		await seedImage(page, { name: "fotka.jpg", width: 4000, height: 3000 });
		await openImages(page, ["fotka.jpg"]);
		await imagesDialog(page, "PDF z obrázků")
			.getByRole("button", { name: "Vytvořit PDF" })
			.click();
		await expect(page).toHaveTitle("*fotka.pdf – Pentimento PDF");
		const scaled = await embeddedImages(await saveAs(page, "fotka.pdf"));
		expect(scaled).toHaveLength(1);
		expect(Math.abs((scaled[0]?.width ?? 0) - 2992)).toBeLessThanOrEqual(1);
		expect(scaled[0]?.jpeg).toBe(true);

		await openImages(page, ["fotka.jpg"]);
		const dialog = imagesDialog(page, "PDF z obrázků");
		await dialog.getByLabel("Zachovat původní kvalitu").check();
		await dialog.getByRole("button", { name: "Vytvořit PDF" }).click();
		await expect(page).toHaveTitle("*fotka.pdf – Pentimento PDF");
		const original = await embeddedImages(await saveAs(page, "fotka-plna.pdf"));
		expect(original.map((i) => i.width)).toEqual([4000]);
	});

	test("PNG s málo barvami zůstane po zmenšení PNG", async ({ page }) => {
		await seedImage(page, {
			name: "sken.png",
			width: 5000,
			height: 7000,
			type: "image/png",
		});
		await openImages(page, ["sken.png"]);
		await imagesDialog(page, "PDF z obrázků")
			.getByRole("button", { name: "Vytvořit PDF" })
			.click();
		await expect(page).toHaveTitle("*sken.pdf – Pentimento PDF");
		const images = await embeddedImages(await saveAs(page, "sken.pdf"));
		expect(images[0]?.jpeg).toBe(false);
		expect(images[0]?.width ?? 0).toBeLessThan(5000);
	});
});

test.describe("natočení fotek podle EXIF (019)", () => {
	for (const [label, size] of [
		["malá fotka (beze změny)", { width: 400, height: 300 }],
		["velká fotka (zmenšená)", { width: 4000, height: 3000 }],
	] as const) {
		test(`${label}: fotka „na boku“ (EXIF 6) se zobrazí na výšku a správně natočená`, async ({
			page,
		}) => {
			await seedImage(page, { name: "boky.jpg", ...size, orientation: 6 });
			await openImages(page, ["boky.jpg"]);
			await imagesDialog(page, "PDF z obrázků")
				.getByRole("button", { name: "Vytvořit PDF" })
				.click();
			await expectOpened(page, "*boky.pdf", 1);
			const facts = await pageFacts(await saveAs(page, "boky.pdf"));
			expect(facts[0]?.height ?? 0).toBeGreaterThan(facts[0]?.width ?? 0);
			// Turned 90° clockwise: the stored top (red) is on the right.
			await expect.poll(() => colorAt(page, 0.55, 0.5)).toBe("red");
			expect(await colorAt(page, 0.45, 0.5)).toBe("blue");
		});
	}
});

test("20 fotek z mobilu se vloží do 10 s a ukazuje se průběh (019)", async ({
	page,
}) => {
	test.setTimeout(120_000);
	await openBytes(page, "cisla.pdf", await numberedPdf(1));
	await expectOpened(page, "cisla.pdf", 1);
	const names = Array.from({ length: 20 }, (_, i) => `IMG_${1000 + i}.jpg`);
	await seedImage(page, {
		name: names[0] ?? "",
		width: 4032,
		height: 3024,
		noise: true,
		copies: names.slice(1),
	});
	const size = await page.evaluate(
		(name) =>
			(
				window as unknown as { __testFs: { files: Map<string, Uint8Array> } }
			).__testFs.files.get(name)?.length ?? 0,
		names[0] ?? "",
	);
	expect(size).toBeGreaterThan(2_000_000);
	await insertImages(page, names);
	const start = Date.now();
	await imagesDialog(page, "Vložit obrázky")
		.getByRole("button", { name: "Vložit" })
		.click();
	await expect(page.locator("#progress")).toContainText("Zpracovávám obrázky…");
	await expect(page.locator("#page-count")).toHaveText("/ 21", {
		timeout: 30_000,
	});
	expect(Date.now() - start).toBeLessThan(10_000);
});

test.describe("anglicky (019)", () => {
	test.use({ locale: "en-US" });

	test("dialog a nabídka Insert jsou anglicky", async ({ page }) => {
		await openBytes(page, "cisla.pdf", await numberedPdf(1));
		await expectOpened(page, "cisla.pdf", 1);
		await seedImage(page, { name: "a.jpg", width: 300, height: 400 });
		await setNextOpen(page, ["a.jpg"]);
		await page.getByRole("button", { name: "Insert", exact: true }).click();
		await page.getByRole("menuitem", { name: "From image…" }).click();
		const dialog = imagesDialog(page, "Insert images");
		await expect(
			dialog.getByRole("group", { name: "Page size" }),
		).toBeVisible();
		await expect(
			dialog.getByLabel("A4 (the image fits with margins)"),
		).toBeChecked();
		await dialog.getByRole("button", { name: "Insert" }).click();
		await expect(page.locator("#page-count")).toHaveText("/ 2");
	});
});
