// The base of the desktop program tests: like tests/e2e/test.ts, but it watches
// every program the test starts (launchProgram in helpers.ts), including its
// main process.
import { test as base, expect } from "@playwright/test";
import { ErrorWatch } from "../support/error-watch.ts";

export { expect, type Page } from "@playwright/test";

// One test at a time runs in a worker process, so a module variable is enough.
let current: ErrorWatch | null = null;

/** The watch of the running test; launchProgram connects the program to it. */
export function programErrorWatch(): ErrorWatch {
	if (current === null) {
		throw new Error("Test musí používat `test` z tests/program/test.ts.");
	}
	return current;
}

export const test = base.extend<{ errorWatch: ErrorWatch }>({
	errorWatch: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructured first parameter.
		async ({}, use) => {
			const watch = new ErrorWatch();
			current = watch;
			await use(watch);
			current = null;
			expect(await watch.unexpected(), "nečekané chyby programu").toEqual([]);
		},
		{ auto: true },
	],
});
