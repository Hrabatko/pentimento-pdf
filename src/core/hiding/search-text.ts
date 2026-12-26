// A text prepared for looking up personal data (spec 027): the same data may be
// written with other spaces, dashes, quotation marks, in capitals or divided at
// the end of a row, so only letters, digits and a few signs are compared. Every
// character left knows where it comes from.

export interface SearchText {
	/** Only what is compared, in lower case. */
	readonly text: string;
	/** The same without accents, character by character. */
	readonly plain: string;
	/** Where each character comes from (an index given by the caller). */
	readonly sources: readonly number[];
	/** Was it a capital letter? */
	readonly capital: readonly boolean[];
	/** Does a word end before this character? One more item for the end. */
	readonly breaks: readonly boolean[];
	/** Does a text without a space (a web address…) end before it? */
	readonly spaces: readonly boolean[];
	/** There is a dash at the end; it may divide a word at the end of a row. */
	readonly endsWithDash: boolean;
	/** There is a small letter right at the beginning. */
	readonly startsSmall: boolean;
}

/** One character as it is written. */
export interface WrittenChar {
	readonly char: string;
	readonly source: number;
	/** There is a space before it, written only as a shift. */
	readonly spaceBefore: boolean;
}

/** Signs that aren't compared; they only divide words. */
const IGNORED =
	/^[\s\p{Cf}\p{Pd}\p{Ps}\p{Pe}\p{Pi}\p{Pf}\u2212"'\u0060\u00b4.,;:·•_]$/u;
/** Not even a sign that divides words. */
const INVISIBLE = /^[\p{Cf}]$/u;
const HYPHEN = /^[\p{Pd}\u00ad]$/u;
const LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;
const LETTER = /^\p{L}$/u;
const MARK = /^\p{M}$/u;
const SMALL_LETTER = /^\p{Ll}/u;

export const isLetter = (char: string | undefined): boolean =>
	char !== undefined && LETTER.test(char);
export const isDigit = (char: string | undefined): boolean =>
	char !== undefined && /^\p{N}$/u.test(char);

/** One character without its accent (always one character). */
export function withoutAccent(char: string): string {
	const [plain] = char.normalize("NFD");
	return plain ?? char;
}

/** One of the characters a written one stands for: "ﬁ" is two letters. */
interface Part {
	/** It isn't compared, it only divides words. */
	readonly isIgnored: boolean;
	readonly lower: string;
	readonly plain: string;
	readonly isCapital: boolean;
	readonly isInWord: boolean;
}

interface CharKind {
	readonly isMark: boolean;
	readonly isHyphen: boolean;
	readonly isInvisible: boolean;
	readonly isSpace: boolean;
	readonly parts: readonly Part[];
}

function partOf(part: string): Part {
	const lowered = part.toLowerCase().normalize("NFC");
	const lower = lowered.length === 1 ? lowered : (lowered[0] ?? part);
	return {
		isIgnored: IGNORED.test(part),
		lower,
		plain: withoutAccent(lower),
		isCapital: part !== part.toLowerCase(),
		isInWord: LETTER_OR_DIGIT.test(lower),
	};
}

/** Kinds of the usual characters (Latin, Greek and Cyrillic), each found once. */
const USUAL_KINDS = new Map<string, CharKind>();
const isUsual = (char: string): boolean => char.length === 1 && char < "\u0530";

function kindOf(char: string): CharKind {
	const known = USUAL_KINDS.get(char);
	if (known !== undefined) {
		return known;
	}
	const kind = {
		isMark: MARK.test(char),
		isHyphen: HYPHEN.test(char),
		isInvisible: INVISIBLE.test(char),
		isSpace: char.trim() === "",
		// "½" is three characters.
		parts: [...char.normalize("NFKC")].map(partOf),
	};
	if (isUsual(char)) {
		USUAL_KINDS.set(char, kind);
	}
	return kind;
}

/** Joins separately written accents with their letters. */
function composed(chars: readonly WrittenChar[]): WrittenChar[] {
	const result: WrittenChar[] = [];
	for (const item of chars) {
		const last = result.at(-1);
		if (kindOf(item.char).isMark && last !== undefined) {
			result[result.length - 1] = {
				...last,
				char: (last.char + item.char).normalize("NFC"),
			};
		} else {
			result.push(item);
		}
	}
	return result;
}

export function searchText(written: readonly WrittenChar[]): SearchText {
	let text = "";
	let plain = "";
	const sources: number[] = [];
	const capital: boolean[] = [];
	const breaks: boolean[] = [];
	const spaces: boolean[] = [];
	let divided = true;
	let spaced = true;
	/** A dash right before: at the end of a row it may only divide a word. */
	let hyphen = false;
	/** The last compared character is a letter or a digit. */
	let afterWord = false;
	const chars = composed(written);
	for (const { char, source, spaceBefore } of chars) {
		if (spaceBefore) {
			divided = true;
			spaced = true;
		}
		const { isHyphen, isInvisible, isSpace, parts } = kindOf(char);
		if (isHyphen) {
			hyphen = true;
			divided ||= char !== "\u00ad";
			continue;
		}
		if (isInvisible) {
			continue;
		}
		if (isSpace) {
			// Spaces at the end of a row don't matter to the dash before them.
			divided = true;
			spaced = true;
			continue;
		}
		hyphen = false;
		for (const part of parts) {
			if (part.isIgnored) {
				divided = true;
				continue;
			}
			breaks.push(divided || !part.isInWord || !afterWord);
			spaces.push(spaced);
			text += part.lower;
			plain += part.plain;
			sources.push(source);
			capital.push(part.isCapital);
			divided = false;
			spaced = false;
			afterWord = part.isInWord;
		}
	}
	return {
		text,
		plain,
		sources,
		capital,
		breaks: [...breaks, true],
		spaces: [...spaces, true],
		endsWithDash: hyphen,
		startsSmall: SMALL_LETTER.test(chars[0]?.char ?? ""),
	};
}

/** The text of a row and of the next one. */
export function joinRows(a: SearchText, b: SearchText): SearchText {
	if (a.text === "" || b.text === "") {
		return a.text === "" ? b : a;
	}
	const divides =
		!(a.endsWithDash && b.startsSmall) ||
		!LETTER_OR_DIGIT.test(a.text.at(-1) ?? "");
	const spaced = !(a.endsWithDash && b.startsSmall);
	return {
		text: a.text + b.text,
		plain: a.plain + b.plain,
		sources: [...a.sources, ...b.sources],
		capital: [...a.capital, ...b.capital],
		breaks: [...a.breaks.slice(0, -1), divides, ...b.breaks.slice(1)],
		spaces: [...a.spaces.slice(0, -1), spaced, ...b.spaces.slice(1)],
		endsWithDash: b.endsWithDash,
		startsSmall: a.startsSmall,
	};
}

/** The end of the text at least this long, from a space. */
export function endOf(text: SearchText, length: number): SearchText {
	let from = Math.max(0, text.text.length - length);
	while (from > 0 && text.spaces[from] === false) {
		from--;
	}
	return from === 0
		? text
		: { ...slice(text, from, text.text.length), startsSmall: false };
}

/** The beginning of the text at least this long, up to a space. */
export function beginningOf(text: SearchText, length: number): SearchText {
	let to = Math.min(text.text.length, length);
	while (to < text.text.length && text.spaces[to] === false) {
		to++;
	}
	return to === text.text.length
		? text
		: { ...slice(text, 0, to), endsWithDash: false };
}

const slice = (text: SearchText, from: number, to: number): SearchText => ({
	...text,
	text: text.text.slice(from, to),
	plain: text.plain.slice(from, to),
	sources: text.sources.slice(from, to),
	capital: text.capital.slice(from, to),
	breaks: text.breaks.slice(from, to + 1),
	spaces: text.spaces.slice(from, to + 1),
});

/** A text written elsewhere than on a page (a title, a file name…). */
export function plainSearchText(text: string): SearchText {
	return searchText(
		[...text].map((char, source) => ({ char, source, spaceBefore: false })),
	);
}

/** What is compared of the text. */
export const comparable = (text: string): string => plainSearchText(text).text;
