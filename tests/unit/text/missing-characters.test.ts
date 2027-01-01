// Characters that neither the document's font nor the fallback Noto has
// (finding Z-062): they must never end up as an empty box without a word. What
// is drawn is read by pdf.js.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PDFDict, PDFDocument, PDFName } from "@cantoo/pdf-lib";
import {
	addText,
	DEFAULT_TEXT_FORMAT,
} from "../../../src/core/text/add-text.ts";
import { replaceAddedText } from "../../../src/core/text/added-text-edit.ts";
import { listAddedTexts } from "../../../src/core/text/added-texts.ts";
import { missingCharactersMessage } from "../../../src/core/text/font-characters.ts";
import {
	paragraphErrorMessage,
	replaceParagraph,
} from "../../../src/core/text/paragraph-edit.ts";
import {
	replaceTextLine,
	textEditErrorMessage,
} from "../../../src/core/text/text-edit.ts";
import { assertSoundContent } from "../../support/sound-content.ts";
import { cs } from "../czech.ts";
import { type DrawnChar, drawnChars } from "./drawn-text.ts";
import { contentParts, lines, loadFallback, value } from "./helpers.ts";
import { pageOf, textAt } from "./typeset.ts";

const missing = (...characters: readonly string[]) => ({
	ok: false,
	error: { kind: "missing-characters", characters },
});

async function blank(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	doc.addPage([400, 500]);
	return doc.save();
}

const add = async (bytes: Uint8Array, text: string, documentFont = "") =>
	addText(
		bytes,
		{
			pageIndex: 0,
			at: [50, 300],
			text,
			id: "a",
			format: {
				...DEFAULT_TEXT_FORMAT,
				documentFont: documentFont === "" ? null : documentFont,
			},
		},
		loadFallback,
	);

const textOf = (chars: readonly DrawnChar[]): string =>
	chars
		.map(({ char }) => char)
		.join("")
		.replace(/\s/g, "");

/** No letter is the empty box a font has for characters it lacks. */
async function assertNoEmptyBox(bytes: Uint8Array): Promise<void> {
	const content = (await contentParts(bytes, 0)).join("\n");
	for (const [, hex = ""] of content.matchAll(/<([\dA-Fa-f]+)>/g)) {
		if (hex.length % 4 === 0) {
			assert.ok(!hex.match(/.{4}/g)?.includes("0000"), `prázdný znak: ${hex}`);
		}
	}
}

/** Helvetica in which "{" looks like "≤" to the reader: a sign Noto lacks. */
async function withSign(...texts: readonly string[]): Promise<Uint8Array> {
	const doc = await PDFDocument.load(
		await pageOf(
			...texts.map((text, i) =>
				textAt(text.replaceAll("≤", "{"), 50, 400 - 12 * i),
			),
		),
	);
	const fonts = doc.getPage(0).node.Resources()?.lookup(PDFName.of("Font"));
	assert.ok(fonts instanceof PDFDict);
	const font = fonts.lookup(PDFName.of("F1"));
	assert.ok(font instanceof PDFDict);
	const codes = Array.from({ length: 95 }, (_, i) => 32 + i);
	const hex = (code: number): string => code.toString(16).padStart(2, "0");
	const table = codes.map((code) => {
		const unicode =
			String.fromCharCode(code) === "{" ? "2264" : `00${hex(code)}`;
		return `<${hex(code)}> <${unicode}>`;
	});
	const stream = doc.context.stream(
		`1 begincodespacerange <00> <ff> endcodespacerange ${table.length} beginbfchar ${table.join(" ")} endbfchar`,
	);
	font.set(PDFName.of("ToUnicode"), doc.context.register(stream));
	return doc.save();
}

/** The letters follow one another: none lies over the next one. */
function assertInRow(chars: readonly DrawnChar[]): void {
	for (const [i, char] of chars.entries()) {
		const next = chars[i + 1];
		if (next !== undefined && Math.abs(next.y - char.y) < 0.1) {
			assert.ok(
				Math.abs(next.x - char.end) < 0.6 * char.size,
				`„${char.char}“ končí v ${char.end}, „${next.char}“ začíná v ${next.x}`,
			);
		}
	}
}

describe("znaky, které nemá žádné písmo (Z-062)", () => {
	it("přidaný text se nevloží a program řekne, které to jsou", async () => {
		assert.deepEqual(await add(await blank(), "Cena → 5"), missing("→"));
		assert.deepEqual(
			await add(await blank(), "✓ hotovo →\n✓ zítra"),
			missing("✓", "→"),
		);
		assert.deepEqual(await add(await blank(), "Ano 😀"), missing("😀"));
	});

	it("přidaný text se na takový nezmění", async () => {
		const { bytes } = value(await add(await blank(), "Jan Novák\nPraha"));
		const edited = { id: "a", text: "Jan Novák\nPraha" };
		assert.deepEqual(
			await replaceAddedText(bytes, 0, edited, "Jan ✓\nPraha →", loadFallback),
			missing("✓", "→"),
		);
	});

	it("u přidaného textu v písmu dokumentu jmenuje jen znak, který tam nejde", async () => {
		const page = await withSign("Puvodni");
		const { bytes } = value(await add(page, "Teplota ≤ 5\nDruhy", "F1"));
		const [added] = value(await listAddedTexts(bytes, 0));
		assert.equal(added?.whole?.text, "Teplota ≤ 5\nDruhy");
		const edited = { id: "a", text: "Teplota ≤ 5\nDruhy" };
		assert.deepEqual(
			await replaceAddedText(
				bytes,
				0,
				edited,
				"Teplota ≤ 5 →\nDruhy",
				loadFallback,
			),
			missing("→"),
		);
		// No single font has both of them.
		assert.deepEqual(
			await replaceAddedText(
				bytes,
				0,
				edited,
				"Teplota ≤ 5 č\nDruhy",
				loadFallback,
			),
			missing("≤"),
		);
	});

	it("řádek se na takový nezmění", async () => {
		const bytes = await pageOf(textAt("Cena 5", 50, 300));
		assert.deepEqual(
			await replaceTextLine(bytes, 0, 0, "Cena → 5", loadFallback),
			missing("→"),
		);
	});

	it("odstavec se na takový nezmění", async () => {
		const bytes = await pageOf(
			textAt("Prvni radek odstavce", 50, 300),
			textAt("a jeho druhy radek", 50, 288),
		);
		const text = "Prvni radek odstavce a jeho druhy radek";
		assert.deepEqual(
			await replaceParagraph(
				bytes,
				0,
				{ index: 0, text },
				`${text} → ✓ čtvrtý →`,
				loadFallback,
			),
			missing("→", "✓"),
		);
	});

	it("znak, který v řádku byl, zůstane, i když jiný potřebuje náhradní písmo", async () => {
		const bytes = await withSign("Teplota ≤ 5 C");
		const replaced = value(
			await replaceTextLine(bytes, 0, 0, "Teplotě ≤ 75 C", loadFallback),
		);
		assert.equal(replaced.usedFallbackFont, true);
		await assertSoundContent(bytes, replaced.bytes);
		await assertNoEmptyBox(replaced.bytes);
		const chars = await drawnChars(replaced.bytes);
		assert.equal(textOf(chars), "Teplotě≤75C");
		assertInRow(chars);
		// It can be edited again; parts in different fonts are lines of their own.
		const parts = await lines(replaced.bytes, 0);
		assert.deepEqual(
			parts.map(({ text, notEditable }) => [text.trim(), notEditable]),
			[
				["Teplotě", null],
				["≤", null],
				["75 C", null],
			],
		);
	});

	it("totéž ve slově odstavce", async () => {
		const bytes = await withSign(
			"Teplota je vzdy ≤5C a vlhkost",
			"se tu vubec nemeri, jen tlak.",
		);
		const text = "Teplota je vzdy ≤5C a vlhkost se tu vubec nemeri, jen tlak.";
		const replaced = value(
			await replaceParagraph(
				bytes,
				0,
				{ index: 0, text },
				text.replace("≤5C", "≤5č"),
				loadFallback,
			),
		);
		assert.equal(replaced.usedFallbackFont, true);
		await assertSoundContent(bytes, replaced.bytes);
		await assertNoEmptyBox(replaced.bytes);
		const chars = await drawnChars(replaced.bytes);
		assert.match(textOf(chars), /vzdy≤5čavlhkost/);
		assertInRow(chars);
	});

	it("nového slova se znakem, který má jen písmo dokumentu, se to netýká", async () => {
		const bytes = await withSign(
			"Teplota je vzdy ≤ 5 C a vlhkost",
			"se tu meri, a tlak je dobry.",
		);
		const text = "Teplota je vzdy ≤ 5 C a vlhkost se tu meri, a tlak je dobry.";
		const replaced = value(
			await replaceParagraph(
				bytes,
				0,
				{ index: 0, text },
				text.replace("tlak", "tlak ≤7č"),
				loadFallback,
			),
		);
		assert.match(textOf(await drawnChars(replaced.bytes)), /atlak≤7čje/);
		await assertNoEmptyBox(replaced.bytes);
	});

	it("neviditelný znak, který písmo nemá, se vynechá a zvláštní mezera je mezera", async () => {
		// Phones and web pages add them: nobody sees them nor would miss them.
		const typed = "© 2026\u{fe0f} Jan\u3000Novák\u0007";
		const added = value(await add(await blank(), typed));
		await assertNoEmptyBox(added.bytes);
		assert.equal((await lines(added.bytes, 0))[0]?.text, "© 2026 Jan Novák");

		const page = await pageOf(textAt("Cena 5", 50, 300));
		for (const [text, usedFallbackFont] of [
			["Cena\u{fe0f} 5\u30006", false],
			["Čena\u{fe0f} 5\u30006", true],
		] as const) {
			const line = value(await replaceTextLine(page, 0, 0, text, loadFallback));
			assert.equal(line.usedFallbackFont, usedFallbackFont);
			await assertNoEmptyBox(line.bytes);
			assert.match(
				(await lines(line.bytes, 0))[0]?.text ?? "",
				/^[CČ]ena 5 6$/,
			);
		}

		const rows = await pageOf(
			textAt("Prvni radek odstavce", 50, 300),
			textAt("a jeho druhy radek", 50, 288),
		);
		const text = "Prvni radek odstavce a jeho druhy radek";
		for (const [word, usedFallbackFont] of [
			["jeho\u{fe0f}", false],
			["její\u{fe0f}č", true],
		] as const) {
			const replaced = value(
				await replaceParagraph(
					rows,
					0,
					{ index: 0, text },
					text.replace("jeho", word),
					loadFallback,
				),
			);
			assert.equal(replaced.usedFallbackFont, usedFallbackFont);
			await assertNoEmptyBox(replaced.bytes);
			assert.ok(
				textOf(await drawnChars(replaced.bytes)).includes(
					`a${word.replace("\u{fe0f}", "")}druhy`,
				),
			);
		}
	});

	it("hláška znaky vyjmenuje, dlouhý seznam zkrátí", () => {
		const error = {
			kind: "missing-characters",
			characters: ["→", "✓"],
		} as const;
		for (const shown of [
			textEditErrorMessage(error),
			paragraphErrorMessage(error),
		]) {
			assert.match(cs(shown), /zapsat neumí: → ✓\./);
		}
		const many = [..."一二三四五六七八九十百千"];
		assert.match(
			cs(missingCharactersMessage(many)),
			/: 一 二 三 四 五 六 七 八 九 十 …\./,
		);
	});
});
