// Texts about hiding personal data for the user (spec 027): the summary before
// the copy, the name of the file, the copied text and errors.
import {
	type Message,
	type MessageKey,
	message,
	pluralMessage,
} from "../i18n/index.ts";
import { describePages } from "../page-order.ts";
import { shareArea } from "./drawings.ts";
import type { HidingList, ListedArea, ListedItem } from "./hiding-list.ts";
import type { HiddenKind } from "./patterns.ts";
import type { HidingError } from "./read-pages.ts";
import { TextCleaner } from "./text-cleaner.ts";

export const LABEL_WORDS: Readonly<Record<HiddenKind, MessageKey>> = {
	person: "hide.label.person",
	company: "hide.label.company",
	address: "hide.label.address",
	other: "hide.label.data",
	"birth-number": "hide.label.birthNumber",
	"company-id": "hide.label.companyId",
	"tax-id": "hide.label.taxId",
	account: "hide.label.account",
	phone: "hide.label.phone",
	email: "hide.label.email",
};

/** What will be hidden, for the running total (028) and the summary. */
function countHidden(
	items: readonly ListedItem[],
	areas: readonly ListedArea[],
): { items: number; places: number; areas: number } {
	const places = items.map((item) => item.places.filter((p) => p.hidden));
	return {
		items: places.filter(({ length }) => length > 0).length,
		places: places.flat().length,
		areas: areas.filter(({ hidden }) => hidden).length,
	};
}

/** "Skryje se 7 údajů · 12 míst · 1 obdélník" (028). */
export function totalOf(
	items: readonly ListedItem[],
	areas: readonly ListedArea[],
): Message {
	const count = countHidden(items, areas);
	const black = pluralMessage("hide.total.areas", count.areas);
	if (count.items === 0) {
		return count.areas === 0
			? message("hide.total.nothing")
			: message("hide.total.onlyAreas", { areas: black });
	}
	const hidden = pluralMessage("hide.total", count.items, {
		places: pluralMessage("hide.item.places", count.places),
	});
	return count.areas === 0
		? hidden
		: message("hide.total.withAreas", { items: hidden, areas: black });
}

/** "4 místa", or "3 ze 4 míst" when some of them stay visible (028). */
export function placesText({ hidden, places }: ListedItem): Message {
	const count = places.filter((place) => place.hidden).length;
	return !hidden || count === places.length
		? pluralMessage("hide.item.places", places.length)
		: pluralMessage("hide.item.partly", places.length, { hidden: count });
}

export interface Summary {
	/** How many data, places and rectangles will be hidden. */
	readonly hidden: readonly Message[];
	/** What to check before using the copy; may be empty. */
	readonly warnings: readonly Message[];
	/** What else the copy won't have. */
	readonly leftOut: readonly Message[];
}

const pagesWhere = (
	{ document }: HidingList,
	is: (page: HidingList["document"]["pages"][number]) => boolean,
): number[] =>
	document.pages.flatMap((page, index) => (is(page) ? [index] : []));

export const pagesWithoutText = (list: HidingList): number[] =>
	pagesWhere(list, ({ isWithoutText }) => isWithoutText);

/** Pages whose text can be recognised first (008). */
export const scannedPages = (list: HidingList): number[] =>
	pagesWhere(list, ({ isScan }) => isScan);

/** Pages with pictures nobody has looked into: neither the program nor the user. */
function pagesWithPictures(
	list: HidingList,
	black: readonly ListedArea[],
): number[] {
	return list.document.pages.flatMap(({ isWithoutText, pictures }, index) =>
		!isWithoutText &&
		pictures.some(
			({ box, isRecognised }) =>
				!isRecognised &&
				!black.some((area) => area.page === index && shareArea(area.box, box)),
		)
			? [index]
			: [],
	);
}

/** Other pages with the picture that is under a rectangle (a logo). */
function pagesWithSamePicture(
	{ document }: HidingList,
	black: readonly ListedArea[],
): number[] {
	const isBlack = (page: number, box: ListedArea["box"]): boolean =>
		black.some((area) => area.page === page && shareArea(area.box, box));
	const covered = new Set(
		document.pages.flatMap(({ pictures }, page) =>
			pictures.filter(({ box }) => isBlack(page, box)).map(({ id }) => id),
		),
	);
	return document.pages.flatMap(({ pictures }, page) =>
		pictures.some(({ id, box }) => covered.has(id) && !isBlack(page, box))
			? [page]
			: [],
	);
}

/** What the user should know before the copy is made. */
export function summaryOf(list: HidingList, hasPassword: boolean): Summary {
	const { items, document } = list;
	const places = items.flatMap((item) => item.places);
	const visible = places.filter((place) => !place.hidden);
	const count = countHidden(items, list.areas);
	const black = list.areas.filter((area) => area.hidden);
	const warnings: Message[] = [];
	if (visible.length > 0) {
		const texts = [...new Set(visible.map(({ text }) => text))];
		warnings.push(
			pluralMessage("hide.summary.visible", visible.length, {
				texts: shortList(texts),
			}),
		);
	}
	// The program never proposes these.
	const byUser = new Set<HiddenKind>(["person", "company", "address"]);
	if (!items.some(({ kind, hidden }) => hidden && byUser.has(kind))) {
		warnings.push(message("hide.summary.onlySuggested"));
	}
	const add = (key: MessageKey, pages: readonly number[]): void => {
		if (pages.length > 0) {
			warnings.push(message(key, { pages: describePages(pages) }));
		}
	};
	add("hide.summary.withoutText", pagesWithoutText(list));
	add(
		"hide.summary.unknownText",
		pagesWhere(list, ({ hasUnknownText }) => hasUnknownText),
	);
	add(
		"hide.summary.unreadable",
		pagesWhere(list, ({ flow }) => flow === null),
	);
	add(
		"hide.summary.recognized",
		pagesWhere(list, ({ pictures }) =>
			pictures.some(({ isRecognised }) => isRecognised),
		),
	);
	add("hide.summary.samePicture", pagesWithSamePicture(list, black));
	add("hide.summary.pictures", pagesWithPictures(list, black));
	const leftOut: Message[] = [];
	if (document.comments > 0) {
		leftOut.push(pluralMessage("hide.summary.comments", document.comments));
	}
	if (document.signatures > 0) {
		leftOut.push(message("hide.summary.signatures"));
	}
	if (hasPassword) {
		leftOut.push(message("hide.summary.password"));
	}
	leftOut.push(message("hide.summary.properties"));
	return {
		hidden: [
			...(count.items > 0 || count.areas === 0
				? [
						pluralMessage("hide.summary.items", count.items, {
							places: pluralMessage("hide.summary.places", count.places),
						}),
					]
				: []),
			...(count.areas > 0
				? [pluralMessage("hide.summary.areas", count.areas)]
				: []),
		],
		warnings,
		leftOut,
	};
}

const LONGEST_LIST = 6;

const shortList = (texts: readonly string[]): string =>
	texts.slice(0, LONGEST_LIST).join(", ") +
	(texts.length > LONGEST_LIST ? "…" : "");

/** "Smlouva Novák.pdf" → "Smlouva [JMÉNO 1] – bez údajů.pdf". */
export function copyFileName(
	fileName: string,
	list: HidingList,
	ending: string,
): string {
	const name = fileName.replace(/\.pdf$/i, "");
	const cleaned = new TextCleaner(list.hiddenItems)
		.replace(name)
		// A label may have signs Windows doesn't allow in a name.
		.replace(/[\\/:*?"<>|]/g, "-");
	return `${cleaned} – ${ending}.pdf`;
}

/** The text of the copy; `heading` = the row before every page. */
export function copiedText(
	pages: readonly string[],
	heading: (page: number) => string,
): string {
	return pages
		.map((text, i) => `${heading(i + 1)}\n\n${text}`.trimEnd())
		.join("\n\n")
		.concat("\n");
}

export function hidingErrorMessage(error: HidingError): Message | null {
	switch (error.kind) {
		case "cancelled":
			return null;
		case "load-failed":
			return message("hide.error.load");
		case "save-failed":
			return message("hide.error.save");
		case "label":
			return message("hide.error.label", { label: error.label });
		case "unreadable":
			return message("hide.error.unreadable", {
				pages: describePages(error.pages),
			});
		case "still-there":
			return error.page === null
				? message("hide.error.stillInFile")
				: message("hide.error.stillThere", { page: error.page + 1 });
	}
}
