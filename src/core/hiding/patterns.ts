// What to look for when some data are to be hidden (spec 027): the text itself
// anywhere in the document, and also what else gives the same thing away – a
// name in another case or the surname alone, a company without "s.r.o.", a name
// in an e-mail address. Those are only "similar" and the user checks them.
import { KNOWN_KINDS, type KnownKind } from "./known-data.ts";
import {
	comparable,
	isDigit,
	isLetter,
	plainSearchText,
	type SearchText,
	withoutAccent,
} from "./search-text.ts";
import { WordForms } from "./word-forms.ts";

/** What the user says the marked text is. */
export const MARKED_KINDS = ["person", "company", "address", "other"] as const;
export type MarkedKind = (typeof MARKED_KINDS)[number];
export type HiddenKind = MarkedKind | KnownKind;

export const isKnownKind = (kind: HiddenKind): kind is KnownKind =>
	KNOWN_KINDS.some((known) => known === kind);

/** Part of the searched text, by the characters compared. */
export interface Match {
	readonly from: number;
	readonly to: number;
	/** "whole" = the text the user marked, the others are similar to it. */
	readonly rank: "whole" | "part" | "form";
}

export type Pattern = (text: SearchText) => Match[];

/** A shorter text would be found in every other word. */
const MIN_LENGTH = 2;
/** The least letters of a text looked for also inside longer words. */
const MIN_INSIDE = 4;

const TITLES = new Set(
	[
		"pan paní pani slečna p sl mr mrs ms ing arch mga bca bc mgr mudr mvdr mddr",
		"judr phdr rndr pharmdr thdr thlic thmgr paeddr rsdr dr doc prof phd thd csc",
		"drsc dis mba llm msc bsc",
	]
		.join(" ")
		.split(" "),
);

const LEGAL_FORMS = [
	"spol\\.?\\s*s\\s*r\\.?\\s*o\\.?",
	"sp\\.\\s*z\\s*o\\.\\s*o\\.?",
	...["sro", "as", "vos", "ks", "zs", "zú", "ops", "sp", "po", "sa"].map(
		(letters) => [...letters].join("\\.\\s*").concat("\\.?"),
	),
	"SE|Ltd\\.?|LLC|Inc\\.?|GmbH|AG|KG|plc",
];
const LEGAL_FORM = new RegExp(`[\\s,]+(?:${LEGAL_FORMS.join("|")})\\s*$`, "iu");
const LEGAL_FORM_FIRST = new RegExp(
	`^[\\s,]+(?:${LEGAL_FORMS.join("|")})(?!\\p{L})`,
	"iu",
);

/** Is it a name of a company? `after` = what is written after it. */
export const hasLegalForm = (text: string, after = ""): boolean =>
	LEGAL_FORM.test(text) || LEGAL_FORM_FIRST.test(after);

const ABBREVIATION = /(?:^|\P{L})(?:\p{L}|Ltd|Inc)$/iu;

/** Does the dot after the text belong to it: "Contoso s.r.o", "Novák J"? */
export const isAbbreviation = (text: string): boolean =>
	ABBREVIATION.test(text);

/** How the legal forms are compared. */
const LEGAL_ENDINGS =
	"spolsro spzoo sro as vos ks zs zú ops se ltd llc inc gmbh ag plc".split(" ");

export function patternOf(kind: MarkedKind, text: string): Pattern | null {
	const whole = comparable(text);
	if (whole.length < MIN_LENGTH) {
		return null;
	}
	const finders: Pattern[] = [(searched) => wholes(searched, whole, "whole")];
	if (kind === "person") {
		finders.push(...personFinders(text));
	} else if (kind === "company") {
		finders.push(...companyFinders(text));
	} else if (kind === "address") {
		finders.push(...addressFinders(text));
	} else {
		const others = otherNotations(whole);
		finders.push(
			(searched) => insideWords(searched, whole),
			(searched) => others.flatMap((other) => wholes(searched, other, "form")),
		);
	}
	return (searched) => finders.flatMap((find) => find(searched));
}

/**
 * May the whole row be a part of the text, when it is in more than two rows?
 * Without this a table with many small cells would take seconds.
 */
export function mayBeInside(text: string): (row: SearchText) => boolean {
	const whole = comparable(text);
	const initials = new Set(
		wordsOf(plainSearchText(text)).map(({ plain }) => plain[0]),
	);
	return (row) => {
		if (whole.includes(row.text)) {
			return true;
		}
		// Another case of a name, or its initial.
		const words = wordsOf(row);
		const inWords = words.reduce((sum, word) => sum + word.text.length, 0);
		return (
			inWords === row.text.length &&
			words.every(({ plain }) => initials.has(plain[0]))
		);
	};
}

/**
 * A number the program doesn't know (a birth number with a mistake in it) may
 * also be written without the slash, or as a tax number.
 */
function otherNotations(number: string): string[] {
	if (!/^[\d/]{8,11}$/.test(number)) {
		return [];
	}
	const digits = number.replaceAll("/", "");
	return [
		digits,
		`${digits.slice(0, 6)}/${digits.slice(6)}`,
		`cz${digits}`,
		`sk${digits}`,
	].filter((other) => other !== number);
}

const letters = (text: string): number =>
	[...text].filter((char) => isLetter(char)).length;

/** All places of the text, also inside words. */
function* occurrences(text: string, wanted: string): Generator<number> {
	for (
		let from = text.indexOf(wanted);
		from >= 0;
		from = text.indexOf(wanted, from + 1)
	) {
		yield from;
	}
}

/** The text standing alone, not inside a longer word or number. */
export function wholes(
	{ text, breaks }: SearchText,
	wanted: string,
	rank: Match["rank"] = "whole",
): Match[] {
	const found: Match[] = [];
	for (const from of occurrences(text, wanted)) {
		const to = from + wanted.length;
		if (breaks[from] === true && breaks[to] === true) {
			found.push({ from, to, rank });
		}
	}
	return found;
}

/** The text inside longer words; the whole word is then hidden. */
function insideWords(searched: SearchText, wanted: string): Match[] {
	const { text, breaks } = searched;
	if (letters(wanted) < MIN_INSIDE) {
		return [];
	}
	const found: Match[] = [];
	for (const start of occurrences(text, wanted)) {
		let from = start;
		let to = start + wanted.length;
		const splitsNumber =
			(!breaks[from] && isDigit(text[from]) && isDigit(text[from - 1])) ||
			(!breaks[to] && isDigit(text[to]) && isDigit(text[to - 1]));
		if ((breaks[from] && breaks[to]) || splitsNumber) {
			continue;
		}
		while (!breaks[from]) {
			from--;
		}
		while (!breaks[to]) {
			to++;
		}
		found.push({ from, to, rank: "form" });
	}
	return found;
}

/** E-mail and web addresses with the word in them, whatever its accents. */
function inAddresses(searched: SearchText, wanted: string): Match[] {
	const { text, plain, breaks, spaces, capital } = searched;
	const word = [...wanted].map(withoutAccent).join("");
	if (letters(word) < MIN_INSIDE) {
		return [];
	}
	const found: Match[] = [];
	let done = 0;
	for (const start of occurrences(plain, word)) {
		if (start < done) {
			continue;
		}
		let from = start;
		let to = start + word.length;
		while (!spaces[from]) {
			from--;
		}
		while (!spaces[to]) {
			to++;
		}
		const token = text.slice(from, to);
		const looksLikeAddress =
			token.includes("@") ||
			/^(?:www|http)/.test(token) ||
			// novak.example.com, novak_smlouva: small letters without accents.
			(token === plain.slice(from, to) &&
				!capital.slice(from, to).includes(true) &&
				breaks.slice(from + 1, to).includes(true));
		if (looksLikeAddress) {
			found.push({ from, to, rank: "form" });
			done = to;
		}
	}
	return found;
}

interface Word {
	readonly from: number;
	readonly to: number;
	readonly text: string;
	readonly plain: string;
	readonly capital: boolean;
}

/** Words of letters in the text. */
export function wordsOf({ text, plain, capital, breaks }: SearchText): Word[] {
	const words: Word[] = [];
	let from = 0;
	for (let to = 1; to <= text.length; to++) {
		if (breaks[to]) {
			if (isLetter(text[from])) {
				words.push({
					from,
					to,
					text: text.slice(from, to),
					plain: plain.slice(from, to),
					capital: capital[from] === true,
				});
			}
			from = to;
		}
	}
	return words;
}

/** Another case of the word, or the word without accents (Novak). */
class NameWord {
	readonly #forms: WordForms;
	/** Also of the basic form: Novák of Novákem. */
	readonly #plain: ReadonlySet<string>;

	constructor(word: string) {
		this.#forms = new WordForms(word);
		this.#plain = new Set(
			this.#forms.bases.map((base) => [...base].map(withoutAccent).join("")),
		);
	}

	/** The shortest possible basic forms; the others have them inside. */
	get bases(): string[] {
		const { bases } = this.#forms;
		return bases.filter(
			(base) => !bases.some((other) => other !== base && base.includes(other)),
		);
	}

	matches(word: Word): boolean {
		return (
			word.capital &&
			(this.#forms.has(word.text) ||
				(word.text === word.plain && this.#plain.has(word.plain)))
		);
	}

	/** "J." for Jan. */
	isInitial({ text, capital }: Word): boolean {
		return capital && text === this.#forms.word[0];
	}
}

function personFinders(name: string): Pattern[] {
	const tokens = name
		.split(/[\s,]+/)
		.map((token) => wordsOf(plainSearchText(token)).map(({ text }) => text))
		.filter((parts) => parts.length > 0 && !TITLES.has(parts.join("")));
	// "Nováková-Svobodová" is one surname with two words.
	const surnames = tokens.at(-1) ?? [];
	const given = tokens.slice(0, -1).flat();
	const surnameWords = surnames
		.filter((word) => word.length > 1)
		.map((word) => new NameWord(word));
	if (surnameWords.length === 0) {
		return [];
	}
	const givenWords = given.map((word) => new NameWord(word));
	const wholeName = [...given, ...surnames].join("");
	const byWords = (searched: SearchText): Match[] => {
		const words = wordsOf(searched);
		const found: Match[] = [];
		const isGiven = (word: Word | undefined): boolean =>
			word !== undefined &&
			givenWords.some((name) => name.matches(word) || name.isInitial(word));
		const isSurname = (word: Word | undefined): boolean =>
			word !== undefined && surnameWords.some((name) => name.matches(word));
		for (let i = 0; i < words.length; i++) {
			if (!isSurname(words[i])) {
				continue;
			}
			let [first, last] = [i, i];
			const touches = (a: number, b: number): boolean =>
				words[a]?.to === words[b]?.from;
			while (
				last - i + 1 < surnames.length &&
				touches(last, last + 1) &&
				isSurname(words[last + 1])
			) {
				last++;
			}
			while (
				i - first < given.length &&
				touches(first - 1, first) &&
				isGiven(words[first - 1])
			) {
				first--;
			}
			if (first === i) {
				// The surname first: Novák Jan.
				const end = last + given.length;
				while (
					last < end &&
					touches(last, last + 1) &&
					isGiven(words[last + 1])
				) {
					last++;
				}
			}
			const from = words[first]?.from ?? 0;
			const to = words[last]?.to ?? from;
			found.push({
				from,
				to,
				rank: surnames.includes(searched.text.slice(from, to))
					? "part"
					: "form",
			});
			i = last;
		}
		return found;
	};
	return [
		(searched) => wholes(searched, wholeName, "whole"),
		byWords,
		...surnameWords
			.flatMap(({ bases }) => bases)
			.map(
				(word) =>
					(searched: SearchText): Match[] =>
						inAddresses(searched, word),
			),
	];
}

function companyFinders(name: string): Pattern[] {
	const base = name.replace(LEGAL_FORM, "");
	const wanted = comparable(base);
	if (letters(wanted) < 3) {
		return [];
	}
	const words = wordsOf(plainSearchText(base));
	const forms = words.map(({ text }) => new NameWord(text));
	const onlyWords = words.map(({ text }) => text).join("") === wanted;
	const capital = words[0]?.capital === true;
	/** Together with "s.r.o." right after it. */
	const withForm = (searched: SearchText, match: Match): Match => {
		const { text, breaks } = searched;
		const ending = LEGAL_ENDINGS.find(
			(letters) =>
				text.startsWith(letters, match.to) && breaks[match.to + letters.length],
		);
		return ending === undefined
			? match
			: { ...match, to: match.to + ending.length };
	};
	return [
		(searched) =>
			wholes(searched, wanted, "part")
				// "Stavba s.r.o." isn't every "stavba".
				.filter(({ from }) => !capital || searched.capital[from] === true)
				.map((match) => withForm(searched, match)),
		(searched) => {
			if (!onlyWords || !capital) {
				return [];
			}
			const all = wordsOf(searched);
			return all.flatMap((word, i): Match[] => {
				const last = all[i + forms.length - 1];
				const fits = forms.every((form, j) => {
					const other = all[i + j];
					return (
						other !== undefined &&
						(j === 0 || all[i + j - 1]?.to === other.from) &&
						(form.matches(other) || other.text === words[j]?.text)
					);
				});
				return fits && word.capital && last !== undefined
					? [
							withForm(searched, {
								from: word.from,
								to: last.to,
								rank: "form",
							}),
						]
					: [];
			});
		},
		(searched) => inAddresses(searched, wanted),
	];
}

/** The street with the number says it all, also without the town. */
function addressFinders(address: string): Pattern[] {
	const street = comparable(address.split(",")[0] ?? "");
	const whole = comparable(address);
	return street !== whole && /\p{N}/u.test(street) && letters(street) >= 3
		? [(searched) => wholes(searched, street, "part")]
		: [];
}
