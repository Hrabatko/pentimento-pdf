// Paints the picture of a filled-in field on the screen (spec 026) — the same
// one write-fields.ts writes into the file, in the same bundled fonts.
import type { PageViewport, PDFDocumentProxy } from "pdfjs-dist";
import { fieldFont } from "../../core/forms/field-font.ts";
import {
	BAND_COLOR,
	type FieldFont,
	type FieldPicture,
	type Point,
	pictureOf,
	type Rgb,
	turnedInto,
} from "../../core/forms/field-picture.ts";
import type { FieldValue } from "../../core/forms/field-values.ts";
import { contentWith, type ShownField } from "../../core/forms/shown-field.ts";
import type { FontStyle } from "../../core/text/fonts.ts";
import {
	type Box,
	type Matrix,
	multiply,
	toMatrix,
} from "../../core/text/geometry.ts";
import { loadFallbackFont } from "../fallback-fonts.ts";
import { fieldsOn, paintedValue } from "./filled-fields.ts";

const familyOf = ({ serif }: FontStyle): string =>
	serif ? "Pentimento Noto Serif" : "Pentimento Noto Sans";

/** The value of the CSS property "font" without a unit of the size. */
export const cssFont = (style: FontStyle, size: string): string =>
	`${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}${size} "${familyOf(style)}", sans-serif`;

const fonts = new Map<string, Promise<FieldFont>>();

/** Loads the font for the screen too; resolves with its measures. */
export function screenFont(style: FontStyle): Promise<FieldFont> {
	const key = cssFont(style, "1px");
	const known = fonts.get(key);
	if (known !== undefined) {
		return known;
	}
	const pending = loadFallbackFont(style).then(async (file) => {
		const face = new FontFace(familyOf(style), file.slice().buffer, {
			weight: style.bold ? "bold" : "normal",
			style: style.italic ? "italic" : "normal",
		});
		document.fonts.add(await face.load());
		return fieldFont(file);
	});
	fonts.set(key, pending);
	// A failed load is tried again next time.
	pending.catch(() => fonts.delete(key));
	return pending;
}

const css = (color: Rgb): string =>
	`rgb(${color.map((part) => Math.round(part * 255)).join(" ")})`;

/** The y axis of the context goes down, that of the picture up. */
function paint(context: CanvasRenderingContext2D, picture: FieldPicture): void {
	const { height, clip } = picture;
	const outline = (points: readonly Point[]): void => {
		context.beginPath();
		for (const [x, y] of points) {
			context.lineTo(x, height - y);
		}
	};
	const rectangle = ([x0, y0, x1, y1]: Box): [
		number,
		number,
		number,
		number,
	] => [x0, height - y1, x1 - x0, y1 - y0];
	for (const { color, points } of picture.areas) {
		context.fillStyle = css(color);
		outline(points);
		context.fill();
	}
	for (const { color, width, dash, points, closed } of picture.lines) {
		context.strokeStyle = css(color);
		context.lineWidth = width;
		context.setLineDash(dash);
		outline(points);
		if (closed) {
			context.closePath();
		}
		context.stroke();
	}
	context.save();
	context.beginPath();
	context.rect(...rectangle(clip));
	context.clip();
	context.fillStyle = css(BAND_COLOR);
	for (const band of picture.bands) {
		context.fillRect(...rectangle(band));
	}
	context.fillStyle = css(picture.color);
	context.font = cssFont(picture.style, `${picture.size}px`);
	// Letters stand where they will in the file.
	context.fontKerning = "none";
	context.textRendering = "geometricPrecision";
	for (const { text, x, y } of picture.rows) {
		context.fillText(text, x, height - y);
	}
	context.restore();
}

/** `ratio` = pixels of the canvas per unit of the viewport. */
export function paintField(
	canvas: HTMLCanvasElement,
	viewport: PageViewport,
	ratio: number,
	field: ShownField,
	value: FieldValue,
	font: FieldFont,
	[left, top]: Point = [0, 0],
): void {
	const content = contentWith(field, value);
	const context = canvas.getContext("2d");
	if (content === null || context === null) {
		return;
	}
	const picture = pictureOf(field.look, content, font);
	const toCanvas: Matrix = [ratio, 0, 0, ratio, -left * ratio, -top * ratio];
	const down: Matrix = [1, 0, 0, -1, 0, picture.height];
	context.save();
	context.setTransform(
		...multiply(
			down,
			multiply(
				turnedInto(field.turn, field.look, field.box),
				multiply(toMatrix(viewport.transform), toCanvas),
			),
		),
	);
	paint(context, picture);
	context.restore();
}

/** The fields of a page the app paints, over its picture in a canvas. */
export async function paintFields(
	pdf: PDFDocumentProxy,
	pageIndex: number,
	canvas: HTMLCanvasElement,
	viewport: PageViewport,
	ratio: number,
): Promise<void> {
	for (const field of await fieldsOn(pdf, pageIndex)) {
		const value = paintedValue(pdf, field);
		if (value !== undefined) {
			const font = await screenFont(field.look.style);
			paintField(canvas, viewport, ratio, field, value, font);
		}
	}
}
