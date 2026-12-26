// Pictures with black places (spec 027). The points of a picture are changed
// themselves, so nothing of what was there stays in the file. Any kind of
// picture a reader knows is read by letting pdf.js draw it (in the UI); here it
// is only written anew.
import {
	PDFBool,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	PDFObjectCopier,
	PDFRawStream,
	type PDFRef,
	PDFStream,
} from "@cantoo/pdf-lib";
import {
	apply,
	type Box,
	boxOf,
	invert,
	type Matrix,
} from "../text/geometry.ts";

const name = (text: string): PDFName => PDFName.of(text);

/** Points of a picture: red, green, blue and opacity, row by row from the top. */
export interface Pixels {
	readonly width: number;
	readonly height: number;
	readonly data: Uint8ClampedArray;
}

/** What only a browser can do. */
export interface PictureTool {
	/**
	 * Draws a page of the document (without its rotation), so many points of
	 * the picture for a point of the page; null = it can't be done. What isn't
	 * drawn on is white with `onPaper`, otherwise transparent.
	 */
	draw(
		pdf: Uint8Array,
		page: number,
		scale: number,
		onPaper: boolean,
	): Promise<Pixels | null>;
	/** The picture as a JPG; opacity is left out. */
	toJpeg(pixels: Pixels): Promise<Uint8Array>;
}

/** What describes a picture (8.9.5); anything else isn't needed to draw it. */
export const IMAGE_KEYS = [
	"Type",
	"Subtype",
	"Width",
	"Height",
	"ColorSpace",
	"BitsPerComponent",
	"Intent",
	"ImageMask",
	"Mask",
	"Decode",
	"Interpolate",
	"SMask",
	"SMaskInData",
	"Matte",
	"Length",
	"Filter",
	"DecodeParms",
];

/** A larger picture would exhaust the memory; its page becomes a smaller one. */
const MAX_POINTS = 80_000_000;
/** With so few colours a JPG would only blur the picture. */
const FEW_COLORS = 16;
/** A JPG isn't exactly black near the edge of a black place. */
const ALMOST_BLACK = 64;
/** Points along the edge of a black place that aren't checked. */
const EDGE = 2;

/** A one-colour shape painted with the colour that is just set (8.9.6.2). */
export const isStencil = ({ dict }: PDFRawStream): boolean =>
	dict.lookup(name("ImageMask")) === PDFBool.True;

/** Can anything under the picture be seen through it? */
export const isSeeThrough = (image: PDFRawStream): boolean =>
	isStencil(image) ||
	["SMask", "Mask"].some((key) => {
		const mask = image.dict.lookup(name(key));
		return mask !== undefined && mask !== PDFName.of("None");
	});

function sizeOf(dict: PDFDict): [number, number] {
	const [width, height] = ["Width", "Height"].map((key) => {
		const value = dict.lookup(name(key));
		return value instanceof PDFNumber ? Math.round(value.asNumber()) : 0;
	});
	return [width ?? 0, height ?? 0];
}

/** The points of the picture; null = it can't be read. */
export async function readPicture(
	image: PDFRawStream,
	tool: PictureTool,
): Promise<Pixels | null> {
	// A mask is often finer than the colours under it: in a scan it has the
	// letters.
	const sizes = [
		image.dict,
		...["SMask", "Mask"].flatMap((key) => {
			const mask = image.dict.lookup(name(key));
			return mask instanceof PDFStream ? [mask.dict] : [];
		}),
	].map(sizeOf);
	const width = Math.max(...sizes.map(([each]) => each));
	const height = Math.max(...sizes.map(([, each]) => each));
	if (sizes[0]?.includes(0) !== false || width * height > MAX_POINTS) {
		return null;
	}
	const doc = await PDFDocument.create({ updateMetadata: false });
	const dict = PDFDict.withContext(image.dict.context);
	for (const key of IMAGE_KEYS) {
		const value = image.dict.get(name(key));
		if (value !== undefined) {
			dict.set(name(key), value);
		}
	}
	const copy = PDFObjectCopier.for(image.dict.context, doc.context).copy(
		PDFRawStream.of(dict, image.contents),
	);
	const page = doc.addPage([width, height]);
	page.node.set(
		name("Resources"),
		doc.context.obj({ XObject: { X: doc.context.register(copy) } }),
	);
	page.node.set(
		name("Contents"),
		doc.context.register(
			doc.context.stream(`${width} 0 0 ${height} 0 0 cm /X Do`),
		),
	);
	const pixels = await tool.draw(await doc.save(), 0, 1, false);
	// A picture that can't be read is simply not drawn.
	return pixels === null ||
		pixels.width !== width ||
		pixels.height !== height ||
		!hasOpacity(pixels, (value) => value > 0)
		? null
		: pixels;
}

/** Is there a point with such an opacity? (Pictures have millions of them.) */
function hasOpacity(
	{ data }: Pixels,
	isIt: (opacity: number) => boolean,
): boolean {
	for (let i = 3; i < data.length; i += 4) {
		if (isIt(data[i] ?? 0)) {
			return true;
		}
	}
	return false;
}

/** Visits the points under the boxes; `edge` = without so many at the edge. */
function* pointsUnder(
	{ width, height }: Pixels,
	ctm: Matrix,
	boxes: readonly Box[],
	edge: number,
): Generator<number> {
	const back = invert(ctm);
	if (back === null) {
		return;
	}
	const [a, b, c, d] = ctm;
	// Half of a point of the picture, as large as it is on the page.
	const halfWidth = (Math.abs(a) / width + Math.abs(c) / height) / 2;
	const halfHeight = (Math.abs(b) / width + Math.abs(d) / height) / 2;
	const more = edge === 0 ? 1 : -2 * edge;
	for (const [bx0, by0, bx1, by1] of boxes) {
		const box: Box = [
			bx0 - more * halfWidth,
			by0 - more * halfHeight,
			bx1 + more * halfWidth,
			by1 + more * halfHeight,
		];
		const [u0, v0, u1, v1] = boxOf(back, box);
		const firstRow = Math.max(0, Math.floor((1 - v1) * height));
		const lastRow = Math.min(height - 1, Math.ceil((1 - v0) * height));
		const firstColumn = Math.max(0, Math.floor(u0 * width));
		const lastColumn = Math.min(width - 1, Math.ceil(u1 * width));
		for (let row = firstRow; row <= lastRow; row++) {
			for (let column = firstColumn; column <= lastColumn; column++) {
				const [x, y] = apply(
					ctm,
					(column + 0.5) / width,
					1 - (row + 0.5) / height,
				);
				if (x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]) {
					yield 4 * (row * width + column);
				}
			}
		}
	}
}

/**
 * Makes the picture black under the boxes (on the page); a stencil has no
 * colour of its own, so nothing is painted there. false = no point is there.
 */
export function blacken(
	pixels: Pixels,
	ctm: Matrix,
	boxes: readonly Box[],
	stencil: boolean,
): boolean {
	const { data } = pixels;
	let changed = false;
	for (const at of pointsUnder(pixels, ctm, boxes, 0)) {
		data.fill(0, at, at + 3);
		data[at + 3] = stencil ? 0 : 255;
		changed = true;
	}
	return changed;
}

/** Is there really nothing but black under the boxes? */
export function isBlack(
	pixels: Pixels,
	ctm: Matrix,
	boxes: readonly Box[],
	stencil: boolean,
): boolean {
	const { data } = pixels;
	for (const at of pointsUnder(pixels, ctm, boxes, EDGE)) {
		const opacity = data[at + 3] ?? 0;
		if (
			stencil
				? opacity > 0
				: opacity < 255 ||
					Math.max(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0) >
						ALMOST_BLACK
		) {
			return false;
		}
	}
	return true;
}

/** The colours when there are only few of them; null = there are more. */
function fewColors({ data }: Pixels): Set<number> | null {
	const colors = new Set<number>();
	let previous = -1;
	for (let i = 0; i < data.length; i += 4) {
		const color =
			((data[i] ?? 0) << 16) | ((data[i + 1] ?? 0) << 8) | (data[i + 2] ?? 0);
		if (color !== previous) {
			previous = color;
			colors.add(color);
			if (colors.size > FEW_COLORS) {
				return null;
			}
		}
	}
	return colors;
}

/** One number of every point (0 = red… 3 = opacity). */
function channel({ data }: Pixels, offset: number): Uint8Array {
	const values = new Uint8Array(data.length / 4);
	for (let i = 0; i < values.length; i++) {
		values[i] = data[4 * i + offset] ?? 0;
	}
	return values;
}

/** One bit for every point; every row starts with a new byte (8.9.5.2). */
function bits(
	{ width, height, data }: Pixels,
	offset: number,
	isOne: (value: number) => boolean,
): Uint8Array {
	const length = Math.ceil(width / 8);
	const packed = new Uint8Array(length * height);
	for (let row = 0; row < height; row++) {
		for (let column = 0; column < width; column++) {
			if (isOne(data[4 * (row * width + column) + offset] ?? 0)) {
				const at = row * length + (column >> 3);
				packed[at] = (packed[at] ?? 0) | (0x80 >> (column & 7));
			}
		}
	}
	return packed;
}

function withoutOpacity({ data }: Pixels): Uint8Array {
	const colors = new Uint8Array((data.length / 4) * 3);
	for (let i = 0, at = 0; i < data.length; i += 4) {
		colors[at++] = data[i] ?? 0;
		colors[at++] = data[i + 1] ?? 0;
		colors[at++] = data[i + 2] ?? 0;
	}
	return colors;
}

const isGray = (color: number): boolean =>
	color >> 16 === (color & 0xff) && ((color >> 8) & 0xff) === (color & 0xff);

/** Writes the picture into the document. */
export async function writePicture(
	{ context }: PDFDocument,
	pixels: Pixels,
	stencil: boolean,
	tool: PictureTool,
): Promise<PDFRef> {
	const { width, height } = pixels;
	const common = {
		Type: "XObject",
		Subtype: "Image",
		Width: width,
		Height: height,
	};
	const packed = (bytes: Uint8Array, dict: Record<string, string | number>) =>
		context.flateStream(bytes, { ...common, ...dict });
	if (stencil) {
		const stream = packed(
			// 0 = paint, 1 = leave as it is.
			bits(pixels, 3, (opacity) => opacity < 128),
			{ BitsPerComponent: 1 },
		);
		stream.dict.set(name("ImageMask"), PDFBool.True);
		return context.register(stream);
	}
	const colors = fewColors(pixels);
	let stream: PDFRawStream;
	if (colors === null) {
		stream = PDFRawStream.of(
			context.obj({
				...common,
				ColorSpace: "DeviceRGB",
				BitsPerComponent: 8,
				Filter: "DCTDecode",
			}),
			await tool.toJpeg(pixels),
		);
	} else if ([...colors].every((color) => color === 0 || color === 0xffffff)) {
		stream = packed(
			bits(pixels, 0, (value) => value > 0),
			{ ColorSpace: "DeviceGray", BitsPerComponent: 1 },
		);
	} else {
		stream = [...colors].every(isGray)
			? packed(channel(pixels, 0), {
					ColorSpace: "DeviceGray",
					BitsPerComponent: 8,
				})
			: packed(withoutOpacity(pixels), {
					ColorSpace: "DeviceRGB",
					BitsPerComponent: 8,
				});
	}
	if (hasOpacity(pixels, (value) => value < 255)) {
		stream.dict.set(
			name("SMask"),
			context.register(
				packed(channel(pixels, 3), {
					ColorSpace: "DeviceGray",
					BitsPerComponent: 8,
				}),
			),
		);
	}
	return context.register(stream);
}
