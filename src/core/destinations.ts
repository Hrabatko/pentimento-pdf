// Places in the document that links and bookmarks lead to (ISO 32000-1, 12.3.2):
// written directly, or under a name kept in the document's lists.
import {
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	PDFNumber,
	type PDFObject,
	PDFRef,
	PDFString,
} from "@cantoo/pdf-lib";

const name = (text: string): PDFName => PDFName.of(text);

export function isGoTo(dict: PDFDict): boolean {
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

/** One list of named destinations. */
export interface NamedList {
	readonly entries: ReadonlyArray<readonly [string, PDFObject]>;
	/** Leaves out the entries with these destinations. */
	remove(values: ReadonlySet<PDFObject>): void;
}

/** The older dictionary and the leaves of the tree of names (12.3.2.3). */
export function namedLists(doc: PDFDocument): NamedList[] {
	const lists: NamedList[] = [];
	const { catalog } = doc;
	const older = catalog.lookup(name("Dests"));
	if (older instanceof PDFDict) {
		lists.push({
			entries: older
				.entries()
				.map(([key, value]) => [key.decodeText(), value] as const),
			remove: (values) => {
				for (const [key, value] of older.entries()) {
					if (values.has(value)) {
						older.delete(key);
					}
				}
			},
		});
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
			lists.push(leafList(dict, pairs));
		}
		const kids = dict.lookup(name("Kids"));
		if (kids instanceof PDFArray) {
			for (const kid of kids.asArray()) {
				nodes.push(kid);
			}
		}
	}
	return lists;
}

/** A leaf of the tree: a name and its destination in turns. */
function leafList(leaf: PDFDict, pairs: PDFArray): NamedList {
	const entries: Array<readonly [string, PDFObject]> = [];
	for (let i = 0; i + 1 < pairs.size(); i += 2) {
		const key = nameText(pairs.lookup(i));
		if (key !== null) {
			entries.push([key, pairs.get(i + 1)]);
		}
	}
	return {
		entries,
		remove: (values) => {
			const kept = PDFArray.withContext(leaf.context);
			for (let i = 0; i + 1 < pairs.size(); i += 2) {
				if (!values.has(pairs.get(i + 1))) {
					kept.push(pairs.get(i));
					kept.push(pairs.get(i + 1));
				}
			}
			if (kept.size() < pairs.size()) {
				leaf.set(name("Names"), kept);
			}
		},
	};
}

export class Destinations {
	private readonly doc: PDFDocument;
	private named: Map<string, PDFObject> | null = null;

	constructor(doc: PDFDocument) {
		this.doc = doc;
	}

	/** The page and the place on it; null = it can't be found. */
	find(value: PDFObject | undefined): PDFArray | null {
		const { context } = this.doc;
		let found = value === undefined ? undefined : context.lookup(value);
		const text = nameText(found);
		if (text !== null) {
			this.named ??= new Map(
				namedLists(this.doc).flatMap(({ entries }) => entries),
			);
			found = context.lookup(this.named.get(text) ?? value);
		}
		if (found instanceof PDFDict) {
			found = found.lookup(name("D"));
		}
		return found instanceof PDFArray ? found : null;
	}

	/** The page of a place; null = it isn't given. It may be missing. */
	pageRef(place: PDFArray | null): PDFRef | null {
		const page = place?.asArray()[0];
		// Some programs write the number of the page instead of a reference.
		const ref =
			page instanceof PDFNumber
				? this.doc.getPages()[page.asNumber()]?.ref
				: page;
		return ref instanceof PDFRef ? ref : null;
	}
}
