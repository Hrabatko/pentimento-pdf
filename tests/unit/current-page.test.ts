// Spec 002 – the current page while scrolling.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pageAtScroll } from "../../src/core/current-page.ts";

/** Pages of the given heights one under another with a gap of 10. */
function stack(heights: readonly number[]) {
	let top = 10;
	const pages = heights.map((height) => {
		const page = { top, bottom: top + height };
		top += height + 10;
		return page;
	});
	return { pages, height: top };
}

function visited(heights: readonly number[], view: number): number[] {
	const { pages, height } = stack(heights);
	const seen: number[] = [];
	for (let scroll = 0; scroll <= Math.max(0, height - view); scroll++) {
		const page = pageAtScroll(pages, scroll, view, height);
		if (seen.at(-1) !== page) {
			seen.push(page);
		}
	}
	return seen;
}

describe("aktuální stránka při posouvání (002, oprava 2026-12-20)", () => {
	it("různě velké obrázky: posouváním projdou postupně všechny stránky až po poslední", () => {
		assert.deepEqual(
			visited([372, 1002, 307, 298, 799], 1321),
			[1, 2, 3, 4, 5],
		);
	});

	it("víc malých stránek vidět najednou: žádná se nepřeskočí", () => {
		assert.deepEqual(
			visited(Array(8).fill(200), 900),
			[1, 2, 3, 4, 5, 6, 7, 8],
		);
	});

	it("stránky vyšší než okno: také postupně všechny", () => {
		assert.deepEqual(visited([1500, 1500, 1500], 800), [1, 2, 3]);
	});

	it("dokument, který se celý vejde do okna, začíná na první stránce", () => {
		const { pages, height } = stack([100, 100]);
		assert.equal(pageAtScroll(pages, 0, 900, height), 1);
		assert.equal(pageAtScroll([], 0, 900, 0), 1);
	});
});
