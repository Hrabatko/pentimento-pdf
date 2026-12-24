// Labels of pages (ISO 32000-1, 12.4.2): a document may number its pages i, ii,
// 1, 2, A-1. They are written as ranges by the order of pages, so after deleting
// or moving a page a reader would show them at other pages (finding Z-045). The
// app itself doesn't show them. A page keeps its label wherever it goes: that is
// the number printed on it and used in the table of contents.
import {
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	PDFNumber,
	type PDFObject,
	PDFString,
} from "@cantoo/pdf-lib";
import { numberTreeEntries } from "./number-tree.ts";
import { dictIn } from "./text/fonts.ts";

const name = (text: string): PDFName => PDFName.of(text);

export interface PageLabel {
	/** The way of numbering (D, R, r, A, a); null = no number. */
	readonly style: string | null;
	readonly prefix: string;
	readonly number: number;
}

/** What a reader shows for a page without a label: nothing. */
export const NO_LABEL: PageLabel = { style: null, prefix: "", number: 1 };

function readRange(value: PDFObject | undefined): PageLabel {
	if (!(value instanceof PDFDict)) {
		return NO_LABEL;
	}
	const style = value.lookup(name("S"));
	const prefix = value.lookup(name("P"));
	const start = value.lookup(name("St"));
	return {
		style: style instanceof PDFName ? style.decodeText() : null,
		prefix:
			prefix instanceof PDFString || prefix instanceof PDFHexString
				? prefix.decodeText()
				: "",
		number: start instanceof PDFNumber ? start.asNumber() : 1,
	};
}

/** The label of every page; null = the document has none. */
export function readPageLabels(doc: PDFDocument): PageLabel[] | null {
	const tree = dictIn(doc.catalog, "PageLabels");
	if (tree === undefined) {
		return null;
	}
	const starts = new Map(
		[...numberTreeEntries(tree)].map(([page, value]) => [
			page,
			readRange(value),
		]),
	);
	let current = NO_LABEL;
	return doc.getPages().map((_, index) => {
		current = starts.get(index) ?? {
			...current,
			number: current.number + (index === 0 ? 0 : 1),
		};
		return current;
	});
}

/** Does the page continue the range of the page before it? */
function continuesRange(previous: PageLabel, next: PageLabel): boolean {
	return (
		previous.style === next.style &&
		previous.prefix === next.prefix &&
		(next.style === null || next.number === previous.number + 1)
	);
}

/**
 * Writes the labels of all pages in their present order. A document without
 * labels (null) doesn't get any.
 */
export function writePageLabels(
	doc: PDFDocument,
	labels: readonly PageLabel[] | null,
): void {
	if (labels === null) {
		return;
	}
	const { context } = doc;
	const ranges = context.obj([]);
	for (const [index, label] of labels.entries()) {
		const previous = labels[index - 1];
		if (previous !== undefined && continuesRange(previous, label)) {
			continue;
		}
		const range = context.obj({});
		if (label.style !== null) {
			range.set(name("S"), name(label.style));
			if (label.number !== 1) {
				range.set(name("St"), PDFNumber.of(label.number));
			}
		}
		if (label.prefix !== "") {
			range.set(name("P"), PDFHexString.fromText(label.prefix));
		}
		ranges.push(PDFNumber.of(index));
		ranges.push(range);
	}
	doc.catalog.set(name("PageLabels"), context.obj({ Nums: ranges }));
}
