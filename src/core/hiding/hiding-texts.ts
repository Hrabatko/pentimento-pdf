// Texts about hiding personal data for the user (spec 027): the summary before
// the copy, the name of the file, the copied text and errors.
import {
	type Message,
	type MessageKey,
	message,
	pluralMessage,
} from "../i18n/index.ts";
import { describePages } from "../page-order.ts";
import type { HidingList } from "./hiding-list.ts";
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

export interface Summary {
	/** How many data and places will be hidden. */
	readonly hidden: Message;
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

/** What the user should know before the copy is made. */
export function summaryOf(list: HidingList, hasPassword: boolean): Summary {
	const { items, document } = list;
	const places = items.flatMap((item) => item.places);
	const hidden = places.filter((place) => place.hidden);
	const visible = places.filter((place) => !place.hidden);
	const used = new Set(hidden.map(({ item }) => item));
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
		"hide.summary.pictures",
		pagesWhere(
			list,
			({ hasPictures, isWithoutText }) => hasPictures && !isWithoutText,
		),
	);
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
		hidden: pluralMessage("hide.summary.items", used.size, {
			places: pluralMessage("hide.summary.places", hidden.length),
		}),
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
		case "in-picture":
			return message("hide.error.inPicture", {
				pages: describePages(error.pages),
			});
		case "still-there":
			return error.page === null
				? message("hide.error.stillInFile")
				: message("hide.error.stillThere", { page: error.page + 1 });
	}
}
