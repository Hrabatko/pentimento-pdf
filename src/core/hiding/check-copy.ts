// Checks a copy without personal data (spec 027) as if somebody else had made
// it: by our own reading, by another program and in every part of the file. When
// something of the data is there, the copy isn't given out.
import {
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	type PDFObject,
	PDFRawStream,
	PDFStream,
	PDFString,
} from "@cantoo/pdf-lib";
import { Layers } from "../page-layers.ts";
import { fail, ok, type Result } from "../result.ts";
import {
	latin1,
	type Operand,
	parseContentStream,
} from "../text/content-stream.ts";
import { dictIn, readFont, streamBytes } from "../text/fonts.ts";
import type { Box } from "../text/geometry.ts";
import { collectShowRecords } from "../text/text-lines.ts";
import { isBlackedOut } from "./black-out.ts";
import type { PagePlan } from "./create-copy.ts";
import { DataSearch, Dictionary } from "./data-search.ts";
import { isWithin } from "./drawings.ts";
import { type HiddenItem, placesOfItems } from "./hide-data.ts";
import { notationsOf } from "./known-data.ts";
import type { PageFlow, SourcedFlow } from "./page-flow.ts";
import { isKnownKind, wholes } from "./patterns.ts";
import type { PictureTool } from "./pictures.ts";
import { assignPlaces, boxOfRange, type Found, mostlySame } from "./places.ts";
import {
	type HidingError,
	type HidingOptions,
	openForHiding,
	readPages,
} from "./read-pages.ts";
import { readingText } from "./reading-text.ts";
import { comparable, plainSearchText, type SearchText } from "./search-text.ts";
import { rangesUnder } from "./under-black.ts";

const name = (text: string): PDFName => PDFName.of(text);

export interface CopyReader {
	/**
	 * Texts of the pages read by another program (pdf.js), so that a mistake in
	 * the reading here can't hide that something stayed in the copy. Every page
	 * has its text in pieces that belong together; null = cancelled.
	 */
	readonly readElsewhere: (
		bytes: Uint8Array,
	) => Promise<ReadonlyArray<readonly string[]> | null>;
}

/** What was done on a page of the copy, and what has to be true about it. */
export interface CheckedPage extends PagePlan {
	/** Where the texts left visible are. */
	readonly visible: readonly Box[];
	/** Nothing but black may be drawn there by a picture. */
	readonly black: readonly Box[];
}

export interface HidingCopy {
	readonly bytes: Uint8Array;
	/** Pages turned into pictures, because they couldn't be cleaned otherwise. */
	readonly pictures: readonly number[];
	/** Text of every page in the order of reading. */
	readonly texts: readonly string[];
}

/** Fewer letters may be found in a part of the file by accident. */
const MIN_IN_FILE = 3;
/** Places in the copy may differ by rounding (points). */
const NEAR = 0.1;

export async function checkCopy(
	bytes: Uint8Array,
	items: readonly HiddenItem[],
	pages: readonly CheckedPage[],
	pictures: readonly number[],
	options: HidingOptions & CopyReader & { readonly pictures: PictureTool },
): Promise<Result<HidingCopy, HidingError>> {
	const opened = await openForHiding(bytes, options);
	if (!opened.ok) {
		return opened;
	}
	const doc = opened.value;
	const layers = new Layers(doc);
	const search = new DataSearch(items);
	const texts: string[] = [];
	/** Nested objects read with the pages. */
	const objects = new Set<PDFObject>();
	let found: number | null = null;
	const read = await readPages(doc, options, async ({ index, units, flow }) => {
		const places = assignPlaces(flow, placesOfItems(flow, search, items));
		const { visible = [], areas = [], black = [] } = pages[index] ?? {};
		if (
			places.some((place) => !isLeft(flow, place, visible)) ||
			hasTextUnder(flow, areas) ||
			!(await isBlackedOut(units, black, layers, options.pictures))
		) {
			found ??= index;
		}
		texts[index] = readingText(flow);
		for (const { unit } of units.units) {
			if (unit.form !== null) {
				objects.add(unit.form.stream);
			}
		}
	});
	if (!read.ok) {
		return read;
	}
	if (read.value.length > 0) {
		return fail({ kind: "unreadable", pages: read.value });
	}
	if (found !== null) {
		return fail({ kind: "still-there", page: found });
	}
	const elsewhere = await options.readElsewhere(bytes);
	if (elsewhere === null) {
		return fail({ kind: "cancelled" });
	}
	if (elsewhere.length !== texts.length) {
		return fail({ kind: "still-there", page: null });
	}
	const hidden = hiddenTexts(items, pages);
	const page = elsewhere.findIndex((pieces, index) =>
		isIn(
			pieces.map((text) => plainSearchText(text)),
			hidden,
			countTexts(pages[index]?.leave ?? []),
		),
	);
	if (page >= 0) {
		return fail({ kind: "still-there", page });
	}
	const left = countTexts(pages.flatMap(({ leave }) => leave));
	for (const form of items.flatMap(({ visibleForms }) => [...visibleForms])) {
		left.set(form, left.get(form) ?? 0);
	}
	return isInFile(doc, objects, hidden, left)
		? fail({ kind: "still-there", page: null })
		: ok({ bytes, texts, pictures });
}

/** How many times each text is left visible. */
function countTexts(left: readonly Found[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const { text } of left) {
		const key = comparable(text);
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return counts;
}

/**
 * Is any of the hidden data in the texts, except inside those left visible?
 * One left visible may be divided between the texts and then can't be told
 * from the hidden data that are a part of it.
 */
function isIn(
	texts: readonly SearchText[],
	hidden: Dictionary<string>,
	left: ReadonlyMap<string, number>,
): boolean {
	const divided = [...left]
		.filter(
			([shown, count]) =>
				texts.reduce((sum, text) => sum + wholes(text, shown).length, 0) <
				count,
		)
		.map(([shown]) => shown);
	return texts.some((text) => {
		const places = hidden
			.find(text)
			.filter(({ owner }) => !divided.some((shown) => shown.includes(owner)));
		if (places.length === 0) {
			return false;
		}
		const visible = [...left.keys()].flatMap((shown) => wholes(text, shown));
		return places.some(
			({ from, to }) =>
				!visible.some((place) => place.from <= from && place.to >= to),
		);
	});
}

/** Is there anything else than labels under the black? */
const hasTextUnder = (
	{ sources, chars, ...flow }: SourcedFlow,
	areas: readonly Box[],
): boolean =>
	rangesUnder({ chars, ...flow }, areas).some(({ from, to }) =>
		sources
			.slice(from, to)
			.some(
				({ label }, i) =>
					label === null && (chars[from + i] ?? "").trim() !== "",
			),
	);

/** Is it a place the user left visible, or a part of one half covered? */
function isLeft(
	flow: PageFlow,
	{ ranges }: Found,
	left: readonly Box[],
): boolean {
	return ranges.every((range) => {
		const box = boxOfRange(flow, range);
		return left.some(
			(other) => mostlySame(other, box) || isWithin(box, other, NEAR),
		);
	});
}

/** Everything written at the hidden places, and the data themselves. */
function hiddenTexts(
	items: readonly HiddenItem[],
	pages: readonly PagePlan[],
): Dictionary<string> {
	const written = pages.flatMap(({ hide }) => hide);
	const texts = new Dictionary<string>();
	for (const text of [
		...[...items, ...written].map(({ text }) => comparable(text)),
		// Also as nobody has written them on the pages: an account as an IBAN.
		...items.flatMap(({ kind, text }) =>
			isKnownKind(kind) ? notationsOf(kind, text) : [],
		),
	]) {
		if (text.length >= MIN_IN_FILE) {
			texts.add(text, text);
		}
	}
	return texts;
}

/** Texts anywhere in the file: in descriptions, in drawings outside the pages. */
function isInFile(
	doc: PDFDocument,
	read: ReadonlySet<PDFObject>,
	hidden: Dictionary<string>,
	left: ReadonlyMap<string, number>,
): boolean {
	/** A string is never divided: only the texts left visible may be in it. */
	const whole = new Map([...left.keys()].map((text) => [text, 0]));
	for (const [, object] of doc.context.enumerateIndirectObjects()) {
		const strings = stringsIn(object).map((text) => plainSearchText(text));
		if (isIn(strings, hidden, whole)) {
			return true;
		}
		if (object instanceof PDFRawStream && !isBinary(object)) {
			const texts = textsOfContent(doc, object, !read.has(object));
			// A drawing that can't be read may have anything in it.
			if (texts === null || isIn(texts, hidden, left)) {
				return true;
			}
		}
	}
	return false;
}

/** The set of characters a font uses ("Adobe", "Identity"), not a text. */
const FONT_NAMES = new Set(["Registry", "Ordering"]);

/** All strings of the object, also those inside other objects of it. */
function stringsIn(object: PDFObject): string[] {
	const texts: string[] = [];
	const pending = [object];
	for (let part = pending.pop(); part !== undefined; part = pending.pop()) {
		if (part instanceof PDFString || part instanceof PDFHexString) {
			texts.push(part.decodeText());
		}
		const dict = part instanceof PDFStream ? part.dict : part;
		if (part instanceof PDFArray) {
			for (const item of part.asArray()) {
				pending.push(item);
			}
		} else if (dict instanceof PDFDict) {
			for (const [key, item] of dict.entries()) {
				if (!FONT_NAMES.has(key.decodeText())) {
					pending.push(item);
				}
			}
		}
	}
	return texts;
}

/** Pictures, fonts and the like: no text can be read in them this way. */
const isBinary = ({ dict }: PDFRawStream): boolean =>
	dict.lookup(name("Subtype")) === name("Image") ||
	["Length1", "N", "FunctionType", "ShadingType"].some((key) =>
		dict.has(name(key)),
	);

/**
 * Texts written in the content; `decode` = also by the fonts it uses.
 * null = it is a content, but can't be read.
 */
function textsOfContent(
	doc: PDFDocument,
	stream: PDFRawStream,
	decode: boolean,
): SearchText[] | null {
	const isDrawing = stream.dict.has(name("BBox"));
	const bytes = streamBytes(doc, stream);
	if (bytes === undefined) {
		return isDrawing ? null : [];
	}
	let operations: ReturnType<typeof parseContentStream>;
	try {
		operations = parseContentStream(bytes);
	} catch {
		// Others are a table of characters, a colour profile…
		return isDrawing ? null : [];
	}
	if (operations.some(({ operator }) => operator === "begincmap")) {
		// Codes of characters in a font.
		return [];
	}
	const texts = [
		operations.flatMap(({ operands }) => operands.flatMap(stringsOf)).join(" "),
	];
	const fonts = dictIn(dictIn(stream.dict, "Resources"), "Font");
	if (decode && fonts !== undefined) {
		const { records } = collectShowRecords(operations, latin1(bytes), {
			font: (key) => {
				const dict = dictIn(fonts, key);
				return dict === undefined ? null : readFont(doc, dict);
			},
		});
		texts.push(records.map(({ text }) => text).join(" "));
	}
	return texts.map((text) => plainSearchText(text));
}

function stringsOf(operand: Operand): string[] {
	if (operand.kind === "string") {
		return [latin1(operand.bytes)];
	}
	if (operand.kind === "array") {
		// One text, divided only to shift its letters.
		return [operand.items.flatMap(stringsOf).join("")];
	}
	return operand.kind === "dict"
		? [...operand.entries.values()].flatMap(stringsOf)
		: [];
}
