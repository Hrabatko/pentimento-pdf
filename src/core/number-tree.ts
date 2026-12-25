// Number trees and name trees (ISO 32000-1, 7.9.6 and 7.9.7): values found by a
// number or by a name, kept in one list or divided into more of them.
import {
	PDFArray,
	PDFDict,
	PDFName,
	PDFNumber,
	type PDFObject,
} from "@cantoo/pdf-lib";

/** Keys in the tree with their values, in no particular order. */
export function* treeEntries(
	tree: PDFDict,
	kind: "Nums" | "Names",
): Generator<readonly [PDFObject | undefined, PDFObject]> {
	const nodes: PDFObject[] = [tree];
	// A damaged tree may go round in a circle.
	const visited = new Set<PDFObject>();
	for (let node = nodes.pop(); node !== undefined; node = nodes.pop()) {
		if (!(node instanceof PDFDict) || visited.has(node)) {
			continue;
		}
		visited.add(node);
		const pairs = node.lookup(PDFName.of(kind));
		if (pairs instanceof PDFArray) {
			for (let i = 0; i + 1 < pairs.size(); i += 2) {
				yield [pairs.lookup(i), pairs.get(i + 1)];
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
}

/** The numbers in the tree with their values, in no particular order. */
export function* numberTreeEntries(
	tree: PDFDict,
): Generator<readonly [number, PDFObject | undefined]> {
	for (const [key, value] of treeEntries(tree, "Nums")) {
		if (key instanceof PDFNumber) {
			yield [key.asNumber(), tree.context.lookup(value)];
		}
	}
}
