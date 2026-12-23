// Bookmarks (the outline, ISO 32000-1, 12.3.3) and named places of deleted
// pages. The app doesn't show them, but a reader does: the heading of a deleted
// chapter would stay readable in the saved file (finding Z-038).
import {
	PDFDict,
	type PDFDocument,
	PDFName,
	PDFNumber,
	type PDFObject,
	type PDFPage,
	type PDFRef,
} from "@cantoo/pdf-lib";
import { Destinations, isGoTo, namedLists } from "./destinations.ts";
import { dictIn } from "./text/fonts.ts";

const name = (text: string): PDFName => PDFName.of(text);

interface Bookmark {
	readonly dict: PDFDict;
	/** The reference its neighbours use for it. */
	readonly ref: PDFObject;
	readonly kids: Bookmark[];
	/** The bookmarks under it are shown (not collapsed). */
	readonly open: boolean;
}

/** All bookmarks, every one after the one it lies under. */
function readBookmarks(root: PDFDict): Bookmark[] {
	const count = (dict: PDFDict): number => {
		const value = dict.lookup(name("Count"));
		return value instanceof PDFNumber ? value.asNumber() : 0;
	};
	const top: Bookmark = { dict: root, ref: root, kids: [], open: true };
	const all = [top];
	// A damaged outline may go round in a circle.
	const visited = new Set<PDFObject>([root]);
	// The list grows while it is being read.
	for (const { dict, kids } of all) {
		let ref = dict.get(name("First"));
		while (ref !== undefined) {
			const kid = root.context.lookup(ref);
			if (!(kid instanceof PDFDict) || visited.has(kid)) {
				break;
			}
			visited.add(kid);
			const bookmark = { dict: kid, ref, kids: [], open: count(kid) > 0 };
			kids.push(bookmark);
			all.push(bookmark);
			ref = kid.get(name("Next"));
		}
	}
	return all;
}

/** Writes the links between the bookmark and those right under it. */
function connect(
	{ dict, open }: Bookmark,
	ref: PDFObject,
	kids: readonly Bookmark[],
	shown: number,
): void {
	const set = (target: PDFDict, key: string, value?: PDFObject): void => {
		if (value === undefined) {
			target.delete(name(key));
		} else {
			target.set(name(key), value);
		}
	};
	set(dict, "First", kids.at(0)?.ref);
	set(dict, "Last", kids.at(-1)?.ref);
	set(
		dict,
		"Count",
		kids.length === 0 ? undefined : PDFNumber.of(open ? shown : -shown),
	);
	for (const [i, kid] of kids.entries()) {
		set(kid.dict, "Parent", ref);
		set(kid.dict, "Prev", kids[i - 1]?.ref);
		set(kid.dict, "Next", kids[i + 1]?.ref);
	}
}

/**
 * Removes the bookmarks that lead to the pages about to be deleted (or to pages
 * that are already missing), and the names of such places. A bookmark with
 * others under it that lead elsewhere stays, only it doesn't lead anywhere.
 * The pages must still be in the document.
 */
export function removeBookmarksOf(
	doc: PDFDocument,
	pages: readonly PDFPage[],
): void {
	const deleted = new Set(pages.map((page) => page.ref));
	const isMissing = (page: PDFRef | null): boolean =>
		page !== null &&
		(deleted.has(page) || doc.context.lookup(page) === undefined);
	const destinations = new Destinations(doc);
	const leadsToMissing = (value: PDFObject | undefined): boolean =>
		isMissing(destinations.pageRef(destinations.find(value)));

	removeFromOutline(doc, leadsToMissing);
	for (const list of namedLists(doc)) {
		const missing = list.entries.filter(([, value]) => leadsToMissing(value));
		if (missing.length > 0) {
			list.remove(new Set(missing.map(([, value]) => value)));
		}
	}
}

function removeFromOutline(
	doc: PDFDocument,
	leadsToMissing: (value: PDFObject | undefined) => boolean,
): void {
	const root = dictIn(doc.catalog, "Outlines");
	const outlineRef = doc.catalog.get(name("Outlines"));
	if (root === undefined || outlineRef === undefined) {
		return;
	}
	const removed = new Set<Bookmark>();
	/** How many bookmarks are shown under each one when it is open. */
	const shown = new Map<Bookmark, number>();
	let changed = false;
	// From the end: those under a bookmark are decided before it.
	for (const bookmark of readBookmarks(root).toReversed()) {
		const { dict } = bookmark;
		const action = dictIn(dict, "A");
		const target =
			action !== undefined && isGoTo(action)
				? action.get(name("D"))
				: dict.get(name("Dest"));
		const lost = leadsToMissing(target);
		const leads = target !== undefined || action !== undefined;
		const kids = bookmark.kids.filter((kid) => !removed.has(kid));
		if (lost) {
			for (const key of ["Dest", "A", "SE"]) {
				dict.delete(name(key));
			}
		}
		if (kids.length < bookmark.kids.length || lost) {
			changed = true;
		}
		// A heading that leads nowhere goes with the last bookmark under it.
		if (
			kids.length === 0 &&
			(lost || (!leads && bookmark.kids.length > 0 && dict !== root))
		) {
			removed.add(bookmark);
		}
		const count = kids.reduce(
			(sum, kid) => sum + 1 + (kid.open ? (shown.get(kid) ?? 0) : 0),
			0,
		);
		shown.set(bookmark, count);
		if (changed) {
			connect(bookmark, dict === root ? outlineRef : bookmark.ref, kids, count);
		}
		if (dict === root && changed && kids.length === 0) {
			doc.catalog.delete(name("Outlines"));
			// "Show the bookmarks after opening" would open an empty panel.
			if (doc.catalog.get(name("PageMode")) === name("UseOutlines")) {
				doc.catalog.delete(name("PageMode"));
			}
		}
	}
}
