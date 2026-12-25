// Reads a document page by page for hiding personal data (spec 027): always the
// same way, so that what the search found is found in the copy again. Only one
// page at a time is held in memory.
import { PDFDocument, type PDFPage } from "@cantoo/pdf-lib";
import { fail, ok, type Result } from "../result.ts";
import {
	type KnownFonts,
	type PageUnits,
	ReadingLimit,
	readPageUnits,
} from "../text/content-units.ts";
import type { FallbackFontLoader } from "../text/text-edit.ts";
import { flattenFields } from "./flat-fields.ts";
import { readFlow, type SourcedFlow } from "./page-flow.ts";

export type HidingError =
	| { readonly kind: "load-failed" | "save-failed" | "cancelled" }
	/** The label itself has some of the data in it. */
	| { readonly kind: "label"; readonly label: string }
	/** Pages that can't be read, or have the data in a picture (from 0). */
	| {
			readonly kind: "unreadable" | "in-picture";
			readonly pages: readonly number[];
	  }
	/** The data are, or may be, still in the copy; null = not on a page. */
	| { readonly kind: "still-there"; readonly page: number | null };

export interface HidingOptions {
	readonly loadFont: FallbackFontLoader;
	/** Called before every page; false = stop. */
	readonly onPage?: (page: number, count: number) => Promise<boolean>;
}

export interface OpenedPage {
	readonly index: number;
	readonly page: PDFPage;
	readonly units: PageUnits;
	readonly flow: SourcedFlow;
}

/** The document with filled-in fields turned into ordinary text. */
export async function openForHiding(
	bytes: Uint8Array,
	{ loadFont }: HidingOptions,
): Promise<Result<PDFDocument, HidingError>> {
	try {
		const doc = await PDFDocument.load(bytes, { updateMetadata: false });
		await flattenFields(doc, loadFont);
		return ok(doc);
	} catch {
		return fail({ kind: "load-failed" });
	}
}

/** Visits every page; returns those that can't be read. */
export async function readPages(
	doc: PDFDocument,
	{ onPage }: HidingOptions,
	visit: (page: OpenedPage) => void,
	knownFonts: KnownFonts = new Map(),
): Promise<Result<number[], HidingError>> {
	const limit = new ReadingLimit();
	const unreadable: number[] = [];
	const pages = doc.getPages();
	for (const [index, page] of pages.entries()) {
		if ((await onPage?.(index, pages.length)) === false) {
			return fail({ kind: "cancelled" });
		}
		const units = readPageUnits(doc, page, limit, knownFonts);
		if (units === null || units.incomplete) {
			unreadable.push(index);
		} else {
			visit({ index, page, units, flow: readFlow(units) });
		}
	}
	return ok(unreadable);
}
