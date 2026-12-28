// Hiding personal data in a copy of a document (spec 027): what is searched for
// and where it is. The copy is made in create-copy.ts; the open document itself
// never changes.
import {
	type PDFDict,
	PDFName,
	type PDFObject,
	type PDFPage,
} from "@cantoo/pdf-lib";
import { annotationsOf, fieldValue, isWidget } from "../forms/field-dicts.ts";
import { visibleArea } from "../page-attributes.ts";
import { ok, type Result } from "../result.ts";
import { imageArea, isImage } from "../text/content-units.ts";
import type { Box } from "../text/geometry.ts";
import type { DataSearch } from "./data-search.ts";
import { type PageFlow, UNKNOWN } from "./page-flow.ts";
import type { HiddenKind } from "./patterns.ts";
import { type Found, prepareSearch } from "./places.ts";
import {
	type HidingError,
	type HidingOptions,
	type OpenedPage,
	openForHiding,
	readPages,
} from "./read-pages.ts";
import { comparable } from "./search-text.ts";
import { type Suggestion, suggestionsOn } from "./suggest.ts";

const name = (text: string): PDFName => PDFName.of(text);

/** Data to be hidden, the same in the whole document. */
export interface HiddenItem {
	readonly id: string;
	readonly kind: HiddenKind;
	readonly text: string;
	readonly label: string;
	/** Similar texts the user leaves visible (as `comparable` gives them). */
	readonly visibleForms: ReadonlySet<string>;
}

/** A picture on a page, in its coordinates. */
export interface PagePicture {
	readonly box: Box;
	/** The same for every place the same picture is at. */
	readonly id: string;
	/** Its text has been recognised, so it is searched too. */
	readonly isRecognised: boolean;
}

export interface SearchedPage {
	/** The same for the same page, also when it is moved or turned. */
	readonly id: string;
	/** null = the content of the page can't be read. */
	readonly flow: PageFlow | null;
	/** Some text is written so that the program can't tell its letters. */
	readonly hasUnknownText: boolean;
	/** Something is drawn, but there is no text at all. */
	readonly isWithoutText: boolean;
	/** A scan whose text can be recognised (008, see findScanPages). */
	readonly isScan: boolean;
	/** Pictures larger than an icon. */
	readonly pictures: readonly PagePicture[];
	/** Data with a clear shape; the same ones may be there more than once. */
	readonly suggestions: readonly Suggestion[];
}

export interface SearchedDocument {
	readonly pages: readonly SearchedPage[];
	/** What the copy won't have. */
	readonly comments: number;
	readonly signatures: number;
}

const UNREADABLE = {
	flow: null,
	hasUnknownText: false,
	isWithoutText: false,
	isScan: false,
	pictures: [],
	suggestions: [],
};

/** Smaller pictures are lines, bullets and icons (points). */
const SMALL_PICTURE = 24;

const PAINTING = new Set("BI sh f F f* B B* b b* S s".split(" "));

/** Reads the document for the search. */
export async function readForHiding(
	bytes: Uint8Array,
	options: HidingOptions,
): Promise<Result<SearchedDocument, HidingError>> {
	const opened = await openForHiding(bytes, options);
	if (!opened.ok) {
		return opened;
	}
	const doc = opened.value;
	const pages = doc
		.getPages()
		.map((page): SearchedPage => ({ id: idOf(page), ...UNREADABLE }));
	const read = await readPages(doc, options, (page) => {
		pages[page.index] = searchedPage(page);
	});
	if (!read.ok) {
		return read;
	}
	const annotations = doc.getPages().flatMap(annotationsOf);
	return ok({
		pages,
		comments: annotations.filter(isComment).length,
		signatures: annotations.filter(isSignature).length,
	});
}

/** A deleted page may leave its number to a new one, hence also its size. */
function idOf(page: PDFPage): string {
	return `${page.ref} ${visibleArea(page)?.join(" ") ?? ""}`;
}

/** Not a link or a field, nor an answer to another comment. */
function isComment(annotation: PDFDict): boolean {
	const kind: PDFObject | undefined = annotation.lookup(name("Subtype"));
	return (
		!["Link", "Widget", "Popup"].some((other) => name(other) === kind) &&
		!annotation.has(name("IRT"))
	);
}

const isSignature = (annotation: PDFDict): boolean =>
	isWidget(annotation) &&
	fieldValue(annotation, "FT") === name("Sig") &&
	fieldValue(annotation, "V") !== undefined;

function searchedPage({ page, units, flow: read }: OpenedPage): SearchedPage {
	const { chars, spaces, boxes, scanned, segments } = read;
	// Without the references into the content, which only the copy needs.
	const flow: PageFlow = { chars, spaces, boxes, scanned, segments };
	// Page by page, so that the window may react in the meantime.
	prepareSearch(flow);
	const hasText = chars.some((char) => char.trim() !== "");
	const isRecognised = ([x0, y0, x1, y1]: Box): boolean =>
		scanned.some((inPicture, i) => {
			const x = boxes[4 * i] ?? 0;
			const y = boxes[4 * i + 1] ?? 0;
			return inPicture === 1 && x >= x0 && x <= x1 && y >= y0 && y <= y1;
		});
	const isEmpty =
		units.imageAreas.length === 0 &&
		!units.units.some(({ unit }) =>
			unit.operations.some(({ operator }) => PAINTING.has(operator)),
		);
	return {
		id: idOf(page),
		flow,
		hasUnknownText: chars.includes(UNKNOWN),
		isWithoutText: !hasText && !isEmpty,
		isScan:
			!hasText && units.nestedAreas.length === 0 && units.imageAreas.length > 0,
		pictures: units.units
			.flatMap(({ drawn }) => [...drawn.values()])
			.filter(isImage)
			.map((image) => ({ box: imageArea(image), id: `${image.source}` }))
			.filter(
				({ box: [x0, y0, x1, y1] }) =>
					x1 - x0 > SMALL_PICTURE && y1 - y0 > SMALL_PICTURE,
			)
			.map((each) => ({ ...each, isRecognised: isRecognised(each.box) })),
		suggestions: suggestionsOn(flow),
	};
}

export const isInside = (inner: Found, outer: Found): boolean =>
	inner.ranges.every(({ from, to }) =>
		outer.ranges.some((range) => range.from <= from && range.to >= to),
	);

const hasForm = ({ rank, text }: Found, forms: ReadonlySet<string>): boolean =>
	rank !== "whole" && forms.has(comparable(text));

/** The places of the forms left visible. */
export const placesOfForms = (
	places: readonly Found[],
	visibleForms: ReadonlySet<string>,
): readonly Found[] => places.filter((place) => hasForm(place, visibleForms));

/**
 * The places of an item without the forms left visible – also without what is
 * inside them: the surname of a name divided by the end of a row.
 */
export function withoutVisible(
	places: readonly Found[],
	visibleForms: ReadonlySet<string>,
): readonly Found[] {
	const visible = placesOfForms(places, visibleForms);
	return visible.length === 0
		? places
		: places.filter(
				(place) =>
					place.rank === "whole" ||
					!visible.some((other) => isInside(place, other)),
			);
}

/** All places of the items on the page, without the forms left visible. */
export const placesOfItems = (
	flow: PageFlow,
	search: DataSearch,
	items: readonly HiddenItem[],
): Map<string, readonly Found[]> => {
	const found = search.placesOn(flow);
	return new Map(
		items.flatMap(({ id, visibleForms }) => {
			const places = found.get(id);
			return places === undefined
				? []
				: [[id, withoutVisible(places, visibleForms)]];
		}),
	);
};
