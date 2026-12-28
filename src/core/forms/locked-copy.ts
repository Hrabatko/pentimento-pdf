// A copy of a filled-in form nobody can fill in any more (spec 026): the fields
// are ordinary content of the pages and the file has no form and no scripts.
// Everything else stays: comments, links, bookmarks, properties.
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFRef,
} from "@cantoo/pdf-lib";
import { removeScripts } from "../hidden-data.ts";
import { fail, ok, type Result } from "../result.ts";
import { dictIn } from "../text/fonts.ts";
import type { FallbackFontLoader } from "../text/text-edit.ts";
import { removeUnusedObjects } from "../unused-objects.ts";
import { isWidget } from "./field-dicts.ts";
import { flattenFields } from "./flat-fields.ts";

const name = (text: string): PDFName => PDFName.of(text);

/**
 * Removes the form with all its values, also those of hidden fields. The order
 * in which the document is read may refer to a field, so it has to be deleted,
 * not only taken off its page.
 */
function removeForm(doc: PDFDocument): void {
	const { catalog, context } = doc;
	for (const { node } of doc.getPages()) {
		const list = node.lookup(name("Annots"));
		if (list instanceof PDFArray) {
			const kept = list.asArray().filter((item) => {
				const annotation = context.lookup(item);
				return !(annotation instanceof PDFDict && isWidget(annotation));
			});
			if (kept.length === 0) {
				node.delete(name("Annots"));
			} else if (kept.length < list.size()) {
				node.set(name("Annots"), context.obj(kept));
			}
		}
	}
	const deleted = new Set<PDFRef>();
	const pending = [dictIn(catalog, "AcroForm")?.lookup(name("Fields"))];
	while (pending.length > 0) {
		const fields = pending.pop();
		for (const ref of fields instanceof PDFArray ? fields.asArray() : []) {
			const field = context.lookup(ref);
			if (
				ref instanceof PDFRef &&
				field instanceof PDFDict &&
				!deleted.has(ref)
			) {
				deleted.add(ref);
				pending.push(field.lookup(name("Kids")));
			}
		}
	}
	for (const [ref, object] of context.enumerateIndirectObjects()) {
		if (deleted.has(ref) || (object instanceof PDFDict && isWidget(object))) {
			context.delete(ref);
		}
	}
	// With the older description of the form (XFA). A signature isn't valid in
	// the copy: neither what it permits nor what proves it belongs there.
	for (const key of ["AcroForm", "NeedsRendering", "Perms", "DSS"]) {
		catalog.delete(name(key));
	}
}

/** "Formulář.pdf" → "Formulář – uzamčeno.pdf". */
export const lockedFileName = (fileName: string, ending: string): string =>
	`${fileName.replace(/\.pdf$/i, "")} – ${ending}.pdf`;

export async function lockedCopy(
	bytes: Uint8Array,
	loadFont: FallbackFontLoader,
): Promise<Result<Uint8Array, "load-failed" | "save-failed">> {
	let doc: PDFDocument;
	try {
		doc = await PDFDocument.load(bytes, { updateMetadata: false });
	} catch {
		return fail("load-failed");
	}
	try {
		await flattenFields(doc, loadFont, { signatures: true });
		removeForm(doc);
		removeScripts(doc);
		removeUnusedObjects(doc);
		return ok(await doc.save({ updateFieldAppearances: false }));
	} catch {
		return fail("save-failed");
	}
}
