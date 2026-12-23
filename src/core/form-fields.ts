// Form fields and their boxes on pages. A field holds the filled-in value; it
// lives in the document's form, not on the page, so deleting a page would leave
// the value in the file (code review 2026-12-23).
import {
	PDFArray,
	type PDFContext,
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	type PDFPage,
	PDFRef,
	PDFString,
} from "@cantoo/pdf-lib";

const name = (text: string): PDFName => PDFName.of(text);

/** A form field, or its box on a page (often both in one object). */
export function isField(dict: PDFDict): boolean {
	// The types of the values matter: a font may be called "FT" on a page too.
	const title = dict.lookup(name("T"));
	return (
		dict.get(name("Subtype")) === name("Widget") ||
		dict.lookup(name("FT")) instanceof PDFName ||
		((title instanceof PDFString || title instanceof PDFHexString) &&
			(dict.has(name("Kids")) || dict.has(name("Parent"))))
	);
}

/** References to the page's annotations (links, notes, form fields…). */
export function annotationRefs(page: PDFPage): PDFRef[] {
	const annotations = page.node.lookup(name("Annots"));
	return annotations instanceof PDFArray
		? annotations.asArray().filter((item) => item instanceof PDFRef)
		: [];
}

/** Fields the field `ref` belongs to, from the nearest one up. */
export function fieldParents(context: PDFContext, ref: PDFRef): PDFRef[] {
	const parents: PDFRef[] = [];
	let current = ref;
	for (;;) {
		const dict = context.lookup(current);
		const parent = dict instanceof PDFDict ? dict.get(name("Parent")) : null;
		// Only fields: the parent of a note's window is the note.
		const parentDict = context.lookup(parent ?? undefined);
		if (
			!(parent instanceof PDFRef) ||
			!(parentDict instanceof PDFDict) ||
			parentDict.has(name("Rect")) ||
			parents.includes(parent)
		) {
			return parents;
		}
		parents.push(parent);
		current = parent;
	}
}

/**
 * Annotations of the pages, also those that only say which page they belong to
 * (their page doesn't list them). Those that other pages list too stay.
 */
function annotationsOnlyOn(
	doc: PDFDocument,
	pages: readonly PDFPage[],
): Set<PDFRef> {
	const pageRefs = new Set(pages.map((page) => page.ref));
	const found = new Set(pages.flatMap(annotationRefs));
	for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
		if (object instanceof PDFDict && object.has(name("Rect"))) {
			const page = object.get(name("P"));
			if (page instanceof PDFRef && pageRefs.has(page)) {
				found.add(ref);
			}
		}
	}
	for (const page of doc.getPages()) {
		if (!pageRefs.has(page.ref)) {
			for (const ref of annotationRefs(page)) {
				found.delete(ref);
			}
		}
	}
	return found;
}

function removeFrom(list: PDFArray, ref: PDFRef): void {
	for (let i = list.size() - 1; i >= 0; i--) {
		if (list.get(i) === ref) {
			list.remove(i);
		}
	}
}

/**
 * Removes the older description of the form (XFA, ISO 32000-1, 12.7.8). It
 * holds the texts and values of the whole form in one piece, so a part of it
 * can't go with a deleted page. The fields themselves stay, with their values;
 * a reader without XFA has always used only them.
 */
export function removeXfa(doc: PDFDocument): void {
	const form = doc.catalog.lookup(name("AcroForm"));
	if (form instanceof PDFDict && form.has(name("XFA"))) {
		form.delete(name("XFA"));
		// Says that pages are to be drawn by XFA.
		doc.catalog.delete(name("NeedsRendering"));
	}
}

/**
 * Removes the annotations of the pages from the document, together with the
 * form fields that have no box left on any other page. The pages must still be
 * in the document.
 */
export function removeAnnotationsOf(
	doc: PDFDocument,
	pages: readonly PDFPage[],
): void {
	const { context } = doc;
	const form = doc.catalog.lookup(name("AcroForm"));
	const lists = ["Fields", "CO"]
		.map((key) => (form instanceof PDFDict ? form.lookup(name(key)) : null))
		.filter((list) => list instanceof PDFArray);
	const remove = (ref: PDFRef): void => {
		for (const list of lists) {
			removeFrom(list, ref);
		}
		context.delete(ref);
	};
	for (const ref of annotationsOnlyOn(doc, pages)) {
		let child = ref;
		const parents = fieldParents(context, ref);
		remove(ref);
		for (const parent of parents) {
			const field = context.lookup(parent);
			const kids =
				field instanceof PDFDict ? field.lookup(name("Kids")) : undefined;
			if (!(kids instanceof PDFArray)) {
				break;
			}
			removeFrom(kids, child);
			if (kids.size() > 0) {
				break;
			}
			remove(parent);
			child = parent;
		}
	}
}
