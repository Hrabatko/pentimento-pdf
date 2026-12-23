// Hidden descriptions of a text (ISO 32000-1, 14.9): what to copy or read
// aloud instead of the drawn characters (ActualText), an alternate description
// (Alt) and the meaning of an abbreviation (E). After rewriting a line they
// would keep the old text in the file (independent review 2026-12-23, against
// 006 "the old text isn't in the document, not even hidden"). They are written
// at the text itself (BDC … EMC), in the page's resources, or in the
// structure of the document.
import {
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	PDFNumber,
	type PDFObject,
	type PDFPage,
	PDFString,
} from "@cantoo/pdf-lib";
import {
	formatOperation,
	hexString,
	type Operand,
	type Operation,
} from "./content-stream.ts";
import type { ContentUnit } from "./content-units.ts";
import type { Edit, UnitEdits } from "./content-writer.ts";
import { dictIn } from "./fonts.ts";
import type { TextLine } from "./text-lines.ts";

const KEYS = ["ActualText", "Alt", "E"];

const withoutSpaces = (text: string): string => text.replace(/\s+/g, "");

/**
 * ActualText replaces the drawn text, so it is wrong after any rewriting. The
 * others may describe something else (a picture around the text), so they go
 * only when they contain the old text or a part of it.
 */
function describesOldText(
	key: string,
	description: string,
	oldText: string,
): boolean {
	const said = withoutSpaces(description);
	const old = withoutSpaces(oldText);
	return key === "ActualText" || said.includes(old) || old.includes(said);
}

function textOf(value: PDFObject | undefined): string | null {
	return value instanceof PDFString || value instanceof PDFHexString
		? value.decodeText()
		: null;
}

/** Removes descriptions of the old text from a dictionary of the document. */
function cleanDict(dict: PDFDict, oldText: string): void {
	for (const key of KEYS) {
		const text = textOf(dict.lookup(PDFName.of(key)));
		if (text !== null && describesOldText(key, text, oldText)) {
			dict.delete(PDFName.of(key));
		}
	}
}

/** The same for properties written directly in the content; null = no change. */
function cleanProperties(
	entries: ReadonlyMap<string, Operand>,
	oldText: string,
): Map<string, Operand> | null {
	const kept = new Map(entries);
	for (const key of KEYS) {
		const value = entries.get(key);
		if (value?.kind === "string") {
			const text = PDFHexString.of(hexString(value.bytes).slice(1, -1));
			if (describesOldText(key, text.decodeText(), oldText)) {
				kept.delete(key);
			}
		}
	}
	return kept.size === entries.size ? null : kept;
}

/** Marks with properties (BDC) around at least one of the operations. */
function marksAround(
	operations: readonly Operation[],
	indexes: ReadonlySet<number>,
): Operation[] {
	const open: Operation[] = [];
	const found = new Set<Operation>();
	for (const [index, operation] of operations.entries()) {
		if (operation.operator === "BDC" || operation.operator === "BMC") {
			open.push(operation);
		} else if (operation.operator === "EMC") {
			open.pop();
		} else if (indexes.has(index)) {
			for (const mark of open) {
				found.add(mark);
			}
		}
	}
	return [...found].filter(({ operator }) => operator === "BDC");
}

/** The value of a number in a number tree (7.9.7). */
function inNumberTree(tree: PDFDict, number: number): PDFObject | undefined {
	const nodes: PDFObject[] = [tree];
	const visited = new Set<PDFObject>();
	for (let node = nodes.pop(); node !== undefined; node = nodes.pop()) {
		if (!(node instanceof PDFDict) || visited.has(node)) {
			continue;
		}
		visited.add(node);
		const pairs = node.lookup(PDFName.of("Nums"));
		if (pairs instanceof PDFArray) {
			for (let i = 0; i + 1 < pairs.size(); i += 2) {
				const key = pairs.lookup(i);
				if (key instanceof PDFNumber && key.asNumber() === number) {
					return pairs.lookup(i + 1);
				}
			}
		}
		const kids = node.lookup(PDFName.of("Kids"));
		if (kids instanceof PDFArray) {
			for (let i = 0; i < kids.size(); i++) {
				const kid = kids.lookup(i);
				if (kid !== undefined) {
					nodes.push(kid);
				}
			}
		}
	}
	return undefined;
}

/**
 * Cleans the parts of the document's structure (14.7) the marks belong to, and
 * the parts they lie in: those describe the text too. `owner` = the page or
 * object with the marks.
 */
function cleanStructure(
	doc: PDFDocument,
	owner: PDFDict,
	ids: readonly number[],
	oldText: string,
): void {
	const root = dictIn(doc.catalog, "StructTreeRoot");
	const tree = dictIn(root, "ParentTree");
	const key = owner.lookup(PDFName.of("StructParents"));
	if (tree === undefined || !(key instanceof PDFNumber)) {
		return;
	}
	const elements = inNumberTree(tree, key.asNumber());
	if (!(elements instanceof PDFArray)) {
		return;
	}
	const cleaned = new Set<PDFDict>();
	for (const id of ids) {
		let element =
			id >= 0 && id < elements.size() ? elements.lookup(id) : undefined;
		while (element instanceof PDFDict && !cleaned.has(element)) {
			cleaned.add(element);
			cleanDict(element, oldText);
			element = element.lookup(PDFName.of("P"));
		}
	}
}

/**
 * Cleans what the mark says about the text. An edit = the properties written
 * in the content; named properties change in the document right away.
 */
function cleanMark(
	mark: Operation,
	unit: ContentUnit,
	oldText: string,
): { readonly id: number | null; readonly edit: Edit | null } {
	const [tag, given] = mark.operands;
	if (given?.kind === "name") {
		const named = dictIn(dictIn(unit.resources, "Properties"), given.value);
		if (named === undefined) {
			return { id: null, edit: null };
		}
		cleanDict(named, oldText);
		const id = named.lookup(PDFName.of("MCID"));
		return { id: id instanceof PDFNumber ? id.asNumber() : null, edit: null };
	}
	if (tag === undefined || given?.kind !== "dict") {
		return { id: null, edit: null };
	}
	const id = given.entries.get("MCID");
	const entries = cleanProperties(given.entries, oldText);
	const text =
		entries === null
			? null
			: formatOperation("BDC", [tag, { kind: "dict", entries }]);
	return {
		id: id?.kind === "number" ? id.value : null,
		edit: text === null ? null : { start: mark.start, end: mark.end, text },
	};
}

/**
 * Removes the descriptions of the old text of a line. Those written in the
 * content of the edited unit and of those around it are returned as edits; the
 * rest changes in the document right away.
 */
export function removeOldDescriptions(
	doc: PDFDocument,
	page: PDFPage,
	unit: ContentUnit,
	line: TextLine,
): UnitEdits {
	const edits = new Map<ContentUnit, Edit[]>();
	let current = unit;
	let indexes = new Set(
		[line.records, ...line.copies].flat().map((r) => r.operationIndex),
	);
	// From the unit with the text up to the page: a mark may also lie around the
	// drawing of a nested object.
	for (;;) {
		const { form } = current;
		const ids: number[] = [];
		const own: Edit[] = [];
		edits.set(current, own);
		for (const mark of marksAround(current.operations, indexes)) {
			const { id, edit } = cleanMark(mark, current, line.text);
			if (id !== null) {
				ids.push(id);
			}
			if (edit !== null) {
				own.push(edit);
			}
		}
		cleanStructure(doc, form?.stream.dict ?? page.node, ids, line.text);
		if (form === null) {
			return edits;
		}
		indexes = new Set([form.parent.operations.indexOf(form.call)]);
		current = form.parent;
	}
}
