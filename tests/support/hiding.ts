// Helpers for the tests of hiding personal data (spec 027): documents written
// row by row, the search and the copy as the program does them.
import fontkit from "@cantoo/fontkit";
import {
	PDFArray,
	PDFDocument,
	type PDFFont,
	PDFName,
	type PDFPage,
	PDFString,
	rgb,
} from "@cantoo/pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { HidingCopy } from "../../src/core/hiding/check-copy.ts";
import {
	createCopy,
	type PagePlan,
} from "../../src/core/hiding/create-copy.ts";
import { DataSearch } from "../../src/core/hiding/data-search.ts";
import {
	type HiddenItem,
	placesOfItems,
	readForHiding,
	type SearchedDocument,
} from "../../src/core/hiding/hide-data.ts";
import { HidingList } from "../../src/core/hiding/hiding-list.ts";
import { LABEL_WORDS } from "../../src/core/hiding/hiding-texts.ts";
import type { HiddenKind } from "../../src/core/hiding/patterns.ts";
import { assignPlaces, type Place } from "../../src/core/hiding/places.ts";
import type { HidingError } from "../../src/core/hiding/read-pages.ts";
import { message, translate } from "../../src/core/i18n/index.ts";
import type { Result } from "../../src/core/result.ts";
import { readByPdfJs as readPieces } from "../../src/ui/hiding/other-reader.ts";
import { loadFallback, value } from "../unit/text/helpers.ts";
import { assertSoundContent } from "./sound-content.ts";

export const item = (
	kind: HiddenKind,
	text: string,
	label = "[ŠTÍTEK]",
	visibleForms: readonly string[] = [],
): HiddenItem => ({
	id: `${kind} ${text}`,
	kind,
	text,
	label,
	visibleForms: new Set(visibleForms),
});

/** A page with rows of text; each one a string or its pieces with their places. */
export interface Row {
	readonly x: number;
	readonly y: number;
	readonly text: string;
	readonly size?: number;
}

export interface Writer {
	readonly doc: PDFDocument;
	readonly font: PDFFont;
	page(...rows: readonly Row[]): PDFPage;
}

export async function newDocument(): Promise<Writer> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	doc.registerFontkit(fontkit);
	const font = await doc.embedFont(
		await loadFallback({ serif: false, bold: false, italic: false }),
	);
	return {
		doc,
		font,
		page: (...rows) => {
			const page = doc.addPage([400, 400]);
			for (const { x, y, text, size = 12 } of rows) {
				page.drawText(text, { x, y, size, font, color: rgb(0, 0, 0) });
			}
			return page;
		},
	};
}

/** One page with rows under each other. */
export async function pageWithRows(
	...rows: readonly string[]
): Promise<Uint8Array> {
	const writer = await newDocument();
	writer.page(...rows.map((text, i) => ({ x: 40, y: 350 - 16 * i, text })));
	return writer.doc.save();
}

/** A link of the page to an address or to another page. */
export function addLink(page: PDFPage, target: string | PDFPage): void {
	const { doc } = page;
	const { context } = doc;
	const link = context.register(
		context.obj({
			Type: "Annot",
			Subtype: "Link",
			Rect: [20, 100, 120, 120],
			Border: [0, 0, 0],
			...(typeof target === "string"
				? { A: { S: "URI", URI: PDFString.of(target) } }
				: { Dest: [target.ref, "Fit"] }),
		}),
	);
	const links = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
	page.node.set(
		PDFName.of("Annots"),
		context.obj([...(links?.asArray() ?? []), link]),
	);
}

export async function searched(bytes: Uint8Array): Promise<SearchedDocument> {
	return value(await readForHiding(bytes, { loadFont: loadFallback }));
}

/** Places of the items on every page. */
export async function placesIn(
	bytes: Uint8Array,
	...items: readonly HiddenItem[]
): Promise<Place<string>[][]> {
	const { pages } = await searched(bytes);
	const search = new DataSearch(items);
	return pages.map(({ flow }) =>
		flow === null ? [] : assignPlaces(flow, placesOfItems(flow, search, items)),
	);
}

/** Words for the labels, as in the Czech program. */
export const czechWord = (kind: HiddenKind): string =>
	translate("cs", message(LABEL_WORDS[kind]));

/** The list with what the program proposes. */
export const listOf = async (bytes: Uint8Array): Promise<HidingList> =>
	new HidingList(await searched(bytes), czechWord);

/** What was found, in the order on the page: "text" or "text (similar)". */
export async function found(
	bytes: Uint8Array,
	...items: readonly HiddenItem[]
): Promise<string[]> {
	return (await placesIn(bytes, ...items))
		.flat()
		.map(({ text, rank }) => (rank === "whole" ? text : `${text} ~`));
}

/** Texts of all pages as pdf.js reads them, in pieces that belong together. */
export async function readByPdfJs(bytes: Uint8Array): Promise<string[][]> {
	const task = getDocument({
		data: new Uint8Array(bytes),
		standardFontDataUrl: "node_modules/pdfjs-dist/standard_fonts/",
	});
	try {
		return (await readPieces(await task.promise)) ?? [];
	} finally {
		await task.destroy();
	}
}

/** Makes the copy; `leave` = places the user leaves visible. */
export async function copyOf(
	bytes: Uint8Array,
	items: readonly HiddenItem[],
	leave: (place: Place<string>) => boolean = () => false,
	readElsewhere = readByPdfJs,
): Promise<Result<HidingCopy, HidingError>> {
	const places = await placesIn(bytes, ...items);
	const plans = new Map(
		places.map((onPage, index): [number, PagePlan] => [
			index,
			{
				hide: onPage.filter((place) => !leave(place)),
				leave: onPage.filter(leave),
			},
		]),
	);
	return copyFrom(bytes, items, plans, readElsewhere);
}

/** Makes the copy the way the list says. */
export async function copyFrom(
	bytes: Uint8Array,
	items: readonly HiddenItem[],
	plans: ReadonlyMap<number, PagePlan>,
	readElsewhere = readByPdfJs,
): Promise<Result<HidingCopy, HidingError>> {
	const copy = await createCopy(bytes, items, plans, {
		loadFont: loadFallback,
		readElsewhere,
	});
	if (copy.ok) {
		await assertSoundContent(bytes, copy.value.bytes);
	}
	return copy;
}
