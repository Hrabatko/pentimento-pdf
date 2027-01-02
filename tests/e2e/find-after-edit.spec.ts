// Spec 002, searching while the document is being edited (finding Z-059).
import { newDocument } from "../support/hiding.ts";
import { collectErrors, expectOpened, gotoApp, openBytes } from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

const NAME = "najem.pdf";
const findInput = (page: Page) => page.getByLabel("Hledat v dokumentu");
const findResult = (page: Page) => page.locator("#find-result");
const highlights = (page: Page) => page.locator(".textLayer .highlight");
const pageInput = (page: Page) => page.getByLabel("Číslo stránky");

/** The row with the place marked as the current one. */
const currentRow = (page: Page) =>
	page
		.locator(".textLayer span[role=presentation]")
		.filter({ has: page.locator(".highlight.selected") });

const scrollTop = (page: Page): Promise<number> =>
	page.locator("#viewer-container").evaluate((element) => element.scrollTop);

/** Three pages; the third row is far below the first two. */
async function openSample(page: Page): Promise<void> {
	const writer = await newDocument();
	writer.page(
		{ x: 40, y: 350, text: "Nájem první" },
		{ x: 40, y: 330, text: "Nájem druhý" },
		{ x: 40, y: 30, text: "Nájem třetí" },
	);
	writer.page({ x: 40, y: 350, text: "Stránka bez toho slova" });
	writer.page({ x: 40, y: 350, text: "Nájem čtvrtý" });
	await gotoApp(page);
	await openBytes(page, NAME, await writer.doc.save());
	await expectOpened(page, NAME, 3);
}

async function search(page: Page, text: string): Promise<void> {
	await page.keyboard.press("Control+F");
	await findInput(page).fill(text);
}

async function editRow(page: Page, row: string, text: string): Promise<void> {
	await page
		.locator(".textLayer span[role=presentation]")
		.filter({ hasText: row })
		.dblclick();
	const field = page.getByLabel("Upravit řádek textu");
	await expect(field).toBeVisible();
	await field.fill(text);
	await field.press("Enter");
	await expect(field).toBeHidden();
}

test("po otočení stránky a po Zpět zůstanou nalezená místa zvýrazněná", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await openSample(page);
	await search(page, "nájem");
	await expect(findResult(page)).toHaveText("1 z 4");
	await findInput(page).press("Enter");
	await expect(findResult(page)).toHaveText("2 z 4");

	await page.locator("#rotate-right").click();
	await expect(page).toHaveTitle(/^\*/);
	await expect(currentRow(page)).toHaveText("Nájem druhý");
	await expect(findResult(page)).toHaveText("2 z 4");

	await page.locator("#undo-button").click();
	await expect(page).not.toHaveTitle(/^\*/);
	await expect(currentRow(page)).toHaveText("Nájem druhý");
	await expect(findResult(page)).toHaveText("2 z 4");
	expect(errors).toEqual([]);
});

test("oprava nalezeného místa: počet se změní, dokument se nepohne a Enter nic nepřeskočí", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await openSample(page);
	await page.getByRole("button", { name: "Upravit text" }).click();
	await search(page, "nájem");
	await expect(findResult(page)).toHaveText("1 z 4");
	await findInput(page).press("Enter");
	await expect(findResult(page)).toHaveText("2 z 4");
	const before = await scrollTop(page);

	await editRow(page, "Nájem druhý", "Pronájem");
	await expect(findResult(page)).toHaveText("2 z 4");
	await editRow(page, "Pronájem", "Podnikání");
	await expect(findResult(page)).toHaveText("2 z 3");
	// The third row took its place; it is below the window and stays there.
	await expect(currentRow(page)).toHaveText("Nájem třetí");
	await expect(currentRow(page)).not.toBeInViewport();
	expect(await scrollTop(page)).toBe(before);

	await findInput(page).press("Enter");
	await expect(findResult(page)).toHaveText("2 z 3");
	await expect(currentRow(page)).toBeInViewport();

	// The last one on the page: the next one is two pages further.
	await editRow(page, "Nájem třetí", "Podnikání dál");
	await expect(findResult(page)).toHaveText("1 z 2");
	await findInput(page).press("Enter");
	await expect(findResult(page)).toHaveText("2 z 2");
	await expect(currentRow(page)).toHaveText("Nájem čtvrtý");
	await expect(currentRow(page)).toBeInViewport();

	// The only one on its page.
	await editRow(page, "Nájem čtvrtý", "Podnikání jinde");
	await expect(findResult(page)).toHaveText("1 z 1");
	await expect(pageInput(page)).toHaveValue("3");
	await findInput(page).press("Enter");
	await expect(currentRow(page)).toHaveText("Nájem první");
	await expect(currentRow(page)).toBeInViewport();

	await editRow(page, "Nájem první", "Konec");
	await expect(findResult(page)).toHaveText("Nenalezeno");
	await page.locator("#undo-button").click();
	await expect(findResult(page)).toHaveText("1 z 1");
	expect(errors).toEqual([]);
});

test("smazání stránky: hledání pokračuje od stránky, kterou uživatel vidí", async ({
	page,
}) => {
	await openSample(page);
	await search(page, "nájem");
	await expect(findResult(page)).toHaveText("1 z 4");
	await page.locator('.thumb[data-index="0"]').click();
	await page.locator("#delete-pages").click();
	await expect(page.locator("#page-count")).toHaveText(/2/);
	await expect(findResult(page)).toHaveText("1 z 1");
	await expect(pageInput(page)).toHaveValue("1");
	await findInput(page).press("Enter");
	await expect(pageInput(page)).toHaveValue("2");
	await expect(currentRow(page)).toHaveText("Nájem čtvrtý");
});

test("hledání zadané přesně při změně dokumentu najde všechno a ukáže to", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await openSample(page);
	await pageInput(page).fill("2");
	await pageInput(page).press("Enter");
	await page.keyboard.press("Control+F");
	// Typed into the bar at different moments of the change.
	for (const delay of [0, 20, 60, 120, 200, 300]) {
		await page.evaluate(async (ms) => {
			const input = document.querySelector<HTMLInputElement>("#find-input");
			if (input === null) {
				throw new Error("Chybí pole hledání.");
			}
			input.value = "";
			input.dispatchEvent(new Event("input"));
			document.querySelector<HTMLElement>("#rotate-right")?.click();
			await new Promise((resolve) => setTimeout(resolve, ms));
			input.value = "čtvrtý";
			input.dispatchEvent(new Event("input"));
		}, delay);
		await expect(findResult(page), `po ${delay} ms`).toHaveText("1 z 1");
		await expect(pageInput(page), `po ${delay} ms`).toHaveValue("3");
		await expect(currentRow(page), `po ${delay} ms`).toBeInViewport();
	}
	expect(errors).toEqual([]);
});

test("Enter hned po změně přejde na další místo", async ({ page }) => {
	await openSample(page);
	await search(page, "nájem");
	await expect(findResult(page)).toHaveText("1 z 4");
	await page.evaluate(() => {
		document.querySelector<HTMLElement>("#rotate-right")?.click();
		document.querySelector<HTMLElement>("#rotate-left")?.click();
		document.querySelector<HTMLElement>("#find-next")?.click();
	});
	await expect(findResult(page)).toHaveText("2 z 4");
	await expect(currentRow(page)).toHaveText("Nájem druhý");
});

test("zavřené hledání se po změně nevrátí", async ({ page }) => {
	await openSample(page);
	await search(page, "nájem");
	await expect(highlights(page).first()).toBeVisible();
	await page.evaluate(() => {
		document.querySelector<HTMLElement>("#rotate-right")?.click();
		document.querySelector<HTMLElement>("#find-close")?.click();
	});
	await expect(page).toHaveTitle(/^\*/);
	await page.locator("#undo-button").click();
	await expect(page).not.toHaveTitle(/^\*/);
	await expect(page.locator("#find-bar")).toBeHidden();
	await expect(highlights(page)).toHaveCount(0);
});
