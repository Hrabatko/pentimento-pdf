// Bookmarks of deleted pages (finding Z-038).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	type PDFObject,
	type PDFRef,
	PDFString,
} from "@cantoo/pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { deletePages, rotatePages } from "../../../src/core/pdf-editing.ts";
import { withoutUnusedObjects } from "../../../src/core/unused-objects.ts";
import { foundIn } from "../../support/whole-file.ts";
import { value } from "../text/helpers.ts";

const name = (text: string): PDFName => PDFName.of(text);

interface Item {
	readonly title: string;
	/** The page it leads to (from 0); missing = it leads nowhere. */
	readonly page?: number;
	/** Entries instead of the usual destination. */
	readonly entries?: Record<string, PDFObject>;
	readonly closed?: boolean;
	readonly kids?: readonly Item[];
}

type Build = (doc: PDFDocument, pages: readonly PDFRef[]) => readonly Item[];

/** A document with bookmarks, written the way other programs do. */
async function withBookmarks(
	pageCount: number,
	build: Build,
): Promise<Uint8Array> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	const pages = Array.from({ length: pageCount }, () => doc.addPage().ref);
	const { context, catalog } = doc;
	const write = (
		items: readonly Item[],
		dict: PDFDict,
		ref: PDFRef,
	): number => {
		const refs = items.map(() => context.nextRef());
		let shown = items.length;
		for (const [i, item] of items.entries()) {
			const own = context.obj({});
			const at = refs[i] as PDFRef;
			own.set(name("Title"), PDFString.of(item.title));
			own.set(name("Parent"), ref);
			const page = item.page === undefined ? undefined : pages[item.page];
			if (page !== undefined) {
				own.set(name("Dest"), context.obj([page, "Fit"]));
			}
			for (const [key, entry] of Object.entries(item.entries ?? {})) {
				own.set(name(key), entry);
			}
			for (const [key, neighbour] of [
				["Prev", refs[i - 1]],
				["Next", refs[i + 1]],
			] as const) {
				if (neighbour !== undefined) {
					own.set(name(key), neighbour);
				}
			}
			if (item.kids !== undefined) {
				const under = write(item.kids, own, at);
				own.set(name("Count"), PDFNumber.of(item.closed ? -under : under));
				shown += item.closed ? 0 : under;
			}
			context.assign(at, own);
		}
		dict.set(name("First"), refs[0] as PDFRef);
		dict.set(name("Last"), refs.at(-1) as PDFRef);
		return shown;
	};
	const root = context.obj({ Type: "Outlines" });
	const rootRef = context.register(root);
	root.set(
		name("Count"),
		PDFNumber.of(write(build(doc, pages), root, rootRef)),
	);
	catalog.set(name("Outlines"), rootRef);
	catalog.set(name("PageMode"), name("UseOutlines"));
	return doc.save();
}

/** Titles as a reader (pdf.js) shows them, with "→ page" and the ones under. */
async function outline(bytes: Uint8Array): Promise<string[]> {
	const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
	try {
		const pdf = await task.promise;
		type Node = Awaited<ReturnType<typeof pdf.getOutline>>[number];
		const describeNode = async (
			node: Node,
			level: string,
		): Promise<string[]> => {
			const dest =
				typeof node.dest === "string"
					? await pdf.getDestination(node.dest)
					: node.dest;
			const page =
				dest === null
					? "nikam"
					: await pdf.getPageIndex(dest[0]).then(
							(index) => String(index + 1),
							() => "chybí",
						);
			const under = await Promise.all(
				node.items.map((item: Node) => describeNode(item, `${level}- `)),
			);
			return [`${level}${node.title} → ${page}`, ...under.flat()];
		};
		const nodes = (await pdf.getOutline()) ?? [];
		return (await Promise.all(nodes.map((n) => describeNode(n, "")))).flat();
	} finally {
		await task.destroy();
	}
}

/** The file as the app writes it to disk after deleting the pages. */
const withoutPages = async (
	bytes: Uint8Array,
	indices: readonly number[],
): Promise<Uint8Array> =>
	value(await withoutUnusedObjects(value(await deletePages(bytes, indices))));

/** Checks the links between bookmarks and their counts from the first one. */
async function checkLinks(bytes: Uint8Array): Promise<void> {
	const doc = await PDFDocument.load(bytes, { updateMetadata: false });
	const visit = (dict: PDFDict, ref: PDFObject | undefined): number => {
		let shown = 0;
		let previous: PDFObject | undefined;
		let at = dict.get(name("First"));
		while (at !== undefined) {
			const kid = doc.context.lookup(at, PDFDict);
			assert.equal(kid.get(name("Parent")), ref);
			assert.equal(kid.get(name("Prev")), previous);
			const under = visit(kid, at);
			const count = kid.lookupMaybe(name("Count"), PDFNumber)?.asNumber() ?? 0;
			assert.equal(Math.abs(count), under);
			shown += 1 + Math.max(count, 0);
			previous = at;
			at = kid.get(name("Next"));
		}
		assert.equal(dict.get(name("Last")), previous);
		return shown;
	};
	const ref = doc.catalog.get(name("Outlines"));
	const root = doc.context.lookup(ref, PDFDict);
	assert.equal(
		root.lookup(name("Count"), PDFNumber).asNumber(),
		visit(root, ref),
	);
}

const CHAPTERS: Build = () => [
	{ title: "Uvod", page: 0 },
	{
		title: "Platy",
		page: 1,
		kids: [
			{ title: "Tajna tabulka", page: 1 },
			{ title: "Priloha", page: 3 },
		],
	},
	{
		title: "Tajna kapitola",
		page: 2,
		closed: true,
		kids: [{ title: "Tajna cast", page: 2 }],
	},
	{ title: "Zaver", page: 3 },
];

describe("záložky smazaných stránek (Z-038)", () => {
	it("zmizí i s názvem; ostatní zůstanou a vedou na své stránky", async () => {
		const bytes = await withBookmarks(4, CHAPTERS);
		const after = await withoutPages(bytes, [2]);
		assert.deepEqual(await outline(after), [
			"Uvod → 1",
			"Platy → 2",
			"- Tajna tabulka → 2",
			"- Priloha → 3",
			"Zaver → 3",
		]);
		assert.deepEqual(
			await foundIn(after, ["Tajna kapitola", "Tajna cast", "Zaver"]),
			["Zaver"],
		);
		await checkLinks(after);
	});

	it("nadřazená záložka zůstane, když pod ní jsou záložky na jiné stránky, jen nikam nevede", async () => {
		const after = await withoutPages(await withBookmarks(4, CHAPTERS), [1]);
		assert.deepEqual(await outline(after), [
			"Uvod → 1",
			"Platy → nikam",
			"- Priloha → 3",
			"Tajna kapitola → 2",
			"- Tajna cast → 2",
			"Zaver → 3",
		]);
		assert.deepEqual(await foundIn(after, ["Tajna tabulka"]), []);
		await checkLinks(after);
	});

	it("nadpis bez vlastní stránky zmizí s poslední záložkou pod ním, samostatný zůstane", async () => {
		const bytes = await withBookmarks(3, () => [
			{ title: "Skupina", kids: [{ title: "Tajne", page: 1 }] },
			{ title: "Popisek" },
			{ title: "Konec", page: 2 },
		]);
		assert.deepEqual(await outline(await withoutPages(bytes, [1])), [
			"Popisek → nikam",
			"Konec → 2",
		]);
	});

	it("s poslední záložkou zmizí celý seznam a Reader po otevření neukáže prázdný panel", async () => {
		const bytes = await withBookmarks(2, () => [{ title: "Tajne", page: 1 }]);
		const after = await withoutPages(bytes, [1]);
		assert.deepEqual(await outline(after), []);
		const { catalog } = await PDFDocument.load(after);
		assert.equal(catalog.get(name("Outlines")), undefined);
		assert.equal(catalog.get(name("PageMode")), undefined);
	});

	it("pozná stránku i u záložky s akcí, jménem místa a číslem stránky; odkaz na web nechá", async () => {
		const bytes = await withBookmarks(3, (doc, pages) => {
			const { context, catalog } = doc;
			const place = (page: number): PDFObject =>
				context.obj([pages[page] as PDFRef, "Fit"]);
			catalog.set(
				name("Names"),
				context.obj({
					Dests: {
						Names: [
							PDFString.of("misto-tajne"),
							place(1),
							PDFString.of("misto-verejne"),
							{ D: place(2) },
						],
					},
				}),
			);
			return [
				{
					title: "TajneA",
					entries: { A: context.obj({ S: "GoTo", D: place(1) }) },
				},
				{ title: "TajneB", entries: { Dest: PDFString.of("misto-tajne") } },
				{
					title: "TajneC",
					entries: { Dest: context.obj([PDFNumber.of(1), "Fit"]) },
				},
				{ title: "Verejne", entries: { Dest: PDFString.of("misto-verejne") } },
				{
					title: "Web",
					entries: {
						A: context.obj({
							S: "URI",
							URI: PDFString.of("https://example.com/"),
						}),
					},
				},
			];
		});
		const after = await withoutPages(bytes, [1]);
		assert.deepEqual(await outline(after), ["Verejne → 2", "Web → nikam"]);
		// The name of the place may be made of the heading too.
		assert.deepEqual(
			await foundIn(after, [
				"TajneA",
				"TajneB",
				"misto-tajne",
				"misto-verejne",
			]),
			["misto-verejne"],
		);
	});

	it("smaže i záložku stránky, kterou smazala starší verze programu", async () => {
		const bytes = await withBookmarks(4, CHAPTERS);
		const doc = await PDFDocument.load(bytes, { updateMetadata: false });
		doc.removePage(2);
		const after = await withoutPages(await doc.save(), [0]);
		assert.deepEqual(await outline(after), [
			"Platy → 1",
			"- Tajna tabulka → 1",
			"- Priloha → 2",
			"Zaver → 2",
		]);
	});

	it("jiné úpravy záložky nemění", async () => {
		const bytes = await withBookmarks(4, CHAPTERS);
		const before = await outline(bytes);
		assert.deepEqual(
			await outline(value(await rotatePages(bytes, [2], 90))),
			before,
		);
	});

	it("záložky zapsané do kruhu úpravu nezastaví", async () => {
		const bytes = await withBookmarks(3, CHAPTERS_IN_CIRCLE);
		const doc = await PDFDocument.load(bytes, { updateMetadata: false });
		const root = doc.catalog.lookup(name("Outlines"), PDFDict);
		const first = root.get(name("First"));
		doc.context
			.lookup(root.get(name("Last")), PDFDict)
			.set(name("Next"), first ?? name("Null"));
		const after = await withoutPages(await doc.save(), [1]);
		assert.deepEqual(await outline(after), ["Prvni → 1", "Treti → 2"]);
	});
});

const CHAPTERS_IN_CIRCLE: Build = () => [
	{ title: "Prvni", page: 0 },
	{ title: "Druha", page: 1 },
	{ title: "Treti", page: 2 },
];
