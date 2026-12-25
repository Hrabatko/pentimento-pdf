// Writing edited content (specs 006 and 007). A line lies in the page content
// or in a nested object. When an object is drawn more than once in the
// document (shared — e.g. a footer on several pages, or the same object twice
// on a page), the edit should show up only at the place the user is editing:
// the object (and all objects above it that are shared too) is copied for this
// place and only this Do operation is redirected to the copy.
import {
	PDFArray,
	type PDFDict,
	type PDFDocument,
	PDFName,
	type PDFObject,
	type PDFPage,
	PDFRef,
	PDFStream,
} from "@cantoo/pdf-lib";
import { isRegular, latin1, type Operation } from "./content-stream.ts";
import {
	type ContentUnit,
	type FormPlace,
	formUseCounts,
} from "./content-units.ts";
import { dictIn, streamBytes } from "./fonts.ts";

const CONTENTS = PDFName.of("Contents");

export interface Edit {
	readonly start: number;
	readonly end: number;
	readonly text: string;
}

/**
 * Joins two pieces of content. Some programs write "T*[(text)]TJ" without
 * spaces: an "ET" in place of the text would make "T*ET", a command no reader
 * knows. The app skips such a command, Adobe Reader reports an error.
 */
const join = (before: string, after: string): string =>
	isRegular(before.charCodeAt(before.length - 1)) &&
	isRegular(after.charCodeAt(0))
		? `${before}\n${after}`
		: before + after;

/** Every edit replaces whole commands, never a part of a word. */
export function applyEdits(
	content: Uint8Array,
	edits: readonly Edit[],
): Uint8Array {
	let result = latin1(content);
	for (const { start, end, text } of [...edits].sort(
		(a, b) => b.start - a.start,
	)) {
		result = join(join(result.slice(0, start), text), result.slice(end));
	}
	return Uint8Array.from(result, (char) => char.charCodeAt(0));
}

/** Where the edited line is written. */
export interface WriteTarget {
	/** Adds a font to the resources of the edited content and returns its name. */
	addFont(fontRef: PDFRef): string;
	/** Writes the edits (and any object copies). */
	commit(edits: UnitEdits): void;
}

/**
 * Edits of the content with the line, and of the contents around it up to the
 * page (a hidden description may lie around a nested object).
 */
export type UnitEdits = ReadonlyMap<ContentUnit, readonly Edit[]>;

/** A free name in the dictionary (Noto, Noto1… / Fm, Fm1…). */
function freeName(dict: PDFDict, base: string): string {
	const used = new Set(dict.keys().map((key) => key.decodeText()));
	let name = base;
	for (let n = 1; used.has(name); n++) {
		name = `${base}${n}`;
	}
	return name;
}

/** A resources sub-dictionary (Font, XObject); created when missing. */
function subDict(doc: PDFDocument, resources: PDFDict, key: string): PDFDict {
	const existing = dictIn(resources, key);
	if (existing !== undefined) {
		return existing;
	}
	const created = doc.context.obj({});
	resources.set(PDFName.of(key), created);
	return created;
}

function addFontTo(
	doc: PDFDocument,
	resources: PDFDict,
	fontRef: PDFRef,
): string {
	const fonts = subDict(doc, resources, "Font");
	const name = freeName(fonts, "Noto");
	fonts.set(PDFName.of(name), fontRef);
	return name;
}

/** A new stream with the content and properties (BBox, Matrix…) of the original stream. */
function formStream(
	doc: PDFDocument,
	original: PDFStream,
	content: Uint8Array,
	resources?: PDFDict,
): PDFStream {
	const stream = doc.context.flateStream(content);
	const skip = new Set(["Length", "Filter", "DecodeParms"]);
	for (const [key, value] of original.dict.entries()) {
		if (!skip.has(key.decodeText())) {
			stream.dict.set(key, value);
		}
	}
	if (resources !== undefined) {
		stream.dict.set(PDFName.of("Resources"), resources);
	}
	return stream;
}

interface ContentPart {
	readonly item: PDFObject;
	readonly bytes: Uint8Array;
	/** Where the stream starts in the joined page content. */
	readonly start: number;
}

/** The streams of the page content (Contents is one stream or an array). */
function contentItems(doc: PDFDocument, page: PDFPage): PDFObject[] {
	const raw = page.node.get(CONTENTS);
	const target = raw instanceof PDFRef ? doc.context.lookup(raw) : raw;
	if (target instanceof PDFArray) {
		return target.asArray();
	}
	return raw === undefined ? [] : [raw];
}

/**
 * The streams of the page content with their place in the joined content —
 * joined the same way as content-units does (each stream followed by a
 * newline). null = a stream can't be read, or they don't add up to `content`.
 * Read before a font is added: pdf-lib then wraps the page content in q … Q
 * (two more streams).
 */
function contentParts(
	doc: PDFDocument,
	page: PDFPage,
	content: Uint8Array,
): ContentPart[] | null {
	const parts: ContentPart[] = [];
	let start = 0;
	for (const item of contentItems(doc, page)) {
		const bytes = streamBytes(doc, item);
		if (bytes === undefined) {
			return null;
		}
		parts.push({ item, bytes, start });
		start += bytes.length + 1;
	}
	return start === content.length ? parts : null;
}

/** The edits split by stream; null = an edit crosses the border of two streams. */
function editsByPart(
	parts: readonly ContentPart[],
	edits: readonly Edit[],
): Edit[][] | null {
	const result = parts.map((): Edit[] => []);
	for (const edit of edits) {
		const index = parts.findIndex(
			(part) =>
				edit.start >= part.start && edit.end <= part.start + part.bytes.length,
		);
		const part = parts[index];
		const list = result[index];
		if (part === undefined || list === undefined) {
			return null;
		}
		list.push({
			start: edit.start - part.start,
			end: edit.end - part.start,
			text: edit.text,
		});
	}
	return result;
}

/** New streams for the streams with an edit (the original stream → its new one). */
function editedStreams(
	doc: PDFDocument,
	parts: readonly ContentPart[],
	byPart: readonly Edit[][],
): Map<PDFObject, PDFRef> {
	const replaced = new Map<PDFObject, PDFRef>();
	parts.forEach((part, i) => {
		const partEdits = byPart[i] ?? [];
		if (partEdits.length > 0) {
			const newContent = applyEdits(part.bytes, partEdits);
			const original = doc.context.lookup(part.item);
			replaced.set(
				part.item,
				doc.context.register(
					original instanceof PDFStream
						? formStream(doc, original, newContent)
						: doc.context.flateStream(newContent),
				),
			);
		}
	});
	return replaced;
}

/**
 * Writes edits of the page content. Only the streams with an edit are
 * replaced; the others stay as they are. A placed signature (012) is its own
 * stream with a marker: when the page content was joined into one new stream,
 * the signature could no longer be moved or deleted after rewriting a line on
 * the same page (code review 2026-12-21). An edit across two streams (allowed,
 * but rare) joins the whole content into one stream as before.
 */
function writePageEdits(
	doc: PDFDocument,
	page: PDFPage,
	content: Uint8Array,
	parts: readonly ContentPart[] | null,
	edits: readonly Edit[],
): void {
	const byPart = parts === null ? null : editsByPart(parts, edits);
	const replaced =
		parts === null || byPart === null
			? null
			: editedStreams(doc, parts, byPart);
	const current = contentItems(doc, page);
	if (
		replaced === null ||
		[...replaced.keys()].some((item) => !current.includes(item))
	) {
		page.node.set(
			CONTENTS,
			doc.context.register(doc.context.flateStream(applyEdits(content, edits))),
		);
		return;
	}
	const items = current.map((item) => replaced.get(item) ?? item);
	const [only] = items;
	page.node.set(
		CONTENTS,
		items.length === 1 && only instanceof PDFRef
			? only
			: doc.context.obj(items),
	);
}

/**
 * Writes edits of a unit in place (the page, or the object under the same
 * reference). `parts` = the page's streams read before writing (for the page).
 */
function writeUnit(
	doc: PDFDocument,
	page: PDFPage,
	unit: ContentUnit,
	edits: readonly Edit[],
	parts: readonly ContentPart[] | null,
): void {
	if (edits.length === 0) {
		return;
	}
	if (unit.form === null) {
		writePageEdits(doc, page, unit.content, parts, edits);
	} else {
		doc.context.assign(
			unit.form.ref,
			formStream(doc, unit.form.stream, applyEdits(unit.content, edits)),
		);
	}
}

/**
 * A copy of the resources: its own dictionary and its own Font/XObject, so
 * that adding a font or an object copy doesn't change the original. The rest
 * (images, graphics states) is only referenced.
 */
function cloneResources(
	doc: PDFDocument,
	resources: PDFDict | undefined,
): PDFDict {
	const copy = doc.context.obj({});
	for (const [key, value] of resources?.entries() ?? []) {
		copy.set(key, value);
	}
	for (const key of ["Font", "XObject"]) {
		const inner = dictIn(resources, key);
		if (inner !== undefined) {
			const innerCopy = doc.context.obj({});
			for (const [name, value] of inner.entries()) {
				innerCopy.set(name, value);
			}
			copy.set(PDFName.of(key), innerCopy);
		}
	}
	return copy;
}

/** Redirects one Do operation to another object name. */
function redirect(call: Operation, name: string): Edit {
	return { start: call.start, end: call.end, text: `/${name} Do` };
}

/** Nested objects from the page down to the edited unit. */
function chainOf(unit: ContentUnit): ContentUnit[] {
	const chain: ContentUnit[] = [];
	for (let u: ContentUnit = unit; u.form !== null; u = u.form.parent) {
		chain.unshift(u);
	}
	return chain;
}

/**
 * Writes the edits of the contents around `unit`, up to the page. They are all
 * drawn only once: a shared object is copied together with those in it.
 */
function writeAround(
	doc: PDFDocument,
	page: PDFPage,
	unit: ContentUnit,
	edits: UnitEdits,
): void {
	for (let form = unit.form; form !== null; form = form.parent.form) {
		const { parent } = form;
		const parts =
			parent.form === null ? contentParts(doc, page, parent.content) : null;
		writeUnit(doc, page, parent, edits.get(parent) ?? [], parts);
	}
}

/** An edit directly in the page content. */
function pageTarget(
	doc: PDFDocument,
	page: PDFPage,
	unit: ContentUnit,
): WriteTarget {
	const parts = contentParts(doc, page, unit.content);
	return {
		addFont: (fontRef) =>
			page.node.newFontDictionary("Noto", fontRef).decodeText(),
		commit: (edits) => writeUnit(doc, page, unit, edits.get(unit) ?? [], parts),
	};
}

/** An edit in an object drawn only once — written in place. */
function inPlaceTarget(
	doc: PDFDocument,
	page: PDFPage,
	unit: ContentUnit,
	form: FormPlace,
): WriteTarget {
	return {
		addFont: (fontRef) => {
			let resources = unit.resources;
			if (resources === undefined) {
				resources = doc.context.obj({});
				form.stream.dict.set(PDFName.of("Resources"), resources);
			}
			// An object without its own resources uses its parent's — the font is added
			// there; the new name affects nothing else.
			return addFontTo(doc, resources, fontRef);
		},
		commit: (edits) => {
			writeUnit(doc, page, unit, edits.get(unit) ?? [], null);
			writeAround(doc, page, unit, edits);
		},
	};
}

/**
 * An edit in a shared object: the objects from the topmost shared one down to
 * the edited one are copied; the parent of the topmost copied one (the page or
 * an object drawn only once) is edited in place — its Do operation points to
 * the copy.
 */
function copyTarget(
	doc: PDFDocument,
	page: PDFPage,
	chain: readonly ContentUnit[],
	first: number,
): WriteTarget | null {
	const copied = chain.slice(first);
	const top = copied[0]?.form;
	if (top === undefined || top === null) {
		return null;
	}
	const resources = copied.map((unit) => cloneResources(doc, unit.resources));
	const refs = copied.map(() => doc.context.nextRef());
	// The name of each copy in its parent's resources (for the topmost parent in
	// its real resources, for the others in the copy of the parent's resources).
	const parentResources = [top.parent.resources, ...resources.slice(0, -1)];
	const names: string[] = [];
	for (const [i, parent] of parentResources.entries()) {
		const ref = refs[i];
		if (parent === undefined || ref === undefined) {
			return null;
		}
		const xObjects = subDict(doc, parent, "XObject");
		const name = freeName(xObjects, "Fm");
		xObjects.set(PDFName.of(name), ref);
		names.push(name);
	}
	const leafResources = resources.at(-1);
	if (leafResources === undefined) {
		return null;
	}
	const parentParts =
		top.parent.form === null
			? contentParts(doc, page, top.parent.content)
			: null;
	return {
		addFont: (fontRef) => addFontTo(doc, leafResources, fontRef),
		commit: (edits) => {
			copied.forEach((unit, i) => {
				const form = unit.form;
				const ref = refs[i];
				const ownResources = resources[i];
				if (form === null || ref === undefined || ownResources === undefined) {
					return;
				}
				const child = copied[i + 1]?.form;
				const childName = names[i + 1];
				const unitEdits = [...(edits.get(unit) ?? [])];
				if (child !== undefined && child !== null && childName !== undefined) {
					unitEdits.push(redirect(child.call, childName));
				}
				const newContent = applyEdits(unit.content, unitEdits);
				doc.context.assign(
					ref,
					formStream(doc, form.stream, newContent, ownResources),
				);
			});
			const topName = names[0] ?? "";
			writeUnit(
				doc,
				page,
				top.parent,
				[...(edits.get(top.parent) ?? []), redirect(top.call, topName)],
				parentParts,
			);
			writeAround(doc, page, top.parent, edits);
		},
	};
}

/**
 * Prepares writing into a content unit. null = writing can't be done safely
 * (e.g. the object's parent has no resources to add the copy to).
 */
export function prepareWrite(
	doc: PDFDocument,
	page: PDFPage,
	unit: ContentUnit,
): WriteTarget | null {
	const form = unit.form;
	if (form === null) {
		return pageTarget(doc, page, unit);
	}
	const chain = chainOf(unit);
	const uses = formUseCounts(doc);
	const firstShared = chain.findIndex(
		(u) => u.form !== null && (uses.get(u.form.ref) ?? 0) > 1,
	);
	return firstShared === -1
		? inPlaceTarget(doc, page, unit, form)
		: copyTarget(doc, page, chain, firstShared);
}
