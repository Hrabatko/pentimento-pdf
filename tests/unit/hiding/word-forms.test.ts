// Skloňování jmen (027): která slova mohou být jiný pád označeného jména.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { WordForms } from "../../../src/core/hiding/word-forms.ts";

const FORMS: Readonly<Record<string, string>> = {
	Novák:
		"Nováka Novákovi Nováku Novákem Nováci Nováků Novákům Novákovou Nováková Novákův Novákova",
	Nováková: "Novákové Novákovou Novák Novákovy",
	Svoboda: "Svobody Svobodovi Svobodu Svobodo Svobodou Svobodové Svobodův",
	Černý: "Černého Černému Černém Černým Černí Černých Černá Černou",
	Pavel: "Pavla Pavlovi Pavle Pavlem Pavlův",
	Zdeněk: "Zdeňka Zdeňkovi Zdeňku Zdeňkem",
	Karel: "Karla Karlem",
	Němec: "Němce Němci Němcem Němcová Němcovi",
	Hájek: "Hájka Hájkovi Hájkem Hájková",
	Marek: "Marka Markovi Markem",
	Petr: "Petra Petrovi Petře Petrem Petrův",
	Jiří: "Jiřího Jiřímu Jiřím",
	Krejčí: "Krejčího Krejčímu Krejčím Krejčích",
	Jana: "Jany Janě Janu Jano Janou Janin Janiny",
	Blanka: "Blanky Blance Blanku Blankou",
	Eliška: "Elišky Elišce Elišku Eliškou",
	Klára: "Kláry Kláře Kláru Klárou",
	Olga: "Olgy Olze Olgu Olgou",
	Marie: "Marii Marií",
	Lucie: "Lucii Lucií",
	Tomáš: "Tomáše Tomáši Tomášovi Tomášem",
	Ivo: "Iva Ivovi Ivem",
	Veselá: "Veselé Veselou Veselý",
};

describe("tvary jmen (027)", () => {
	for (const [name, forms] of Object.entries(FORMS)) {
		test(`${name}: ${forms}`, () => {
			const words = new WordForms(name.toLowerCase());
			const missing = [name, ...forms.split(" ")].filter(
				(form) => !words.has(form.toLowerCase()),
			);
			assert.deepEqual(missing, []);
		});
	}

	test("jiná jména to nejsou", () => {
		for (const [name, others] of Object.entries({
			Novák: "Novotný Nový Nováček Nohavica",
			Jan: "Jakub Jindřich",
			Pavel: "Petr Havel",
			Marek: "Martin Markéta",
		})) {
			const words = new WordForms(name.toLowerCase());
			for (const other of others.split(" ")) {
				assert.equal(
					words.has(other.toLowerCase()),
					false,
					`${name}: ${other}`,
				);
			}
		}
	});
});
