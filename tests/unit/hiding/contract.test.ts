// Celá smlouva (027): po skrytí lidí a firmy po nich v kopii nic nezůstane.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HidingList } from "../../../src/core/hiding/hiding-list.ts";
import { summaryOf } from "../../../src/core/hiding/hiding-texts.ts";
import { translate } from "../../../src/core/i18n/index.ts";
import { CONTRACT_DATA, contractDocument } from "../../support/contract.ts";
import { copyFrom, searched } from "../../support/hiding.ts";
import { unusedInFile } from "../../support/unused-in-file.ts";
import { foundIn } from "../../support/whole-file.ts";
import { value } from "../text/helpers.ts";

test("smlouva bez jmen a firmy: text dává smysl a údaje nejsou nikde v souboru (027)", async () => {
	const bytes = await (await contractDocument()).save();
	const list = new HidingList(await searched(bytes));
	assert.ok(list.add("person", CONTRACT_DATA.person, "JMÉNO").ok);
	assert.ok(list.add("person", CONTRACT_DATA.otherPerson, "JMÉNO").ok);
	assert.ok(list.add("company", CONTRACT_DATA.company, "FIRMA").ok);
	const { warnings, leftOut } = summaryOf(list, false);
	assert.deepEqual(
		[...warnings, ...leftOut].map((text) => translate("cs", text)),
		[
			"Stránky bez textu (skeny) nešly prohledat: 3",
			"1 komentář",
			"popisné údaje, přílohy a skripty",
		],
	);

	const copy = value(await copyFrom(bytes, list.hiddenItems, list.plans));
	assert.deepEqual(copy.texts, [
		[
			"SMLOUVA O DÍLO č. 2026/015",
			"",
			"Objednatel: [FIRMA 1], IČO 12345679,",
			"se sídlem Dlouhá 12, 110 00 Praha 1, zastoupená jednatelem [JMÉNO 1]",
			"",
			"Zhotovitelka: [JMÉNO 2], r. č. 855101/0006, bytem Krátká 5, 602 00 Brno,",
			"telefon +420 777 123 456, e-mail [JMÉNO 2],",
			"číslo účtu 19-2000145399/0800",
			"",
			"1. Zhotovitelka provede pro objednatele opravu střechy domu za cenu",
			"125 000 Kč. Cenu uhradí [FIRMA 1] do 14 dnů od předání díla.",
			"2. Dílo za objednatele převezme [JMÉNO 1], v jeho nepřítomnosti",
			"[JMÉNO 1]. O převzetí sepíší s [JMÉNO 2] protokol.",
			"3. [JMÉNO 1] prohlašuje, že je oprávněn za společnost [FIRMA 1]",
			"jednat samostatně.",
			"",
			"Za objednatele podepsal:",
			"",
			"[JMÉNO 1]",
		].join("\n"),
		[
			"PŘÍLOHA Č. 1 – KONTAKTNÍ OSOBY",
			"",
			"[JMÉNO 1], [JMÉNO 1]",
			"[JMÉNO 1] je k zastižení ve všední dny od 8 do 16 hodin.",
			"Reklamace vyřizuje paní [JMÉNO 1] kolegyně [JMÉNO 2].",
			"",
			// Another person; the first word of the company the user has to add.
			"Karel Novotný ve firmě Contoso už nepracuje.",
		].join("\n"),
		"",
	]);
	assert.deepEqual(
		await foundIn(copy.bytes, [
			"Novák",
			"NOVÁK",
			"novak",
			"Veselá",
			"Veselou",
			"vesela",
			"Stavby",
			"Zeptat",
		]),
		[],
	);
	assert.deepEqual(await unusedInFile(copy.bytes), []);
});
