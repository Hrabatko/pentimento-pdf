// How the document's properties and hidden data are told to the user (spec 021):
// dates and sizes by the language, lists of what there is and what was removed.
import type { DocumentDate } from "./document-properties.ts";
import type { HiddenData } from "./hidden-data.ts";
import {
	type Language,
	type Message,
	type MessageKey,
	message,
	pluralMessage,
} from "./i18n/index.ts";

/** British English, like the rest of the English texts of dates: day first. */
const LOCALES: Readonly<Record<Language, string>> = {
	cs: "cs-CZ",
	en: "en-GB",
};

/** The user's own time zone; what isn't a date is shown as it is written. */
export function formatDate(
	{ date, text }: DocumentDate,
	language: Language,
): string {
	return date === null
		? text
		: new Intl.DateTimeFormat(LOCALES[language], {
				dateStyle: "medium",
				timeStyle: "medium",
			}).format(date);
}

/** "1,25 MB (1 310 720 B)"; as in Windows, 1 kB = 1024 bytes. */
export function formatFileSize(bytes: number, language: Language): string {
	const number = (value: number): string =>
		new Intl.NumberFormat(LOCALES[language], {
			maximumFractionDigits: 2,
		}).format(value);
	const exact = `${number(bytes)} B`;
	const unit = [
		["GB", 1024 ** 3],
		["MB", 1024 ** 2],
		["kB", 1024],
	].find(([, size]) => bytes >= Number(size));
	return unit === undefined
		? exact
		: `${number(bytes / Number(unit[1]))} ${unit[0]} (${exact})`;
}

/** The messages as one, divided by commas; null = there are none. */
function list(items: readonly Message[]): Message | null {
	return items.reduce<Message | null>(
		(joined, item) =>
			joined === null
				? item
				: message("common.list", { first: joined, second: item }),
		null,
	);
}

const PROPERTY_NAMES: Readonly<
	Record<HiddenData["properties"][number], MessageKey>
> = {
	title: "hidden.item.title",
	author: "hidden.item.author",
	subject: "hidden.item.subject",
	keywords: "hidden.item.keywords",
	creator: "hidden.item.creator",
	producer: "hidden.item.producer",
	created: "hidden.item.created",
	modified: "hidden.item.modified",
	other: "hidden.item.more",
};

/** What the document has, one message for each kind. */
export function describeHiddenData(found: HiddenData): Message[] {
	const properties = list(
		found.properties.map((item) => message(PROPERTY_NAMES[item])),
	);
	const files = list(
		found.attachments.map((file) =>
			file === ""
				? message("hidden.unnamedFile")
				: message("hidden.file", { file }),
		),
	);
	return [
		...(properties === null
			? []
			: [message("hidden.properties", { items: properties })]),
		...(files === null
			? []
			: [
					pluralMessage("hidden.attachments", found.attachments.length, {
						files,
					}),
				]),
		...(found.scripts ? [message("hidden.scripts")] : []),
	];
}

/** "Odstraněno: popisné údaje, 2 přílohy, skripty." */
export function removedMessage(found: HiddenData): Message {
	const items = list([
		...(found.properties.length > 0
			? [message("hidden.removed.properties")]
			: []),
		...(found.attachments.length > 0
			? [pluralMessage("hidden.removed.files", found.attachments.length)]
			: []),
		...(found.scripts ? [message("hidden.removed.scripts")] : []),
	]);
	return items === null
		? message("hidden.none")
		: message("hidden.removed", { items });
}
