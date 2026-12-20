// Reading what the page layout needs from an image file header (spec 019):
// type, size in pixels, resolution (DPI), EXIF orientation and transparency.
// Only the header is read — decoding pixels is the UI's job (browser API).
// The file is external input: every offset is checked, nothing is trusted.
import { fail, ok, type Result } from "../result.ts";

export type ImageKind = "jpeg" | "png";

/** EXIF orientation 1–8 (1 = stored upright). */
export type Orientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface ImageInfo {
	readonly kind: ImageKind;
	/** Size of the stored pixels (before orientation is applied). */
	readonly width: number;
	readonly height: number;
	readonly orientation: Orientation;
	/** Resolution from the file; null = not stated (then 96 DPI, as in Acrobat). */
	readonly dpi: { readonly x: number; readonly y: number } | null;
	/** PNG with an alpha channel or a transparent colour. */
	readonly hasAlpha: boolean;
}

/**
 * - `heic`: an iPhone photo (HEIC/HEIF) — not supported (owner's decision
 *   2026-11-18), the message tells how to get a JPG;
 * - `unsupported`: another format (or not an image at all);
 * - `corrupted`: looks like JPG/PNG but the header can't be read.
 */
export type ImageError = "heic" | "unsupported" | "corrupted";

/** Resolution used when the file doesn't state one (as in Acrobat). */
export const DEFAULT_DPI = 96;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** ISO-BMFF brands of HEIC/HEIF files (the "ftyp" box at the start). */
const HEIF_BRANDS = new Set([
	"heic",
	"heix",
	"hevc",
	"hevx",
	"heim",
	"heis",
	"hevm",
	"hevs",
	"mif1",
	"msf1",
]);

function ascii(bytes: Uint8Array, from: number, length: number): string {
	let text = "";
	for (let i = from; i < from + length && i < bytes.length; i++) {
		text += String.fromCharCode(bytes[i] ?? 0);
	}
	return text;
}

const u16 = (b: Uint8Array, i: number): number =>
	((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);

const u32 = (b: Uint8Array, i: number): number =>
	(((b[i] ?? 0) << 24) >>> 0) +
	((b[i + 1] ?? 0) << 16) +
	((b[i + 2] ?? 0) << 8) +
	(b[i + 3] ?? 0);

function isHeif(bytes: Uint8Array, fileName: string): boolean {
	if (ascii(bytes, 4, 4) === "ftyp" && HEIF_BRANDS.has(ascii(bytes, 8, 4))) {
		return true;
	}
	return /\.(heic|heif)$/i.test(fileName);
}

/** Type, size, resolution and orientation of a JPG or PNG file. */
export function readImageInfo(
	bytes: Uint8Array,
	fileName: string,
): Result<ImageInfo, ImageError> {
	if (PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) {
		return readPng(bytes);
	}
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return readJpeg(bytes);
	}
	return fail(isHeif(bytes, fileName) ? "heic" : "unsupported");
}

// --- PNG -----------------------------------------------------------------------

function readPng(bytes: Uint8Array): Result<ImageInfo, ImageError> {
	if (bytes.length < 33 || ascii(bytes, 12, 4) !== "IHDR") {
		return fail("corrupted");
	}
	const width = u32(bytes, 16);
	const height = u32(bytes, 20);
	const colorType = bytes[25] ?? 0;
	if (width === 0 || height === 0 || ![0, 2, 3, 4, 6].includes(colorType)) {
		return fail("corrupted");
	}
	let hasAlpha = colorType === 4 || colorType === 6;
	let dpi: ImageInfo["dpi"] = null;
	// Chunks: length (4), type (4), data, CRC (4). Ancillary chunks that matter
	// here (pHYs, tRNS) come before the image data.
	let offset = 8;
	while (offset + 8 <= bytes.length) {
		const length = u32(bytes, offset);
		const type = ascii(bytes, offset + 4, 4);
		const data = offset + 8;
		if (type === "IDAT" || type === "IEND" || data + length > bytes.length) {
			break;
		}
		if (type === "tRNS") {
			hasAlpha = true;
		} else if (type === "pHYs" && length >= 9 && bytes[data + 8] === 1) {
			// Unit 1 = pixels per metre.
			const x = Math.round(u32(bytes, data) * 0.0254);
			const y = Math.round(u32(bytes, data + 4) * 0.0254);
			dpi = x > 0 && y > 0 ? { x, y } : null;
		}
		offset = data + length + 4;
	}
	return ok({
		kind: "png",
		width,
		height,
		orientation: 1,
		dpi,
		hasAlpha,
	});
}

// --- JPEG ----------------------------------------------------------------------

/** Start of frame markers this program can embed: baseline, extended, progressive. */
const SUPPORTED_SOF = new Set([0xc0, 0xc1, 0xc2]);
/** Other start of frame markers (lossless, hierarchical, arithmetic coding). */
const OTHER_SOF = new Set([
	0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

interface Exif {
	orientation: Orientation;
	dpi: ImageInfo["dpi"];
}

function readJpeg(bytes: Uint8Array): Result<ImageInfo, ImageError> {
	let jfifDpi: ImageInfo["dpi"] = null;
	let exif: Exif = { orientation: 1, dpi: null };
	let offset = 2;
	while (offset + 4 <= bytes.length) {
		if (bytes[offset] !== 0xff) {
			return fail("corrupted");
		}
		const marker = bytes[offset + 1] ?? 0;
		// Fill bytes and markers without a length.
		if (
			marker === 0xff ||
			marker === 0x01 ||
			(marker >= 0xd0 && marker <= 0xd7)
		) {
			offset += marker === 0xff ? 1 : 2;
			continue;
		}
		const length = u16(bytes, offset + 2);
		const data = offset + 4;
		const end = offset + 2 + length;
		if (length < 2 || end > bytes.length) {
			return fail("corrupted");
		}
		if (marker === 0xda || marker === 0xd9) {
			// Image data (or the end) without a frame header.
			return fail("corrupted");
		}
		if (SUPPORTED_SOF.has(marker)) {
			const height = u16(bytes, data + 1);
			const width = u16(bytes, data + 3);
			const components = bytes[data + 5] ?? 0;
			if (width === 0 || height === 0 || ![1, 3, 4].includes(components)) {
				return fail("corrupted");
			}
			return ok({
				kind: "jpeg",
				width,
				height,
				orientation: exif.orientation,
				dpi: jfifDpi ?? exif.dpi,
				hasAlpha: false,
			});
		}
		if (OTHER_SOF.has(marker)) {
			return fail("corrupted");
		}
		if (marker === 0xe0 && ascii(bytes, data, 5) === "JFIF\0") {
			jfifDpi = jfifDensity(bytes, data);
		} else if (marker === 0xe1 && ascii(bytes, data, 6) === "Exif\0\0") {
			exif = readExif(bytes.subarray(data + 6, end));
		}
		offset = end;
	}
	return fail("corrupted");
}

/** JFIF density: units 1 = per inch, 2 = per cm; 0 = only an aspect ratio. */
function jfifDensity(bytes: Uint8Array, data: number): ImageInfo["dpi"] {
	const units = bytes[data + 7];
	const x = u16(bytes, data + 8);
	const y = u16(bytes, data + 10);
	if (x === 0 || y === 0 || (units !== 1 && units !== 2)) {
		return null;
	}
	const factor = units === 2 ? 2.54 : 1;
	return { x: Math.round(x * factor), y: Math.round(y * factor) };
}

/** Orientation and resolution from the first IFD of EXIF data (a TIFF structure). */
function readExif(tiff: Uint8Array): Exif {
	const result: Exif = { orientation: 1, dpi: null };
	const order = ascii(tiff, 0, 2);
	if (order !== "II" && order !== "MM") {
		return result;
	}
	const little = order === "II";
	const read16 = (i: number): number =>
		little ? (tiff[i] ?? 0) | ((tiff[i + 1] ?? 0) << 8) : u16(tiff, i);
	const read32 = (i: number): number =>
		little
			? ((tiff[i] ?? 0) |
					((tiff[i + 1] ?? 0) << 8) |
					((tiff[i + 2] ?? 0) << 16) |
					((tiff[i + 3] ?? 0) << 24)) >>>
				0
			: u32(tiff, i);
	const rational = (i: number): number => {
		const at = read32(i);
		const denominator = read32(at + 4);
		return at + 8 <= tiff.length && denominator > 0
			? read32(at) / denominator
			: 0;
	};
	const ifd = read32(4);
	const count = read16(ifd);
	let xResolution = 0;
	let yResolution = 0;
	let unit = 2;
	for (let n = 0; n < count; n++) {
		const entry = ifd + 2 + n * 12;
		if (entry + 12 > tiff.length) {
			break;
		}
		const tag = read16(entry);
		const value = entry + 8;
		if (tag === 0x0112) {
			const orientation = read16(value);
			if (orientation >= 1 && orientation <= 8) {
				result.orientation = orientation as Orientation;
			}
		} else if (tag === 0x011a) {
			xResolution = rational(value);
		} else if (tag === 0x011b) {
			yResolution = rational(value);
		} else if (tag === 0x0128) {
			unit = read16(value);
		}
	}
	if (xResolution > 0 && yResolution > 0 && (unit === 2 || unit === 3)) {
		const factor = unit === 3 ? 2.54 : 1;
		result.dpi = {
			x: Math.round(xResolution * factor),
			y: Math.round(yResolution * factor),
		};
	}
	return result;
}

/** Orientations 5–8 turn the image by 90°: width and height swap. */
export function swapsSides(orientation: Orientation): boolean {
	return orientation >= 5;
}

/** Size of the image as it is displayed (after orientation). */
export function displaySize(info: ImageInfo): {
	width: number;
	height: number;
} {
	return swapsSides(info.orientation)
		? { width: info.height, height: info.width }
		: { width: info.width, height: info.height };
}
