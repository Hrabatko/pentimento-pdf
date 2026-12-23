// The document's structure (ISO 32000-1, 14.7): a tree of headings, paragraphs,
// tables and pictures for reading aloud, kept outside the pages. Its parts carry
// titles, descriptions and whole texts, and refer to pictures, so a deleted page
// would stay readable there (finding Z-032).
import {
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFName,
	PDFNull,
	type PDFObject,
	PDFRef,
} from "@cantoo/pdf-lib";
import { dictIn } from "./text/fonts.ts";

const name = (text: string): PDFName => PDFName.of(text);

/** Descriptions of everything in an element; wrong once a part of it is gone. */
const DESCRIPTIONS = ["ActualText", "Alt", "E"].map(name);

interface Element {
	readonly dict: PDFDict;
	/** null = written directly in the element around it. */
	readonly ref: PDFRef | null;
	/** The page its marked texts lie on, when they don't say themselves. */
	readonly page: PDFObject | undefined;
	readonly parent: Element | null;
	/** What stays in it: texts and pictures of the kept pages, and elements. */
	readonly kids: Array<PDFObject | Element>;
	/** Some of its content was on a missing page. */
	lost: boolean;
	/** Some of its content is on a kept page. */
	left: boolean;
	removed: boolean;
}

const isElement = (kid: PDFObject | Element): kid is Element => "kids" in kid;

/** Items of a list; a single one may be written without the list. */
function itemsOf(dict: PDFDict, key: string): readonly PDFObject[] {
	const value = dict.lookup(name(key));
	if (value instanceof PDFArray) {
		return value.asArray();
	}
	// As written: a reference must stay a reference.
	const single = dict.get(name(key));
	return single === undefined ? [] : [single];
}

/**
 * Article threads (12.4.3): the way of reading a text over more pages, with a
 * title. One that lay only on missing pages is removed.
 */
export function removeThreadsOfMissingPages(doc: PDFDocument): void {
	const threads = doc.catalog.lookup(name("Threads"));
	if (!(threads instanceof PDFArray)) {
		return;
	}
	const pages = new Set<PDFObject>(doc.getPages().map((page) => page.ref));
	const isLeft = (thread: PDFObject | undefined): boolean => {
		const visited = new Set<PDFObject>();
		let part = thread instanceof PDFDict ? thread.lookup(name("F")) : undefined;
		while (part instanceof PDFDict && !visited.has(part)) {
			visited.add(part);
			const page = part.get(name("P"));
			if (page !== undefined && pages.has(page)) {
				return true;
			}
			part = part.lookup(name("N"));
		}
		return false;
	};
	const left = threads
		.asArray()
		.filter((thread) => isLeft(doc.context.lookup(thread)));
	if (left.length === 0) {
		doc.catalog.delete(name("Threads"));
	} else if (left.length < threads.size()) {
		doc.catalog.set(name("Threads"), doc.context.obj(left));
	}
}

class Structure {
	private readonly doc: PDFDocument;
	private readonly pages: ReadonlySet<PDFObject>;
	/** Every element after the one it lies in. */
	private readonly elements: Element[] = [];

	constructor(doc: PDFDocument) {
		this.doc = doc;
		this.pages = new Set(doc.getPages().map((page) => page.ref));
	}

	removeMissingPages(root: PDFDict): void {
		this.read(root);
		this.sumUp();
		if (!this.elements.some(({ lost }) => lost)) {
			return;
		}
		const removed = new Set<PDFObject>();
		for (const element of this.elements) {
			element.removed ||= element.parent?.removed === true;
			if (element.removed) {
				removed.add(element.dict);
			}
		}
		for (const element of this.elements) {
			if (!element.removed && element.lost) {
				this.reduce(element);
			}
		}
		this.cleanTree(dictIn(root, "ParentTree"), "Nums", removed);
		this.cleanTree(dictIn(root, "IDTree"), "Names", removed);
		for (const { ref } of this.elements.filter((each) => each.removed)) {
			if (ref !== null) {
				this.doc.context.delete(ref);
			}
		}
	}

	private isMissing(page: PDFObject | undefined): boolean {
		return page !== undefined && !this.pages.has(page);
	}

	/** Reads the tree without recursion: a damaged one may be very deep. */
	private read(root: PDFDict): void {
		const add = (
			dict: PDFDict,
			ref: PDFRef | null,
			parent: Element | null,
		): Element => {
			const element: Element = {
				dict,
				ref,
				page: dict.get(name("Pg")) ?? parent?.page,
				parent,
				kids: [],
				lost: false,
				left: false,
				removed: false,
			};
			this.elements.push(element);
			return element;
		};
		const visited = new Set<PDFObject>([root]);
		add(root, null, null);
		// The list grows while it is being read.
		for (const element of this.elements) {
			const items = itemsOf(element.dict, "K");
			if (items.length === 0 && element.dict.has(name("Pg"))) {
				// An empty element (such as a cell of a table) of a certain page.
				this.count(element, element.page);
			}
			for (const item of items) {
				const kid = this.doc.context.lookup(item);
				if (kid === undefined || visited.has(kid)) {
					continue;
				}
				if (!(kid instanceof PDFDict)) {
					this.addContent(element, item, element.page);
				} else if (isContent(kid)) {
					const page = kid.get(name("Pg")) ?? element.page;
					this.addContent(element, item, this.hasObject(kid) ? page : null);
				} else {
					visited.add(kid);
					const ref = item instanceof PDFRef ? item : null;
					element.kids.push(add(kid, ref, element));
				}
			}
		}
	}

	/** An annotation (a link, a form field) was deleted with its page. */
	private hasObject(content: PDFDict): boolean {
		const object = content.get(name("Obj"));
		return (
			object === undefined || this.doc.context.lookup(object) !== undefined
		);
	}

	/** `page` null = on no page of the document. */
	private addContent(
		element: Element,
		content: PDFObject,
		page: PDFObject | null | undefined,
	): void {
		if (this.count(element, page)) {
			element.kids.push(content);
		}
	}

	private count(element: Element, page: PDFObject | null | undefined): boolean {
		const missing = page === null || this.isMissing(page);
		element.lost ||= missing;
		element.left ||= !missing;
		return !missing;
	}

	/** An element has what the elements in it have. */
	private sumUp(): void {
		for (const element of this.elements.toReversed()) {
			const { parent } = element;
			element.removed = parent !== null && element.lost && !element.left;
			if (parent !== null) {
				parent.lost ||= element.lost;
				parent.left ||= element.left;
			}
		}
	}

	private reduce({ dict, kids }: Element): void {
		const kept = kids.flatMap((kid) => {
			if (!isElement(kid)) {
				return [kid];
			}
			return kid.removed ? [] : [kid.ref ?? kid.dict];
		});
		const [first] = kept;
		if (first === undefined) {
			dict.delete(name("K"));
		} else {
			dict.set(
				name("K"),
				kept.length === 1 ? first : this.doc.context.obj(kept),
			);
		}
		if (this.isMissing(dict.get(name("Pg")))) {
			dict.delete(name("Pg"));
		}
		for (const key of DESCRIPTIONS) {
			dict.delete(key);
		}
	}

	/** Removes the elements from a tree of numbers or names (7.9.6, 7.9.7). */
	private cleanTree(
		tree: PDFDict | undefined,
		pairsKey: string,
		removed: ReadonlySet<PDFObject>,
	): void {
		const isRemoved = (value: PDFObject): boolean => {
			const object = this.doc.context.lookup(value);
			return object !== undefined && removed.has(object);
		};
		const nodes: Array<PDFObject | undefined> = [tree];
		const visited = new Set<PDFObject>();
		while (nodes.length > 0) {
			const node = this.doc.context.lookup(nodes.pop());
			if (!(node instanceof PDFDict) || visited.has(node)) {
				continue;
			}
			visited.add(node);
			for (const kid of itemsOf(node, "Kids")) {
				nodes.push(kid);
			}
			const pairs = itemsOf(node, pairsKey);
			const kept: PDFObject[] = [];
			for (let i = 0; i + 1 < pairs.length; i += 2) {
				const [key, value] = [pairs[i], pairs[i + 1]];
				const list = this.doc.context.lookup(value);
				if (list instanceof PDFArray) {
					// The place in the list is the number of the marked text.
					for (const [place, item] of list.asArray().entries()) {
						if (isRemoved(item)) {
							list.set(place, PDFNull);
						}
					}
				}
				const empty =
					list instanceof PDFArray &&
					list.asArray().every((item) => item === PDFNull);
				if (key && value && !empty && !isRemoved(value)) {
					kept.push(key, value);
				}
			}
			if (kept.length < pairs.length) {
				node.set(name(pairsKey), this.doc.context.obj(kept));
			}
		}
	}
}

/** A reference to a marked text (MCR) or to an object, not an element. */
function isContent(dict: PDFDict): boolean {
	return dict.has(name("MCID")) || dict.has(name("Obj"));
}

/**
 * Removes from the document's structure what belongs to pages that aren't in
 * the document any more, with its descriptions.
 */
export function removeStructureOfMissingPages(doc: PDFDocument): void {
	const root = dictIn(doc.catalog, "StructTreeRoot");
	if (root !== undefined) {
		new Structure(doc).removeMissingPages(root);
	}
}
