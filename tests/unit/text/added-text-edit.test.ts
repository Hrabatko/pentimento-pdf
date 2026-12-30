// Editing an added text as a whole (020 after 018). The oracle is mostly the
// adding itself: a text edited to something must look exactly like the same
// text added there right away. What is drawn is read by pdf.js.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { degrees, PDFDocument, PDFName } from "@cantoo/pdf-lib";
import {
	addText,
	DEFAULT_TEXT_FORMAT,
	type TextFormat,
} from "../../../src/core/text/add-text.ts";
import {
	areaOf,
	onlyRow,
	rowAt,
	widthOf,
	withRow,
} from "../../../src/core/text/added-text-block.ts";
import {
	addedTextNotice,
	type ReplacedAddedText,
	replaceAddedText,
} from "../../../src/core/text/added-text-edit.ts";
import {
	listAddedTexts,
	moveAddedText,
	removeAddedText,
} from "../../../src/core/text/added-texts.ts";
import { apply } from "../../../src/core/text/geometry.ts";
import { formatOptions } from "../../../src/core/text/text-format.ts";
import { DATA_FILES } from "../../data/test-data.ts";
import { Random } from "../../support/random.ts";
import { assertSoundContent } from "../../support/sound-content.ts";
import { cs } from "../czech.ts";
import { type DrawnChar, drawnChars } from "./drawn-text.ts";
import {
	contentParts,
	dataFile,
	find,
	lines,
	loadFallback,
	replace,
	value,
} from "./helpers.ts";

const TEXT = "Jan Novák\nDlouhá 12\nPraha 1";

async function blank(rotation = 0): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const page = doc.addPage([400, 500]);
	page.setRotation(degrees(rotation));
	page.drawText("Puvodni text", { x: 50, y: 450, size: 12 });
	return doc.save();
}

async function add(
	bytes: Uint8Array,
	text: string,
	format: Partial<TextFormat> = {},
	id = "a",
	at: readonly [number, number] = [150, 300],
): Promise<Uint8Array> {
	const added = {
		pageIndex: 0,
		at,
		text,
		id,
		format: { ...DEFAULT_TEXT_FORMAT, ...format },
	};
	return value(await addText(bytes, added, loadFallback)).bytes;
}

/** The text the program offers to edit as a whole; null = line by line. */
async function wholeText(bytes: Uint8Array, id = "a"): Promise<string | null> {
	const texts = value(await listAddedTexts(bytes, 0));
	return texts.find((text) => text.id === id)?.whole?.text ?? null;
}

async function rewrite(
	bytes: Uint8Array,
	newText: string,
	id = "a",
): Promise<ReplacedAddedText> {
	const text = await wholeText(bytes, id);
	assert.ok(text !== null, "text nejde upravit jako celek");
	const replaced = value(
		await replaceAddedText(bytes, 0, { id, text }, newText, loadFallback),
	);
	await assertSoundContent(bytes, replaced.bytes);
	return replaced;
}

/** Rectangles of the underlines with the transformation they are drawn in. */
async function underlines(bytes: Uint8Array): Promise<number[][]> {
	const content = (await contentParts(bytes, 0)).join("\n");
	return [
		...content.matchAll(
			/PentimentoUnderline BMC\s+q\s+([-\d. ]+) cm\s+([-\d. ]+) re f/g,
		),
	].map(([, matrix = "", rect = ""]) =>
		`${matrix} ${rect}`.trim().split(/\s+/).map(Number),
	);
}

function assertNear(actual: number[], expected: number[], what: string): void {
	assert.equal(actual.length, expected.length, what);
	for (const [i, number] of actual.entries()) {
		assert.ok(
			Math.abs(number - (expected[i] ?? Number.NaN)) < 0.02,
			`${what}: ${actual} místo ${expected}`,
		);
	}
}

const placeOf = ({ x, y, end, size }: DrawnChar): number[] => [x, y, end, size];

async function assertLooksLike(
	actual: Uint8Array,
	expected: Uint8Array,
	what: string,
): Promise<void> {
	const [a, b] = [await drawnChars(actual), await drawnChars(expected)];
	const textOf = (chars: readonly DrawnChar[]): string =>
		chars.map(({ char }) => char).join("");
	assert.equal(textOf(a), textOf(b), what);
	for (const [i, char] of a.entries()) {
		const other = b[i];
		assert.ok(other !== undefined);
		assertNear(placeOf(char), placeOf(other), `${what}, „${char.char}“`);
		assert.equal(char.color, other.color, what);
	}
	const [mine, theirs] = [await underlines(actual), await underlines(expected)];
	assert.equal(mine.length, theirs.length, `${what}: podtržení`);
	for (const [i, underline] of mine.entries()) {
		assertNear(underline, theirs[i] ?? [], `${what}: podtržení`);
	}
}

describe("přidaný text se upraví jako celek (020, po 018)", () => {
	it("víc řádků se nabídne najednou i s prázdnými, jeden řádek ne", async () => {
		assert.equal(await wholeText(await add(await blank(), TEXT)), TEXT);
		const spaced = "Jan  Novák\n\n  odsazeno\nPraha 1";
		assert.equal(await wholeText(await add(await blank(), spaced)), spaced);
		assert.equal(await wholeText(await add(await blank(), "Jan Novák")), null);
	});

	it("po úpravě vypadá stejně, jako kdyby se tak rovnou přidal", async () => {
		const texts = [
			"Jan Novák\nDlouhá 14/2\nPraha 1",
			"Jan Novák\nPraha 1",
			"Jan Novák\nDlouhá 12\n120 00\nPraha 1",
			"Jan Novák\n\nPraha 1",
			"Jan",
			"Žluťoučký kůň\núpěl ďábelské ódy\nDlouhá 12",
		];
		const formats: ReadonlyArray<Partial<TextFormat>> = [
			{},
			{ size: 20, color: [0.8, 0.1, 0.1], underline: true },
			{ style: { serif: true, bold: true, italic: false } },
		];
		for (const rotation of [0, 90, 180, 270]) {
			const page = await blank(rotation);
			// On a turned page just the underlined text: it has everything.
			for (const format of rotation === 0 ? formats : formats.slice(1, 2)) {
				const before = await add(page, TEXT, format);
				for (const text of rotation === 0 ? texts : texts.slice(2, 5)) {
					const { bytes } = await rewrite(before, text);
					await assertLooksLike(
						bytes,
						await add(page, text, format),
						`${rotation}°, ${JSON.stringify(text)}`,
					);
				}
			}
		}
	});

	it("po přesunu zůstane na svém místě a jde dál přesunout i smazat", async () => {
		const page = await blank();
		const moved = value(
			await moveAddedText(await add(page, TEXT), 0, "a", 40, -60),
		).bytes;
		const text = "Jana Nováková\nPraha 1";
		const { bytes, oldBox, newBox } = await rewrite(moved, text);
		await assertLooksLike(
			bytes,
			await add(page, text, {}, "a", [190, 240]),
			"po přesunu",
		);
		assertNear(
			[oldBox[0], oldBox[3]],
			[newBox?.[0] ?? 0, newBox?.[3] ?? 0],
			"roh",
		);
		const again = value(await moveAddedText(bytes, 0, "a", -40, 60)).bytes;
		await assertLooksLike(again, await add(page, text), "druhý přesun");
		const removed = value(await removeAddedText(again, 0, "a")).bytes;
		await assertLooksLike(removed, page, "smazaný");
	});

	it("ostatní text a jiné přidané texty se nezmění", async () => {
		const page = await add(await blank(), "Jiny\ntext", {}, "b", [40, 200]);
		const { bytes } = await rewrite(await add(page, TEXT), "Praha\n2");
		await assertLooksLike(bytes, await add(page, "Praha\n2"), "vedle jiného");
		assert.equal(await wholeText(bytes, "b"), "Jiny\ntext");
	});

	it("text přidaný na otočené stránce jde upravit, i když má jen jeden řádek", async () => {
		for (const rotation of [90, 180, 270]) {
			const page = await blank(rotation);
			const { bytes } = await rewrite(
				await add(page, "Jan Novák"),
				"Jana Nováková",
			);
			await assertLooksLike(bytes, await add(page, "Jana Nováková"), "otočený");
		}
	});

	it("jeden řádek jde upravit samostatně, i na otočené stránce a při kliknutí mezi řádky", async () => {
		const text = "Jan Novák\n\nDlouhá 12\nPraha 1";
		for (const rotation of [0, 90, 180, 270]) {
			const page = await blank(rotation);
			const bytes = await add(page, text);
			const [added] = value(await listAddedTexts(bytes, 0));
			const whole = added?.whole;
			assert.ok(whole);
			assert.equal(added.lines.length, 3);
			for (const [clicked, expected] of [
				[0, "Jan Novák"],
				[-1.15, "Dlouhá 12"],
				[-2, "Dlouhá 12"],
				[-9, "Praha 1"],
			] as const) {
				const place = apply(whole.space, 5, clicked * 1.2 * whole.size);
				assert.equal(rowAt(whole, ...place).text, expected, `${rotation}°`);
			}
			const row = rowAt(whole, ...apply(whole.space, 5, -2 * 1.2 * whole.size));
			const alone = onlyRow(whole, row);
			assert.equal(alone.text, "Dlouhá 12");
			// Its area lies within the whole text.
			const area = areaOf(alone, widthOf(alone), 1);
			const { box } = added;
			assert.ok(
				area[0] > box[0] - 2 &&
					area[1] > box[1] - 2 &&
					area[2] < box[2] + 2 &&
					area[3] < box[3] + 2,
				`${area} mimo ${box}`,
			);
			const { bytes: after } = await rewrite(
				bytes,
				withRow(whole, row, "Krátká 7"),
			);
			await assertLooksLike(
				after,
				await add(page, "Jan Novák\n\nKrátká 7\nPraha 1"),
				`${rotation}°`,
			);
		}
	});

	it("vymazaný text zmizí i s podtržením a značkou", async () => {
		const page = await blank();
		const before = await add(page, TEXT, { underline: true });
		for (const empty of ["", " \n \n"]) {
			const { bytes, newBox } = await rewrite(before, empty);
			assert.equal(newBox, null);
			await assertLooksLike(bytes, page, "vymazaný");
			assert.deepEqual(value(await listAddedTexts(bytes, 0)), []);
		}
	});

	it("nový znak: písmo Noto se doplní beze slova, písmo dokumentu nahradí jen u toho řádku", async () => {
		const noto = await rewrite(await add(await blank(), TEXT), `${TEXT}\nWXYZ`);
		assert.equal(noto.usedFallbackFont, false);
		assert.equal(addedTextNotice(noto), null);

		const doc = await dataFile(DATA_FILES.textEdit);
		const { fonts } = value(await formatOptions(doc, 0, [60, 400]));
		const documentFont = fonts.find((font) => font.supports("Total Paid"));
		assert.ok(documentFont !== undefined && !documentFont.supports("ř"));
		const page = value(
			await addText(
				doc,
				{
					pageIndex: 0,
					at: [60, 400],
					text: "Total\nPaid",
					id: "a",
					format: { ...DEFAULT_TEXT_FORMAT, documentFont: documentFont.name },
				},
				loadFallback,
			),
		).bytes;
		const same = await rewrite(page, "Paid\nTotal");
		assert.equal(same.usedFallbackFont, false);
		const other = await rewrite(page, "Total\nPaid ř");
		assert.equal(other.usedFallbackFont, true);
		assert.match(cs(addedTextNotice(other)), /náhradní písmo/);
		assert.equal(await wholeText(other.bytes), "Total\nPaid ř");
		// The first line stays exactly as it was.
		const before = (await drawnChars(page)).slice(-9, -4);
		const after = (await drawnChars(other.bytes)).slice(-11, -6);
		assert.deepEqual(after, before);
	});

	it("po úpravě jednoho řádku (006) jde dál upravit jako celek", async () => {
		const page = await blank();
		const bytes = await add(page, TEXT, { underline: true });
		const line = await replace(bytes, 0, "Dlouhá 12", "Krátká 7");
		const text = "Jan Novák\nKrátká 7\nPraha 1";
		assert.equal(await wholeText(line.bytes), text);
		const { bytes: after } = await rewrite(line.bytes, `${text}\nCZ`);
		await assertLooksLike(
			after,
			await add(page, `${text}\nCZ`, { underline: true }),
			"po úpravě řádku",
		);
	});

	it("na text přes okraj stránky upozorní, jen když se to úpravou zhorší", async () => {
		const bytes = await add(await blank(), TEXT);
		const long = `${TEXT} ${"dlouhy text ".repeat(6)}`;
		const cut = await rewrite(bytes, long);
		assert.match(cs(addedTextNotice(cut)), /mimo stránku/);
		const shorter = await rewrite(
			cut.bytes,
			`${TEXT} ${"dlouhy text ".repeat(5)}`,
		);
		assert.equal(addedTextNotice(shorter), null);
		const many = await rewrite(bytes, `${TEXT}\n`.repeat(12));
		assert.match(cs(addedTextNotice(many)), /mimo stránku/, "dolní okraj");
	});

	it("text, který se mezitím změnil nebo zmizel, se nepřepíše", async () => {
		const bytes = await add(await blank(), TEXT);
		for (const edited of [
			{ id: "a", text: "Jiný text" },
			{ id: "x", text: TEXT },
		]) {
			const result = await replaceAddedText(
				bytes,
				0,
				edited,
				"Praha",
				loadFallback,
			);
			assert.deepEqual(result, { ok: false, error: { kind: "no-such-line" } });
		}
	});

	it("text, který změnil jiný program, se dál upravuje po řádcích", async () => {
		const bytes = await add(await blank(), TEXT);
		const doc = await PDFDocument.load(bytes);
		const page = doc.getPage(0);
		const parts = await contentParts(bytes, 0);
		const changed = parts.map((part) =>
			part.includes("PentimentoText")
				? part.replace(/\nET\n/, "\nET\n10 10 20 20 re f\n")
				: part,
		);
		assert.notDeepEqual(changed, parts);
		const refs = changed.map((part) =>
			doc.context.register(doc.context.flateStream(part)),
		);
		page.node.set(PDFName.of("Contents"), doc.context.obj(refs));
		const foreign = await doc.save();
		assert.equal(value(await listAddedTexts(foreign, 0)).length, 1);
		assert.equal(await wholeText(foreign), null);
	});

	it("náhodné úpravy po sobě dají vždy totéž co přidání výsledku (32 náhodných textů)", async () => {
		const random = new Random(20261230);
		const words = ["Praha", "č. 5", "Žižkov", "a", "W/x", "12 000 Kč", "fi"];
		const text = (): string =>
			Array.from({ length: random.whole(1, 5) }, (_, i) =>
				i > 0 && random.next() < 0.2
					? ""
					: Array.from({ length: random.whole(1, 3) }, () =>
							random.pick(words),
						).join(" "),
			)
				.join("\n")
				.replace(/\n+$/, "");
		for (let round = 0; round < 8; round++) {
			const page = await blank(random.pick([0, 0, 90, 180, 270]));
			const format = {
				underline: random.next() < 0.5,
				size: random.pick([8, 11, 13.5]),
			};
			let bytes = await add(page, `${text()}\nkonec`, format);
			for (let step = 0; step < 4; step++) {
				const next = `${text()}\nkonec`;
				({ bytes } = await rewrite(bytes, next));
				assert.equal(await wholeText(bytes), next);
				await assertLooksLike(
					bytes,
					await add(page, next, format),
					`kolo ${round}, ${JSON.stringify(next)}`,
				);
			}
		}
	});

	it("původní řádek dokumentu na stejné výšce do textu nepatří", async () => {
		const page = await blank();
		const bytes = await add(page, "Jan\nPraha", {}, "a", [130, 459]);
		assert.equal(await wholeText(bytes), "Jan\nPraha");
		find(await lines(bytes, 0), "Puvodni text");
	});
});
