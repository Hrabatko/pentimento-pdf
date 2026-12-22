// Unused objects in a saved file (code review 2026-12-21): nothing the
// document no longer refers to — e.g. the old text of a rewritten line or the
// content of a deleted page — may stay hidden in it.
import { PDFDocument, PDFName, PDFStream } from "@cantoo/pdf-lib";
import { unusedObjects } from "../../src/core/unused-objects.ts";

/**
 * References of unused objects, apart from the object streams and the
 * cross-reference stream: pdf-lib keeps them after loading a file (and writes
 * new ones when saving), so they are "unused" in every file it saved.
 */
export async function unusedInFile(bytes: Uint8Array): Promise<string[]> {
	const doc = await PDFDocument.load(bytes, { updateMetadata: false });
	return unusedObjects(doc)
		.filter((ref) => {
			const object = doc.context.lookup(ref);
			const type =
				object instanceof PDFStream
					? object.dict.get(PDFName.of("Type"))?.toString()
					: undefined;
			return type !== "/ObjStm" && type !== "/XRef";
		})
		.map(String);
}
