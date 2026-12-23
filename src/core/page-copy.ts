// Copying pages into another document (003, 004). pdf-lib's copyPages copies
// everything a page refers to, so a link to another page or a form field takes
// along pages and values the user didn't choose. They aren't shown anywhere,
// but they can be read from the file (code review 2026-12-23). Here only the
// chosen pages are copied, and links between them lead to the copies.
import {
	PDFArray,
	PDFCatalog,
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	PDFNull,
	PDFNumber,
	type PDFObject,
	PDFPage,
	PDFPageLeaf,
	PDFPageTree,
	PDFRef,
	PDFStream,
	PDFString,
} from "@cantoo/pdf-lib";
import { annotationRefs, fieldParents, isField } from "./form-fields.ts";
import { keepInherited } from "./page-attributes.ts";
import { keepUsedResources } from "./unused-resources.ts";

const name = (text: string): PDFName => PDFName.of(text);

/**
 * Entries of a page that mean nothing without the rest of its document: the
 * group of pages, article threads and the number in the document's structure.
 */
const LEFT_OUT_OF_PAGE = ["Parent", "B", "StructParents"].map(name);

class PageCopier {
	private readonly source: PDFDocument;
	private readonly target: PDFDocument;
	/** Objects already copied (or waiting for it) and their new references. */
	private readonly copies = new Map<PDFRef, PDFRef>();
	/** Annotations and form fields that belong to the chosen pages. */
	private readonly kept = new Set<PDFRef>();
	private readonly pending: Array<readonly [PDFObject, PDFRef]> = [];
	private destinations: Map<string, PDFObject> | null = null;

	constructor(source: PDFDocument, target: PDFDocument) {
		this.source = source;
		this.target = target;
	}

	copy(indices: readonly number[]): PDFPage[] {
		const pages = indices.map((index) => this.source.getPage(index));
		keepUsedResources(this.source, pages);
		for (const page of pages) {
			// A page chosen twice: links lead to its first copy.
			if (!this.copies.has(page.ref)) {
				this.copies.set(page.ref, this.target.context.nextRef());
			}
			for (const ref of annotationRefs(page)) {
				this.kept.add(ref);
				for (const parent of fieldParents(this.source.context, ref)) {
					this.kept.add(parent);
				}
			}
		}
		const used = new Set<PDFRef>();
		return pages.map((page) => {
			const first = this.copies.get(page.ref);
			const ref =
				first === undefined || used.has(first)
					? this.target.context.nextRef()
					: first;
			used.add(ref);
			const node = this.copyPage(page.node);
			this.target.context.assign(ref, node);
			this.copyPending();
			return PDFPage.of(node, ref, this.target);
		});
	}

	private copyPage(original: PDFPageLeaf): PDFPageLeaf {
		// The clone still belongs to the source, so that it can look up its group.
		const own = original.clone();
		keepInherited(own);
		const page = own.clone(this.target.context);
		for (const key of LEFT_OUT_OF_PAGE) {
			page.delete(key);
		}
		this.copyEntries(page);
		return page;
	}

	private copyPending(): void {
		for (
			let next = this.pending.pop();
			next !== undefined;
			next = this.pending.pop()
		) {
			const [original, ref] = next;
			const copy = this.copyValue(original);
			if (copy !== null) {
				this.target.context.assign(ref, copy);
			}
		}
	}

	/** Replaces the entries of a cloned dictionary by their copies. */
	private copyEntries(dict: PDFDict): void {
		// Found out first: copying the entries changes the dictionary.
		const goTo = isGoTo(dict);
		const link = dict.get(name("Subtype")) === name("Link");
		const field = isField(dict);
		for (const [key, value] of dict.entries()) {
			let copy: PDFObject | null;
			if ((link && key === name("Dest")) || (goTo && key === name("D"))) {
				copy = this.copyDestination(value);
			} else if (goTo && key === name("SD")) {
				// The same place given by the document's structure, which isn't copied.
				copy = null;
			} else if (field && key === name("Kids")) {
				copy = this.copyFieldParts(value);
			} else {
				copy = this.copyEntry(value);
			}
			if (copy === null) {
				dict.delete(key);
			} else {
				dict.set(key, copy);
			}
		}
	}

	private copyEntry(value: PDFObject): PDFObject | null {
		const target = this.source.context.lookup(value);
		if (
			target instanceof PDFDict &&
			isGoTo(target) &&
			this.copyDestination(target.get(name("D"))) === null
		) {
			// A jump to a page that isn't copied: without it the link does nothing.
			return null;
		}
		return this.copyValue(value);
	}

	/** Parts of a form field, without its parts on other pages. */
	private copyFieldParts(value: PDFObject): PDFObject {
		const parts = PDFArray.withContext(this.target.context);
		const original = this.source.context.lookup(value);
		if (original instanceof PDFArray) {
			for (const part of original.asArray()) {
				if (part instanceof PDFRef && this.kept.has(part)) {
					parts.push(this.copyRef(part) ?? PDFNull);
				}
			}
		}
		return parts;
	}

	/** null = the value isn't copied. */
	private copyValue(value: PDFObject): PDFObject | null {
		if (value instanceof PDFRef) {
			return this.copyRef(value);
		}
		if (value instanceof PDFDict) {
			const dict = value.clone(this.target.context);
			this.copyEntries(dict);
			return dict;
		}
		if (value instanceof PDFArray) {
			const array = PDFArray.withContext(this.target.context);
			for (const item of value.asArray()) {
				const copy = this.copyValue(item);
				if (copy !== null) {
					array.push(copy);
				} else if (this.source.context.lookup(item) === undefined) {
					// A missing object reads as null; the others must keep their places.
					array.push(PDFNull);
				}
			}
			return array;
		}
		if (value instanceof PDFStream) {
			const stream = value.clone(this.target.context);
			if (stream instanceof PDFStream) {
				this.copyEntries(stream.dict);
			}
			return stream;
		}
		return value.clone(this.target.context);
	}

	private copyRef(ref: PDFRef): PDFRef | null {
		const done = this.copies.get(ref);
		if (done !== undefined) {
			return done;
		}
		const object = this.source.context.lookup(ref);
		if (object === undefined || this.belongsElsewhere(ref, object)) {
			return null;
		}
		const copy = this.target.context.nextRef();
		this.copies.set(ref, copy);
		this.pending.push([object, copy]);
		return copy;
	}

	/** Other pages, their annotations and fields, and the document around them. */
	private belongsElsewhere(ref: PDFRef, object: PDFObject): boolean {
		if (!(object instanceof PDFDict) || this.kept.has(ref)) {
			return false;
		}
		if (
			object instanceof PDFPageLeaf ||
			object instanceof PDFPageTree ||
			object instanceof PDFCatalog
		) {
			return true;
		}
		const type = object.get(name("Type"));
		if (type === name("StructElem") || type === name("StructTreeRoot")) {
			return true;
		}
		const subtype = object.get(name("Subtype"));
		const isAnnotation = subtype !== undefined && object.has(name("Rect"));
		// The window of a note may be missing from the page's list of annotations.
		return isField(object) || (isAnnotation && subtype !== name("Popup"));
	}

	/** The place a link leads to, on the copied page; null = that page isn't copied. */
	private copyDestination(value: PDFObject | undefined): PDFArray | null {
		const place = this.findDestination(value);
		const [page, ...position] = place?.asArray() ?? [];
		// Some programs write the number of the page instead of a reference.
		const ref =
			page instanceof PDFNumber
				? this.source.getPages()[page.asNumber()]?.ref
				: page;
		const copy = ref instanceof PDFRef ? this.copies.get(ref) : undefined;
		if (
			copy === undefined ||
			!(this.source.context.lookup(ref) instanceof PDFPageLeaf)
		) {
			return null;
		}
		const destination = PDFArray.withContext(this.target.context);
		destination.push(copy);
		for (const item of position) {
			destination.push(this.copyValue(item) ?? PDFNull);
		}
		return destination;
	}

	/** A destination may be given by a name kept in the document's lists. */
	private findDestination(value: PDFObject | undefined): PDFArray | null {
		const { context } = this.source;
		let found = value === undefined ? undefined : context.lookup(value);
		const text = nameText(found);
		if (text !== null) {
			this.destinations ??= namedDestinations(this.source);
			found = context.lookup(this.destinations.get(text) ?? value);
		}
		if (found instanceof PDFDict) {
			found = found.lookup(name("D"));
		}
		return found instanceof PDFArray ? found : null;
	}
}

function isGoTo(dict: PDFDict): boolean {
	return dict.get(name("S")) === name("GoTo");
}

function nameText(value: PDFObject | undefined): string | null {
	if (value instanceof PDFName) {
		return value.decodeText();
	}
	return value instanceof PDFString || value instanceof PDFHexString
		? value.decodeText()
		: null;
}

/** Named destinations: the older dictionary and the tree of names (12.3.2.3). */
function namedDestinations(doc: PDFDocument): Map<string, PDFObject> {
	const found = new Map<string, PDFObject>();
	const { catalog } = doc;
	const older = catalog.lookup(name("Dests"));
	if (older instanceof PDFDict) {
		for (const [key, value] of older.entries()) {
			found.set(key.decodeText(), value);
		}
	}
	const names = catalog.lookup(name("Names"));
	const tree = names instanceof PDFDict ? names.get(name("Dests")) : undefined;
	const nodes: PDFObject[] = tree === undefined ? [] : [tree];
	const visited = new Set<PDFObject>();
	for (let node = nodes.pop(); node !== undefined; node = nodes.pop()) {
		const dict = doc.context.lookup(node);
		if (!(dict instanceof PDFDict) || visited.has(dict)) {
			continue;
		}
		visited.add(dict);
		const pairs = dict.lookup(name("Names"));
		if (pairs instanceof PDFArray) {
			for (let i = 0; i + 1 < pairs.size(); i += 2) {
				const key = nameText(pairs.lookup(i));
				if (key !== null) {
					found.set(key, pairs.get(i + 1));
				}
			}
		}
		const kids = dict.lookup(name("Kids"));
		if (kids instanceof PDFArray) {
			for (const kid of kids.asArray()) {
				nodes.push(kid);
			}
		}
	}
	return found;
}

/**
 * Copies the pages into `target` without inserting them. Nothing that belongs
 * to other pages of `source` comes along. Lists of what the pages draw are
 * reduced in `source` too, so it must not be saved afterwards.
 */
export function copyPages(
	source: PDFDocument,
	target: PDFDocument,
	indices: readonly number[],
): PDFPage[] {
	return new PageCopier(source, target).copy(indices);
}
