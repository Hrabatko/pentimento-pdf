// Valid documents written in ways other programs sometimes use (findings Z-002,
// Z-003 and Z-008), in the app's window. The details of reading are covered by
// tests/unit/text/odd-content.test.ts and unclosed-state.test.ts.
import { DATA_FILES, ODDLY_WRITTEN } from "../data/test-data.ts";
import { expectSameInWindows } from "../support/windows-reader.ts";
import { readSimulatedFile } from "./fs-mock.ts";
import { expectOpened, gotoApp, openViaPicker } from "./helpers.ts";
import { pageTexts } from "./pdf-inspect.ts";
import { expect, type Page, test } from "./test.ts";

const FILE = DATA_FILES.oddlyWritten;

const pageBox = (page: Page, number: number) =>
	page.locator(`.page[data-page-number="${number}"]`);
const line = (page: Page, number: number, text: string) =>
	pageBox(page, number).locator(".textLayer").getByText(text, { exact: true });

/** Opens the document in the text editing mode at the page. */
async function openAt(page: Page, number: number): Promise<void> {
	await gotoApp(page);
	await openViaPicker(page, FILE);
	await expectOpened(page, FILE, 3);
	await page.getByRole("button", { name: "Upravit text" }).click();
	await page.getByLabel("Číslo stránky").fill(String(number));
	await page.getByLabel("Číslo stránky").press("Enter");
}

async function save(page: Page): Promise<string[]> {
	await expect(page).toHaveTitle(`*${FILE} – Pentimento PDF`);
	await page.keyboard.press("Control+S");
	await expect(page).toHaveTitle(`${FILE} – Pentimento PDF`);
	const bytes = (await readSimulatedFile(page, FILE)) ?? new Uint8Array();
	await expectSameInWindows(page, bytes);
	return pageTexts(bytes);
}

for (const { what, number, text } of [
	{
		what: "stránka s obrázkem, který má v datech „EI“",
		number: 1,
		text: ODDLY_WRITTEN.picture,
	},
	{
		what: "písmo s tabulkou znaků se závorkami",
		number: 3,
		text: ODDLY_WRITTEN.table,
	},
]) {
	test(`${what}: řádek jde přepsat a uložit`, async ({ page }) => {
		await openAt(page, number);
		await line(page, number, text).dblclick();
		const editor = page.getByLabel("Upravit řádek textu");
		await expect(editor).toHaveValue(text);
		await editor.fill("Prepsano");
		await editor.press("Enter");
		await expect(line(page, number, "Prepsano")).toBeAttached();
		const texts = await save(page);
		expect(texts[number - 1]).toContain("Prepsano");
		expect(texts[number - 1]).not.toContain(text);
	});
}

test("stránka se zapnutým zmenšením: přidaný text je tam, kam se kliklo, a stejně velký jako okolní", async ({
	page,
}) => {
	await openAt(page, 2);
	const own = line(page, 2, ODDLY_WRITTEN.zoomed);
	const ownBox = await own.boundingBox();
	expect(ownBox).not.toBeNull();
	const at = { x: (ownBox?.x ?? 0) + 60, y: (ownBox?.y ?? 0) + 150 };
	await page.getByRole("button", { name: "Přidat text" }).click();
	await page.mouse.click(at.x, at.y);
	await page.keyboard.type("Pridany text");
	await page.keyboard.press("Control+Enter");
	const added = line(page, 2, "Pridany text");
	await expect(added).toBeAttached();
	const box = await added.boundingBox();
	expect(Math.abs((box?.x ?? 0) - at.x)).toBeLessThan(10);
	expect(Math.abs((box?.y ?? 0) - at.y)).toBeLessThan(25);
	expect((box?.height ?? 0) / (ownBox?.height ?? 1)).toBeGreaterThan(0.75);
	expect((box?.height ?? 0) / (ownBox?.height ?? 1)).toBeLessThan(1.35);
	expect((await save(page))[1]).toContain("Pridany text");
});
