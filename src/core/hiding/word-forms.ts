// Czech forms of names (spec 027): Novák, Nováka, Novákovi… The document may
// have the name in another case than the user marked, so both words are turned
// into their possible stems. It is meant to find rather more than less; the user
// checks the forms it finds.

const VOWEL = /[aáeéěiíoóuúůyý]/;

/** Endings of nouns and of adjectives made of names (Novákova, Janin). */
const AFTER_CONSONANT = [
	"",
	..."a e ě i o u y ů í ovi ovy ové em ěm ům ích ech ách ami emi mi ou".split(
		" ",
	),
	..."ův ova ovo ově ovu ovou ových ovým ovými".split(" "),
	..."ová ovou ovo ovek ovic".split(" "),
	..."in ina ino iny ině inu inou iných iným inými".split(" "),
];
const AFTER_ADJECTIVE = "ý á é í ého ému ém ým ou ých ými ější".split(" ");
const AFTER_SOFT = ["", ..."ho mu m ch mi ová ové ovou".split(" ")];

/** The last consonant of the stem changes before some endings. */
const SOFTENED: Readonly<Record<string, readonly string[]>> = {
	k: ["c", "č"],
	h: ["z", "ž"],
	g: ["z", "ž"],
	r: ["ř"],
};

const BEFORE_K: Readonly<Record<string, string>> = { n: "ň", t: "ť", d: "ď" };

/** The word without the "e" that disappears in other cases: Pavel, Zdeněk. */
function withoutMovingE(word: string): string | null {
	const match = /^(.+)([eě])([^aáeéěiíoóuúůyý])$/.exec(word);
	const [, start, vowel, last] = match ?? [];
	if (start === undefined || last === undefined || !VOWEL.test(start)) {
		return null;
	}
	const before = start.at(-1) ?? "";
	const softened = vowel === "ě" ? (BEFORE_K[before] ?? before) : before;
	return start.slice(0, -1) + softened + last;
}

interface Stem {
	readonly text: string;
	readonly endings: readonly string[];
}

function stemsOf(word: string): Stem[] {
	const last = word.at(-1) ?? "";
	const start = word.slice(0, -1);
	if (last === "ý" || last === "á") {
		// Černý and Černá; also Nováková of Novák.
		const stems: Stem[] = [{ text: start, endings: AFTER_ADJECTIVE }];
		if (word.endsWith("ová")) {
			stems.push({ text: word.slice(0, -3), endings: AFTER_CONSONANT });
		}
		return stems;
	}
	if (last === "í" || last === "i") {
		return [{ text: word, endings: AFTER_SOFT }];
	}
	if (last === "y") {
		// Harry, or a name in the plural (Stavby).
		return [
			{ text: word, endings: AFTER_SOFT },
			{ text: start, endings: AFTER_CONSONANT },
		];
	}
	if (last === "ů" || last === "ú" || last === "u" || last === "é") {
		return [{ text: word, endings: [""] }];
	}
	const base = VOWEL.test(last) ? start : word;
	const stems = [base];
	const shorter = base === word ? withoutMovingE(word) : null;
	if (shorter !== null) {
		stems.push(shorter);
	}
	return stems.flatMap((stem) => [
		{ text: stem, endings: AFTER_CONSONANT },
		...(SOFTENED[stem.at(-1) ?? ""] ?? []).map((soft) => ({
			text: stem.slice(0, -1) + soft,
			endings: ["e", "ě", "i", "í", "ích", "in", "ina", "ino", "iny"],
		})),
	]);
}

/** All forms of a word in its basic form. */
const formsOf = (word: string): Set<string> =>
	new Set([
		word,
		...stemsOf(word)
			.filter(({ text }) => text.length >= 2)
			.flatMap(({ text, endings }) => endings.map((ending) => text + ending)),
	]);

/**
 * Endings a marked name may have in another case (Novákem, Svobodou, Černého).
 * Without "ů": Janů or Martinů is a surname of its own, not a form of Jan.
 */
const CASES = [
	..."a e ě i o u y í ovi ové em ěm ou ům".split(" "),
	..."é ého ému ém ým ých ými ho mu m ch".split(" "),
];
/** What a basic form may end with: Novák, Svoboda, Nováková, Marie, Jiří, Ivo, Černý. */
const BASIC = ["", "a", "á", "e", "í", "o", "ý"];

/** The stem as it was before the changes of its last consonants. */
function unchanged(stem: string): string[] {
	const last = stem.at(-1) ?? "";
	const start = stem.slice(0, -1);
	const hard = Object.entries(SOFTENED)
		.filter(([, soft]) => soft.includes(last))
		.map(([letter]) => start + letter);
	const before = start.at(-1) ?? "";
	const plain = Object.keys(BEFORE_K).find((key) => BEFORE_K[key] === before);
	return [
		stem,
		...hard,
		// Pavl-a of Pavel, Zdeňk-a of Zdeněk.
		`${start}e${last}`,
		...(plain === undefined ? [] : [`${start.slice(0, -1)}${plain}ě${last}`]),
	];
}

/** Possible basic forms of a name that may be in any case: Novákem → Novák. */
function basesOf(word: string): string[] {
	const stems = CASES.filter((ending) => word.endsWith(ending))
		.map((ending) => word.slice(0, word.length - ending.length))
		.filter((stem) => stem.length >= 2)
		.flatMap(unchanged);
	const bases = new Set(
		stems.flatMap((stem) => BASIC.map((ending) => stem + ending)),
	);
	bases.delete(word);
	return [word, ...[...bases].filter((base) => formsOf(base).has(word))];
}

/**
 * Tells whether a word may be another case of the given one (lower case),
 * which itself may be in any case.
 */
export class WordForms {
	readonly word: string;
	/** What the basic form of the word may be, the word itself first. */
	readonly bases: readonly string[];
	readonly #forms: ReadonlySet<string>;

	constructor(word: string) {
		this.word = word;
		this.bases = basesOf(word);
		this.#forms = new Set(this.bases.flatMap((base) => [...formsOf(base)]));
	}

	has(word: string): boolean {
		return this.#forms.has(word);
	}
}
