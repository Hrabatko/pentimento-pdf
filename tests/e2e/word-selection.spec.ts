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
	settledBox,
} from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

const LINE = "Druhý kůň stál opodál.";

async function openCzech(page: Page): Promise<void> {
	await gotoApp(page);
	await openViaPicker(page, DATA_FILES.czech);
	await expectOpened(page, DATA_FILES.czech, 3);
	// The text can't be clicked before its page is drawn.
	await expect(page.locator('.page[data-page-number="1"]')).not.toHaveClass(
		/loading/,
	);
	await expect(page.locator(".textLayer").getByText(LINE)).toBeVisible();
}

/** A place on a letter of the line; `part` 0 = its left edge, 1 = right. */
const placeOf = (
	page: Page,
	index: number,
	part: number,
): Promise<readonly [number, number]> =>
	page.evaluate(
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

async function doubleClick(
	page: Page,
	index: number,
	part: number,
): Promise<void> {
	await page.mouse.dblclick(...(await placeOf(page, index, part)));
}

/** Presses the button the second time and holds it. */
async function pressTwice(page: Page, x: number, y: number): Promise<void> {
	await page.mouse.move(x, y);
	await page.mouse.down({ clickCount: 1 });
	await page.mouse.up({ clickCount: 1 });
	await page.mouse.down({ clickCount: 2 });
}

/** Waits until the window is drawn several times. */
const frames = (page: Page, count = 6): Promise<void> =>
	page.evaluate(async (wanted) => {
		for (let i = 0; i < wanted; i++) {
			await new Promise((drawn) => requestAnimationFrame(drawn));
		}
	}, count);

/** Notes every selection drawn on the pages and in the field from now on. */
async function watchDrawn(page: Page, selector: string): Promise<void> {
	// The colour of the system can't be read; any rule of the app is stronger.
	await page.evaluate((fieldSelector) => {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync("input::selection { background: rgb(1 2 3) }");
		document.adoptedStyleSheets.push(sheet);
		const drawn = new Set<string>();
		Object.assign(window, { drawnSelections: drawn });
		const note = (): void => {
			for (const area of document.querySelectorAll(
				".canvasWrapper .selection",
			)) {
				if (getComputedStyle(area).visibility !== "hidden") {
					drawn.add(area.querySelector("path")?.getAttribute("d") ?? "");
				}
			}
			const field = document.querySelector<HTMLInputElement>(fieldSelector);
			if (field !== null && document.activeElement === field) {
				const { value, selectionStart, selectionEnd } = field;
				const text = value.slice(selectionStart ?? 0, selectionEnd ?? 0);
				const color = getComputedStyle(field, "::selection").backgroundColor;
				if (text !== "" && color === "rgb(1, 2, 3)") {
					drawn.add(text);
				}
			}
			requestAnimationFrame(note);
		};
		requestAnimationFrame(note);
	}, selector);
}

const drawn = (page: Page): Promise<string[]> =>
	page.evaluate(() => [
		...(window as unknown as { drawnSelections: Set<string> }).drawnSelections,
	]);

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

test("mezera za slovem ani na chvíli neproblikne, na stránce ani v poli", async ({
	page,
}) => {
	await openCzech(page);
	await watchDrawn(page, "#find-input");
	// A finished click leaves nothing drawn but the word.
	const [x, y] = await placeOf(page, LINE.indexOf("kůň") + 1, 0.5);
	await pressTwice(page, x, y);
	await frames(page);
	await page.mouse.up({ clickCount: 2 });
	await frames(page);
	expect(await selected(page)).toBe("kůň");
	expect(await drawn(page)).toHaveLength(1);

	await page.keyboard.press("Control+F");
	const field = page.locator("#find-input");
	await field.fill("kůň stál");
	const box = await field.boundingBox();
	await pressTwice(page, (box?.x ?? 0) + 12, (box?.y ?? 0) + 8);
	await frames(page);
	await page.mouse.up({ clickCount: 2 });
	await frames(page);
	expect((await drawn(page)).filter((text) => !text.startsWith("M"))).toEqual([
		"kůň",
	]);
});

test("dvojklik a tažení vybírá po celých slovech a výběr je při tažení vidět", async ({
	page,
}) => {
	await openCzech(page);
	const [x, y] = await placeOf(page, LINE.indexOf("kůň") + 1, 0.5);
	// The hand moved a little.
	await pressTwice(page, x, y);
	await frames(page);
	await page.mouse.move(x + 1, y);
	await page.mouse.up({ clickCount: 2 });
	expect(await selected(page)).toBe("kůň");

	const [end] = await placeOf(page, LINE.indexOf("stál") + 2, 0.5);
	await page.mouse.click(x, y + 200);
	await pressTwice(page, x, y);
	await frames(page);
	await page.mouse.move(end, y, { steps: 4 });
	await frames(page);
	await expect(page.locator(".canvasWrapper .selection")).toBeVisible();
	expect(await selected(page)).toBe("kůň stál");
	await page.mouse.up({ clickCount: 2 });
	expect(await selected(page)).toBe("kůň stál");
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
	await settledBox(page, () => line.boundingBox());
	await doubleClick(page, LINE.indexOf("kůň") + 2, 0.9);
	await expect(field).toHaveValue("kůň");
	await doubleClick(page, LINE.indexOf("opodál") + 5, 0.9);
	await expect(field).toHaveValue("opodál");
});
