// Kopie dokumentu bez citlivých údajů (027): co v ní je a co v ní nesmí být.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	type PDFPage,
	PDFString,
	StandardFonts,
} from "@cantoo/pdf-lib";
import { annotationsOf } from "../../../src/core/hiding/flat-fields.ts";
import {
	addLink,
	copyOf,
	found,
	item,
	newDocument,
	pageWithRows,
	placesIn,
	readByPdfJs,
	searched,
} from "../../support/hiding.ts";
import { unusedInFile } from "../../support/unused-in-file.ts";
import { foundIn, wholeFile } from "../../support/whole-file.ts";
import { lines, pageWith, pageWithFonts, value } from "../text/helpers.ts";

const JAN = item("person", "Jan Novák", "[JMÉNO 1]");
const name = (text: string): PDFName => PDFName.of(text);

describe("štítky v kopii (027)", () => {
	test("místo údaje je štítek a text okolo zůstane na místě", async () => {
		const bytes = await pageWithRows(
			"Prodávající Jan Novák, bytem v Praze.",
			"Podepsal: Jan Novák",
		);
		const copy = value(await copyOf(bytes, [JAN]));
		assert.deepEqual(copy.texts, [
			"Prodávající [JMÉNO 1], bytem v Praze.\nPodepsal: [JMÉNO 1]",
		]);
		const [text] = await readByPdfJs(copy.bytes);
		assert.match(
			text?.join("") ?? "",
			/Prodávající \[JMÉNO 1\]\s?, bytem v Praze\./,
		);
		const [before, after] = [
			await searched(bytes),
			await searched(copy.bytes),
		].map(({ pages }) => {
			const flow = pages[0]?.flow;
			const at = flow?.chars.join("").indexOf("bytem") ?? -1;
			assert.ok(flow != null && at >= 0);
			return [...flow.boxes.subarray(4 * at, 4 * at + 4)];
		});
		for (const [i, value] of (after ?? []).entries()) {
			assert.ok(Math.abs(value - (before?.[i] ?? 0)) < 0.01, `${value}`);
		}
	});

	test("štítek se vejde do místa údaje, i když je delší", async () => {
		const bytes = await pageWithRows("Pan Bo Li podepsal.");
		const label = "[VELMI DLOUHÝ NÁZEV STRANY]";
		const copy = value(await copyOf(bytes, [item("person", "Bo Li", label)]));
		const [place] = (await placesIn(bytes, item("person", "Bo Li"))).flat();
		const { flow } = (await searched(copy.bytes)).pages[0] ?? {};
		const { flow: before } = (await searched(bytes)).pages[0] ?? {};
		const at = flow?.chars.join("").indexOf(label) ?? -1;
		const range = place?.ranges[0];
		assert.ok(flow != null && before != null && at >= 0 && range !== undefined);
		assert.ok(
			(flow.boxes[4 * at] ?? 0) >= (before.boxes[4 * range.from] ?? 0) &&
				(flow.boxes[4 * (at + label.length - 1) + 2] ?? 0) <=
					(before.boxes[4 * (range.to - 1) + 2] ?? 0),
		);
	});

	test("údaj přes dva řádky má jeden štítek a dvě černá pole", async () => {
		const bytes = await pageWithRows(
			"Smlouvu podepsal a převzal pan Jan",
			"Novák v Praze.",
		);
		const copy = value(await copyOf(bytes, [JAN]));
		assert.equal(copy.texts[0]?.match(/\[JMÉNO 1\]/g)?.length, 1);
		const { text } = await wholeFile(copy.bytes);
		assert.equal(text.match(/\/label bmc/g)?.length, 2);
	});

	test("víc údajů v jednom řádku i v jedné operaci", async () => {
		const bytes = await pageWith(
			"BT /F1 12 Tf 20 300 Td 14 TL [(Jan Novak a ) -50 (Petr Svoboda, ) 20 (Brno)] TJ (Dalsi radek) ' 1 0.5 (Jan Novak zde) \" ET",
		);
		const copy = value(
			await copyOf(bytes, [
				item("person", "Jan Novak", "[A]"),
				item("person", "Petr Svoboda", "[B]"),
			]),
		);
		assert.deepEqual(copy.texts, ["[A] a [B], Brno\nDalsi radek\n[A] zde"]);
	});

	test("otočený, zrcadlený a proložený text", async () => {
		const bytes = await pageWith(
			"BT /F1 12 Tf 0 1 -1 0 50 50 Tm (Pan Jan Novak) Tj ET",
			// The whole page upside down and the text turned back.
			"q 1 0 0 -1 0 400 cm BT /F1 12 Tf 1 0 0 -1 100 100 Tm (Pan Jan Novak zde) Tj ET Q",
			"q 1 0 0 -1 0 400 cm BT /F1 -12 Tf -1 0 0 1 100 150 Tm (Pan Jan Novak tam) Tj ET Q",
			"BT /F1 12 Tf 3 Tc 5 Tw 80 Tz 100 200 Td (Pan Jan Novak tady) Tj ET",
		);
		const copy = value(await copyOf(bytes, [item("person", "Jan Novak")]));
		const text = copy.texts.join("\n");
		assert.equal(text.match(/Pan \[ŠTÍTEK\]/g)?.length, 4, text);
		assert.match(text, /\[ŠTÍTEK\] zde/);
		assert.match(text, /\[ŠTÍTEK\] tam/);
		assert.match(text, /\[ŠTÍTEK\] tady/);
	});

	test("text napodobující tučné písmo má jeden štítek", async () => {
		const bytes = await pageWithFonts(
			{ F1: StandardFonts.Helvetica },
			"BT /F1 12 Tf 20 200 Td (Pan Jan Novak) Tj ET",
			"BT /F1 12 Tf 20.3 200 Td (Pan Jan Novak) Tj ET",
		);
		const places = await placesIn(bytes, item("person", "Jan Novak"));
		assert.equal(places.flat().length, 1);
		const copy = value(await copyOf(bytes, [item("person", "Jan Novak")]));
		assert.deepEqual(copy.texts, ["Pan [ŠTÍTEK]"]);
		assert.deepEqual(await foundIn(copy.bytes, ["Novak"]), []);
	});

	test("údaj v textu, kterým se něco ořezává", async () => {
		const bytes = await pageWith(
			"q BT /F1 12 Tf 7 Tr 20 200 Td (Jan Novak) Tj ET 0 0 400 400 re f Q",
			"BT /F1 12 Tf 20 100 Td (Konec) Tj ET",
		);
		const copy = value(await copyOf(bytes, [item("person", "Jan Novak")]));
		assert.deepEqual(copy.texts, ["[ŠTÍTEK]\n\nKonec"]);
	});
});

describe("místa, která uživatel vynechal (027)", () => {
	test("jedno místo zůstane viditelné, ostatní se skryjí", async () => {
		const bytes = await pageWithRows("Jan Novák", "a znovu Jan Novák");
		const [first] = (await placesIn(bytes, JAN)).flat();
		const copy = value(
			await copyOf(
				bytes,
				[JAN],
				({ ranges }) => ranges[0]?.from === first?.ranges[0]?.from,
			),
		);
		assert.deepEqual(copy.texts, ["Jan Novák\na znovu [JMÉNO 1]"]);
	});
});

describe("kde všude údaj nesmí zůstat (027)", () => {
	test("skryté popisky, poznámky programu a vypnutá vrstva", async () => {
		const doc = await PDFDocument.load(
			await pageWith(
				"% Autor: Jan Novak\n/Span <</ActualText (Jan Novak)>> BDC BT /F1 12 Tf 20 300 Td (Pan Jan Novak) Tj ET EMC",
				"/OC /Vrstva BDC BT /F1 12 Tf 20 250 Td (Tajne: Jan Novak) Tj ET 10 10 50 50 re f EMC",
				"/Znacka <</Kdo (Jan Novak)>> DP BT /F1 12 Tf 20 200 Td (Konec) Tj ET",
			),
		);
		const { context, catalog } = doc;
		const layer = context.register(
			context.obj({ Type: "OCG", Name: PDFString.of("Jan Novak interni") }),
		);
		catalog.set(
			name("OCProperties"),
			context.obj({ OCGs: [layer], D: { OFF: [layer] } }),
		);
		doc
			.getPage(0)
			.node.Resources()
			?.set(name("Properties"), context.obj({ Vrstva: layer }));
		const copy = value(
			await copyOf(await doc.save(), [item("person", "Jan Novak")]),
		);
		assert.deepEqual(copy.texts, ["Pan [ŠTÍTEK]\n\nKonec"]);
		assert.deepEqual(await foundIn(copy.bytes, ["Novak", "Tajne"]), []);
		const { text } = await wholeFile(copy.bytes);
		assert.doesNotMatch(text, /actualtext|50 50 re/);
	});

	test("osnova, názvy stran, adresy odkazů a vlastnosti", async () => {
		const writer = await newDocument();
		const first = writer.page({ x: 40, y: 300, text: "Jan Novák" });
		const second = writer.page({ x: 40, y: 300, text: "Druhá strana" });
		const { doc } = writer;
		const { context, catalog } = doc;
		addLink(first, "mailto:jan.novak@example.com");
		addLink(first, "https://example.com/jan%20nov%C3%A1k");
		addLink(first, "https://example.com/cenik");
		addLink(first, second);
		addOutline(doc, ["Smlouva – Jan Novák", "Příloha"], [first, second]);
		catalog.set(
			name("PageLabels"),
			context.obj({
				Nums: [0, { P: PDFHexString.fromText("Novák-"), S: "D" }],
			}),
		);
		doc.setTitle("Smlouva Jan Novák");
		doc.setAuthor("Jan Novák");
		first.node.set(name("Zbytek"), PDFHexString.fromText("Jan Novák"));
		catalog.set(name("Neco"), context.obj({ A: PDFString.of("Novak") }));
		const copy = value(await copyOf(await doc.save(), [JAN]));
		assert.deepEqual(
			await foundIn(copy.bytes, ["Novák", "Novak", "nov%c3"]),
			[],
		);
		const saved = await PDFDocument.load(copy.bytes, { updateMetadata: false });
		assert.deepEqual(titlesOf(saved), ["Smlouva – [JMÉNO 1]", "Příloha"]);
		const { text } = await wholeFile(copy.bytes);
		assert.match(text, /example\.com\/cenik/);
		assert.deepEqual(
			saved.getPages().map((page) => annotationsOf(page).length),
			[2, 0],
		);
		assert.equal(saved.getTitle(), undefined);
		assert.equal(saved.context.trailerInfo.ID, undefined);
		assert.deepEqual(await unusedInFile(copy.bytes), []);
	});

	test("nepoužité části souboru a sdílené objekty", async () => {
		const writer = await newDocument();
		const footer = await writer.doc.embedPage(
			writer.page({ x: 10, y: 10, text: "Vyřizuje Jan Novák" }),
		);
		for (let i = 0; i < 3; i++) {
			const page = writer.page({ x: 40, y: 300, text: `Strana ${i + 2}` });
			page.drawPage(footer, { x: 20, y: 20 });
		}
		const copy = value(await copyOf(await writer.doc.save(), [JAN]));
		assert.deepEqual(copy.texts.slice(1), [
			"Strana 2\n\nVyřizuje [JMÉNO 1]",
			"Strana 3\n\nVyřizuje [JMÉNO 1]",
			"Strana 4\n\nVyřizuje [JMÉNO 1]",
		]);
		const saved = await PDFDocument.load(copy.bytes);
		// The footer is written once for all pages.
		const footers = saved
			.getPages()
			.map((page) =>
				page.node
					.Resources()
					?.lookupMaybe(name("XObject"), PDFDict)
					?.values()
					.map(String)
					.join(),
			);
		assert.equal(new Set(footers.slice(1)).size, 1);
		assert.deepEqual(await unusedInFile(copy.bytes), []);
	});

	test("jeden sdílený objekt s údajem jen na některých místech viditelným", async () => {
		const writer = await newDocument();
		const inner = await writer.doc.embedPage(
			writer.page({ x: 10, y: 10, text: "Jan Novák" }),
		);
		const page = writer.page({ x: 40, y: 380, text: "Dvakrát" });
		page.drawPage(inner, { x: 20, y: 100, width: 300, height: 300 });
		page.drawPage(inner, { x: 20, y: 20, width: 300, height: 300 });
		const bytes = await writer.doc.save();
		const kept = (await placesIn(bytes, JAN))[1]?.[0]?.ranges[0]?.from;
		const copy = value(
			await copyOf(
				bytes,
				[JAN],
				({ ranges, text }) => text !== "" && ranges[0]?.from === kept,
			),
		);
		assert.equal(copy.texts[1]?.match(/Jan Novák/g)?.length, 1);
		assert.equal(copy.texts[1]?.match(/\[JMÉNO 1\]/g)?.length, 1);
	});
});

describe("ověření kopie (027)", () => {
	test("když jiný program v kopii údaj přečte, kopie nevznikne", async () => {
		const bytes = await pageWithRows("Pan Jan Novák");
		const result = await copyOf(bytes, [JAN], undefined, async () => [
			["Nic", "Pan Jan\nNovák"],
		]);
		assert.deepEqual(result, {
			ok: false,
			error: { kind: "still-there", page: 0 },
		});
	});

	test("údaj ve vzoru výplně kopii zastaví", async () => {
		const doc = await PDFDocument.load(
			await pageWith("/Pattern cs /P1 scn 0 0 400 400 re f"),
		);
		const { context } = doc;
		const pattern = context.stream("BT /F1 12 Tf (Jan Novak) Tj ET", {
			Type: "Pattern",
			PatternType: 1,
			PaintType: 1,
			TilingType: 1,
			BBox: [0, 0, 100, 100],
			XStep: 100,
			YStep: 100,
			Resources: {},
		});
		doc
			.getPage(0)
			.node.Resources()
			?.set(name("Pattern"), context.obj({ P1: context.register(pattern) }));
		const result = await copyOf(await doc.save(), [
			item("person", "Jan Novak"),
		]);
		assert.deepEqual(result, {
			ok: false,
			error: { kind: "still-there", page: null },
		});
	});

	test("vzor, který nejde přečíst, kopii zastaví", async () => {
		const doc = await PDFDocument.load(
			await pageWith("/Pattern cs /P1 scn 0 0 400 400 re f"),
		);
		const { context } = doc;
		const pattern = context.stream("BT (Jan Novak Tj ET", {
			Type: "Pattern",
			PatternType: 1,
			PaintType: 1,
			TilingType: 1,
			BBox: [0, 0, 100, 100],
			XStep: 100,
			YStep: 100,
			Resources: {},
		});
		doc
			.getPage(0)
			.node.Resources()
			?.set(name("Pattern"), context.obj({ P1: context.register(pattern) }));
		assert.deepEqual(await copyOf(await doc.save(), [JAN]), {
			ok: false,
			error: { kind: "still-there", page: null },
		});
	});

	test("údaj stejný jako označení znaků v písmu (Adobe)", async () => {
		const bytes = await pageWithRows("Program firmy Adobe");
		const copy = value(await copyOf(bytes, [item("company", "Adobe")]));
		assert.deepEqual(copy.texts, ["Program firmy [ŠTÍTEK]"]);
	});

	test("štítek s údajem se odmítne", async () => {
		const result = await copyOf(await pageWithRows("Pan Jan Novák"), [
			item("person", "Jan Novák", "[NOVÁK]"),
		]);
		assert.deepEqual(result, {
			ok: false,
			error: { kind: "label", label: "[NOVÁK]" },
		});
	});

	test("stránka, kterou nejde přečíst, kopii zastaví", async () => {
		const result = await copyOf(await pageWith("BT (nic ET"), [JAN]);
		assert.deepEqual(result, {
			ok: false,
			error: { kind: "unreadable", pages: [0] },
		});
	});

	test("údaj v rozpoznaném textu skenu zatím kopii zastaví", async () => {
		const doc = await PDFDocument.load(
			await pageWith(
				"q 400 0 0 400 0 0 cm /Im Do Q BT /F1 12 Tf 3 Tr 20 200 Td (Jan Novak) Tj ET",
			),
		);
		const { context } = doc;
		const image = context.stream(Uint8Array.of(128), {
			Type: "XObject",
			Subtype: "Image",
			Width: 1,
			Height: 1,
			ColorSpace: "DeviceGray",
			BitsPerComponent: 8,
		});
		doc
			.getPage(0)
			.node.Resources()
			?.set(name("XObject"), context.obj({ Im: context.register(image) }));
		const bytes = await doc.save();
		const jan = item("person", "Jan Novak");
		assert.deepEqual(await copyOf(bytes, [jan]), {
			ok: false,
			error: { kind: "in-picture", pages: [0] },
		});
		// Without anything to hide on it the scan stays as it is.
		const copy = value(await copyOf(bytes, [item("person", "Petr Malý")]));
		assert.deepEqual(copy.texts, ["Jan Novak"]);
	});
});

test("otevřený dokument se nezmění a kopii jde dál upravovat (027)", async () => {
	const bytes = await pageWithRows("Prodávající Jan Novák, bytem v Praze.");
	const before = Uint8Array.from(bytes);
	const copy = value(await copyOf(bytes, [JAN]));
	assert.deepEqual(bytes, before);
	assert.deepEqual(
		(await lines(copy.bytes, 0)).map(({ text }) => text),
		["Prodávající ", "[JMÉNO 1]", ", bytem v Praze."],
	);
	assert.deepEqual(await found(copy.bytes, JAN), []);
});

/** Bookmarks under each other. */
function addOutline(
	doc: PDFDocument,
	titles: readonly string[],
	pages: readonly PDFPage[],
): void {
	const { context, catalog } = doc;
	const root = context.obj({ Type: "Outlines" });
	const rootRef = context.register(root);
	const refs = titles.map((title, i) =>
		context.register(
			context.obj({
				Title: PDFHexString.fromText(title),
				Parent: rootRef,
				Dest: [pages[i]?.ref ?? null, "Fit"],
			}),
		),
	);
	for (const [i, ref] of refs.entries()) {
		const dict = context.lookup(ref, PDFDict);
		const [previous, next] = [refs[i - 1], refs[i + 1]];
		if (previous !== undefined) {
			dict.set(name("Prev"), previous);
		}
		if (next !== undefined) {
			dict.set(name("Next"), next);
		}
	}
	const [first, last] = [refs.at(0), refs.at(-1)];
	if (first !== undefined && last !== undefined) {
		root.set(name("First"), first);
		root.set(name("Last"), last);
	}
	catalog.set(name("Outlines"), rootRef);
}

function titlesOf(doc: PDFDocument): string[] {
	const titles: string[] = [];
	let next = doc.catalog
		.lookup(name("Outlines"), PDFDict)
		.lookupMaybe(name("First"), PDFDict);
	while (next !== undefined) {
		titles.push(next.lookup(name("Title"), PDFHexString).decodeText());
		next = next.lookupMaybe(name("Next"), PDFDict);
	}
	return titles;
}
