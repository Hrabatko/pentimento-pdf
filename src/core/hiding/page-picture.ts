// Turns pages into pictures (spec 027), when something on them can't be taken
// out part by part. The picture shows the finished page, already with the black
// places, and its text goes over it as invisible words, the same way as the
// recognised text of a scan (008): it can be found, marked and copied.
import fontkit from "@cantoo/fontkit";
import {
	PDFDocument,
	type PDFFont,
	PDFName,
	type PDFPage,
} from "@cantoo/pdf-lib";
import {
	type OcrWord,
	SIZE_RATIO,
	wordOperations,
	wordPlacement,
} from "../ocr/text-layer.ts";
import { visibleArea } from "../page-attributes.ts";
import { fail, ok, type Result } from "../result.ts";
import { normalizeRotation } from "../signature/signature-pdf.ts";
import { apply, multiply } from "../text/geometry.ts";
import type { ShowRecord } from "../text/text-lines.ts";
import { removeUnusedObjects } from "../unused-objects.ts";
import { keepUsedResources } from "../unused-resources.ts";
import { LABEL_FONT } from "./labels.ts";
import { LABEL_TAG } from "./marks.ts";
import { type CharSource, charPlaces, type SourcedFlow } from "./page-flow.ts";
import { type PictureTool, writePicture } from "./pictures.ts";
import {
	type HidingError,
	type HidingOptions,
	readPages,
} from "./read-pages.ts";
import { numbersText } from "./show-text.ts";

/** Points of the picture for a point of the page (300 DPI, as for printing). */
const SCALE = 300 / 72;
const MAX_POINTS = 25_000_000;

const PICTURE_NAME = "Page";
const FONT_NAME = "Words";

/** What the pictures are made with. */
interface PicturePageOptions extends HidingOptions {
	readonly pictures: PictureTool;
}

/** Writes the picture and the words instead of the content of the page. */
async function writePicturePage(
	doc: PDFDocument,
	page: PDFPage,
	pdf: Uint8Array,
	index: number,
	font: PDFFont,
	words: readonly string[],
	tool: PictureTool,
): Promise<boolean> {
	const [x0, y0, x1, y1] = visibleArea(page) ?? [0, 0, 0, 0];
	const [width, height] = [x1 - x0, y1 - y0];
	if (!(width > 0 && height > 0)) {
		return false;
	}
	const scale = Math.min(SCALE, Math.sqrt(MAX_POINTS / (width * height)));
	const pixels = await tool.draw(pdf, index, scale, true);
	if (pixels === null) {
		return false;
	}
	const picture = await writePicture(doc, pixels, false, tool);
	const { context } = doc;
	const content = [
		`q ${numbersText(width, 0, 0, height, x0, y0)} cm /${PICTURE_NAME} Do Q`,
		"q 3 Tr",
		...words,
		"Q",
	].join("\n");
	page.node.set(
		PDFName.of("Contents"),
		context.register(context.flateStream(content)),
	);
	page.node.set(
		PDFName.of("Resources"),
		context.obj({
			XObject: { [PICTURE_NAME]: picture },
			Font: { [FONT_NAME]: font.ref },
		}),
	);
	return true;
}

async function wordFont(
	doc: PDFDocument,
	{ loadFont }: HidingOptions,
): Promise<PDFFont> {
	doc.registerFontkit(fontkit);
	return doc.embedFont(await loadFont({ ...LABEL_FONT, bold: false }), {
		subset: true,
	});
}

/** Where the characters of a word are on the baseline. */
class Baseline {
	readonly #places = new Map<ShowRecord, ReturnType<typeof charPlaces>>();

	/** The start and the end of the character. */
	ends({ drawn, record, index }: CharSource) {
		const inRecord = this.#places.get(record) ?? charPlaces(drawn.unit, record);
		this.#places.set(record, inRecord);
		const { from = 0, to = 0 } = inRecord[index] ?? {};
		const matrix = multiply(record.lineTm, record.ctm);
		const { rise } = record.textState;
		return [apply(matrix, from, rise), apply(matrix, to, rise)] as const;
	}
}

/** The words of the page exactly where they are, in the order of drawing. */
function wordsOf(flow: SourcedFlow, font: PDFFont): string[] {
	const baseline = new Baseline();
	const words: string[] = [];
	const write = (from: number, to: number, size: number): void => {
		const [first, last] = [flow.sources[from], flow.sources[to - 1]];
		if (first === undefined || last === undefined) {
			return;
		}
		const [[x, y]] = baseline.ends(first);
		const [, [endX, endY]] = baseline.ends(last);
		const length = Math.hypot(endX - x, endY - y);
		const [cos, sin] =
			length > 0 ? [(endX - x) / length, (endY - y) / length] : [1, 0];
		const place = numbersText(cos, sin, -sin, cos, x, y);
		let text = "";
		for (let i = from; i < to; i++) {
			text += `${i > from && flow.spaces[i] === 1 ? " " : ""}${flow.chars[i]}`;
		}
		const next = flow.chars[to];
		const isEnd =
			next === undefined || flow.spaces[to] === 1 || next.trim() === "";
		const word = wordOperations(
			FONT_NAME,
			font,
			text,
			size,
			length,
			[1, 0, 0, 1, 0, 0],
			isEnd ? " " : "",
		);
		if (word === "") {
			return;
		}
		if (first.label === null) {
			words.push(`q ${place} cm BT ${word} ET Q`);
			return;
		}
		// The label takes as much of the row as its box in the picture.
		const { start, end } = first.label;
		const from0 = start - (x * cos + y * sin);
		words.push(
			`/${LABEL_TAG} BMC q ${place} cm`,
			`${numbersText(from0, 0, end - start, 1)} re n BT ${word} ET Q EMC`,
		);
	};
	for (const { from, to, size } of flow.segments.toSorted(
		(a, b) => a.order - b.order,
	)) {
		let start = from;
		for (let i = from; i <= to; i++) {
			const label = flow.sources[i]?.label ?? null;
			const isBlank = (flow.chars[i] ?? "").trim() === "";
			const isNew =
				i === to ||
				label !== (flow.sources[start]?.label ?? null) ||
				(label === null && (isBlank || flow.spaces[i] === 1));
			if (isNew) {
				if (i > start) {
					write(start, i, size);
				}
				start = isBlank && label === null ? i + 1 : i;
			}
		}
	}
	return words;
}

/** The pages of the finished copy as pictures, with the text they have. */
export async function intoPictures(
	pdf: Uint8Array,
	pages: readonly number[],
	options: PicturePageOptions,
): Promise<Result<Uint8Array, HidingError>> {
	const tool = options.pictures;
	let doc: PDFDocument;
	try {
		doc = await PDFDocument.load(pdf, { updateMetadata: false });
	} catch {
		return fail({ kind: "load-failed" });
	}
	const font = await wordFont(doc, options);
	const failed: number[] = [];
	const read = await readPages(
		doc,
		options,
		async ({ index, page, flow }) => {
			const words = wordsOf(flow, font);
			if (!(await writePicturePage(doc, page, pdf, index, font, words, tool))) {
				failed.push(index);
			}
		},
		pages,
	);
	if (!read.ok) {
		return read;
	}
	const unreadable = [...read.value, ...failed];
	if (unreadable.length > 0) {
		return fail({ kind: "unreadable", pages: unreadable });
	}
	await doc.flush();
	keepUsedResources(doc, doc.getPages());
	removeUnusedObjects(doc);
	return ok(await doc.save({ addDefaultPage: false }));
}

/** Recognises the words on a page of the document; null = cancelled. */
export type Recognise = (
	pdf: Uint8Array,
	page: number,
) => Promise<readonly OcrWord[] | null>;

/**
 * Pages of `doc` whose content can't be read become pictures with recognised
 * text; from then on they are searched and hidden like scans.
 */
export async function readAsPictures(
	doc: PDFDocument,
	pages: readonly number[],
	options: PicturePageOptions & { readonly recognise: Recognise },
): Promise<HidingError | null> {
	const { pictures: tool, recognise } = options;
	const pdf = await doc.save({
		addDefaultPage: false,
		updateFieldAppearances: false,
	});
	const font = await wordFont(doc, options);
	for (const index of pages) {
		const words = await recognise(pdf, index);
		if (words === null) {
			return { kind: "cancelled" };
		}
		const page = doc.getPage(index);
		const rotation = normalizeRotation(page.getRotation().angle);
		const written = words.map(({ text, box }) => {
			const { length, height, matrix } = wordPlacement(box, rotation);
			const size = Math.max(height * SIZE_RATIO, 1);
			return `BT ${wordOperations(FONT_NAME, font, text, size, length, matrix)} ET`;
		});
		if (!(await writePicturePage(doc, page, pdf, index, font, written, tool))) {
			return { kind: "unreadable", pages: [index] };
		}
	}
	await doc.flush();
	return null;
}
