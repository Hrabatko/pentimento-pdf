import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	limitMessage,
	MAX_TABS,
	NO_TABS,
	neighbour,
	type OpenTabs,
	withActive,
	withoutTab,
	withTab,
} from "../../../src/core/open-tabs.ts";
import { cs } from "../czech.ts";

const open = (tabs: string, active: string | null): OpenTabs<string> => ({
	tabs: [...tabs],
	active,
});

describe("otevřené dokumenty v záložkách (015)", () => {
	it("nový dokument je vpravo a přepne se na něj", () => {
		const first = withTab<string>(NO_TABS, "a");
		assert.deepEqual(first, open("a", "a"));
		assert.deepEqual(withTab(open("abc", "a"), "d"), open("abcd", "d"));
	});

	it("přepnout jde jen na otevřený dokument", () => {
		assert.deepEqual(withActive(open("abc", "a"), "c"), open("abc", "c"));
		assert.deepEqual(withActive(open("abc", "a"), "x"), open("abc", "a"));
	});

	it("po zavření se ukáže záložka vlevo, u první ta vpravo", () => {
		assert.deepEqual(withoutTab(open("abc", "c"), "c"), open("ab", "b"));
		assert.deepEqual(withoutTab(open("abc", "b"), "b"), open("ac", "a"));
		assert.deepEqual(withoutTab(open("abc", "a"), "a"), open("bc", "b"));
	});

	it("po zavření poslední záložky není otevřené nic", () => {
		assert.deepEqual(withoutTab(open("a", "a"), "a"), NO_TABS);
	});

	it("zavření jiné záložky nechá ukázanou tu samou", () => {
		assert.deepEqual(withoutTab(open("abc", "b"), "a"), open("bc", "b"));
		assert.deepEqual(withoutTab(open("abc", "b"), "x"), open("abc", "b"));
	});

	it("další a předchozí záložka jdou dokola", () => {
		assert.equal(neighbour(open("abc", "a"), 1), "b");
		assert.equal(neighbour(open("abc", "c"), 1), "a");
		assert.equal(neighbour(open("abc", "b"), -1), "a");
		assert.equal(neighbour(open("abc", "a"), -1), "c");
	});

	it("s jednou záložkou nebo bez dokumentu není kam přepnout", () => {
		assert.equal(neighbour(open("a", "a"), 1), null);
		assert.equal(neighbour(NO_TABS, 1), null);
	});

	it("hláška o limitu řekne počet a které soubory se neotevřely", () => {
		assert.equal(MAX_TABS, 10);
		assert.equal(
			cs(limitMessage([])),
			"Otevřít jde nejvýš 10 dokumentů najednou. Nejdřív nějaký zavřete.",
		);
		assert.equal(
			cs(limitMessage(["b.pdf", "c.pdf"])),
			"Otevřít jde nejvýš 10 dokumentů najednou. Nejdřív nějaký zavřete. Neotevřelo se: b.pdf, c.pdf.",
		);
	});
});
