// Removing objects nothing in the document refers to, before writing to disk.
//
// pdf-lib keeps every object it loaded, also ones an edit replaced: after
// rewriting a line the old page content (with the old text) and after deleting
// a page its content stayed in the saved file, only invisible — anyone could
// read it with a PDF tool (found by a code review, 2026-12-21; against 006 "the
// old text isn't in the document, not even hidden"). A reader shows only what
// the document refers to from its trailer, so everything else is removed, as
// Acrobat does on a full save. That includes the file's old object streams and
// cross-reference stream, which pdf-lib keeps after loading (it writes new
// ones): an old object stream may still hold a copy of a deleted object.
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	type PDFObject,
	PDFRef,
	PDFStream,
} from "@cantoo/pdf-lib";
import type { EditError } from "./pdf-editing.ts";
import { fail, ok, type Result } from "./result.ts";

// Don't change the "Producer" entry and modification date on the user's behalf.
const LOAD_OPTIONS = { updateMetadata: false } as const;

/** Objects directly inside the object. */
function parts(object: PDFObject): readonly PDFObject[] {
	if (object instanceof PDFDict) {
		return object.values();
	}
	if (object instanceof PDFArray) {
		return object.asArray();
	}
	return object instanceof PDFStream ? object.dict.values() : [];
}

/** References of all objects reachable from the trailer (Root, Info…). */
function reachableRefs(doc: PDFDocument): Set<PDFRef> {
	const { context } = doc;
	const reached = new Set<PDFRef>();
	const pending: PDFObject[] = Object.values(context.trailerInfo).filter(
		(value): value is PDFObject => value !== undefined,
	);
	for (
		let object = pending.pop();
		object !== undefined;
		object = pending.pop()
	) {
		if (object instanceof PDFRef) {
			if (!reached.has(object)) {
				reached.add(object);
				const target = context.lookup(object);
				if (target !== undefined) {
					pending.push(target);
				}
			}
		} else {
			// One by one: push(...parts) fails for a field of hundreds of thousands
			// of items (code review 2026-12-23).
			for (const part of parts(object)) {
				pending.push(part);
			}
		}
	}
	return reached;
}

/** Objects nothing in the document refers to. */
export function unusedObjects(doc: PDFDocument): PDFRef[] {
	const reached = reachableRefs(doc);
	return doc.context
		.enumerateIndirectObjects()
		.map(([ref]) => ref)
		.filter((ref) => !reached.has(ref));
}

/** Removes unreachable objects from the document; returns how many. */
export function removeUnusedObjects(doc: PDFDocument): number {
	const unused = unusedObjects(doc);
	for (const ref of unused) {
		doc.context.delete(ref);
	}
	return unused.length;
}

/**
 * The document without unreachable objects. When there are none, returns the
 * same bytes (nothing is rewritten).
 */
export async function withoutUnusedObjects(
	bytes: Uint8Array,
): Promise<Result<Uint8Array, EditError>> {
	let doc: PDFDocument;
	try {
		doc = await PDFDocument.load(bytes, LOAD_OPTIONS);
	} catch {
		return fail("load-failed");
	}
	if (removeUnusedObjects(doc) === 0) {
		return ok(bytes);
	}
	try {
		return ok(await doc.save());
	} catch {
		return fail("save-failed");
	}
}
