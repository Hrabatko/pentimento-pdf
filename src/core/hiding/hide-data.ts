// Hiding personal data in a copy of a document (spec 027): what is searched for
// and where it is. The copy is made in create-copy.ts; the open document itself
// never changes.
import { type PDFDict, PDFName, type PDFObject } from "@cantoo/pdf-lib";
import { ok, type Result } from "../result.ts";
import type { PageUnits } from "../text/content-units.ts";
import type { DataSearch } from "./data-search.ts";
import { annotationsOf, fieldValue, isWidget } from "./flat-fields.ts";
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

export interface SearchedPage {
	/** null = the content of the page can't be read. */
	readonly flow: PageFlow | null;
	/** Some text is written so that the program can't tell its letters. */
	readonly hasUnknownText: boolean;
	/** Something is drawn, but there is no text at all (a scan). */
	readonly isWithoutText: boolean;
	/** There are pictures the program doesn't see into. */
	readonly hasPictures: boolean;
	/** Data with a clear shape; the same ones may be there more than once. */
	readonly suggestions: readonly Suggestion[];
}

export interface SearchedDocument {
	readonly pages: readonly SearchedPage[];
	/** What the copy won't have. */
	readonly comments: number;
	readonly signatures: number;
}

const UNREADABLE: SearchedPage = {
	flow: null,
	hasUnknownText: false,
	isWithoutText: false,
	hasPictures: false,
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
	const pages = doc.getPages().map(() => UNREADABLE);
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

function searchedPage({ units, flow: read }: OpenedPage): SearchedPage {
	const { chars, spaces, boxes, scanned, segments } = read;
	// Without the references into the content, which only the copy needs.
	const flow: PageFlow = { chars, spaces, boxes, scanned, segments };
	// Page by page, so that the window may react in the meantime.
	prepareSearch(flow);
	const hasText = chars.some((char) => char.trim() !== "");
	const isRecognised = ([x0, y0, x1, y1]: PageUnits["imageAreas"][number]) =>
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
		flow,
		hasUnknownText: chars.includes(UNKNOWN),
		isWithoutText: !hasText && !isEmpty,
		hasPictures: units.imageAreas.some(
			(area) =>
				area[2] - area[0] > SMALL_PICTURE &&
				area[3] - area[1] > SMALL_PICTURE &&
				!isRecognised(area),
		),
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
