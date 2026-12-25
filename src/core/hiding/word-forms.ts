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

/** Tells whether a word may be another case of the given one (lower case). */
export class WordForms {
	readonly word: string;
	readonly #forms: ReadonlySet<string>;

	constructor(word: string) {
		this.word = word;
		const stems = stemsOf(word).filter(({ text }) => text.length >= 2);
		this.#forms = new Set([
			word,
			...stems.flatMap(({ text, endings }) =>
				endings.map((ending) => text + ending),
			),
		]);
	}

	has(word: string): boolean {
		return this.#forms.has(word);
	}
}
