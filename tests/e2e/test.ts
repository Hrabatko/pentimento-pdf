// The base of all UI tests: use this `test`, not the one from Playwright. It
// adds a check that the app didn't report any unexpected error during the test
// (tests/support/error-watch.ts). A unit test watches over the imports.
import { test as base, expect } from "@playwright/test";
import { ErrorWatch } from "../support/error-watch.ts";

export { expect, type Locator, type Page } from "@playwright/test";

export const test = base.extend<{ errorWatch: ErrorWatch }>({
	errorWatch: [
		async ({ context }, use) => {
			const watch = new ErrorWatch();
			watch.watchContext(context);
			await use(watch);
			expect(await watch.unexpected(), "nečekané chyby aplikace").toEqual([]);
		},
		{ auto: true },
	],
});
