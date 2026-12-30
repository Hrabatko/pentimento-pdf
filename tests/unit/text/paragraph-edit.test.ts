// Rewriting a whole paragraph (018). What is drawn is read by pdf.js, so a
// mistake in reading a paragraph doesn't hide a mistake in writing it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { message } from "../../../src/core/i18n/index.ts";
import {
	paragraphNotice,
	type ReplacedParagraph,
	replaceParagraph,
} from "../../../src/core/text/paragraph-edit.ts";
import { readParagraph } from "../../../src/core/text/paragraph-info.ts";
import { findParagraphs } from "../../../src/core/text/paragraphs.ts";
import { Random } from "../../support/random.ts";
import { assertSoundContent } from "../../support/sound-content.ts";
import { type DrawnChar, drawnChars } from "./drawn-text.ts";
import { loadFallback, value } from "./helpers.ts";
import {
	FONTS,
	pageOf,
	readPage,
	rowsOfText,
	type Style,
	textAt,
	typeset,
	widthOf,
} from "./typeset.ts";

const TEXT =
	"Poskytovatel se zavazuje poskytovat objednateli sjednane sluzby v plnem rozsahu a objednatel se zavazuje za ne platit cenu podle teto smlouvy a jejich priloh, a to vzdy do konce mesice.";
const PLACE: Style = { x: 50, y: 350, width: 250 };

interface DrawnRow {
	readonly y: number;
	readonly text: string;
	readonly x0: number;
	readonly x1: number;
	readonly chars: readonly DrawnChar[];
}

/** Rows as a reader draws them, spaces at their ends left out. */
async function drawnRows(bytes: Uint8Array): Promise<DrawnRow[]> {
	const rows = new Map<number, DrawnChar[]>();
	for (const char of await drawnChars(bytes, 1)) {
		const y = [...rows.keys()].find((known) => Math.abs(known - char.y) < 0.5);
		const row = rows.get(y ?? char.y) ?? [];
		rows.set(y ?? char.y, row);
		row.push(char);
	}
	return [...rows]
		.map(([y, all]) => {
			const chars = all
				.sort((a, b) => a.x - b.x)
				.filter(({ char }) => char.trim() !== "");
			const text = chars
				.map(({ char, x }, i) => {
					const before = chars[i - 1];
					return before !== undefined && x - before.end > 0.12 * before.size
						? ` ${char}`
						: char;
				})
				.join("");
			const [x0, x1] = [chars[0]?.x ?? 0, chars.at(-1)?.end ?? 0];
			return { y, text, x0, x1, chars };
		})
		.sort((a, b) => b.y - a.y);
}

const textsIn = async (bytes: Uint8Array): Promise<string[]> =>
	(await drawnRows(bytes)).map(({ text }) => text);

/** The text the user gets into the field. */
async function fieldText(bytes: Uint8Array, index = 0): Promise<string> {
	const paragraph = findParagraphs(await readPage(bytes))[index];
	assert.ok(paragraph, "odstavec se nenašel");
	return readParagraph(paragraph).text.text;
}

/** How wide the program takes the paragraph to be. */
async function widthIn(bytes: Uint8Array): Promise<number> {
	const paragraph = findParagraphs(await readPage(bytes))[0];
	assert.ok(paragraph, "odstavec se nenašel");
	const { left, right } = readParagraph(paragraph).shape;
	return right - left;
}

async function rewrite(
	bytes: Uint8Array,
	change: (text: string) => string,
	index = 0,
): Promise<ReplacedParagraph> {
	const text = await fieldText(bytes, index);
	const replaced = value(
		await replaceParagraph(
			bytes,
			0,
			{ index, text },
			change(text),
			loadFallback,
		),
	);
	await assertSoundContent(bytes, replaced.bytes);
	return replaced;
}

const near = (a: number, b: number, what: string): void => {
	assert.ok(Math.abs(a - b) < 0.05, `${what}: ${a} místo ${b}`);
};

test("do pole se dostane souvislý text odstavce", async () => {
	assert.equal(await fieldText(await pageOf(typeset(TEXT, PLACE))), TEXT);
});

test("beze změny textu zůstane dokument, jak byl", async () => {
	const bytes = await pageOf(typeset(TEXT, PLACE));
	const replaced = await rewrite(bytes, (text) => text);
	assert.equal(replaced.bytes, bytes);
	assert.equal(paragraphNotice(replaced), null);
});

test("oprava slova změní jen řádek, ve kterém je", async () => {
	const bytes = await pageOf(typeset(TEXT, PLACE));
	const before = await drawnRows(bytes);
	const { bytes: after } = await rewrite(bytes, (text) =>
		text.replace("platit", "plavit"),
	);
	const rows = await drawnRows(after);
	assert.equal(rows.length, before.length);
	for (const [i, row] of rows.entries()) {
		if (row.text.includes("plavit")) {
			assert.equal(row.text, before[i]?.text.replace("platit", "plavit"));
		} else {
			assert.deepEqual(row, before[i]);
		}
	}
});

test("delší text se přelije na další řádky na stejných místech", async () => {
	const bytes = await pageOf(typeset(TEXT, PLACE));
	const before = await drawnRows(bytes);
	const change = (text: string): string =>
		text.replace("sjednane", "vsechny dohodnute, objednane a sjednane");
	const replaced = await rewrite(bytes, change);
	const rows = await drawnRows(replaced.bytes);
	assert.deepEqual(
		rows.map(({ text }) => text),
		rowsOfText(change(TEXT), { ...PLACE, width: await widthIn(bytes) }),
	);
	for (const [i, row] of rows.entries()) {
		near(row.x0, 50, "levý okraj");
		near(row.y, 350 - 12 * i, "výška řádku");
	}
	assert.deepEqual(rows[0], before[0], "první řádek se nezměnil");
	assert.equal(replaced.mayOverlap, false);
});

test("kratší text uvolní řádky, které už nejsou potřeba", async () => {
	const bytes = await pageOf(typeset(TEXT, PLACE));
	const { bytes: after } = await rewrite(bytes, () => "Kratky text odstavce.");
	assert.deepEqual(await textsIn(after), ["Kratky text odstavce."]);
	assert.equal((await readPage(after)).lines.length, 1);
});

test("prázdný text odstavec odstraní", async () => {
	const other = textAt("Jiny text na strance", 50, 100);
	const bytes = await pageOf(typeset(TEXT, PLACE), other);
	const replaced = await rewrite(bytes, () => " \n ");
	assert.deepEqual(await textsIn(replaced.bytes), ["Jiny text na strance"]);
	assert.equal(replaced.newBox, null);
});

for (const [name, align] of [
	["do bloku", "justify"],
	["na střed", "center"],
	["vpravo", "right"],
] as const) {
	test(`zarovnání ${name} zůstane`, async () => {
		const bytes = await pageOf(typeset(TEXT, { ...PLACE, align }));
		const change = (text: string): string =>
			text.replace("sluzby", "dohodnute sluzby a prace");
		const { bytes: after } = await rewrite(bytes, change);
		const rows = await drawnRows(after);
		const width = await widthIn(bytes);
		if (align === "justify") {
			near(width, 250, "šířka");
		}
		assert.deepEqual(
			rows.map(({ text }) => text),
			rowsOfText(change(TEXT), { ...PLACE, width }),
		);
		for (const [i, { x0, x1 }] of rows.entries()) {
			if (align === "right") {
				near(x1, 300, "pravý okraj");
			} else if (align === "center") {
				near((x0 + x1) / 2, 175, "střed");
			} else {
				near(x0, 50, "levý okraj");
				if (i < rows.length - 1) {
					near(x1, 300, "pravý okraj");
				}
			}
		}
		if (align === "justify") {
			const last = rows.at(-1);
			near(
				last?.x1 ?? 0,
				50 + widthOf(last?.text ?? "", 10),
				"poslední řádek není roztažený",
			);
		}
	});
}

test("odsazení prvního řádku zůstane, i po Enteru", async () => {
	const bytes = await pageOf(typeset(TEXT, { ...PLACE, indent: 20 }));
	const { bytes: after } = await rewrite(bytes, (text) =>
		text.replace(" a objednatel", "\nObjednatel"),
	);
	const rows = await drawnRows(after);
	const second = rows.findIndex(({ text }) => text.startsWith("Objednatel"));
	assert.ok(second > 0);
	for (const [i, { x0 }] of rows.entries()) {
		near(x0, i === 0 || i === second ? 70 : 50, `začátek řádku ${i}`);
	}
});

test("mezera po Enteru je jako mezi odstavci v okolí", async () => {
	const count = rowsOfText(TEXT, PLACE).length;
	const bytes = await pageOf(
		typeset(TEXT, PLACE),
		typeset(TEXT, { ...PLACE, y: 350 - 12 * count - 6 }),
	);
	const { bytes: after } = await rewrite(
		bytes,
		(text) => text.replace("sluzby v", "sluzby\nV"),
		1,
	);
	const rows = await drawnRows(after);
	const second = rows.findLastIndex(({ text }) => text.startsWith("V plnem"));
	near((rows[second - 1]?.y ?? 0) - (rows[second]?.y ?? 0), 18, "mezera");
});

test("mezera po Enteru bez dalších odstavců je jako řádkování", async () => {
	const bytes = await pageOf(typeset(TEXT, PLACE));
	const { bytes: after } = await rewrite(bytes, (text) =>
		text.replace("sluzby v", "sluzby\nV"),
	);
	const rows = await drawnRows(after);
	for (const [i, { y }] of rows.entries()) {
		near(y, 350 - 12 * i, "výška řádku");
	}
	assert.ok(rows.some(({ text }) => text.startsWith("V plnem")));
});

test("slova rozdělená na konci řádku se spojí, pevný spojovník zůstane", async () => {
	const rows = [
		"Poskytovatel se zavazuje poskytovat objedna-",
		"teli sluzby ve mestech Praha, Brno, Frydek-",
		"Mistek a Ostrava a objednatel je bude pla-",
		"tit vzdy do konce mesice.",
	];
	const bytes = await pageOf(
		...rows.map((row, i) => textAt(row, 50, 350 - 12 * i)),
	);
	const text = rows.join("").replace(/-(?!M)/g, "");
	assert.equal(await fieldText(bytes), text);

	// Rows before the change keep their hyphens, others don't get new ones.
	const { bytes: after } = await rewrite(bytes, (old) =>
		old.replace("Ostrava", "Olomouc nebo Ostrava"),
	);
	const drawn = await textsIn(after);
	assert.deepEqual(drawn.slice(0, 2), rows.slice(0, 2));
	assert.ok(drawn.slice(2).every((row) => !row.endsWith("-")));
	assert.match(drawn.slice(2).join(" "), /Olomouc nebo Ostrava .* platit vzdy/);
});

/** The first row has a bold word in the middle. */
async function withBold(): Promise<Uint8Array> {
	const rows = rowsOfText(TEXT, PLACE);
	const [before, bold, after] = ["Poskytovatel se ", "zavazuje", " poskytovat"];
	const x = 50 + widthOf(before, 10);
	const next = x + widthOf(bold, 10, "F2");
	return pageOf(
		textAt(before, 50, 350),
		textAt(bold, x, 350, 10, "F2"),
		textAt(`${after} objednateli`, next, 350),
		...rows.slice(1).map((row, i) => textAt(row, 50, 338 - 12 * i)),
	);
}

/** Text written in the font with this name in the resources. */
async function textIn(
	bytes: Uint8Array,
	font: keyof typeof FONTS,
): Promise<string> {
	const { lines } = await readPage(bytes);
	return lines
		.filter(({ line }) => line.fontName === FONTS[font])
		.map(({ line }) => line.text.trim())
		.join(" ");
}

test("tučné slovo zůstane tučné, i když se posune na další řádek", async () => {
	const { bytes } = await rewrite(await withBold(), (text) =>
		text.replace(
			"se zavazuje",
			"se timto dokumentem slavnostne a rad zavazuje",
		),
	);
	assert.equal(await textIn(bytes, "F2"), "zavazuje");
	const rows = await textsIn(bytes);
	assert.equal(rows[0]?.includes("zavazuje"), false);
	assert.equal(rows[1]?.startsWith("zavazuje"), true);
});

test("nový text vypadá jako text před ním a přepsané slovo jako to původní", async () => {
	const bytes = await withBold();
	const added = await rewrite(bytes, (text) =>
		text.replace("zavazuje", "zavazujeme"),
	);
	assert.equal(await textIn(added.bytes, "F2"), "zavazujeme");
	const plain = await rewrite(bytes, (text) =>
		text.replace("se zavazuje", "se nyni zavazuje"),
	);
	assert.equal(await textIn(plain.bytes, "F2"), "zavazuje");
	const replaced = await rewrite(bytes, (text) =>
		text.replace("zavazuje", "hodla"),
	);
	assert.equal(await textIn(replaced.bytes, "F2"), "hodla");
});

test("náhradním písmem se zapíše jen slovo se znakem, který písmo nemá", async () => {
	const bytes = await pageOf(typeset(TEXT, PLACE));
	const replaced = await rewrite(bytes, (text) =>
		text.replace("sluzby", "služby čisté"),
	);
	assert.equal(replaced.usedFallbackFont, true);
	const { lines } = await readPage(replaced.bytes);
	const other = lines.filter(({ line }) => line.fontName !== FONTS.F1);
	assert.deepEqual(
		other.map(({ line }) => line.text.trim()),
		["čisté"],
	);
	assert.match(
		(await textsIn(replaced.bytes)).join(" "),
		/služby čisté v plnem/,
	);
});

test("slovo delší než řádek se zalomí uprostřed", async () => {
	const long = "x".repeat(120);
	const bytes = await pageOf(typeset(TEXT, PLACE));
	const { bytes: after } = await rewrite(bytes, (text) =>
		text.replace("objednateli", long),
	);
	const rows = await drawnRows(after);
	const width = await widthIn(bytes);
	assert.ok(rows.every(({ x1 }) => x1 <= 50 + width + 0.05));
	const written = rows.map(({ text }) => text).join("");
	assert.equal(written.match(/x+/)?.[0].length, 120);
});

test("odrážka zůstane na místě a text se zalomí za ni", async () => {
	const style: Style = { ...PLACE, x: 68, width: 200 };
	const text = "polozka seznamu, ktera je delsi a zalomi se na druhy radek";
	const separate = [textAt("\x95", 50, 350), typeset(text, style)];
	// The number and the text written by one operation.
	const [first = "", second = ""] = rowsOfText(text, style);
	const together = [
		"BT /F1 10 Tf 50 350 Td [(1.) -966 (",
		first,
		")] TJ 18 -12 Td (",
		second,
		") Tj ET",
	].join("");
	for (const [mark, content] of [
		["\u2022", separate],
		["1.", [together]],
	] as const) {
		const bytes = await pageOf(...content);
		assert.equal(await fieldText(bytes), text);
		const { bytes: after } = await rewrite(bytes, (old) =>
			old.replace("polozka", "prvni velmi dulezita polozka"),
		);
		const rows = await drawnRows(after);
		assert.equal(rows.length, 2);
		assert.match(rows[0]?.text ?? "", /^\S+ prvni velmi dulezita polozka/);
		assert.equal(rows[0]?.chars[0]?.char, mark[0]);
		near(rows[0]?.x0 ?? 0, 50, "odrážka");
		near(rows[1]?.x0 ?? 0, 68, "text za odrážkou");
	}
});

test("text za odstavcem má dál svou barvu, písmo a místo", async () => {
	const rows = rowsOfText(TEXT, PLACE);
	const next = "BT /F1 10 Tf 0 0 1 rg 50 200 Td (Modry nadpis) Tj ET";
	const bytes = await pageOf(
		"1 0 0 rg 0.2 Tc BT /F1 10 Tf 12 TL 50 350 Td",
		...rows.map((row, i) => `${i === 0 ? "" : "T* "}(${row}) Tj`),
		"0 -40 Td (Navazujici text) Tj ET 0 Tc",
		next,
	);
	const others = (all: readonly DrawnRow[]): DrawnRow[] =>
		all.filter(({ text }) => /Navazujici|Modry/.test(text));
	const { bytes: after } = await rewrite(bytes, (text) =>
		text.replace("sluzby", "dohodnute sluzby").replace("Poskytovatel", "On"),
	);
	assert.deepEqual(
		others(await drawnRows(after)),
		others(await drawnRows(bytes)),
	);
	const colors = new Set(
		(await drawnRows(after)).flatMap(({ y, chars }) =>
			y > 280 ? chars.map(({ color }) => color) : [],
		),
	);
	assert.deepEqual([...colors], ["#ff0000"]);
});

test("řádky zapsané každý s jinou transformací zůstanou na místě", async () => {
	const rows = rowsOfText(TEXT, PLACE);
	const bytes = await pageOf(
		...rows.map(
			(row, i) =>
				`q ${2 + i} 0 0 ${2 + i} 50 ${350 - 12 * i} cm BT /F1 ${10 / (2 + i)} Tf (${row}) Tj ET Q`,
		),
	);
	const change = (text: string): string =>
		text.replace("sluzby", "nove sluzby");
	const { bytes: after } = await rewrite(bytes, change);
	const drawn = await drawnRows(after);
	assert.deepEqual(
		drawn.map(({ text }) => text),
		rowsOfText(change(TEXT), { ...PLACE, width: await widthIn(bytes) }),
	);
	for (const [i, { x0, y, chars }] of drawn.entries()) {
		near(x0, 50, "levý okraj");
		near(y, 350 - 12 * i, "výška");
		assert.ok(chars.every(({ size }) => Math.abs(size - 10) < 0.01));
	}
});

test("text nakreslený dvakrát přes sebe se změní v obou vrstvách", async () => {
	const bytes = await pageOf(
		typeset(TEXT, PLACE),
		typeset(TEXT, { ...PLACE, x: 50.3 }),
	);
	const { bytes: after } = await rewrite(bytes, (text) =>
		text.replaceAll("zavazuje", "hodla"),
	);
	const chars = await drawnChars(after, 1);
	const text = chars.map(({ char }) => char).join("");
	assert.equal(text.includes("zavazuje"), false);
	const starts = chars.filter(({ char }) => char === "h").map(({ x }) => x);
	assert.equal(starts.length % 2, 0);
	assert.equal(chars.length % 2, 0);
});

test("na překryv s obsahem pod odstavcem aplikace upozorní", async () => {
	const count = rowsOfText(TEXT, PLACE).length;
	const longer = (text: string): string => `${text} ${text}`;
	const below = 350 - 12 * count - 8;
	for (const [what, content] of [
		["text", textAt("Jiny text pod odstavcem", 60, below)],
		["čára", `0.5 w 40 ${below} m 320 ${below} l S`],
	] as const) {
		const bytes = await pageOf(typeset(TEXT, PLACE), content);
		const replaced = await rewrite(bytes, longer);
		assert.equal(replaced.mayOverlap, true, what);
		assert.notEqual(paragraphNotice(replaced), null);
		const shorter = await rewrite(bytes, (text) => text.replace("vzdy ", ""));
		assert.equal(shorter.mayOverlap, false, what);
	}
	const free = await rewrite(await pageOf(typeset(TEXT, PLACE)), longer);
	assert.equal(free.mayOverlap, false, "volné místo");
	const low = await pageOf(typeset(TEXT, { ...PLACE, y: 60 }));
	assert.equal((await rewrite(low, longer)).mayOverlap, true, "okraj stránky");
});

test("odstavec u okraje stránky se zalomí před okrajem", async () => {
	// The page is 400 wide; the rows end just before its edge.
	for (const width of [180, 200, 260, 270]) {
		const bytes = await pageOf(
			typeset(TEXT, { ...PLACE, x: 398 - width, width }),
		);
		const { bytes: after } = await rewrite(bytes, () =>
			"iii ".repeat(150).trim(),
		);
		for (const { x1 } of await drawnRows(after)) {
			assert.ok(x1 <= 400, `šířka ${width}: řádek končí na ${x1}`);
		}
	}
});

test("odstavec s řádky v různých výřezech se odmítne", async () => {
	const rows = rowsOfText(TEXT, PLACE);
	const bytes = await pageOf(
		...rows.map(
			(row, i) =>
				`q 45 ${346 - 12 * i} 300 12 re W n ${textAt(row, 50, 350 - 12 * i)} Q`,
		),
	);
	const result = await replaceParagraph(
		bytes,
		0,
		{ index: 0, text: "" },
		"Novy text",
		loadFallback,
	);
	assert.deepEqual(result, {
		ok: false,
		error: {
			kind: "paragraph-not-editable",
			reason: message("reason.mixedLook"),
		},
	});
});

test("odstavec, který na stránce není, se odmítne", async () => {
	const bytes = await pageOf(typeset(TEXT, PLACE));
	for (const edited of [
		{ index: 7, text: TEXT },
		// The page changed meanwhile and there is another one.
		{ index: 0, text: "Jiny text" },
	]) {
		assert.deepEqual(
			await replaceParagraph(bytes, 0, edited, "Novy text", loadFallback),
			{ ok: false, error: { kind: "no-such-paragraph" } },
		);
	}
});

test("náhodné úpravy různých odstavců: nic se neztratí a formát slov zůstane", async () => {
	const words = "a v do ale nebo praha smlouva dohodnute zavazuje objednatel";
	const pool = words.split(" ");
	for (let seed = 1; seed <= 150; seed++) {
		const random = new Random(seed);
		const pick = (count: number): number => random.whole(0, count - 1);
		const word = (): string => pool[pick(pool.length)] ?? "a";
		// Every bold word is there once, to be found again.
		const text = Array.from({ length: 25 + pick(40) }, (_, i) =>
			pick(6) === 0 ? `TUCNE${i}` : word(),
		);
		const width = 180 + pick(100);
		const size = 8 + pick(4);
		const align = (["left", "justify"] as const)[pick(2)] ?? "left";
		const indent = pick(3) === 0 ? 15 : 0;
		const space = widthOf(" ", size);
		const fontOf = (w: string): keyof typeof FONTS =>
			w.startsWith("TUCNE") ? "F2" : "F1";
		const rows: string[][] = [[]];
		const lengthOf = (row: readonly string[]): number =>
			row.reduce((sum, w) => sum + widthOf(w, size, fontOf(w)) + space, -space);
		for (const w of text) {
			const row = rows.at(-1) ?? [];
			const room = width - (rows.length === 1 ? indent : 0);
			if (row.length > 0 && lengthOf([...row, w]) > room) {
				rows.push([w]);
			} else {
				row.push(w);
			}
		}
		const content = rows.flatMap((row, i) => {
			let x = 50 + (i === 0 ? indent : 0);
			const spare = width + 50 - x - lengthOf(row);
			const stretch =
				align === "justify" && i < rows.length - 1 && row.length > 1
					? spare / (row.length - 1)
					: 0;
			return row.map((w) => {
				const drawn = textAt(
					`${w} `,
					x,
					360 - 1.25 * size * i,
					size,
					fontOf(w),
				);
				x += widthOf(w, size, fontOf(w)) + space + stretch;
				return drawn;
			});
		});
		const bytes = await pageOf(...content, textAt("PATA", 50, 20));
		const paragraphs = findParagraphs(await readPage(bytes));
		const index = pick(Math.max(1, paragraphs.length));
		const paragraph = paragraphs[index];
		if (paragraph === undefined) {
			continue;
		}
		const old = readParagraph(paragraph);
		const changed = old.text.text.split(" ");
		// After more changes it isn't always clear which word stayed.
		const changes = seed % 3 === 0 ? 3 : 1;
		for (let change = 0; change < changes; change++) {
			const at = pick(changed.length);
			changed.splice(at, pick(3), ...Array.from({ length: pick(3) }, word));
		}
		const newText = changed
			.filter((w) => w !== "")
			.join(pick(9) === 0 ? "\n" : " ");
		const note = `seed ${seed}`;
		const replaced = value(
			await replaceParagraph(
				bytes,
				0,
				{ index, text: old.text.text },
				newText,
				loadFallback,
			),
		);
		await assertSoundContent(bytes, replaced.bytes);
		const { y: top } = paragraph.rows[0];
		const bottom = paragraph.rows.at(-1)?.y ?? top;
		const outside = (all: readonly DrawnRow[], low: number): DrawnRow[] =>
			all.filter(({ y }) => y > top + 1 || y < low - 1);
		const drawn = await drawnRows(replaced.bytes);
		const inside = drawn.filter(({ y }) => y <= top + 1);
		const written = inside.map((row) => row.text).join(" ");
		// A longer text may lie over the next paragraph, but the user learns it.
		assert.ok(
			replaced.mayOverlap || written.startsWith(newText.replace(/\s+/g, " ")),
			`${note}: „${written}“ místo „${newText}“`,
		);
		if (replaced.newBox !== null && replaced.newBox[1] > bottom - size) {
			assert.deepEqual(
				outside(drawn, bottom),
				outside(await drawnRows(bytes), bottom),
				note,
			);
		}
		const lowest = replaced.newBox?.[1] ?? top;
		for (const { y, x1, text: row } of inside) {
			assert.ok(
				y < lowest || replaced.mayOverlap || x1 <= old.shape.right + 0.1,
				`${note}: řádek „${row}“ je moc dlouhý`,
			);
		}
		const isBold = (w: string): boolean => w.startsWith("TUCNE");
		const bold = (await textIn(replaced.bytes, "F2")).split(" ").sort();
		const others = text.filter((w) => !old.text.text.split(" ").includes(w));
		const expected = [...changed, ...others].filter(isBold).sort();
		// A word typed over a bold one is bold too, so there may be more of them.
		if (changes === 1) {
			assert.deepEqual(bold.filter(isBold), expected, note);
		}
	}
});
