// Leaves in the copy only what is needed to read its pages (spec 027). It goes
// the other way round than removing known hidden data: whatever isn't known to
// be harmless is left out, so nothing can be forgotten. The texts that stay
// (bookmarks, addresses of links) are given to the caller to be looked through.
import {
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	PDFNumber,
	type PDFObject,
	type PDFPage,
	type PDFRef,
	PDFStream,
	PDFString,
} from "@cantoo/pdf-lib";
import { Destinations, isGoTo } from "../destinations.ts";
import { annotationsOf, boxIn, numbersIn } from "../forms/field-dicts.ts";
import { cleanHiddenData } from "../hidden-data.ts";
import { numberTreeEntries } from "../number-tree.ts";
import { keepInherited } from "../page-attributes.ts";
import { dictIn } from "../text/fonts.ts";
import type { Box } from "../text/geometry.ts";
import { removeUnusedObjects } from "../unused-objects.ts";
import { keepUsedResources } from "../unused-resources.ts";
import { shareArea } from "./drawings.ts";
import { IMAGE_KEYS } from "./pictures.ts";

const name = (text: string): PDFName => PDFName.of(text);

const PAGE_KEYS = [
	"Type",
	"Parent",
	"Contents",
	"Resources",
	"MediaBox",
	"CropBox",
	"BleedBox",
	"TrimBox",
	"ArtBox",
	"Rotate",
	"UserUnit",
	"Group",
	"Annots",
];
const TREE_KEYS = ["Type", "Parent", "Kids", "Count"];
const CATALOG_KEYS = ["Type", "Pages", "Lang", "Outlines", "PageLabels"];

/** Bookmarks nested deeper are written only to break a reader. */
const MAX_OUTLINE_DEPTH = 50;

/** What to do with the texts outside the pages. */
export interface OtherTexts {
	/** The text with labels instead of the hidden data. */
	replace(text: string): string;
	/** Are there any hidden data in the text? */
	hasHidden(text: string): boolean;
}

function keepOnly(dict: PDFDict, keys: readonly string[]): void {
	for (const key of dict.keys()) {
		if (!keys.includes(key.decodeText())) {
			dict.delete(key);
		}
	}
}

const textIn = (value: PDFObject | undefined): string | null =>
	value instanceof PDFString || value instanceof PDFHexString
		? value.decodeText()
		: null;

/** The groups the pages lie in, from the top. */
function pageGroups(doc: PDFDocument): PDFDict[] {
	const groups: PDFDict[] = [];
	const pending: Array<PDFObject | undefined> = [
		doc.catalog.lookup(name("Pages")),
	];
	const visited = new Set<PDFObject>();
	for (let item = pending.pop(); item !== undefined; item = pending.pop()) {
		if (!(item instanceof PDFDict) || visited.has(item)) {
			continue;
		}
		visited.add(item);
		const kids = item.lookup(name("Kids"));
		if (kids instanceof PDFArray) {
			groups.push(item);
			for (let i = 0; i < kids.size(); i++) {
				pending.push(kids.lookup(i));
			}
		}
	}
	return groups;
}

/** Links and bookmarks lead only to pages of the document or to the web. */
class Links {
	readonly #doc: PDFDocument;
	readonly #destinations: Destinations;
	readonly #pages: ReadonlySet<PDFRef>;

	constructor(doc: PDFDocument) {
		this.#doc = doc;
		this.#destinations = new Destinations(doc);
		this.#pages = new Set(doc.getPages().map(({ ref }) => ref));
	}

	/** The place written directly, without a name of it; null = no page. */
	place(holder: PDFDict): PDFArray | null {
		const action = dictIn(holder, "A");
		const target =
			action !== undefined && isGoTo(action)
				? action.get(name("D"))
				: holder.get(name("Dest"));
		const found = this.#destinations.find(target);
		const page = this.#destinations.pageRef(found);
		if (found === null || page === null || !this.#pages.has(page)) {
			return null;
		}
		const [, ...rest] = found
			.asArray()
			.map((item) => this.#doc.context.lookup(item));
		return this.#doc.context.obj([
			page,
			...rest.map((item) =>
				item instanceof PDFNumber || item instanceof PDFName ? item : null,
			),
		]);
	}

	address(holder: PDFDict): string | null {
		const action = dictIn(holder, "A");
		return action?.lookup(name("S")) === name("URI")
			? textIn(action.lookup(name("URI")))
			: null;
	}
}

/**
 * The links of the page, written anew; everything else is a comment or a field.
 * An address under a black place could tell what was there.
 */
function linksOf(
	doc: PDFDocument,
	page: PDFPage,
	links: Links,
	texts: OtherTexts,
	black: readonly Box[],
): PDFRef[] {
	const { context } = doc;
	return annotationsOf(page).flatMap((annotation) => {
		const box = boxIn(annotation.lookup(name("Rect")));
		if (
			annotation.lookup(name("Subtype")) !== name("Link") ||
			box === null ||
			black.some((place) => shareArea(place, box))
		) {
			return [];
		}
		const link = context.obj({
			Type: "Annot",
			Subtype: "Link",
			Rect: [...box],
			F: 4,
		});
		for (const key of ["Border", "C", "QuadPoints"]) {
			const numbers = numbersIn(annotation.lookup(name(key)));
			if (numbers !== null) {
				link.set(name(key), context.obj(numbers));
			}
		}
		const place = links.place(annotation);
		const address = links.address(annotation);
		if (place !== null) {
			link.set(name("Dest"), place);
		} else if (address !== null && !hasHiddenAddress(address, texts)) {
			link.set(
				name("A"),
				context.obj({ S: "URI", URI: PDFString.of(address) }),
			);
		} else {
			return [];
		}
		return [context.register(link)];
	});
}

/** An address may have letters with accents written as "%C3%A1". */
function hasHiddenAddress(address: string, texts: OtherTexts): boolean {
	let decoded = address;
	try {
		decoded = decodeURIComponent(address);
	} catch {
		// Not written this way.
	}
	return texts.hasHidden(address) || texts.hasHidden(decoded);
}

/** The bookmarks written anew, with labels in their names. */
function copyOutline(
	doc: PDFDocument,
	links: Links,
	texts: OtherTexts,
): PDFRef | null {
	const { context } = doc;
	const root = dictIn(doc.catalog, "Outlines");
	if (root === undefined) {
		return null;
	}
	const visited = new Set<PDFObject>([root]);
	/** Writes the bookmarks under `source`; returns how many of them are shown. */
	const copyKids = (
		source: PDFDict,
		target: PDFDict,
		ref: PDFRef,
		depth: number,
	): number => {
		if (depth > MAX_OUTLINE_DEPTH) {
			return 0;
		}
		let shown = 0;
		let previous: { dict: PDFDict; ref: PDFRef } | null = null;
		let kid = source.lookup(name("First"));
		while (kid instanceof PDFDict && !visited.has(kid)) {
			visited.add(kid);
			const dict = context.obj({
				Title: PDFHexString.fromText(
					texts.replace(textIn(kid.lookup(name("Title"))) ?? ""),
				),
				Parent: ref,
			});
			const kidRef = context.register(dict);
			const place = links.place(kid);
			if (place !== null) {
				dict.set(name("Dest"), place);
			}
			const under = copyKids(kid, dict, kidRef, depth + 1);
			if (under > 0) {
				const count = kid.lookup(name("Count"));
				const open = count instanceof PDFNumber && count.asNumber() > 0;
				dict.set(name("Count"), PDFNumber.of(open ? under : -under));
				shown += open ? under : 0;
			}
			shown++;
			if (previous === null) {
				target.set(name("First"), kidRef);
			} else {
				dict.set(name("Prev"), previous.ref);
				previous.dict.set(name("Next"), kidRef);
			}
			previous = { dict, ref: kidRef };
			kid = kid.lookup(name("Next"));
		}
		if (previous !== null) {
			target.set(name("Last"), previous.ref);
		}
		return shown;
	};
	const copy = context.obj({ Type: "Outlines" });
	const ref = context.register(copy);
	const shown = copyKids(root, copy, ref, 0);
	copy.set(name("Count"), PDFNumber.of(shown));
	return shown === 0 ? null : ref;
}

function copyLabels(doc: PDFDocument, texts: OtherTexts): PDFDict | null {
	const tree = dictIn(doc.catalog, "PageLabels");
	if (tree === undefined) {
		return null;
	}
	const entries = [...numberTreeEntries(tree)].toSorted(([a], [b]) => a - b);
	return doc.context.obj({
		Nums: entries.flatMap(([page, value]) => {
			const label = doc.context.obj({});
			if (value instanceof PDFDict) {
				const [style, prefix, start] = ["S", "P", "St"].map((key) =>
					value.lookup(name(key)),
				);
				const text = textIn(prefix);
				if (style instanceof PDFName) {
					label.set(name("S"), style);
				}
				if (text !== null) {
					label.set(name("P"), PDFHexString.fromText(texts.replace(text)));
				}
				if (start instanceof PDFNumber) {
					label.set(name("St"), start);
				}
			}
			return [page, label];
		}),
	});
}

/**
 * Removes everything besides the content of the pages. The contents must
 * already be written anew. `black` = places the user blackened on the page.
 */
export function cleanDocument(
	doc: PDFDocument,
	texts: OtherTexts,
	black: (page: number) => readonly Box[] = () => [],
): void {
	const { catalog, context } = doc;
	const links = new Links(doc);
	const pages = doc.getPages();
	const outline = copyOutline(doc, links, texts);
	const labels = copyLabels(doc, texts);
	for (const [index, page] of pages.entries()) {
		const kept = linksOf(doc, page, links, texts, black(index));
		keepInherited(page.node);
		keepOnly(page.node, PAGE_KEYS);
		if (kept.length > 0) {
			page.node.set(name("Annots"), context.obj(kept));
		} else {
			page.node.delete(name("Annots"));
		}
	}
	for (const group of pageGroups(doc)) {
		keepOnly(group, TREE_KEYS);
	}
	keepOnly(catalog, CATALOG_KEYS);
	const language = textIn(catalog.lookup(name("Lang")));
	if (language === null || !/^[a-z]{2,3}(-[a-z\d]{2,8})*$/i.test(language)) {
		catalog.delete(name("Lang"));
	}
	for (const [key, value] of [
		["Outlines", outline],
		["PageLabels", labels],
	] as const) {
		if (value === null) {
			catalog.delete(name(key));
		} else {
			catalog.set(name(key), value);
		}
	}
	// Numbers that tell which file the copy was made of.
	delete context.trailerInfo.ID;
	cleanHiddenData(doc);
	for (const [, object] of context.enumerateIndirectObjects()) {
		if (
			object instanceof PDFStream &&
			object.dict.lookup(name("Subtype")) === name("Image")
		) {
			keepOnly(object.dict, IMAGE_KEYS);
		}
	}
	keepUsedResources(doc, pages);
	removeUnusedObjects(doc);
}
