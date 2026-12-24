// Checks that the generated test PDFs contain what tests/data/test-data.ts
// says about them — otherwise the UI tests would rely on wrong data.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { movePages } from "../../../src/core/pdf-editing.ts";
import { isPdfA } from "../../../src/core/pdfa.ts";
import { listTextLines } from "../../../src/core/text/text-edit.ts";
import {
	BOOKMARKS,
	CZECH_PAGES,
	CZECH_WORD_COUNT,
	DATA_FILES,
	LAYERS,
	LONG_DOCUMENT_PAGES,
	TEST_PASSWORD,
} from "../../data/test-data.ts";

const dataPath = (name: string): string =>
	join(import.meta.dirname, "..", "..", "data", name);

async function load(name: string, password?: string) {
	const data = new Uint8Array(await readFile(dataPath(name)));
	return getDocument(password === undefined ? { data } : { data, password });
}

async function pageText(
	pdf: Awaited<ReturnType<typeof load>>["promise"] extends Promise<infer T>
		? T
		: never,
	pageNumber: number,
): Promise<string> {
	const page = await pdf.getPage(pageNumber);
	const content = await page.getTextContent();
	return content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
}

function countOccurrences(haystack: string, needle: string): number {
	return haystack.split(needle).length - 1;
}

describe("testovací PDF", () => {
	it("dokument PDF/A má záložku pro každou stránku", async () => {
		const bytes = new Uint8Array(
			await readFile(dataPath(DATA_FILES.bookmarks)),
		);
		assert.equal(await isPdfA(bytes), true);
		const task = await load(DATA_FILES.bookmarks);
		try {
			const pdf = await task.promise;
			const outline = await pdf.getOutline();
			assert.deepEqual(
				outline.map(({ title }) => title),
				BOOKMARKS.pages,
			);
			for (const [i, title] of BOOKMARKS.pages.entries()) {
				assert.ok((await pageText(pdf, i + 1)).includes(title));
			}
		} finally {
			await task.destroy();
		}
	});

	it("dokument s vypnutou vrstvou a vlastním číslováním: po přesunu stránky zůstane obojí (Z-041, Z-045)", async () => {
		const bytes = new Uint8Array(await readFile(dataPath(DATA_FILES.layers)));
		const labels = async (pdf: Uint8Array) => {
			const task = getDocument({ data: new Uint8Array(pdf), verbosity: 0 });
			try {
				const opened = await task.promise;
				const config = await opened.getOptionalContentConfig();
				const [layer] = [...config].map(([, group]) => group.visible);
				return { labels: await opened.getPageLabels(), layer };
			} finally {
				await task.destroy();
			}
		};
		assert.deepEqual(await labels(bytes), {
			labels: LAYERS.labels,
			layer: false,
		});
		const moved = await movePages(bytes, [0], 4);
		assert.ok(moved.ok);
		assert.deepEqual(await labels(moved.value), {
			labels: ["ii", "A-1", "A-2", "i"],
			layer: false,
		});
		const lines = await listTextLines(bytes, 0);
		assert.ok(lines.ok);
		assert.deepEqual(
			lines.value.lines.map(({ text }) => text),
			[LAYERS.visible],
		);
		const parts = await Promise.all([1, 2].map((i) => listTextLines(bytes, i)));
		assert.deepEqual(
			parts.map((page) => (page.ok ? page.value.lines.map((l) => l.text) : [])),
			[[...LAYERS.light], [...LAYERS.cells]],
		);
	});

	it("český dokument má 3 stránky s různou velikostí a českým textem", async () => {
		const task = await load(DATA_FILES.czech);
		try {
			const pdf = await task.promise;
			assert.equal(pdf.numPages, CZECH_PAGES.length);
			let allText = "";
			for (let number = 1; number <= pdf.numPages; number++) {
				const page = await pdf.getPage(number);
				const [, , width, height] = page.view;
				const expected = CZECH_PAGES[number - 1]?.size;
				assert.ok(expected);
				assert.ok(Math.abs((width ?? 0) - expected[0]) < 1);
				assert.ok(Math.abs((height ?? 0) - expected[1]) < 1);
				allText += ` ${await pageText(pdf, number)}`;
			}
			assert.match(allText, /Příliš žluťoučký kůň úpěl ďábelské ódy/);
			assert.match(allText, /Ěščřžýáíéůú/);
			assert.equal(
				countOccurrences(allText.toLowerCase(), "kůň"),
				CZECH_WORD_COUNT.kun,
			);
			assert.equal(countOccurrences(allText, "řež"), CZECH_WORD_COUNT.rez);
			assert.equal(countOccurrences(allText, "rez"), 0);
		} finally {
			await task.destroy();
		}
	});

	it("dlouhý dokument má 200 stránek", async () => {
		const task = await load(DATA_FILES.long);
		try {
			const pdf = await task.promise;
			assert.equal(pdf.numPages, LONG_DOCUMENT_PAGES);
			assert.match(await pageText(pdf, 200), /Strana 200 z 200/);
		} finally {
			await task.destroy();
		}
	});

	it("zaheslovaný dokument bez hesla neotevře, se správným heslem ano", async () => {
		const withoutPassword = await load(DATA_FILES.password);
		await assert.rejects(withoutPassword.promise, {
			name: "PasswordException",
		});
		await withoutPassword.destroy();

		const withPassword = await load(DATA_FILES.password, TEST_PASSWORD);
		try {
			const pdf = await withPassword.promise;
			assert.match(await pageText(pdf, 1), /Tajný dokument/);
		} finally {
			await withPassword.destroy();
		}
	});

	it("poškozený soubor a soubor, který není PDF, pdf.js odmítne", async () => {
		for (const name of [DATA_FILES.corrupted, DATA_FILES.notPdf]) {
			const task = await load(name);
			await assert.rejects(task.promise);
			await task.destroy();
		}
	});
});
