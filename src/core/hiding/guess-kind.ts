// What a marked text most likely is (spec 027). Only a proposal: the user
// chooses with one click, so a mistake costs nothing.
import { type HiddenKind, hasLegalForm } from "./patterns.ts";

/** "110 00", "602 00 Brno": a Czech or Slovak postcode. */
const POSTCODE = /(?<!\d)\d{3} ?\d{2}(?!\d)(?=$|[,\s]+\p{L})/u;
/** "Dlouhá 12", "náměstí Míru 5/3a": a name with a house number at the end. */
const STREET = /^\p{L}[\p{L}. ]*[\p{L}.] \d{1,4}(?:\/\d{1,4}\p{L}?)?(?:,.*)?$/u;
const NAME = /^(?:\p{Lu}[\p{L}'’]*[.-]?){1,3}$/u;

/** `after` = what is written after the text in the document. */
export function guessKind(text: string, after = ""): HiddenKind {
	const written = text.replace(/\s+/g, " ").trim();
	if (hasLegalForm(written, after)) {
		return "company";
	}
	if (/\p{N}/u.test(written)) {
		return POSTCODE.test(written) || STREET.test(written) ? "address" : "other";
	}
	const words = written.replace(/,.*$/u, "").split(" ");
	// Titles are written with a small letter too: Ing. arch. Jan Novák.
	const names = words.filter((word) => !/^\p{L}{1,6}\.$/u.test(word));
	return names.length >= 1 &&
		names.length <= 4 &&
		names.every((word) => NAME.test(word))
		? "person"
		: "other";
}
