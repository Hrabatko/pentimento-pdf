// Finds data with a clear shape in the text of a page (spec 027): what has
// check digits is proposed only when they are right, the rest by its shape or by
// the word before it ("tel."). Amounts, dates and deadlines are never proposed.
// All the places of the data are looked up later (data-search.ts).
import {
	isAccount,
	isBirthNumber,
	isCompanyId,
	isDate,
	isIban,
	isTaxId,
	type KnownKind,
	MIN_ACCOUNT,
} from "./known-data.ts";
import type { PageFlow, Segment } from "./page-flow.ts";

export interface Suggestion {
	readonly kind: KnownKind;
	/** As it is written in the document. */
	readonly text: string;
}

interface Hit extends Suggestion {
	readonly from: number;
	readonly to: number;
	/** false = only by its shape, which other numbers may have too. */
	readonly isSure: boolean;
}

/** So much of the text before a number may say what it is (characters). */
const BEFORE = 60;
/** So much of two rows is looked at where they meet. */
const ROW_END = 60;
/** Pieces of one row differ in height less than this (in font sizes). */
const SAME_ROW = 0.35;

/** Words right before a number (at most `distance` characters) say what it is. */
const label = (words: string, distance: number): RegExp =>
	new RegExp(
		`(?<!\\p{L})(?:${words})(?!\\p{L})[^\\p{N}@]{0,${distance}}$`,
		"iu",
	);
const LABELS = {
	phone: label(
		"tel|telefon\\p{L}*|mob|mobil\\p{L}*|gsm|fax|phone|cell|[tm](?=:)",
		20,
	),
	companyId: label(
		"i[čc]o?|i\\. ?[čc]|identifikační číslo\\p{L}*|company (?:id|no|number)",
		15,
	),
	taxId: label("di[čc]|i[čc] dph|vat(?: (?:id|no|number))?|tax id", 10),
	birthNumber: label("r\\. ?[čc]|r[čc]|rodn\\p{L}* [čc]ísl\\p{L}*", 10),
	account: label(
		"ú[čc](?:et|tu|tem|ty|tů)|[čc]\\. ?ú|ú\\. ?[čc]|account(?: (?:no|number))?",
		15,
	),
	/** A number of a document: eight digits after these aren't a company. */
	document: label(
		"symbol\\p{L}*|v\\. ?s|vs|faktur\\p{L}*|objednáv\\p{L}*|zakáz\\p{L}*|[čc]\\. ?j|invoice|order",
		15,
	),
} as const;

const MONEY = "kč|czk|eur|usd|gbp|pln|€|\\$|£|,-";
const UNITS =
	"%|ks|kwh|mwh|kg|t|g|km|m[23]?|l|h|hod|hodin\\p{L}*|let|dn\\p{L}+";
const AMOUNT_AFTER = new RegExp(
	`^ ?(?:${MONEY}|${UNITS})(?![\\p{L}\\p{N}:])`,
	"iu",
);
const AMOUNT_BEFORE = new RegExp(`(?<!\\p{L})(?:${MONEY}) ?$`, "iu");

/** A number begins here: not inside a word, a longer number or a date. */
const START = "(?<![\\p{L}\\p{N}]|\\p{N}[.,/-])";
const END = /^(?![\p{L}\p{N}]|[.,/-]\p{N})/u;

const NUMBER = new RegExp(`${START}(?=\\d)`, "gu");
const IBAN = /(?<![\p{L}\p{N}])[A-Z]{2} ?\d{2}(?=[ -]?[A-Z\d])/gu;
const TAX_ID = new RegExp(`${START}(CZ|SK)[ -]?(?=\\d)`, "giu");
const BIRTH_NUMBER = new RegExp(
	`${START}\\d{2} ?\\d{2} ?\\d{2}(?: ?[/-] ?| )?(\\d{3,4})(?!\\d)`,
	"gu",
);
const BANK = /(?<=\d) ?\/ ?(\d{4})(?!\d)/g;
const ACCOUNT = new RegExp(`${START}(?:(\\d{2,6}) ?- ?)?(?=\\d)`, "gu");
const FOREIGN_PHONE = /(?<![\p{L}\p{N}+]|\d[ .,/-])\(?(\+ ?|00 ?)(?=\d)/gu;
/** 777 123 456, 777123456, 0905 123 456; 777 12 34 56; 777 123456. */
const PHONE = new RegExp(
	`${START}(?:0?[1-9]\\d{2}([ .-]?)\\d{3}\\1\\d{3}|[1-9]\\d{2}([ .-])\\d{2}\\2\\d{2}\\2\\d{2}|[1-9]\\d{2} \\d{6})(?![\\p{L}\\p{N}])`,
	"gu",
);
/** Czech and Slovak mobile phones. */
const MOBILE = /^(?:60\d|70\d|7[2379]\d|09\d)/;
/** Landlines are proposed only when they are written as phones are. */
const LANDLINE = /^[2-9]\d{2}[ -].*(?<! 000)$/;
const COMPANY_ID = /^(?:\d{8}|\d{3} \d{2} \d{3}|\d{2} \d{2} \d{2} \d{2})$/;

/** Codes of banks that look like a year: "169/2011 Sb." isn't an account. */
const BANKS_LIKE_YEARS = new Set(["2010", "2020", "2060", "2070"]);
/** Banks with short account numbers (of charities, the police…). */
const BANKS_WITH_SHORT = new Set(
	"0100 0200 0300 0600 0710 0720 0800 0900".split(" "),
);

/** The same characters for all kinds of spaces, dashes and digits. */
const unified = (text: string): string =>
	text
		.normalize("NFKC")
		.replace(/\p{Cf}/gu, "")
		.replace(/[\p{Pd}\u2212]/gu, "-")
		.replace(/\s+/g, " ")
		// A form with a box for every digit.
		.replace(/(?<![\p{L}\p{N}])\d(?: [\d/]){7,}(?![\p{L}\p{N}])/gu, (digits) =>
			digits.replaceAll(" ", ""),
		);

/** 20261225 or 25122026. */
function looksLikeDate(digits: string): boolean {
	const number = (from: number, to: number): number =>
		Number(digits.slice(from, to));
	const isRecent = (year: number, month: number, day: number): boolean =>
		year >= 1900 && year < 2100 && isDate(year, month, day);
	return (
		isRecent(number(0, 4), number(4, 6), number(6, 8)) ||
		isRecent(number(4, 8), number(2, 4), number(0, 2))
	);
}

interface GroupEnd {
	readonly to: number;
	/** All characters so far without what is between the groups. */
	readonly written: string;
}

/** Groups of digits going on from the place; the number may end after each. */
function groupsFrom(
	text: string,
	from: number,
	between: RegExp,
	longest: number,
	group = /\d+/y,
): GroupEnd[] {
	const ends: GroupEnd[] = [];
	let written = "";
	let at = from;
	for (;;) {
		group.lastIndex = at;
		const [part] = group.exec(text) ?? [];
		if (part === undefined || written.length + part.length > longest) {
			return ends;
		}
		written += part;
		at += part.length;
		ends.push({ to: at, written });
		between.lastIndex = at;
		const [gap] = between.exec(text) ?? [];
		if (gap === undefined) {
			return ends;
		}
		at += gap.length;
	}
}

/** Looks for the data in one row, the surest ones first. */
class RowScanner {
	readonly #text: string;
	/** What is written on the row before the text. */
	readonly #before: string;
	readonly #hits: Hit[] = [];

	constructor(text: string, before = "") {
		this.#text = text;
		this.#before = before;
	}

	scan(): Hit[] {
		if (this.#text.includes("@")) {
			this.#findEmails();
		}
		// Six digits not far from each other: most rows have none.
		if (/\d(?:[^\d]{0,3}\d){5}/.test(this.#text)) {
			this.#findIbans();
			this.#findTaxIds();
			this.#findBirthNumbers();
			this.#findAccounts();
			this.#findForeignPhones();
			this.#findPhones();
			this.#findCompanyIds();
		}
		return this.#hits.sort((a, b) => a.from - b.from);
	}

	/** Takes the text unless a part of it is something else already. */
	#take(kind: KnownKind, from: number, to: number, isSure = true): void {
		if (!this.#hits.some((hit) => from < hit.to && to > hit.from)) {
			const text = this.#text.slice(from, to);
			this.#hits.push({ kind, from, to, text, isSure });
		}
	}

	#isAfter(words: RegExp, at: number): boolean {
		const own = this.#text.slice(Math.max(0, at - BEFORE), at);
		return words.test(
			at < BEFORE ? `${this.#before.slice(-BEFORE)} ${own}` : own,
		);
	}

	#endsAt(to: number): boolean {
		return END.test(this.#text.slice(to, to + 2));
	}

	#isAmount(from: number, to: number): boolean {
		return (
			AMOUNT_AFTER.test(this.#text.slice(to, to + 12)) ||
			AMOUNT_BEFORE.test(this.#text.slice(Math.max(0, from - 5), from))
		);
	}

	/** More digits after a space on either side: "1 777 123 456". */
	#goesOn(from: number, to: number): boolean {
		return (
			/\d $/.test(this.#text.slice(Math.max(0, from - 2), from)) ||
			/^ \d/.test(this.#text.slice(to, to + 2))
		);
	}

	#findEmails(): void {
		const text = this.#text;
		const domain = /[\p{L}\p{N}-]{1,63}(?:\.[\p{L}\p{N}-]{1,63}){0,8}/uy;
		for (let at = text.indexOf("@"); at >= 0; at = text.indexOf("@", at + 1)) {
			let from = at;
			while (
				at - from < 64 &&
				/[\p{L}\p{N}._%+-]/u.test(text[from - 1] ?? "")
			) {
				from--;
			}
			while (from < at && !/[\p{L}\p{N}]/u.test(text[from] ?? "")) {
				from++;
			}
			domain.lastIndex = at + 1;
			const parts = (domain.exec(text)?.[0] ?? "").split(".");
			while (parts.length > 0 && !/^\p{L}{2,}$/u.test(parts.at(-1) ?? "")) {
				parts.pop();
			}
			if (from < at && parts.length > 1) {
				this.#take("email", from, at + 1 + parts.join(".").length);
			}
		}
	}

	#findIbans(): void {
		for (const { index } of this.#text.matchAll(IBAN)) {
			const end = groupsFrom(
				this.#text,
				index,
				/[ -]/y,
				34,
				/[A-Z\d]+/y,
			).findLast(({ to, written }) => isIban(written) && this.#endsAt(to));
			if (end !== undefined) {
				this.#take("account", index, end.to);
			}
		}
	}

	#findTaxIds(): void {
		for (const match of this.#text.matchAll(TAX_ID)) {
			const country = match[1]?.toLowerCase() === "cz" ? "cz" : "sk";
			const end = groupsFrom(
				this.#text,
				match.index + match[0].length,
				/[ /]/y,
				10,
			).findLast(
				({ to, written }) => isTaxId(country, written) && this.#endsAt(to),
			);
			if (end !== undefined) {
				this.#take("tax-id", match.index, end.to);
			}
		}
		// The Slovak number is mostly written without the letters.
		for (const { index } of this.#text.matchAll(NUMBER)) {
			const [end] = groupsFrom(this.#text, index, / /y, 10);
			if (
				end !== undefined &&
				isTaxId("sk", end.written) &&
				this.#endsAt(end.to) &&
				this.#isAfter(LABELS.taxId, index)
			) {
				this.#take("tax-id", index, end.to);
			}
		}
	}

	#findBirthNumbers(): void {
		for (const match of this.#text.matchAll(BIRTH_NUMBER)) {
			const [text, end] = match;
			const from = match.index;
			const to = from + text.length;
			const hasSlash = text.includes("/");
			const mayBeAnother =
				// Nothing checks nine digits, so the slash must be there.
				(end?.length === 3 && !hasSlash) ||
				(!hasSlash && this.#isAmount(from, to)) ||
				(/^[\d ]+$/.test(text) && this.#goesOn(from, to)) ||
				this.#isAfter(LABELS.account, from) ||
				this.#isAfter(LABELS.phone, from);
			if (
				isBirthNumber(text.replace(/\D/g, "")) &&
				this.#endsAt(to) &&
				(!mayBeAnother || this.#isAfter(LABELS.birthNumber, from))
			) {
				this.#take("birth-number", from, to);
			}
		}
	}

	#findAccounts(): void {
		for (const match of this.#text.matchAll(BANK)) {
			const [slash, bank = ""] = match;
			const { index } = match;
			const to = index + slash.length;
			const [groups = ""] =
				/(?:\d+ )*\d+$/.exec(
					this.#text.slice(Math.max(0, index - 30), index),
				) ?? [];
			// With all the groups before the slash first: 20 0014 5399/0800.
			for (let at = index - groups.length; at < index; ) {
				const from = this.#accountFrom(at, this.#text.slice(at, index), bank);
				if (from !== null && this.#endsAt(to)) {
					this.#take("account", from, to);
					break;
				}
				const space = this.#text.indexOf(" ", at);
				at = space < 0 ? index : space + 1;
			}
		}
		// The bank may be written elsewhere.
		for (const match of this.#text.matchAll(ACCOUNT)) {
			const [before, prefix = ""] = match;
			const from = match.index;
			const end = groupsFrom(
				this.#text,
				from + before.length,
				/ /y,
				10,
			).findLast(
				({ to, written }) =>
					prefix.length + written.length >= MIN_ACCOUNT &&
					isAccount(prefix, written) &&
					this.#endsAt(to) &&
					!this.#isAmount(from, to),
			);
			if (end !== undefined && this.#isAfter(LABELS.account, from)) {
				this.#take("account", from, end.to);
			}
		}
	}

	/** Where the account begins, with its prefix; null = it isn't one. */
	#accountFrom(at: number, written: string, bank: string): number | null {
		const number = written.replaceAll(" ", "");
		const [before, prefix] =
			/(?<![\p{L}\p{N}]|\p{N}[.,/-])(\d{2,6}) ?- ?$/u.exec(
				this.#text.slice(Math.max(0, at - 12), at),
			) ?? ["", ""];
		const from = at - before.length;
		if (
			!isAccount(prefix ?? "", number) ||
			/[\p{L}\p{N}]$|\p{N}[.,/-]$/u.test(
				this.#text.slice(Math.max(0, from - 2), from),
			)
		) {
			return null;
		}
		const isYear = /^(?:19|20)/.test(bank);
		if (isYear && !BANKS_LIKE_YEARS.has(bank)) {
			return null;
		}
		return before !== "" ||
			number.length >= (isYear ? 8 : MIN_ACCOUNT) ||
			BANKS_WITH_SHORT.has(bank) ||
			this.#isAfter(LABELS.account, from)
			? from
			: null;
	}

	/** With the code of the country: +420 777 123 456, 0049 30 1234567. */
	#findForeignPhones(): void {
		for (const match of this.#text.matchAll(FOREIGN_PHONE)) {
			const from = match.index;
			const at = from + match[0].length;
			const isNear = /^42[01]/.test(this.#text.slice(at, at + 3));
			const end = groupsFrom(
				this.#text,
				at,
				/ ?\(|\) ?|\.(?=\d)|[ /-]/y,
				15,
			).findLast(
				({ to, written }) =>
					(isNear ? written.length === 12 : written.length >= 8) &&
					(isNear || this.#endsAt(to)),
			);
			if (end === undefined) {
				continue;
			}
			const looksLikeAmount =
				this.#isAmount(from, end.to) ||
				(/^\d{1,3}(?: \d{3})+$/.test(this.#text.slice(at, end.to)) &&
					end.written.length < 10);
			if (
				isNear ||
				(match[1]?.startsWith("+") === true && !looksLikeAmount) ||
				this.#isAfter(LABELS.phone, from)
			) {
				this.#take("phone", from, end.to);
			}
		}
	}

	#findPhones(): void {
		for (const match of this.#text.matchAll(PHONE)) {
			const [text] = match;
			const from = match.index;
			const to = from + text.length;
			if (this.#isAfter(LABELS.phone, from)) {
				this.#take("phone", from, to);
			} else if (
				(MOBILE.test(text) || LANDLINE.test(text)) &&
				this.#endsAt(to) &&
				!this.#isAmount(from, to) &&
				!this.#goesOn(from, to)
			) {
				this.#take("phone", from, to, false);
			}
		}
		for (const { index } of this.#text.matchAll(NUMBER)) {
			if (!this.#isAfter(LABELS.phone, index)) {
				continue;
			}
			const end = groupsFrom(
				this.#text,
				index,
				/[ /-]|\.(?=\d)|\) ?/y,
				12,
			).findLast(({ to, written }) => written.length >= 7 && this.#endsAt(to));
			if (end !== undefined && !this.#isAmount(index, end.to)) {
				this.#take("phone", index, end.to);
			}
		}
	}

	#findCompanyIds(): void {
		for (const { index } of this.#text.matchAll(NUMBER)) {
			const isLabelled = this.#isAfter(LABELS.companyId, index);
			const end = groupsFrom(this.#text, index, / /y, 8).findLast(
				({ to, written }) =>
					written.length >= (isLabelled ? 6 : 8) &&
					isCompanyId(written.padStart(8, "0")) &&
					this.#endsAt(to),
			);
			if (
				end !== undefined &&
				(isLabelled ||
					(COMPANY_ID.test(this.#text.slice(index, end.to)) &&
						!looksLikeDate(end.written) &&
						!this.#isAmount(index, end.to) &&
						!this.#goesOn(index, end.to) &&
						!this.#isAfter(LABELS.document, index)))
			) {
				this.#take("company-id", index, end.to, isLabelled);
			}
		}
	}
}

/** The characters as they are written, with spaces. */
function writtenIn(flow: PageFlow, { from, to }: Segment): string {
	let text = "";
	for (let i = from; i < to; i++) {
		text += `${flow.spaces[i] === 1 ? " " : ""}${flow.chars[i] ?? ""}`;
	}
	return unified(text);
}

/** Kinds with check digits, which no two pieces have together by accident. */
const CHECKED = new Set<KnownKind>(["birth-number", "tax-id", "account"]);

/** Data divided by the end of a row: `from` in it, `to` in the next one. */
function acrossRows(row: string, nextRow: string): Hit[] {
	const end = row.slice(-ROW_END);
	const start = nextRow.slice(0, ROW_END);
	const a = end.trimEnd();
	const b = start.trimStart();
	const mayGoOn =
		/@\S*$/.test(a) ||
		/^\S*@/.test(b) ||
		(/(?:[\d/+-]|CZ|SK)$/i.test(a) && /^[\d/]/.test(b));
	if (!mayGoOn) {
		return [];
	}
	const alone = [
		...new RowScanner(a).scan(),
		...new RowScanner(b).scan().map((hit) => ({
			...hit,
			from: hit.from + a.length,
			to: hit.to + a.length,
		})),
	];
	const joined = [" ", ""].map((space) => {
		const withoutSpace = (at: number): number =>
			at > a.length ? at - space.length : at;
		const hits = new RowScanner(a + space + b).scan().map((hit) => ({
			...hit,
			from: withoutSpace(hit.from),
			to: withoutSpace(hit.to),
		}));
		return hits.filter((hit) => {
			const { from, to } = hit;
			return (
				from < a.length &&
				to > a.length &&
				// Cells of a table under each other aren't one number.
				(hit.isSure || /\p{L}/u.test(a)) &&
				alone.every(
					(other) =>
						from >= other.to ||
						to <= other.from ||
						(CHECKED.has(hit.kind) && from <= other.from && to >= other.to),
				)
			);
		});
	});
	return (joined.find((hits) => hits.length > 0) ?? []).map((hit) => ({
		...hit,
		from: row.length - end.length + hit.from,
		to: start.length - b.length + hit.to - a.length,
	}));
}

/** Are the pieces in the same row (cells of a table)? */
const isBeside = (a: Segment | undefined, b: Segment | undefined): boolean =>
	a !== undefined &&
	b !== undefined &&
	a.angle === b.angle &&
	Math.abs(a.height - b.height) < SAME_ROW * b.size;

/** Does the text of a column go on there, not in another cell of a table? */
const isUnder = (a: Segment, b: Segment | undefined): boolean =>
	b !== undefined && !isBeside(a, b) && b.start < a.end && b.end > a.start;

/** What the program proposes to hide on the page, from its top. */
export function suggestionsOn(flow: PageFlow): Suggestion[] {
	const { segments } = flow;
	const rows = segments.map((segment) => writtenIn(flow, segment));
	const hits = segments.map((segment, i): Hit[] => {
		const previous = isBeside(segments[i - 1], segment) ? rows[i - 1] : "";
		return new RowScanner(rows[i] ?? "", previous).scan();
	});
	const divided = segments.map((segment, i) =>
		segment.next.flatMap((next) => {
			const found = acrossRows(rows[i] ?? "", rows[next] ?? "").filter(
				// "Okno typ 205 | 125 500" in a table isn't a phone number.
				({ isSure }) => isSure || isUnder(segment, segments[next]),
			);
			for (const { from, to } of found) {
				// The pieces aren't data of their own.
				hits[i] = (hits[i] ?? []).filter((hit) => hit.to <= from);
				hits[next] = (hits[next] ?? []).filter((hit) => hit.from >= to);
			}
			return found;
		}),
	);
	return segments
		.flatMap((_, i) => [...(hits[i] ?? []), ...(divided[i] ?? [])])
		.map(({ kind, text }) => ({ kind, text }));
}

/** The kind of a text that is nothing but such data; null = something else. */
export function knownKindOf(text: string): KnownKind | null {
	const written = unified(text).trim();
	const [hit] = new RowScanner(written).scan();
	return hit !== undefined && hit.from === 0 && hit.to === written.length
		? hit.kind
		: null;
}
