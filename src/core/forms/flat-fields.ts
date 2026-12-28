// Turns the fields of a form into ordinary content of the pages: for searching
// and hiding their values like any other text (spec 027) and for a locked copy
// (026). pdf-lib can do it too (flatten), but it fails for a field without a
// picture of its value, which some programs leave out (023).
import {
	PDFArray,
	type PDFDict,
	type PDFDocument,
	PDFName,
	type PDFPage,
	PDFRawStream,
	type PDFRef,
} from "@cantoo/pdf-lib";
import { ADDED_IN_COPY } from "../hiding/marks.ts";
import { Layers } from "../page-layers.ts";
import { formatExact, parseContentStream } from "../text/content-stream.ts";
import { pageContent } from "../text/content-units.ts";
import { dictIn, pageResources } from "../text/fonts.ts";
import {
	type Box,
	boxOf,
	IDENTITY,
	type Matrix,
	toMatrix,
} from "../text/geometry.ts";
import type { FallbackFontLoader } from "../text/text-edit.ts";
import {
	annotationsOf,
	appearanceOf,
	boxIn,
	fieldValue,
	isWidget,
	numberOf,
	numbersIn,
} from "./field-dicts.ts";
import { FieldDrawing } from "./field-drawing.ts";

const name = (text: string): PDFName => PDFName.of(text);

/** Hidden and NoView (12.5.3): nobody is meant to see the field. */
const HIDDEN_FLAGS = 0x02 | 0x20;
/** Where the picture is drawn, so that it fills the field (12.5.5). */
function placement(picture: PDFRawStream, target: Box): Matrix | null {
	const box = boxIn(picture.dict.lookup(name("BBox")));
	if (box === null) {
		return null;
	}
	const matrix = numbersIn(picture.dict.lookup(name("Matrix")));
	const drawn = boxOf(matrix?.length === 6 ? toMatrix(matrix) : IDENTITY, box);
	const [width, height] = [drawn[2] - drawn[0], drawn[3] - drawn[1]];
	if (!(width > 0 && height > 0)) {
		return null;
	}
	const sx = (target[2] - target[0]) / width;
	const sy = (target[3] - target[1]) / height;
	return [sx, 0, 0, sy, target[0] - drawn[0] * sx, target[1] - drawn[1] * sy];
}

/** Is the field shown, and is it one whose picture goes into the page? */
function isShown(
	widget: PDFDict,
	layers: Layers,
	{ signatures }: FlatOptions,
): boolean {
	return (
		(numberOf(widget.lookup(name("F"))) & HIDDEN_FLAGS) === 0 &&
		!layers.isHidden(widget.get(name("OC"))) &&
		(signatures || fieldValue(widget, "FT") !== name("Sig"))
	);
}

/** Closes what the content leaves open, or opens what it closes too many times. */
function balance(content: Uint8Array): { before: string; after: string } {
	let depth = 0;
	let lowest = 0;
	for (const { operator } of parseContentStream(content)) {
		if (operator === "q") {
			depth++;
		} else if (operator === "Q") {
			depth--;
			lowest = Math.min(lowest, depth);
		}
	}
	return {
		before: "q\n".repeat(1 - lowest),
		after: "\nQ".repeat(1 - lowest + depth),
	};
}

function drawOnPage(
	doc: PDFDocument,
	page: PDFPage,
	widgets: readonly PDFDict[],
): void {
	const { context } = doc;
	const content = pageContent(doc, page);
	const calls: string[] = [];
	const resources = context.obj({});
	for (const [key, value] of pageResources(page)?.entries() ?? []) {
		resources.set(key, value);
	}
	const objects = context.obj({});
	for (const [key, value] of dictIn(resources, "XObject")?.entries() ?? []) {
		objects.set(key, value);
	}
	resources.set(name("XObject"), objects);
	const defaults = dictIn(dictIn(doc.catalog, "AcroForm"), "DR");
	for (const widget of widgets) {
		const ref = appearanceOf(widget);
		const picture = ref === null ? undefined : context.lookup(ref);
		const target = boxIn(widget.lookup(name("Rect")));
		const matrix =
			picture instanceof PDFRawStream && target !== null
				? placement(picture, target)
				: null;
		if (ref === null || matrix === null || !(picture instanceof PDFRawStream)) {
			continue;
		}
		picture.dict.set(name("Subtype"), name("Form"));
		if (dictIn(picture.dict, "Resources") === undefined) {
			picture.dict.set(name("Resources"), defaults ?? context.obj({}));
		}
		let key = `Field${calls.length}`;
		while (objects.has(name(key))) {
			key = `${key}_`;
		}
		objects.set(name(key), ref);
		calls.push(
			`/${ADDED_IN_COPY} BMC q ${matrix.map(formatExact).join(" ")} cm /${key} Do Q EMC`,
		);
	}
	if (calls.length === 0 || content === undefined) {
		return;
	}
	let around: { before: string; after: string };
	try {
		around = balance(content);
	} catch {
		// The content can't be read, so no copy will be made of the page anyway.
		return;
	}
	const stream = (text: string): PDFRef =>
		context.register(context.flateStream(text));
	const contents = page.node.get(name("Contents"));
	const list = context.lookup(contents);
	page.node.set(
		name("Contents"),
		context.obj([
			stream(around.before),
			...(list instanceof PDFArray
				? list.asArray()
				: contents === undefined
					? []
					: [contents]),
			stream(`${around.after}\n${calls.join("\n")}`),
		]),
	);
	page.node.set(name("Resources"), resources);
}

export interface FlatOptions {
	/** Also signatures; they hold the name of the person who signed. */
	readonly signatures: boolean;
}

/** Draws the fields into the pages. The fields themselves stay as they are. */
export async function flattenFields(
	doc: PDFDocument,
	loadFont: FallbackFontLoader,
	options: FlatOptions,
): Promise<void> {
	const layers = new Layers(doc);
	const pages = doc.getPages().map((page) => ({
		page,
		widgets: annotationsOf(page).filter(
			(annotation) =>
				isWidget(annotation) && isShown(annotation, layers, options),
		),
	}));
	await new FieldDrawing(doc, loadFont).drawMissing(
		pages.flatMap(({ widgets }) => widgets),
	);
	// The fonts of the pictures become ordinary objects, which are read later.
	await doc.flush();
	for (const { page, widgets } of pages) {
		if (widgets.length > 0) {
			drawOnPage(doc, page, widgets);
		}
	}
}
