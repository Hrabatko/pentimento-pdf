// Turns filled-in form fields into ordinary content of the pages (spec 027), so
// that their values are searched and hidden like any other text. pdf-lib can do
// it too (flatten), but it fails for a field without a picture of its value,
// which some programs leave out (023).
import fontkit from "@cantoo/fontkit";
import {
	PDFArray,
	PDFContentStream,
	PDFDict,
	type PDFDocument,
	PDFDropdown,
	type PDFFont,
	PDFHexString,
	PDFName,
	PDFNumber,
	type PDFObject,
	PDFOptionList,
	type PDFPage,
	PDFRawStream,
	PDFRef,
	PDFString,
	PDFTextField,
} from "@cantoo/pdf-lib";
import { Layers } from "../page-layers.ts";
import { formatExact, parseContentStream } from "../text/content-stream.ts";
import { pageContent } from "../text/content-units.ts";
import { dictIn, pageResources } from "../text/fonts.ts";
import {
	type Box,
	boxAround,
	boxOf,
	IDENTITY,
	type Matrix,
	toMatrix,
} from "../text/geometry.ts";
import type { FallbackFontLoader } from "../text/text-edit.ts";
import { ADDED_IN_COPY } from "./marks.ts";

const name = (text: string): PDFName => PDFName.of(text);

/** Hidden and NoView (12.5.3): nobody is meant to see the field. */
const HIDDEN_FLAGS = 0x02 | 0x20;
/** A field with a password (12.7.4.3): its value is never shown. */
const PASSWORD = 1 << 13;
const RICH_TEXT = 1 << 25;

/** The page's annotations, whatever is wrong in the list. */
export function annotationsOf(page: PDFPage): PDFDict[] {
	const list = page.node.lookup(name("Annots"));
	return list instanceof PDFArray
		? list
				.asArray()
				.map((item) => page.node.context.lookup(item))
				.filter((item) => item instanceof PDFDict)
		: [];
}

export const isWidget = (annotation: PDFDict): boolean =>
	annotation.lookup(name("Subtype")) === name("Widget");

/** The value of the field, which its box may take over from the fields above. */
export function fieldValue(field: PDFDict, key: string): PDFObject | undefined {
	const visited = new Set<PDFDict>();
	let current: PDFObject | undefined = field;
	while (current instanceof PDFDict && !visited.has(current)) {
		const value = current.lookup(name(key));
		if (value !== undefined) {
			return value;
		}
		visited.add(current);
		current = current.lookup(name("Parent"));
	}
	return undefined;
}

const numberOf = (value: PDFObject | undefined): number =>
	value instanceof PDFNumber ? value.asNumber() : 0;

export function numbersIn(value: PDFObject | undefined): number[] | null {
	if (!(value instanceof PDFArray)) {
		return null;
	}
	const numbers = Array.from({ length: value.size() }, (_, i) => {
		const item = value.lookup(i);
		return item instanceof PDFNumber ? item.asNumber() : Number.NaN;
	});
	return numbers.every(Number.isFinite) ? numbers : null;
}

export function boxIn(value: PDFObject | undefined): Box | null {
	const [x0, y0, x1, y1] = numbersIn(value) ?? [];
	return x0 === undefined ||
		y0 === undefined ||
		x1 === undefined ||
		y1 === undefined
		? null
		: boxAround([
				[x0, y0],
				[x1, y1],
			]);
}

/** The picture of the field in its present state; null = there is none. */
function appearanceOf(widget: PDFDict): PDFRef | null {
	const normal = dictIn(widget, "AP")?.get(name("N"));
	const object = widget.context.lookup(normal);
	if (!(object instanceof PDFDict)) {
		return normal instanceof PDFRef && isStream(object) ? normal : null;
	}
	const state = widget.lookup(name("AS"));
	const picture = state instanceof PDFName ? object.get(state) : undefined;
	return picture instanceof PDFRef && isStream(widget.context.lookup(picture))
		? picture
		: null;
}

const isStream = (value: PDFObject | undefined): boolean =>
	value instanceof PDFRawStream || value instanceof PDFContentStream;

function writtenValue(widget: PDFDict): string {
	const text = (value: PDFObject | undefined): string =>
		value instanceof PDFString || value instanceof PDFHexString
			? value.decodeText()
			: "";
	const value = fieldValue(widget, "V");
	return value instanceof PDFArray
		? value
				.asArray()
				.map((item) => text(widget.context.lookup(item)))
				.join("\n")
		: text(value);
}

/** Has the field a value nobody drew? Then a picture has to be made of it. */
function needsPicture(widget: PDFDict): boolean {
	const type = fieldValue(widget, "FT");
	return (
		(type === name("Tx") || type === name("Ch")) &&
		appearanceOf(widget) === null &&
		(numberOf(fieldValue(widget, "Ff")) & PASSWORD) === 0 &&
		writtenValue(widget) !== ""
	);
}

/** Draws the values without a picture, the way pdf-lib does it for a field. */
async function drawValues(
	doc: PDFDocument,
	widgets: readonly PDFDict[],
	loadFont: FallbackFontLoader,
): Promise<void> {
	doc.registerFontkit(fontkit);
	const font = await doc.embedFont(
		await loadFont({ serif: false, bold: false, italic: false }),
		{ subset: true },
	);
	const missing = new Set(widgets);
	try {
		for (const field of doc.getForm().getFields()) {
			const mine = field.acroField
				.getWidgets()
				.filter(({ dict }) => missing.has(dict));
			if (
				mine.length > 0 &&
				(field instanceof PDFTextField ||
					field instanceof PDFDropdown ||
					field instanceof PDFOptionList)
			) {
				// pdf-lib refuses formatted text; its plain version is there too.
				const { dict } = field.acroField;
				dict.set(
					name("Ff"),
					PDFNumber.of(numberOf(fieldValue(dict, "Ff")) & ~RICH_TEXT),
				);
				field.updateAppearances(font);
			}
		}
	} catch {
		// A damaged form: its values are drawn below.
	}
	for (const widget of missing) {
		if (appearanceOf(widget) === null) {
			drawPlainly(doc, widget, font);
		}
	}
	// The font and the pictures become ordinary objects, which are read later.
	await doc.flush();
	for (const widget of missing) {
		const ref = appearanceOf(widget);
		const stream = ref === null ? undefined : doc.context.lookup(ref);
		if (ref !== null && stream instanceof PDFContentStream) {
			const plain = doc.context.flateStream(stream.getUnencodedContents());
			for (const key of ["Type", "Subtype", "BBox", "Matrix", "Resources"]) {
				const value = stream.dict.get(name(key));
				if (value !== undefined) {
					plain.dict.set(name(key), value);
				}
			}
			doc.context.assign(ref, plain);
		}
	}
}

/** The value in rows from the top of the field. */
function drawPlainly(doc: PDFDocument, widget: PDFDict, font: PDFFont): void {
	const box = boxIn(widget.lookup(name("Rect")));
	if (box === null) {
		return;
	}
	const [width, height] = [box[2] - box[0], box[3] - box[1]];
	const rows = writtenValue(widget).split(/\r\n?|\n/);
	const widest = Math.max(...rows.map((r) => font.widthOfTextAtSize(r, 1)), 1);
	const size = Math.min(
		12,
		(0.75 * height) / rows.length,
		(width - 4) / widest,
	);
	const content = rows.map(
		(row, i) =>
			`BT /F ${formatExact(size)} Tf 1 0 0 1 2 ${formatExact(
				height - (i + 0.95) * 1.25 * size,
			)} Tm ${font.encodeText(row)} Tj ET`,
	);
	const picture = doc.context.flateStream(`q 0 g ${content.join("\n")} Q`, {
		Type: "XObject",
		Subtype: "Form",
		BBox: [0, 0, width, height],
		Resources: { Font: { F: font.ref } },
	});
	widget.set(name("AP"), doc.context.obj({ N: doc.context.register(picture) }));
}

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
function isShown(widget: PDFDict, layers: Layers): boolean {
	return (
		(numberOf(widget.lookup(name("F"))) & HIDDEN_FLAGS) === 0 &&
		!layers.isHidden(widget.get(name("OC"))) &&
		// A signature holds the name of the person who signed.
		fieldValue(widget, "FT") !== name("Sig")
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

/** Draws the fields into the pages. The fields themselves stay as they are. */
export async function flattenFields(
	doc: PDFDocument,
	loadFont: FallbackFontLoader,
): Promise<void> {
	const layers = new Layers(doc);
	const pages = doc.getPages().map((page) => ({
		page,
		widgets: annotationsOf(page).filter(
			(annotation) => isWidget(annotation) && isShown(annotation, layers),
		),
	}));
	const missing = pages.flatMap(({ widgets }) => widgets.filter(needsPicture));
	if (missing.length > 0) {
		await drawValues(doc, missing, loadFont);
	}
	for (const { page, widgets } of pages) {
		if (widgets.length > 0) {
			drawOnPage(doc, page, widgets);
		}
	}
}
