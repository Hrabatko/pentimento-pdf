// Random clicking: dozens of random steps one after another, as a user who
// tries everything. Single tests check one function each; this finds mistakes
// in combinations nobody thought of (like the wrong page number with pages of
// different sizes, 2026-12-20). Every walk can be repeated exactly by its
// number: `npm run walk -- opakovat <number>`. A few fixed walks run with every verify;
// `npm run walk` runs many new ones (before a release).
import type { ErrorWatch } from "../support/error-watch.ts";
import { Random } from "../support/random.ts";
import { Walk } from "../support/walk.ts";
import { gotoApp } from "./helpers.ts";
import { type Page, test } from "./test.ts";

const FIXED_WALKS = [1, 2, 3, 4, 5, 6];
const STEPS = 25;

/** Set by scripts/random-walk.ts; must be the same in all test processes. */
const chosen = process.env["PENTIMENTO_WALKS"];
const walks =
	chosen === undefined ? FIXED_WALKS : chosen.split(",").map(Number);
const count = Number(process.env["PENTIMENTO_WALK_STEPS"] ?? STEPS);

async function walkThrough(
	page: Page,
	errorWatch: ErrorWatch,
	number: number,
	go: (walk: Walk) => Promise<void>,
): Promise<void> {
	test.setTimeout(30_000 + count * 6_000);
	await gotoApp(page);
	// Every third document has a scan for text recognition (it takes seconds).
	const walk = new Walk(page, new Random(number), errorWatch, {
		withScan: number % 3 === 0,
	});
	try {
		await walk.open();
		await go(walk);
	} catch (error) {
		const steps = walk.log.map((step, i) => `${i + 1}. ${step}`).join("\n");
		console.log(`Náhodné klikání č. ${number} selhalo:\n${steps}`);
		await page.screenshot({ path: test.info().outputPath("obrazovka.png") });
		throw error;
	}
}

// Independent of each other, so the walks may run at the same time.
test.describe.configure({ mode: "parallel" });

for (const number of walks) {
	test(`náhodné klikání č. ${number} (${count} kroků)`, async ({
		page,
		errorWatch,
	}) => {
		await walkThrough(page, errorWatch, number, async (walk) => {
			await walk.run(count);
			await walk.finish();
		});
	});

	test(`uspěchané klikání č. ${number} (${count} kroků bez čekání)`, async ({
		page,
		errorWatch,
	}) => {
		await walkThrough(page, errorWatch, number, (walk) => walk.hurry(count));
	});
}
