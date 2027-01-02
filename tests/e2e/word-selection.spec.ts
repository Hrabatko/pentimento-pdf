// Specs 002, 006, 026, 027 – a double click selects just the word, without the
// space after it (reported by the owner 2027-01-02).
import { DATA_FILES } from "../data/test-data.ts";
import { FILLABLE, fillableForm } from "../support/fillable-form.ts";
import {
	expectOpened,
	fromMenu,
	gotoApp,
	openBytes,
	openViaPicker,
} from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

const LINE = "Druhý kůň stál opodál.";

async function openCzech(page: Page): Promise<void> {
	await gotoApp(page);
	await openViaPicker(page, DATA_FILES.czech);
	await expectOpened(page, DATA_FILES.czech, 3);
	await expect(page.locator(".textLayer").getByText(LINE)).toBeVisible();
}

/** Double clicks a letter of the line; `part` 0 = its left edge, 1 = right. */
async function doubleClick(
	page: Page,
	index: number,
	part: number,
): Promise<void> {
	const [x, y] = await page.evaluate(
		([line, at, along]) => {
			const node = [...document.querySelectorAll(".textLayer span")].find(
				({ firstChild, textContent }) =>
					firstChild instanceof Text && textContent === line,
			)?.firstChild;
			if (!(node instanceof Text)) {
				throw new Error(`Řádek „${line}“ na stránce není.`);
			}
			const range = document.createRange();
			range.setStart(node, at);
			range.setEnd(node, at + 1);
			const box = range.getBoundingClientRect();
			return [box.left + box.width * along, box.top + box.height / 2] as const;
		},
		[LINE, index, part] as const,
	);
	await page.mouse.dblclick(x, y);
}

const selected = (page: Page): Promise<string> =>
	page.evaluate(() => String(getSelection()));

test("na stránce se vybere jen slovo, i když dvojklik trefí konec jeho posledního písmene", async ({
	page,
	context,
}) => {
	await context.grantPermissions(["clipboard-read", "clipboard-write"]);
	await openCzech(page);
	for (const word of ["Druhý", "kůň", "stál", "opodál"]) {
		const first = LINE.indexOf(word);
		for (const [index, part] of [
			[first, 0.2],
			[first + word.length - 1, 0.2],
			[first + word.length - 1, 0.9],
		] as const) {
			await doubleClick(page, index, part);
			expect(await selected(page), `${word}, ${index}, ${part}`).toBe(word);
		}
	}
	await doubleClick(page, LINE.indexOf("kůň"), 0.5);
	await page.keyboard.press("Control+C");
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("kůň");
});

test("výběr tažením zůstane, jak ho uživatel udělal, a trojklik vybere celý řádek", async ({
	page,
}) => {
	await openCzech(page);
	const line = page.locator(".textLayer").getByText(LINE);
	const box = await line.boundingBox();
	const { x = 0, y = 0, width = 0, height = 0 } = box ?? {};
	const space = LINE.indexOf(" stál") + 1;
	const end = await line.evaluate((element, at) => {
		const range = document.createRange();
		range.setStart(element.firstChild ?? element, 0);
		range.setEnd(element.firstChild ?? element, at);
		return range.getBoundingClientRect().right;
	}, space);
	await page.mouse.move(x + 1, y + height / 2);
	await page.mouse.down();
	await page.mouse.move(end, y + height / 2, { steps: 4 });
	await page.mouse.up();
	expect(await selected(page)).toBe("Druhý kůň ");
	// A double click where nothing can be selected leaves it as well.
	await page.locator('.thumb[data-index="0"]').dblclick();
	expect(await selected(page)).toBe("Druhý kůň ");
	// Beside the text no word is taken.
	await page.mouse.dblclick(x + width + 60, y + height / 2);
	expect((await selected(page)).trim()).toBe("");

	await line.click({ clickCount: 3 });
	expect((await selected(page)).trim()).toBe(LINE);
});

test("stejně se chová pole hledání a pole formuláře", async ({ page }) => {
	await gotoApp(page);
	await openBytes(page, "formular.pdf", await (await fillableForm()).save());
	await expectOpened(page, "formular.pdf", 2);
	await page.keyboard.press("Control+F");
	const fields = [
		page.locator("#find-input"),
		page.getByLabel(FILLABLE.name.label, { exact: true }),
	];
	for (const field of fields) {
		await field.click();
		await field.fill("Jana Malá");
		await field.dblclick({ position: { x: 10, y: 8 } });
		expect(
			await field.evaluate((element) => {
				const { value, selectionStart, selectionEnd } =
					element as HTMLInputElement;
				return value.slice(selectionStart ?? 0, selectionEnd ?? 0);
			}),
		).toBe("Jana");
	}
});

test("při skrývání údajů se dvojklikem nabídne celé slovo, i když trefí konec jeho posledního písmene", async ({
	page,
}) => {
	await openCzech(page);
	await (await fromMenu(page, "Skrýt citlivé údaje…")).click();
	const field = page.locator("#hiding-text");
	await expect(field).toBeFocused();
	await expect(page.locator("#hiding-status")).toBeEmpty();
	// The page gets narrower when the panel opens.
	const line = page.locator(".textLayer").getByText(LINE);
	await expect(line).toBeVisible();
	await doubleClick(page, LINE.indexOf("kůň") + 2, 0.9);
	await expect(field).toHaveValue("kůň");
	await doubleClick(page, LINE.indexOf("opodál") + 5, 0.9);
	await expect(field).toHaveValue("opodál");
});
