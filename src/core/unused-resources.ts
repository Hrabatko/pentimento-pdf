// Lists of what pages draw (resources: images, nested objects, patterns, fonts;
// ISO 32000-1, 7.8.3). Some programs write one list for the whole document, so
// every page refers also to what only the other pages draw. A deleted or left
// out page would stay readable in the file that way (finding Z-032). Here each
// page and each nested object gets a list of its own, only with what its
// content names.
//
// Safety comes before thoroughness: a name counts as used when it is anywhere
// in the content, even in a text or in image data, and when some content can't
// be read, its list stays whole.
import {
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFName,
	type PDFObject,
	type PDFPage,
	type PDFPageLeaf,
	PDFPageTree,
	PDFStream,
} from "@cantoo/pdf-lib";
import { latin1 } from "./text/content-stream.ts";
import { dictIn, streamBytes } from "./text/fonts.ts";

const name = (text: string): PDFName => PDFName.of(text);
const RESOURCES = name("Resources");

/**
 * Kinds of resources a content can use only by their name. Colour spaces
 * aren't among them: the default ones apply without being named (8.6.5.6), and
 * they hold no drawing.
 */
const NAMED_KINDS = [
	"XObject",
	"Pattern",
	"Font",
	"ExtGState",
	"Properties",
	"Shading",
];

const SLASH = 0x2f;
/** White space and delimiters (7.2.2). */
const ENDS_NAME = new Set(
	[..."\0\t\n\f\r ()<>[]{}/%"].map((character) => character.charCodeAt(0)),
);

/** "#41" and "A" are the same name; both sides are compared like this. */
function plainName(written: string): string {
	let text = written;
	for (;;) {
		const decoded = text.replace(/#([\da-f]{2})/gi, (_, code: string) =>
			String.fromCharCode(Number.parseInt(code, 16)),
		);
		if (decoded === text) {
			return text;
		}
		text = decoded;
	}
}

function addNames(bytes: Uint8Array, names: Set<string>): void {
	for (
		let start = bytes.indexOf(SLASH);
		start >= 0;
		start = bytes.indexOf(SLASH, start + 1)
	) {
		let end = start + 1;
		while (end < bytes.length && !ENDS_NAME.has(bytes[end] ?? 0)) {
			end++;
		}
		names.add(plainName(latin1(bytes.subarray(start + 1, end))));
	}
}

/** The page or nested object a list belongs to. */
interface Owner {
	readonly dict: PDFDict;
	readonly resources: PDFDict;
	/** Names in its content; null = it can't be read. */
	readonly names: ReadonlySet<string> | null;
}

/** Goes through everything the pages draw and finds out what each list is for. */
class UsedResources {
	private readonly doc: PDFDocument;
	readonly owners = new Map<PDFDict, Owner>();
	/**
	 * Names used by objects without a list of their own. Old documents have
	 * them; readers look the names up in the list of the object around or of the
	 * page, so they count as used everywhere.
	 */
	readonly shared = new Set<string>();
	/** Some object without its own list can't be read: anything may be used. */
	unclear = false;
	private readonly reached = new Set<PDFObject>();
	private readonly pending: PDFObject[] = [];

	constructor(doc: PDFDocument) {
		this.doc = doc;
	}

	collect(pages: readonly PDFPage[]): void {
		// A shared name may lead to more objects, and those to more shared names.
		let known: number;
		do {
			known = this.shared.size;
			this.reached.clear();
			this.follow(pages);
		} while (this.shared.size > known);
	}

	private follow(pages: readonly PDFPage[]): void {
		for (const { node } of pages) {
			const resources = listHolder(node)?.lookup(RESOURCES);
			if (resources instanceof PDFDict) {
				this.addOwner(node, resources, contentsOf(node));
			}
			this.addAppearances(node);
		}
		for (
			let value = this.pending.pop();
			value !== undefined;
			value = this.pending.pop()
		) {
			this.addDrawn(value);
		}
	}

	private addOwner(
		dict: PDFDict,
		resources: PDFDict,
		contents: readonly PDFObject[],
	): void {
		if (this.reached.has(dict)) {
			return;
		}
		this.reached.add(dict);
		const names = this.owners.has(dict)
			? (this.owners.get(dict)?.names ?? null)
			: this.namesIn(contents);
		const owner = { dict, resources, names };
		this.owners.set(dict, owner);
		for (const kind of NAMED_KINDS) {
			for (const [key, value] of dictIn(resources, kind)?.entries() ?? []) {
				if (this.uses(owner, key)) {
					this.pending.push(value);
				}
			}
		}
	}

	uses({ names }: Owner, key: PDFName): boolean {
		const plain = plainName(key.asString().slice(1));
		return names === null || names.has(plain) || this.shared.has(plain);
	}

	private namesIn(contents: readonly PDFObject[]): Set<string> | null {
		const names = new Set<string>();
		for (const content of contents) {
			// A missing object draws nothing.
			if (this.doc.context.lookup(content) !== undefined) {
				const bytes = streamBytes(this.doc, content);
				if (bytes === undefined) {
					return null;
				}
				addNames(bytes, names);
			}
		}
		return names;
	}

	/** Pictures of the page's annotations: one, or one for each state. */
	private addAppearances(page: PDFPageLeaf): void {
		const annotations = page.lookup(name("Annots"));
		if (!(annotations instanceof PDFArray)) {
			return;
		}
		for (let i = 0; i < annotations.size(); i++) {
			const annotation = annotations.lookup(i);
			const appearances =
				annotation instanceof PDFDict ? dictIn(annotation, "AP") : undefined;
			for (const appearance of appearances?.values() ?? []) {
				const states = this.doc.context.lookup(appearance);
				if (states instanceof PDFDict) {
					for (const state of states.values()) {
						this.pending.push(state);
					}
				} else {
					this.pending.push(appearance);
				}
			}
		}
	}

	/** An item of a list: finds contents in it that use lists too. */
	private addDrawn(value: PDFObject): void {
		const object = this.doc.context.lookup(value);
		if (object instanceof PDFStream) {
			if (object.dict.lookup(name("Subtype")) !== name("Image")) {
				this.addContents(object.dict, [object]);
			}
		} else if (object instanceof PDFDict && !this.reached.has(object)) {
			const glyphs = dictIn(object, "CharProcs");
			if (glyphs !== undefined) {
				// A font whose characters are drawings (Type 3).
				this.addContents(object, glyphs.values());
				return;
			}
			this.reached.add(object);
			// A graphics state may bring a mask and a font, a pattern a state.
			const font = object.lookup(name("Font"));
			this.pending.push(
				...[
					dictIn(object, "SMask")?.get(name("G")),
					font instanceof PDFArray ? font.asArray()[0] : undefined,
					object.get(name("ExtGState")),
				].filter((item) => item !== undefined),
			);
		}
	}

	private addContents(dict: PDFDict, contents: readonly PDFObject[]): void {
		const resources = dictIn(dict, "Resources");
		if (resources !== undefined) {
			this.addOwner(dict, resources, contents);
		} else if (!this.reached.has(dict)) {
			this.reached.add(dict);
			const names = this.namesIn(contents);
			this.unclear ||= names === null;
			for (const used of names ?? []) {
				this.shared.add(used);
			}
		}
	}
}

/** The page itself or the nearest group with a list the page takes over. */
function listHolder(page: PDFPageLeaf): PDFDict | undefined {
	const visited = new Set<PDFObject>();
	let holder: PDFObject | undefined = page;
	while (holder instanceof PDFDict && !visited.has(holder)) {
		if (holder.has(RESOURCES)) {
			return holder;
		}
		visited.add(holder);
		holder = holder.lookup(name("Parent"));
	}
	return undefined;
}

function contentsOf(page: PDFPageLeaf): readonly PDFObject[] {
	const contents = page.lookup(name("Contents"));
	return contents instanceof PDFArray
		? contents.asArray()
		: contents === undefined
			? []
			: [contents];
}

/** The list without unused items; null = everything in it is used. */
function reduced(owner: Owner, used: UsedResources): PDFDict | null {
	const { resources } = owner;
	const { context } = resources;
	let result: PDFDict | null = null;
	for (const kind of NAMED_KINDS) {
		const list = dictIn(resources, kind);
		const unused = list?.keys().filter((key) => !used.uses(owner, key)) ?? [];
		if (list !== undefined && unused.length > 0) {
			// Copies: the original lists belong to others too.
			const kept = list.clone(context);
			for (const key of unused) {
				kept.delete(key);
			}
			result ??= resources.clone(context);
			result.set(name(kind), kept);
		}
	}
	return result;
}

/**
 * Lists kept in groups of pages (7.7.3.4) that no page takes over any more;
 * they would hold the original items in the document.
 */
function removeUnusedGroupLists(doc: PDFDocument): void {
	const needed = new Set(doc.getPages().map(({ node }) => listHolder(node)));
	for (const [, object] of doc.context.enumerateIndirectObjects()) {
		if (object instanceof PDFPageTree && !needed.has(object)) {
			object.delete(RESOURCES);
		}
	}
}

/**
 * Leaves in the lists of the pages, and of the objects they draw, only what is
 * used. Lists of pages that aren't given don't change.
 */
export function keepUsedResources(
	doc: PDFDocument,
	pages: readonly PDFPage[],
): void {
	const used = new UsedResources(doc);
	used.collect(pages);
	if (used.unclear) {
		return;
	}
	for (const owner of used.owners.values()) {
		const list = reduced(owner, used);
		if (list !== null) {
			owner.dict.set(RESOURCES, list);
		}
	}
	if (pages.length === doc.getPageCount()) {
		removeUnusedGroupLists(doc);
	}
}
