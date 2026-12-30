// Reading page text including nested objects (Form XObject, spec 007). The
// page content and every nested object is a separate "content unit" with its
// own operations and fonts; lines are searched in each one separately and
// their positions are always in page coordinates (via the object's /Matrix and
// the transformation at the drawing place, ISO 32000-1 section 8.10).
import {
	PDFArray,
	type PDFDict,
	type PDFDocument,
	PDFName,
	PDFNumber,
	type PDFObject,
	type PDFPage,
	PDFRawStream,
	PDFRef,
} from "@cantoo/pdf-lib";
import { visibleArea } from "../page-attributes.ts";
import { Layers } from "../page-layers.ts";
import {
	ContentSyntaxError,
	latin1,
	type Operation,
	parseContentStream,
} from "./content-stream.ts";
import {
	dictIn,
	type FontInfo,
	pageResources,
	readFont,
	streamBytes,
} from "./fonts.ts";
import {
	type Box,
	boxOf,
	IDENTITY,
	intersect,
	type Matrix,
	multiply,
	toMatrix,
	visiblePart,
} from "./geometry.ts";
import { lineBetween } from "./page-shapes.ts";
import {
	collectShowRecords,
	groupLines,
	type ShowRecord,
	type TextLine,
} from "./text-lines.ts";
import { readTransparency } from "./transparency.ts";

/**
 * The most levels of nested objects the app reads. PowerPoint uses up to 3;
 * deeper (or cyclic) ones are only marked as not editable.
 */
export const MAX_FORM_DEPTH = 8;

/**
 * How much reading may cost because the same objects are drawn over and over:
 * a file of 2 kB can draw an object five times in an object drawn five times…
 * and freeze the window (finding Z-028). The first reading of each object is
 * free, so a large document isn't limited, only the repeating.
 */
const MAX_REPEATED_WORK = 1_000_000;
/** Work with a drawn object besides its operations. */
const WORK_PER_OBJECT = 20;

/** What is common for reading one page, or all pages of a document. */
export class ReadingLimit {
	private readonly read = new Set<PDFRawStream>();
	private left = MAX_REPEATED_WORK;
	/** Objects known to contain text, or not (formHasText). */
	readonly hasText = new Map<PDFRawStream, boolean>();

	/** The object can't be read again. */
	isOver(object: PDFRawStream): boolean {
		return this.left <= 0 && this.read.has(object);
	}

	count(object: PDFRawStream, operations: readonly Operation[]): void {
		if (this.read.has(object)) {
			this.left -= operations.length + WORK_PER_OBJECT;
		}
		this.read.add(object);
	}
}

/** The nested object the content unit lies in. */
export interface FormPlace {
	readonly ref: PDFRef;
	readonly stream: PDFRawStream;
	/** References to objects from the page down; the last one is this object. */
	readonly path: readonly PDFRef[];
	/** The content (page or object) that draws this object. */
	readonly parent: ContentUnit;
	/** The Do operation in the parent's content that draws exactly this place. */
	readonly call: Operation;
	/**
	 * Page area outside which a reader clips the object's content: the
	 * object's /BBox (and of all objects above it) in page coordinates;
	 * null = unknown.
	 */
	readonly clip: Box | null;
}

export interface ContentUnit {
	readonly content: Uint8Array;
	readonly operations: Operation[];
	readonly fonts: Map<string, FontInfo | null>;
	/** Resources to look up fonts and objects in (for an object without its own, the parent's). */
	readonly resources: PDFDict | undefined;
	/** null = page content. */
	readonly form: FormPlace | null;
}

export interface UnitLine {
	readonly line: TextLine;
	readonly unit: ContentUnit;
}

export interface PageText {
	/** Lines of the page and of nested objects, numbered across the page. */
	readonly lines: readonly UnitLine[];
	/** Areas of nested objects with text that the app can't read. */
	readonly nestedAreas: readonly Box[];
	/** Areas of images (e.g. a scan) — text in them can't be edited. */
	readonly imageAreas: readonly Box[];
	/** Lines and small shapes drawn on the page: tables and bullets of lists. */
	readonly verticals: readonly Box[];
	readonly horizontals: readonly Box[];
	readonly dots: readonly Box[];
	/** The part of the page a reader shows; null = it can't be read. */
	readonly visible: Box | null;
}

/** Page content (several streams are joined, as a reader does). */
export function pageContent(
	doc: PDFDocument,
	page: PDFPage,
): Uint8Array | undefined {
	const contents = page.node.Contents();
	if (contents === undefined) {
		return new Uint8Array();
	}
	const items: PDFObject[] =
		contents instanceof PDFArray ? contents.asArray() : [contents];
	const parts: Uint8Array[] = [];
	for (const item of items) {
		const bytes = streamBytes(doc, item);
		if (bytes === undefined) {
			return undefined;
		}
		parts.push(bytes);
	}
	const total = parts.reduce((sum, part) => sum + part.length + 1, 0);
	const joined = new Uint8Array(total);
	let offset = 0;
	for (const part of parts) {
		joined.set(part, offset);
		joined[offset + part.length] = 0x0a;
		offset += part.length + 1;
	}
	return joined;
}

function parse(bytes: Uint8Array): Operation[] | null {
	try {
		return parseContentStream(bytes);
	} catch (error) {
		if (error instanceof ContentSyntaxError) {
			return null;
		}
		throw error;
	}
}

function subtypeOf(doc: PDFDocument, stream: PDFRawStream): string | null {
	const subtype = doc.context.lookup(stream.dict.get(PDFName.of("Subtype")));
	return subtype instanceof PDFName ? subtype.decodeText() : null;
}

function numbersOf(
	doc: PDFDocument,
	stream: PDFRawStream,
	key: string,
): number[] | null {
	const array = doc.context.lookup(stream.dict.get(PDFName.of(key)));
	if (!(array instanceof PDFArray)) {
		return null;
	}
	return array.asArray().map((item) => {
		const value = doc.context.lookup(item);
		return value instanceof PDFNumber ? value.asNumber() : Number.NaN;
	});
}

/** /Matrix of a nested object (identity by default). */
function formMatrix(doc: PDFDocument, form: PDFRawStream): Matrix {
	const m = numbersOf(doc, form, "Matrix");
	return m !== null && m.length === 6 && !m.some(Number.isNaN)
		? toMatrix(m)
		: IDENTITY;
}

/** /BBox of a nested object in its own coordinates. */
export function formBBox(doc: PDFDocument, form: PDFRawStream): Box | null {
	const box = numbersOf(doc, form, "BBox");
	if (box === null || box.length !== 4 || box.some(Number.isNaN)) {
		return null;
	}
	return [box[0] ?? 0, box[1] ?? 0, box[2] ?? 0, box[3] ?? 0];
}

/** Area of a nested object on the page: /BBox × /Matrix × transformation. */
function formArea(
	doc: PDFDocument,
	form: PDFRawStream,
	ctm: Matrix,
): Box | null {
	const box = formBBox(doc, form);
	return box === null ? null : boxOf(multiply(formMatrix(doc, form), ctm), box);
}

function formResources(
	form: PDFRawStream,
	parent: PDFDict | undefined,
): PDFDict | undefined {
	// An object without its own resources uses its parent's (older PDFs).
	return dictIn(form.dict, "Resources") ?? parent;
}

function xObjectsOf(resources: PDFDict | undefined): PDFDict | undefined {
	return dictIn(resources, "XObject");
}

/** Does a nested object contain text — also in further nested ones? */
function formHasText(
	doc: PDFDocument,
	form: PDFRawStream,
	resources: PDFDict | undefined,
	known: Map<PDFRawStream, boolean>,
	depth = 0,
): boolean {
	const before = known.get(form);
	if (before !== undefined) {
		return before;
	}
	// An object that draws itself adds nothing to what is found in it.
	known.set(form, false);
	const found = searchForText(doc, form, resources, known, depth);
	known.set(form, found);
	return found;
}

function searchForText(
	doc: PDFDocument,
	form: PDFRawStream,
	resources: PDFDict | undefined,
	known: Map<PDFRawStream, boolean>,
	depth: number,
): boolean {
	if (subtypeOf(doc, form) !== "Form" || depth > MAX_FORM_DEPTH) {
		return false;
	}
	const bytes = streamBytes(doc, form);
	if (bytes === undefined) {
		return false;
	}
	const operations = parse(bytes);
	if (operations === null) {
		// Unreadable content: better assume that it contains text.
		return true;
	}
	const own = formResources(form, resources);
	const inner = xObjectsOf(own);
	return operations.some(({ operator, operands }) => {
		if (["Tj", "TJ", "'", '"'].includes(operator)) {
			return true;
		}
		const name = operands[0];
		if (operator !== "Do" || name?.kind !== "name") {
			return false;
		}
		const child = inner?.lookup(PDFName.of(name.value));
		return (
			child instanceof PDFRawStream &&
			formHasText(doc, child, own, known, depth + 1)
		);
	});
}

/** A picture as the content draws it: a unit square moved by the transformation. */
export interface DrawnImage {
	readonly image: PDFRawStream;
	/** The object as it is named in the resources, usually a reference. */
	readonly source: PDFObject;
	readonly ctm: Matrix;
}

export const isImage = (drawn: DrawnImage | ContentUnit): drawn is DrawnImage =>
	"image" in drawn;

/** Where the picture is on the page. */
export const imageArea = ({ ctm }: DrawnImage): Box => boxOf(ctm, [0, 0, 1, 1]);

/** A content with what it draws. */
export interface DrawnUnit {
	readonly unit: ContentUnit;
	/** The transformation the content starts with. */
	readonly ctm: Matrix;
	readonly records: readonly ShowRecord[];
	/** Text in layers that are switched off. */
	readonly hiddenRecords: readonly ShowRecord[];
	/** What the visible Do operations draw, by their index. */
	readonly drawn: ReadonlyMap<number, DrawnImage | ContentUnit>;
}

/** Everything a page draws: its content and all nested objects. */
export interface PageUnits {
	/** The page content first, then the objects in the order of drawing. */
	readonly units: readonly DrawnUnit[];
	readonly verticals: readonly Box[];
	readonly horizontals: readonly Box[];
	readonly dots: readonly Box[];
	readonly nestedAreas: readonly Box[];
	readonly imageAreas: readonly Box[];
	/** Some nested object can't be read (with a text or without it). */
	readonly incomplete: boolean;
}

/**
 * Fonts already read, for reading many pages: a font of thousands of letters
 * takes half a second and tens of megabytes.
 */
export type KnownFonts = Map<PDFDict, FontInfo>;

function fontOf(doc: PDFDocument, dict: PDFDict, known: KnownFonts): FontInfo {
	const font = known.get(dict) ?? readFont(doc, dict);
	known.set(dict, font);
	return font;
}

interface Collector {
	readonly units: DrawnUnit[];
	/**
	 * Vertical lines of the whole page: a table may be drawn by the page and its
	 * texts by a nested object (finding Z-047).
	 */
	readonly verticals: Box[];
	readonly horizontals: Box[];
	readonly dots: Box[];
	readonly layers: Layers;
	readonly nestedAreas: Box[];
	readonly imageAreas: Box[];
	readonly limit: ReadingLimit;
	readonly knownFonts: KnownFonts;
	incomplete: boolean;
}

interface FormCall {
	readonly name: string;
	readonly ctm: Matrix;
	readonly operationIndex: number;
}

/** Reads one content unit and, recursively, the objects it draws. */
function readUnit(
	doc: PDFDocument,
	content: Uint8Array,
	operations: Operation[],
	resources: PDFDict | undefined,
	initialCtm: Matrix,
	form: FormPlace | null,
	out: Collector,
): ContentUnit {
	const fontDicts = dictIn(resources, "Font");
	const fonts = new Map<string, FontInfo | null>();
	const fontByName = (name: string): FontInfo | null => {
		if (!fonts.has(name)) {
			const dict = dictIn(fontDicts, name);
			fonts.set(
				name,
				dict === undefined ? null : fontOf(doc, dict, out.knownFonts),
			);
		}
		return fonts.get(name) ?? null;
	};
	const calls: FormCall[] = [];
	const hiddenRecords: ShowRecord[] = [];
	const layers = dictIn(resources, "Properties");
	const { records, verticals, horizontals, dots } = collectShowRecords(
		operations,
		latin1(content),
		{
			font: fontByName,
			transparency: (name) => readTransparency(resources, name),
			isHidden: (name) => out.layers.isHidden(layers?.get(PDFName.of(name))),
			onXObject: (name, ctm, operationIndex) =>
				calls.push({ name, ctm, operationIndex }),
			onHiddenText: (record) => hiddenRecords.push(record),
		},
		initialCtm,
	);
	const unit: ContentUnit = { content, operations, fonts, resources, form };
	const drawn = new Map<number, DrawnImage | ContentUnit>();
	out.units.push({ unit, ctm: initialCtm, records, hiddenRecords, drawn });
	const visible = (lines: readonly Box[]): Box[] =>
		lines
			.map((line) => visiblePart(line, form?.clip ?? null))
			.filter((line) => line !== null);
	out.verticals.push(...visible(verticals));
	out.horizontals.push(...visible(horizontals));
	out.dots.push(...visible(dots));
	const xObjects = xObjectsOf(resources);
	for (const { name, ctm, operationIndex } of calls) {
		const raw = xObjects?.get(PDFName.of(name));
		const object = doc.context.lookup(raw);
		const call = operations[operationIndex];
		if (
			raw === undefined ||
			!(object instanceof PDFRawStream) ||
			call === undefined
		) {
			continue;
		}
		if (out.layers.isHidden(object.dict.get(PDFName.of("OC")))) {
			continue;
		}
		const subtype = subtypeOf(doc, object);
		if (subtype === "Image") {
			const image = { image: object, source: raw, ctm };
			out.imageAreas.push(imageArea(image));
			drawn.set(operationIndex, image);
		} else if (subtype === "Form") {
			const inner = readForm(doc, object, raw, ctm, unit, call, out);
			if (inner !== null) {
				drawn.set(operationIndex, inner);
			}
		}
	}
	return unit;
}

function readForm(
	doc: PDFDocument,
	stream: PDFRawStream,
	raw: PDFObject | undefined,
	ctm: Matrix,
	parent: ContentUnit,
	call: Operation,
	out: Collector,
): ContentUnit | null {
	const path = parent.form?.path ?? [];
	const parentResources = parent.resources;
	const resources = formResources(stream, parentResources);
	const unreadable = (): null => {
		out.incomplete = true;
		if (formHasText(doc, stream, parentResources, out.limit.hasText)) {
			const area = formArea(doc, stream, ctm);
			if (area !== null) {
				out.nestedAreas.push(area);
			}
		}
		return null;
	};
	// Writing needs a reference to the object; cycles, depth and what would take
	// too long are not read.
	if (
		!(raw instanceof PDFRef) ||
		out.limit.isOver(stream) ||
		path.length >= MAX_FORM_DEPTH ||
		path.some((ref) => ref === raw)
	) {
		return unreadable();
	}
	const content = streamBytes(doc, stream);
	const operations = content === undefined ? null : parse(content);
	if (content === undefined || operations === null) {
		return unreadable();
	}
	out.limit.count(stream, operations);
	return readUnit(
		doc,
		content,
		operations,
		resources,
		multiply(formMatrix(doc, stream), ctm),
		{
			ref: raw,
			stream,
			path: [...path, raw],
			parent,
			call,
			clip: intersect(parent.form?.clip ?? null, formArea(doc, stream, ctm)),
		},
		out,
	);
}

/**
 * Reads what the page draws, including nested objects; null = it can't be
 * read. For several pages at once `limit` is common.
 */
export function readPageUnits(
	doc: PDFDocument,
	page: PDFPage,
	limit: ReadingLimit = new ReadingLimit(),
	knownFonts: KnownFonts = new Map(),
): PageUnits | null {
	const content = pageContent(doc, page);
	const operations = content === undefined ? null : parse(content);
	if (content === undefined || operations === null) {
		return null;
	}
	const out: Collector = {
		units: [],
		verticals: [],
		horizontals: [],
		dots: [],
		layers: new Layers(doc),
		nestedAreas: [],
		imageAreas: [],
		limit,
		knownFonts,
		incomplete: false,
	};
	readUnit(doc, content, operations, pageResources(page), IDENTITY, null, out);
	return out;
}

/** Lines of the page and of nested objects, numbered across the page. */
export function linesOfPage({ units, verticals }: PageUnits): UnitLine[] {
	const crossed = lineBetween(verticals);
	return units
		.flatMap(({ unit, records }) =>
			groupLines(records, crossed, (name) => unit.fonts.get(name) ?? null).map(
				(line): UnitLine => ({ line, unit }),
			),
		)
		.map(({ line, unit }, index) => ({ line: { ...line, index }, unit }));
}

/** Reads the page's lines including those in nested objects. */
export function readPageText(
	doc: PDFDocument,
	page: PDFPage,
	limit?: ReadingLimit,
): PageText | null {
	const units = readPageUnits(doc, page, limit);
	return units === null
		? null
		: {
				lines: linesOfPage(units),
				nestedAreas: units.nestedAreas,
				imageAreas: units.imageAreas,
				verticals: units.verticals,
				horizontals: units.horizontals,
				dots: units.dots,
				visible: visibleArea(page),
			};
}

/**
 * How many times each nested object is drawn in the document (on all pages,
 * also inside other objects). An object drawn more than once is shared — an
 * edit in it would change the other places too. More than two are not counted
 * exactly: objects drawn in it are looked at only twice (finding Z-028).
 */
export function formUseCounts(doc: PDFDocument): Map<PDFRef, number> {
	const counts = new Map<PDFRef, number>();
	const visit = (
		operations: readonly Operation[],
		resources: PDFDict | undefined,
		path: readonly PDFRef[],
	): void => {
		const xObjects = xObjectsOf(resources);
		for (const { operator, operands } of operations) {
			const name = operands[0];
			if (operator !== "Do" || name?.kind !== "name") {
				continue;
			}
			const raw = xObjects?.get(PDFName.of(name.value));
			const stream = doc.context.lookup(raw);
			if (
				!(raw instanceof PDFRef) ||
				!(stream instanceof PDFRawStream) ||
				subtypeOf(doc, stream) !== "Form"
			) {
				continue;
			}
			// An object that draws itself (a damaged file) isn't shared by that: a
			// copy would still draw the original with the old text.
			if (path.includes(raw)) {
				continue;
			}
			const count = (counts.get(raw) ?? 0) + 1;
			counts.set(raw, count);
			if (count > 2 || path.length >= MAX_FORM_DEPTH) {
				continue;
			}
			const bytes = streamBytes(doc, stream);
			const inner = bytes === undefined ? null : parse(bytes);
			if (inner !== null) {
				visit(inner, formResources(stream, resources), [...path, raw]);
			}
		}
	};
	for (const page of doc.getPages()) {
		const content = pageContent(doc, page);
		const operations = content === undefined ? null : parse(content);
		if (operations !== null) {
			visit(operations, pageResources(page), []);
		}
	}
	return counts;
}
