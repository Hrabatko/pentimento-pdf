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
import {
	ContentSyntaxError,
	formatNumber,
	latin1,
	type Operation,
	parseContentStream,
} from "./content-stream.ts";
import { type Box, readPageText } from "./content-units.ts";
import { applyEdits, type Edit } from "./content-writer.ts";
import { streamBytes } from "./fonts.ts";
import type { TextEditError } from "./text-edit.ts";

/** Marked-content tag of added text (the same as in add-text.ts). */
const TAG = "PentimentoText";

export interface AddedTextInfo {
	readonly id: string;
	/** Rectangle of the text on the page. */
	readonly box: Box;
}

interface Marked {
	readonly id: string;
	readonly ref: PDFRef;
	readonly content: Uint8Array;
	readonly operations: readonly Operation[];
	/** Indexes of the BDC and the matching EMC in `operations`. */
	readonly begin: number;
	readonly end: number;
	/** The same range in the joined page content (as text lines are read). */
	readonly joinedStart: number;
	readonly joinedEnd: number;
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
function findMarked(doc: PDFDocument, page: PDFPage): Marked[] {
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
function boxOf(doc: PDFDocument, page: PDFPage, marked: Marked): Box | null {
	const lines =
		readPageText(doc, page)?.lines.filter(
			({ line, unit }) =>
				unit.form === null &&
				line.records.some(
					({ operation }) =>
						operation.start >= marked.joinedStart &&
						operation.end <= marked.joinedEnd,
				),
		) ?? [];
	if (lines.length === 0) {
		return null;
	}
	const boxes = lines.map(({ line }) => line.bbox);
	return [
		Math.min(...boxes.map((b) => b[0])),
		Math.min(...boxes.map((b) => b[1])),
		Math.max(...boxes.map((b) => b[2])),
		Math.max(...boxes.map((b) => b[3])),
	];
}

async function load(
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
function rewrite(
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
	return ok(
		findMarked(doc, page).flatMap((marked) => {
			const box = boxOf(doc, page, marked);
			return box === null ? [] : [{ id: marked.id, box }];
		}),
	);
}

export interface ChangedText {
	readonly bytes: Uint8Array;
	readonly oldBox: Box;
	/** null = the text was deleted. */
	readonly newBox: Box | null;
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
	const oldBox = marked === undefined ? null : boxOf(doc, page, marked);
	if (marked === undefined || oldBox === null) {
		return fail({ kind: "no-such-line" });
	}
	const { edits, newBox } = edit(marked);
	rewrite(doc, marked, edits);
	try {
		return ok({ bytes: await doc.save(), oldBox, newBox: newBox(oldBox) });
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
