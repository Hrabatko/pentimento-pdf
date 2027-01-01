// Images to PDF pages in the browser (spec 019): the dialog with the page
// size, reading the files and scaling large photos down. Header parsing, page
// layout and writing the PDF are in the core (src/core/images/).

import { type Message, message } from "../core/i18n/index.ts";
import {
	type ImageError,
	type ImageInfo,
	readImageInfo,
} from "../core/images/image-info.ts";
import {
	hasFewColors,
	type PageImage,
	type PageSizeMode,
	parsePageSizeMode,
	placeImage,
	printSize,
} from "../core/images/image-pages.ts";
import { loadErrorMessage } from "../core/load-error.ts";
import type { InsertPosition } from "../core/page-order.ts";
import { showAndWait } from "./dialogs.ts";
import { element } from "./elements.ts";
import { tr } from "./i18n.ts";

export interface ImageOptions {
	readonly mode: PageSizeMode;
	readonly keepQuality: boolean;
}

const STORAGE_KEY = "pentimento-pdf.image-page-size";

/** JPG quality after scaling down (visually the same as the photo). */
const JPEG_QUALITY = 0.9;

function loadPageSizeMode(): PageSizeMode {
	try {
		return parsePageSizeMode(window.localStorage.getItem(STORAGE_KEY));
	} catch {
		return "a4";
	}
}

function savePageSizeMode(mode: PageSizeMode): void {
	try {
		window.localStorage.setItem(STORAGE_KEY, mode);
	} catch {
		// Browser storage is unavailable — next time the default (A4) is offered.
	}
}

/**
 * The images dialog: page size, keeping the quality and — when inserting into
 * a document (`withPosition`) — where to insert. null = cancelled.
 */
export async function askImageOptions(
	fileNames: readonly string[],
	withPosition: boolean,
): Promise<(ImageOptions & { position: InsertPosition }) | null> {
	const dialog = element("images-dialog", HTMLDialogElement);
	element("images-title", HTMLElement).textContent = tr(
		withPosition ? "imagesDialog.titleInsert" : "imagesDialog.titleNew",
	);
	element("images-confirm", HTMLButtonElement).textContent = tr(
		withPosition ? "imagesDialog.confirmInsert" : "imagesDialog.confirmNew",
	);
	element("images-files", HTMLElement).textContent = fileNames.join(", ");
	element("images-position", HTMLFieldSetElement).hidden = !withPosition;
	element("images-after", HTMLInputElement).checked = true;
	const mode = loadPageSizeMode();
	const modeInput = dialog.querySelector<HTMLInputElement>(
		`input[name="images-page-size"][value="${mode}"]`,
	);
	if (modeInput !== null) {
		modeInput.checked = true;
	}
	const keepQuality = element("images-keep-quality", HTMLInputElement);
	keepQuality.checked = false;
	const result = showAndWait(dialog);
	element("images-confirm", HTMLButtonElement).focus();
	if ((await result) !== "ok") {
		return null;
	}
	const checked = (name: string) =>
		dialog.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)
			?.value;
	const chosenMode = parsePageSizeMode(checked("images-page-size"));
	savePageSizeMode(chosenMode);
	const position = checked("images-position");
	return {
		mode: chosenMode,
		keepQuality: keepQuality.checked,
		position:
			position === "before" || position === "start" || position === "end"
				? position
				: "after",
	};
}

const IMAGE_MESSAGES: Record<
	ImageError,
	"images.heic" | "images.unsupported" | "images.corrupted"
> = {
	heic: "images.heic",
	unsupported: "images.unsupported",
	corrupted: "images.corrupted",
};

/** The file looks like an image (or a HEIC photo) by its content or name. */
export async function looksLikeImage(file: File): Promise<boolean> {
	try {
		const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
		const info = readImageInfo(head, file.name);
		// A header cut at 64 bytes may be "corrupted" — that is still an image.
		return info.ok || info.error !== "unsupported";
	} catch {
		return false;
	}
}

/**
 * Decodes the image (turned upright by EXIF, as Windows Photos shows it) and
 * draws it at the print size. PNG with transparency or few colours stays PNG.
 */
async function scaleDown(
	bytes: Uint8Array,
	info: ImageInfo,
	size: { width: number; height: number },
): Promise<{ kind: PageImage["kind"]; bytes: Uint8Array }> {
	const bitmap = await createImageBitmap(
		new Blob([bytes as Uint8Array<ArrayBuffer>]),
		{ imageOrientation: "from-image" },
	);
	try {
		const canvas = new OffscreenCanvas(size.width, size.height);
		const context = canvas.getContext("2d");
		if (context === null) {
			throw new Error("Canvas 2D is not available.");
		}
		context.imageSmoothingQuality = "high";
		context.drawImage(bitmap, 0, 0, size.width, size.height);
		const keepPng =
			info.kind === "png" &&
			(info.hasAlpha ||
				hasFewColors(context.getImageData(0, 0, size.width, size.height).data));
		const blob = await canvas.convertToBlob(
			keepPng
				? { type: "image/png" }
				: { type: "image/jpeg", quality: JPEG_QUALITY },
		);
		return {
			kind: keepPng ? "png" : "jpeg",
			bytes: new Uint8Array(await blob.arrayBuffer()),
		};
	} finally {
		bitmap.close();
	}
}

/** Checks that the browser can decode the image (PNG is decoded when saving). */
async function canDecode(bytes: Uint8Array): Promise<boolean> {
	try {
		const bitmap = await createImageBitmap(
			new Blob([bytes as Uint8Array<ArrayBuffer>]),
		);
		bitmap.close();
		return true;
	} catch {
		return false;
	}
}

async function prepareOne(
	file: File,
	options: ImageOptions,
): Promise<PageImage | Message> {
	let bytes: Uint8Array;
	try {
		bytes = new Uint8Array(await file.arrayBuffer());
	} catch {
		return loadErrorMessage("read-failed", file.name);
	}
	const read = readImageInfo(bytes, file.name);
	if (!read.ok) {
		return message(IMAGE_MESSAGES[read.error], { file: file.name });
	}
	const info = read.value;
	const placement = placeImage(info, options.mode);
	const size = options.keepQuality ? null : printSize(info, placement);
	try {
		if (size !== null) {
			// Scaled pixels are already upright: no orientation is left.
			return {
				...(await scaleDown(bytes, info, size)),
				orientation: 1,
				placement,
			};
		}
		if (info.kind === "png" && !(await canDecode(bytes))) {
			return message("images.corrupted", { file: file.name });
		}
		return { kind: info.kind, bytes, orientation: info.orientation, placement };
	} catch {
		return message("images.corrupted", { file: file.name });
	}
}

/**
 * How many images are decoded and scaled at the same time: the browser does it
 * outside the page's thread, so 20 phone photos fit into 10 s (019); more at
 * once would only take memory (a decoded 12 Mpx photo has about 48 MB).
 */
const PARALLEL_IMAGES = 4;

/**
 * Prepares images for pages in the given order. A file that can't be used is
 * skipped and reported (`errors`); the others are used (019).
 */
export async function prepareImages(
	files: readonly File[],
	options: ImageOptions,
	progress: (current: number, total: number) => void,
): Promise<{ images: PageImage[]; errors: Message[] }> {
	const results = new Array<PageImage | Message>(files.length);
	let next = 0;
	let done = 0;
	progress(1, files.length);
	const worker = async (): Promise<void> => {
		while (next < files.length) {
			const index = next++;
			const file = files[index];
			if (file !== undefined) {
				results[index] = await prepareOne(file, options);
			}
			done++;
			progress(Math.min(done + 1, files.length), files.length);
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(PARALLEL_IMAGES, files.length) }, worker),
	);
	const images: PageImage[] = [];
	const errors: Message[] = [];
	for (const result of results) {
		if (result === undefined) {
			continue;
		}
		if ("placement" in result) {
			images.push(result);
		} else {
			errors.push(result);
		}
	}
	return { images, errors };
}

/** Several picked files in the order of their names (as when inserting PDFs, 003). */
export function sortByName<T extends { readonly name: string }>(
	files: readonly T[],
): T[] {
	return [...files].sort((a, b) => a.name.localeCompare(b.name, "cs"));
}
