// A second, independent opinion on saved files: the PDF reader built into
// Windows. The other tests read saved files with the same libraries the app
// uses, so a mistake common to both would stay hidden. Here Windows draws the
// pages and they must look like in the app. Adobe Reader itself can't be
// automated; it stays in the manual checklists. Files with a password can't be
// checked here: this reader doesn't know AES-256, which the app uses (005).
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";

/** Pages as Windows draws them (PNG); an error when it can't open the file. */
export async function drawInWindows(bytes: Uint8Array): Promise<Buffer[]> {
	const folder = await mkdtemp(join(tmpdir(), "pentimento-windows-"));
	try {
		const pdf = join(folder, "soubor.pdf");
		await writeFile(pdf, bytes);
		const { stdout } = await promisify(execFile)("powershell.exe", [
			"-NoProfile",
			"-ExecutionPolicy",
			"Bypass",
			"-File",
			join(import.meta.dirname, "windows-reader.ps1"),
			"-Pdf",
			pdf,
			"-Out",
			folder,
		]);
		return await Promise.all(
			Array.from({ length: Number(stdout) }, (_, i) =>
				readFile(join(folder, `${i + 1}.png`)),
			),
		);
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}

/**
 * Differences between a page in the app and its picture from Windows; runs in
 * the page. Both are reduced to squares about 1/60 of the page and blurred, so
 * that the smoothing of letters doesn't matter, but a missing, moved or
 * differently coloured word does.
 */
async function pageDifference({
	number,
	png,
	pictures,
}: {
	number: number;
	png: string;
	pictures: string;
}): Promise<number> {
	const sheet = document.querySelector(
		`#viewer .page[data-page-number="${number}"]`,
	);
	// pdf.js may draw the page coarsely and put a sharp picture of its visible
	// part over it (a big first page in a small window, walk 276548009). The user
	// sees them together.
	const layers = [
		...(sheet?.querySelectorAll<HTMLCanvasElement>(".canvasWrapper canvas") ??
			[]),
	];
	const [drawn] = layers;
	if (
		drawn === undefined ||
		layers.some(({ width, height }) => width === 0 || height === 0)
	) {
		return Number.POSITIVE_INFINITY;
	}
	const place = drawn.getBoundingClientRect();
	const scale = Math.max(
		...layers.map((layer) => layer.width / layer.getBoundingClientRect().width),
	);
	// Some form fields have a picture of their own above the page (023), and so
	// have the values just filled in (026). An empty field the file has no picture
	// of is left out: the app and Acrobat draw it, the Windows reader doesn't.
	const canvas = new OffscreenCanvas(
		Math.round(place.width * scale),
		Math.round(place.height * scale),
	);
	const whole = canvas.getContext("2d");
	if (whole === null) {
		throw new Error("No 2D canvas.");
	}
	for (const field of [
		...layers,
		...document.querySelectorAll<HTMLCanvasElement>(
			`.annotationLayer canvas, ${pictures}`,
		),
	]) {
		const { left, top, width, height } = field.getBoundingClientRect();
		if (
			field.width > 0 &&
			field.height > 0 &&
			top < place.bottom &&
			top + height > place.top
		) {
			whole.drawImage(
				field,
				(left - place.left) * scale,
				(top - place.top) * scale,
				width * scale,
				height * scale,
			);
		}
	}
	const picture = new Image();
	picture.src = `data:image/png;base64,${png}`;
	await picture.decode();
	const ratio = (w: number, h: number) => w / h;
	if (
		Math.abs(
			ratio(canvas.width, canvas.height) /
				ratio(picture.naturalWidth, picture.naturalHeight) -
				1,
		) > 0.02
	) {
		return Number.POSITIVE_INFINITY;
	}
	const longer = Math.max(canvas.width, canvas.height);
	const width = Math.max(8, Math.round((canvas.width / longer) * 60));
	const height = Math.max(8, Math.round((canvas.height / longer) * 60));
	const reduce = (source: CanvasImageSource): Uint8ClampedArray => {
		// In steps by half: a single big reduction would skip pixels.
		let current = new OffscreenCanvas(width * 16, height * 16);
		let context = current.getContext("2d");
		if (context === null) {
			throw new Error("No 2D canvas.");
		}
		context.fillStyle = "#ffffff";
		context.fillRect(0, 0, current.width, current.height);
		context.imageSmoothingQuality = "high";
		context.drawImage(source, 0, 0, current.width, current.height);
		while (current.width > width) {
			const half = new OffscreenCanvas(current.width / 2, current.height / 2);
			context = half.getContext("2d");
			if (context === null) {
				throw new Error("No 2D canvas.");
			}
			context.drawImage(current, 0, 0, half.width, half.height);
			current = half;
		}
		return context.getImageData(0, 0, width, height).data;
	};
	let a: Uint8ClampedArray;
	let b: Uint8ClampedArray;
	try {
		a = reduce(canvas);
		b = reduce(picture);
	} catch {
		// The page is just being drawn again (its canvas has no size yet).
		return Number.POSITIVE_INFINITY;
	}
	let worst = 0;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			for (let channel = 0; channel < 3; channel++) {
				let sum = 0;
				let count = 0;
				for (let dy = -1; dy <= 1; dy++) {
					for (let dx = -1; dx <= 1; dx++) {
						if (
							y + dy >= 0 &&
							y + dy < height &&
							x + dx >= 0 &&
							x + dx < width
						) {
							const at = ((y + dy) * width + x + dx) * 4 + channel;
							sum += (a[at] ?? 0) - (b[at] ?? 0);
							count++;
						}
					}
				}
				worst = Math.max(worst, Math.abs(sum / count));
			}
		}
	}
	return worst;
}

/**
 * Biggest allowed difference of one place (0–255). Measured 2026-12-20: the
 * same page 0–5, bold text on a big page (2000 px) up to 10, a
 * missing or rewritten line at least 16 (see windows-reader.spec.ts).
 */
export const ALLOWED_DIFFERENCE = 12;

export interface WindowsOptions {
	/** The file is a locked copy of the form: its empty fields are drawn too. */
	readonly isLocked?: boolean;
}

/** The biggest difference (0–255) of a page in the app from its picture. */
export const differenceInWindows = (
	page: Page,
	number: number,
	picture: Buffer,
	{ isLocked = false }: WindowsOptions = {},
): Promise<number> =>
	page.evaluate(pageDifference, {
		number,
		png: picture.toString("base64"),
		pictures: isLocked ? ".form-picture" : ".form-picture:not(.is-bare)",
	});

/**
 * The saved file opens in the Windows reader and its pages look the same as in
 * the app, which must be showing the same document.
 */
export async function expectSameInWindows(
	page: Page,
	bytes: Uint8Array,
	options: WindowsOptions = {},
): Promise<void> {
	const pictures = await drawInWindows(bytes);
	await expect(page.locator("#page-count")).toHaveText(`/ ${pictures.length}`);
	// At a small zoom the letters are too coarse to compare.
	await page
		.locator("#zoom-actual")
		.evaluate((item: HTMLElement) => item.click());
	for (const [index, picture] of pictures.entries()) {
		const number = index + 1;
		await page.locator("#page-input").fill(String(number));
		await page.locator("#page-input").press("Enter");
		await expect
			.poll(() => differenceInWindows(page, number, picture, options), {
				message: `strana ${number} vypadá v čtečce Windows stejně jako v programu`,
			})
			.toBeLessThan(ALLOWED_DIFFERENCE);
	}
}
