// Number trees (ISO 32000-1, 7.9.7): values found by a number, kept in one list
// or divided into more of them.
import {
	PDFArray,
	PDFDict,
	PDFName,
	PDFNumber,
	type PDFObject,
} from "@cantoo/pdf-lib";

/** The numbers in the tree with their values, in no particular order. */
export function* numberTreeEntries(
	tree: PDFDict,
): Generator<readonly [number, PDFObject | undefined]> {
	const nodes: PDFObject[] = [tree];
	// A damaged tree may go round in a circle.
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
				if (key instanceof PDFNumber) {
					yield [key.asNumber(), pairs.lookup(i + 1)];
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
}
