// Added text on a page (spec 020, batch 3): finding it by its marker
// (/PentimentoText … BDC … EMC, add-text.ts), moving and deleting it. Only the
// content stream with the marker is changed; the rest of the page stays byte
// for byte the same (other layers, e.g. signatures 012, keep their own
// streams). Works after saving and reopening too — the marker is in the file.
import {
	PDFArray,
	PDFDocument,
	PDFName,
	type PDFPage,
	PDFRawStream,
	PDFRef,
} from "@cantoo/pdf-lib";
import { fail, ok, type Result } from "../result.ts";
import { type Placement, placementOf, UNDERLINE_TAG } from "./add-text.ts";
import {
	type AddedTextBlock,
	isEditedWhole,
	type MarkedRange,
	readBlock,
} from "./added-text-block.ts";
import {
	ContentSyntaxError,
	formatNumber,
	latin1,
	type Operation,
	parseContentStream,
} from "./content-stream.ts";
import { type PageText, readPageText } from "./content-units.ts";
import { applyEdits, type Edit } from "./content-writer.ts";
import { streamBytes } from "./fonts.ts";
import type { Box } from "./geometry.ts";
import type { TextEditError } from "./text-edit.ts";
import type { TextLine } from "./text-lines.ts";

/** Marked-content tag of added text (the same as in add-text.ts). */
const TAG = "PentimentoText";

export interface AddedTextInfo {
	readonly id: string;
	/** Rectangle of the text on the page. */
	readonly box: Box;
	/** Indexes of its lines among the text lines of the page. */
	readonly lines: readonly number[];
	/** The text to edit as a whole; null = it is edited line by line. */
	readonly whole: AddedTextBlock | null;
}

/**
 * Where an added text is. `begin` and `end` are indexes of the BDC and the
 * matching EMC, `joinedStart` and `joinedEnd` the same range in the joined page
 * content (as text lines are read).
 */
export interface Marked extends MarkedRange {
	readonly id: string;
	readonly ref: PDFRef;
	readonly content: Uint8Array;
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

function markerId(operation: Operation): string | null {
	const [tag, properties] = operation.operands;
	if (
		operation.operator !== "BDC" ||
		tag?.kind !== "name" ||
		tag.value !== TAG ||
		properties?.kind !== "dict"
	) {
		return null;
	}
	const id = properties.entries.get("Id");
	return id?.kind === "string" ? latin1(id.bytes) : null;
}

/** Index of the EMC closing the sequence that begins at `begin`. */
function matchingEnd(operations: readonly Operation[], begin: number): number {
	let depth = 0;
	for (let i = begin; i < operations.length; i++) {
		const operator = operations[i]?.operator;
		if (operator === "BDC" || operator === "BMC") {
			depth++;
		} else if (operator === "EMC") {
			depth--;
			if (depth === 0) {
				return i;
			}
		}
	}
	return -1;
}

/** Content streams of the page in drawing order (references only). */
function contentRefs(doc: PDFDocument, page: PDFPage): PDFRef[] | null {
	const contents = page.node.get(PDFName.of("Contents"));
	const target =
		contents instanceof PDFRef ? doc.context.lookup(contents) : contents;
	if (target instanceof PDFArray) {
		const items = target.asArray();
		return items.every((item) => item instanceof PDFRef) ? items : null;
	}
	return contents instanceof PDFRef ? [contents] : null;
}

/** All added texts of the page with their place in the content. */
export function findMarked(doc: PDFDocument, page: PDFPage): Marked[] {
	const refs = contentRefs(doc, page) ?? [];
	const found: Marked[] = [];
	let offset = 0;
	for (const ref of refs) {
		const content = streamBytes(doc, ref);
		if (content === undefined) {
			return [];
		}
		const operations = parse(content);
		operations?.forEach((operation, begin) => {
			const id = markerId(operation);
			const end = id === null ? -1 : matchingEnd(operations, begin);
			const last = operations[end];
			if (id !== null && last !== undefined) {
				found.push({
					id,
					ref,
					content,
					operations,
					begin,
					end,
					joinedStart: offset + operation.start,
					joinedEnd: offset + last.end,
				});
			}
		});
		// The page content is read joined with a line break between streams.
		offset += content.length + 1;
	}
	return found;
}

/** Rectangle of an added text: all its lines together. */
const linesOf = (page: PageText | null, marked: Marked): TextLine[] =>
	(page?.lines ?? [])
		.filter(
			({ line, unit }) =>
				unit.form === null &&
				line.records.some(
					({ operation }) =>
						operation.start >= marked.joinedStart &&
						operation.end <= marked.joinedEnd,
				),
		)
		.map(({ line }) => line);

/** Rectangle of the added text; null = it has nothing to show. */
export function boxOf(page: PageText | null, marked: Marked): Box | null {
	const lines = linesOf(page, marked);
	if (lines.length === 0) {
		return null;
	}
	const boxes = lines.map(({ bbox }) => bbox);
	return [
		Math.min(...boxes.map((b) => b[0])),
		Math.min(...boxes.map((b) => b[1])),
		Math.max(...boxes.map((b) => b[2])),
		Math.max(...boxes.map((b) => b[3])),
	];
}

export async function load(
	bytes: Uint8Array,
	pageIndex: number,
): Promise<{ doc: PDFDocument; page: PDFPage } | null> {
	try {
		const doc = await PDFDocument.load(bytes, { updateMetadata: false });
		if (pageIndex < 0 || pageIndex >= doc.getPageCount()) {
			return null;
		}
		return { doc, page: doc.getPage(pageIndex) };
	} catch {
		return null;
	}
}

/** Writes the changed stream under the same reference (it keeps its place). */
export function rewrite(
	doc: PDFDocument,
	marked: Marked,
	edits: readonly Edit[],
): void {
	const original = doc.context.lookup(marked.ref);
	const stream = doc.context.flateStream(applyEdits(marked.content, edits));
	if (original instanceof PDFRawStream) {
		const skip = new Set(["Length", "Filter", "DecodeParms"]);
		for (const [key, value] of original.dict.entries()) {
			if (!skip.has(key.decodeText())) {
				stream.dict.set(key, value);
			}
		}
	}
	doc.context.assign(marked.ref, stream);
}

/** Added texts on the page (for outlining, moving and deleting). */
export async function listAddedTexts(
	bytes: Uint8Array,
	pageIndex: number,
): Promise<Result<AddedTextInfo[], TextEditError>> {
	const loaded = await load(bytes, pageIndex);
	if (loaded === null) {
		return fail({ kind: "load-failed" });
	}
	const { doc, page } = loaded;
	const found = findMarked(doc, page);
	const text = found.length === 0 ? null : readPageText(doc, page);
	return ok(
		found.flatMap((marked) => {
			const box = boxOf(text, marked);
			if (text === null || box === null) {
				return [];
			}
			const block = readBlock(text, marked);
			const whole = block !== null && isEditedWhole(block) ? block : null;
			const lines = linesOf(text, marked).map(({ index }) => index);
			return [{ id: marked.id, box, lines, whole }];
		}),
	);
}

export interface ChangedText {
	readonly bytes: Uint8Array;
	readonly oldBox: Box;
	/** null = the text was deleted. */
	readonly newBox: Box | null;
	/** Where it is now; null = the text was deleted. */
	readonly placement: Placement | null;
}

async function change(
	bytes: Uint8Array,
	pageIndex: number,
	id: string,
	edit: (marked: Marked) => { edits: Edit[]; newBox: (old: Box) => Box | null },
): Promise<Result<ChangedText, TextEditError>> {
	const loaded = await load(bytes, pageIndex);
	if (loaded === null) {
		return fail({ kind: "load-failed" });
	}
	const { doc, page } = loaded;
	const marked = findMarked(doc, page).find((m) => m.id === id);
	const oldBox =
		marked === undefined ? null : boxOf(readPageText(doc, page), marked);
	if (marked === undefined || oldBox === null) {
		return fail({ kind: "no-such-line" });
	}
	const { edits, newBox: boxAfter } = edit(marked);
	rewrite(doc, marked, edits);
	const newBox = boxAfter(oldBox);
	try {
		return ok({
			bytes: await doc.save(),
			oldBox,
			newBox,
			placement: newBox === null ? null : placementOf(page, newBox),
		});
	} catch {
		return fail({ kind: "load-failed" });
	}
}

/**
 * Moves an added text by (dx, dy) in page coordinates: a translation right
 * after its marker. A previous move's translation is replaced, not stacked.
 */
export function moveAddedText(
	bytes: Uint8Array,
	pageIndex: number,
	id: string,
	dx: number,
	dy: number,
): Promise<Result<ChangedText, TextEditError>> {
	return change(bytes, pageIndex, id, (marked) => {
		const begin = marked.operations[marked.begin];
		const next = marked.operations[marked.begin + 1];
		const numbers =
			next?.operator === "cm"
				? next.operands.map((o) => (o.kind === "number" ? o.value : Number.NaN))
				: null;
		const previous =
			numbers !== null &&
			numbers.length === 6 &&
			numbers[0] === 1 &&
			numbers[1] === 0 &&
			numbers[2] === 0 &&
			numbers[3] === 1
				? numbers
				: null;
		const tx = (previous?.[4] ?? 0) + dx;
		const ty = (previous?.[5] ?? 0) + dy;
		const matrix = `1 0 0 1 ${formatNumber(tx)} ${formatNumber(ty)} cm`;
		const edits: Edit[] =
			previous !== null && next !== undefined
				? [{ start: next.start, end: next.end, text: matrix }]
				: [
						{
							start: begin?.end ?? 0,
							end: begin?.end ?? 0,
							text: `\n${matrix}`,
						},
					];
		return {
			edits,
			newBox: (old) => [old[0] + dx, old[1] + dy, old[2] + dx, old[3] + dy],
		};
	});
}

function sameMatrix(a: readonly number[], b: readonly number[]): boolean {
	return (
		a.length === 6 &&
		a.every((value, i) => Math.abs(value - (b[i] ?? Number.NaN)) < 0.001)
	);
}

/** Numbers of an operation's operands (NaN for anything else). */
function numbers(operation: Operation | undefined): number[] {
	return (operation?.operands ?? []).map((o) =>
		o.kind === "number" ? o.value : Number.NaN,
	);
}

/**
 * Fits the underlines of added texts (020) to their lines after a line was
 * edited (006): each underline is found by the text matrix of its line; it
 * gets the line's new width, or is removed when the line is gone or empty.
 * Returns the same bytes when nothing had to change.
 */
export async function fitUnderlines(
	bytes: Uint8Array,
	pageIndex: number,
): Promise<Result<Uint8Array, TextEditError>> {
	const loaded = await load(bytes, pageIndex);
	if (loaded === null) {
		return fail({ kind: "load-failed" });
	}
	const { doc, page } = loaded;
	const marked = findMarked(doc, page);
	const lines =
		readPageText(doc, page)?.lines.filter(({ unit }) => unit.form === null) ??
		[];
	const editsByStream = new Map<PDFRef, { marked: Marked; edits: Edit[] }>();
	for (const text of marked) {
		const ops = text.operations;
		for (let i = text.begin + 1; i < text.end; i++) {
			const op = ops[i];
			const [tag] = op?.operands ?? [];
			if (
				op?.operator !== "BMC" ||
				tag?.kind !== "name" ||
				tag.value !== UNDERLINE_TAG
			) {
				continue;
			}
			const close = matchingEnd(ops, i);
			const inner = ops.slice(i, close + 1);
			const matrix = numbers(inner.find((o) => o.operator === "cm"));
			const rect = inner.find((o) => o.operator === "re");
			const last = ops[close];
			if (close === -1 || rect === undefined || last === undefined) {
				continue;
			}
			const line = lines.find(
				({ line }) =>
					line.records.some(
						({ operation }) =>
							operation.start >= text.joinedStart &&
							operation.end <= text.joinedEnd,
					) &&
					sameMatrix(matrix, line.records[0]?.startTm ?? []) &&
					line.text.trim() !== "",
			)?.line;
			const entry = editsByStream.get(text.ref) ?? { marked: text, edits: [] };
			editsByStream.set(text.ref, entry);
			if (line === undefined) {
				entry.edits.push({ start: op.start, end: last.end, text: "" });
				continue;
			}
			// The line runs along x or y on the page (rotation by 90° steps).
			const [a = 1, b = 0] = matrix;
			const width =
				Math.abs(a) >= Math.abs(b)
					? line.bbox[2] - line.bbox[0]
					: line.bbox[3] - line.bbox[1];
			const [, y = 0, oldWidth = 0, height = 0] = numbers(rect);
			if (Math.abs(oldWidth - width) > 0.01) {
				entry.edits.push({
					start: rect.start,
					end: rect.end,
					text: `0 ${formatNumber(y)} ${formatNumber(width)} ${formatNumber(height)} re`,
				});
			}
		}
	}
	const changes = [...editsByStream.values()].filter(
		({ edits }) => edits.length > 0,
	);
	if (changes.length === 0) {
		return ok(bytes);
	}
	for (const { marked: text, edits } of changes) {
		rewrite(doc, text, edits);
	}
	try {
		return ok(await doc.save());
	} catch {
		return fail({ kind: "load-failed" });
	}
}

/** Deletes an added text (its whole marked sequence). */
export function removeAddedText(
	bytes: Uint8Array,
	pageIndex: number,
	id: string,
): Promise<Result<ChangedText, TextEditError>> {
	return change(bytes, pageIndex, id, (marked) => {
		const begin = marked.operations[marked.begin];
		const end = marked.operations[marked.end];
		return {
			edits: [{ start: begin?.start ?? 0, end: end?.end ?? 0, text: "" }],
			newBox: () => null,
		};
	});
}
