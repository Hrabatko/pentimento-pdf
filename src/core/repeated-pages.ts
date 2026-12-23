// A page listed twice in a document's pages. The format forbids it, but such
// files exist and readers show the page twice. Deleting or moving one of them
// would damage the other, because it is the same object (finding Z-027).
import {
	PDFArray,
	type PDFDocument,
	PDFName,
	PDFPageLeaf,
	PDFPageTree,
	PDFRef,
} from "@cantoo/pdf-lib";
import { keepInherited } from "./page-attributes.ts";

const KIDS = PDFName.of("Kids");
const PARENT = PDFName.of("Parent");

/**
 * Gives every repeated page (or group of pages) its own object; true = there
 * was one. Contents, fonts and annotations stay common. The document must be
 * saved and loaded again before editing.
 */
export function separateRepeatedPages(doc: PDFDocument): boolean {
	const { context, catalog } = doc;
	const seen = new Set<PDFRef>();
	let found = false;
	const ownCopy = (node: PDFPageTree | PDFPageLeaf): PDFRef => {
		if (node instanceof PDFPageLeaf) {
			const page = node.clone();
			keepInherited(page);
			return context.register(page);
		}
		const group = PDFPageTree.fromMapWithContext(
			new Map(node.entries()),
			context,
		);
		const kids = PDFArray.withContext(context);
		for (const kid of node.Kids().asArray()) {
			kids.push(kid);
		}
		group.set(KIDS, kids);
		return context.register(group);
	};
	const groups: Array<readonly [PDFPageTree, PDFRef | undefined]> = [
		[catalog.Pages(), pagesRef(doc)],
	];
	for (const [group, groupRef] of groups) {
		const kids = group.Kids();
		for (let i = 0; i < kids.size(); i++) {
			let ref = kids.get(i);
			let node = context.lookup(ref);
			if (
				!(ref instanceof PDFRef) ||
				!(node instanceof PDFPageTree || node instanceof PDFPageLeaf)
			) {
				continue;
			}
			if (seen.has(ref)) {
				found = true;
				ref = ownCopy(node);
				kids.set(i, ref);
				node = context.lookup(ref);
				if (groupRef !== undefined && node instanceof PDFPageTree) {
					node.set(PARENT, groupRef);
				} else if (groupRef !== undefined && node instanceof PDFPageLeaf) {
					node.setParent(groupRef);
				}
			}
			if (ref instanceof PDFRef) {
				seen.add(ref);
				if (node instanceof PDFPageTree) {
					groups.push([node, ref]);
				}
			}
		}
	}
	return found;
}

function pagesRef(doc: PDFDocument): PDFRef | undefined {
	const ref = doc.catalog.get(PDFName.of("Pages"));
	return ref instanceof PDFRef ? ref : undefined;
}
