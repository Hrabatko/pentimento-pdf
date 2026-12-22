// Spec 002, the "Display and navigation" and "Zoom" parts.
import { PDFDocument } from "@cantoo/pdf-lib";
import { DATA_FILES, LONG_DOCUMENT_PAGES } from "../data/test-data.ts";
import {
	expectOpened,
	fromMenu,
	gotoApp,
	openBytes,
	openViaPicker,
	zoomPercent,
} from "./helpers.ts";
import { numberedPdf } from "./pdf-inspect.ts";
import { expect, type Page, test } from "./test.ts";

async function openCzech(page: Page): Promise<void> {
	await gotoApp(page);
	await openViaPicker(page, DATA_FILES.czech);
	await expectOpened(page, DATA_FILES.czech, 3);
}

const pageInput = (page: Page) => page.getByLabel("Číslo stránky");

/** Widths of the pages and whether the document is wider than the window. */
function layout(page: Page) {
	return page.evaluate(() => {
		const container = document.getElementById("viewer-container");
		const widths = [...document.querySelectorAll(".page .canvasWrapper")].map(
			(wrapper) => wrapper.getBoundingClientRect().width,
		);
		return {
			widths,
			containerWidth: container?.clientWidth ?? 0,
			overflow:
				container === null || container.scrollWidth > container.clientWidth,
		};
	});
}

test.describe("pohyb v dokumentu", () => {
	test.beforeEach(async ({ page }) => openCzech(page));

	test("stránky jsou pod sebou a posouvají se kolečkem i klávesami", async ({
		page,
	}) => {
		const container = page.locator("#viewer-container");
		await expect(page.locator(".page")).toHaveCount(3);

		await page.mouse.move(400, 400);
		await page.mouse.wheel(0, 600);
		await expect
			.poll(() => container.evaluate((el) => el.scrollTop))
			.toBeGreaterThan(0);

		await page.keyboard.press("End");
		await expect(pageInput(page)).toHaveValue("3");
		await page.keyboard.press("Home");
		await expect(pageInput(page)).toHaveValue("1");

		await page.keyboard.press("PageDown");
		await expect
			.poll(() => container.evaluate((el) => el.scrollTop))
			.toBeGreaterThan(0);
	});

	test("End těsně před přepočtem přiblížení se neztratí (oprava 2026-12-20)", async ({
		page,
	}) => {
		// The window gets narrower (as when the thumbnail panel appears after
		// opening) and End comes before the zoom is recomputed in the next frame.
		await page.evaluate(
			() =>
				new Promise<void>((resolve, reject) => {
					const container = document.getElementById("viewer-container");
					if (container === null) {
						reject(new Error("viewer not found"));
						return;
					}
					let first = true;
					new ResizeObserver((_, observer) => {
						// The first call comes right after observing, the second on resize.
						if (first) {
							first = false;
							// Not right here: resizing inside the observer is itself an error.
							setTimeout(() => {
								container.style.right = "200px";
							});
							return;
						}
						observer.disconnect();
						container.dispatchEvent(
							new KeyboardEvent("keydown", { key: "End", bubbles: true }),
						);
						setTimeout(resolve, 500);
					}).observe(container);
				}),
		);
		await expect(pageInput(page)).toHaveValue("3");
	});

	test("rychlé úpravy hned po sobě neskočí na začátek dokumentu a nezmění přiblížení", async ({
		page,
	}) => {
		await page.getByRole("option", { name: "Stránka 3" }).click();
		await expect(pageInput(page)).toHaveValue("3");
		const before = await zoomPercent(page);
		// The second edit starts before the result of the first one is shown.
		await page.locator("#rotate-right").evaluate((button: HTMLElement) => {
			button.click();
			button.click();
		});
		await expect(page).toHaveTitle(/^\*/);
		await page.keyboard.press("Control+Z");
		await page.keyboard.press("Control+Z");
		await expect(page).not.toHaveTitle(/^\*/);
		await expect(pageInput(page)).toHaveValue("3");
		await expect(page.locator(".thumb.current")).toHaveAttribute(
			"data-index",
			"2",
		);
		await expect(page.locator('.page[data-page-number="3"]')).toBeInViewport();
		expect(await zoomPercent(page)).toBe(before);
	});

	test("po zmenšení okna patří číslo nahoře ke straně, která je vidět (náhodné klikání 2026-12-20)", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1200, height: 1000 });
		await openBytes(page, "cisla.pdf", await numberedPdf(10, 200, 300));
		await expectOpened(page, "cisla.pdf", 10);
		await (await fromMenu(page, "100 %")).click();
		// At the end several pages are in the window; the last one at its bottom.
		await page.keyboard.press("End");
		await expect(pageInput(page)).toHaveValue("10");
		await page.setViewportSize({ width: 1200, height: 450 });
		await expect(async () => {
			const shown = await pageInput(page).inputValue();
			await expect(
				page.locator(`.page[data-page-number="${shown}"]`),
			).toBeInViewport({ timeout: 100 });
		}).toPass({ timeout: 3000 });
	});

	test("Celá stránka ukáže celou stránku, jejíž číslo je nahoře (náhodné klikání 2026-12-20)", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1200, height: 800 });
		await openBytes(page, "cisla.pdf", await numberedPdf(8, 200, 300));
		await expectOpened(page, "cisla.pdf", 8);
		for (let i = 0; i < 2; i++) {
			await page.getByRole("button", { name: "Oddálit" }).click();
		}
		const container = page.locator("#viewer-container");
		for (const step of [250, 330, 410]) {
			await container.evaluate((el, top) => {
				el.scrollTop = top;
			}, step);
			await page.waitForTimeout(150);
			const shown = await pageInput(page).inputValue();
			await (await fromMenu(page, "Celá stránka")).click();
			await expect(pageInput(page)).toHaveValue(shown);
			await expect(
				page.locator(`.page[data-page-number="${shown}"]`),
			).toBeInViewport({ ratio: 0.9 });
			await (await fromMenu(page, "Na šířku")).click();
			for (let i = 0; i < 2; i++) {
				await page.getByRole("button", { name: "Oddálit" }).click();
			}
		}
	});

	test("posun do strany u široké stránky se nevrací zpět, i když je číslo nahoře u úzké (náhodné klikání 2026-12-20)", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1024, height: 800 });
		const doc = await PDFDocument.create();
		doc.addPage([500, 650]);
		doc.addPage([1500, 1125]);
		await openBytes(page, "siroka.pdf", await doc.save());
		await expectOpened(page, "siroka.pdf", 2);
		await (await fromMenu(page, "100 %")).click();
		await expect(pageInput(page)).toHaveValue("1");
		const container = page.locator("#viewer-container");
		// Page 1 stays current, the wide page 2 is seen below it.
		await container.evaluate((el) => {
			el.scrollTop = 200;
			el.scrollLeft = 500;
		});
		await page.waitForTimeout(400);
		expect(await container.evaluate((el) => el.scrollLeft)).toBe(500);
	});

	test("malé stránky vedle velké: posouvání projde všechny stránky, číslo i náhled (oprava 2026-12-20)", async ({
		page,
	}) => {
		// Zoomed out, all pages but the first few pixels fit into the window, as
		// with photos of very different sizes (019).
		for (let i = 0; i < 3; i++) {
			await page.getByRole("button", { name: "Oddálit" }).click();
		}
		await page.setViewportSize({ width: 1280, height: 640 });
		const container = page.locator("#viewer-container");
		const range = await container.evaluate(
			(el) => el.scrollHeight - el.clientHeight,
		);
		expect(range).toBeGreaterThan(50);
		const seen = new Set<string>();
		const steps = 20;
		for (let i = 0; i <= steps; i++) {
			await container.evaluate(
				(el, top) =>
					new Promise<void>((resolve) => {
						el.scrollTop = top;
						requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
					}),
				(range * i) / steps,
			);
			seen.add(await pageInput(page).inputValue());
		}
		await expect(pageInput(page)).toHaveValue("3");
		expect([...seen]).toEqual(["1", "2", "3"]);
		await expect(page.locator('.thumb[data-index="2"]')).toHaveAttribute(
			"aria-selected",
			"true",
		);
		// A jump to a page that can't be scrolled to the top stays on it.
		await pageInput(page).fill("2");
		await pageInput(page).press("Enter");
		await page.waitForTimeout(300);
		await expect(pageInput(page)).toHaveValue("2");
	});

	test("ukazatel stránek: skok na číslo, neplatné číslo se vrátí", async ({
		page,
	}) => {
		await expect(pageInput(page)).toHaveValue("1");
		await expect(page.locator("#page-count")).toHaveText("/ 3");

		await pageInput(page).fill("3");
		await pageInput(page).press("Enter");
		await expect(pageInput(page)).toHaveValue("3");

		for (const invalid of ["99", "0", "abc"]) {
			await pageInput(page).fill(invalid);
			await pageInput(page).press("Enter");
			await expect(pageInput(page)).toHaveValue("3");
		}
	});

	test("stránky různé velikosti a orientace se zobrazí správně", async ({
		page,
	}) => {
		const sizes = await page
			.locator(".page")
			.evaluateAll((pages) =>
				pages.map((p) => ({ w: p.clientWidth, h: p.clientHeight })),
			);
		const [portrait, landscape, a5] = sizes;
		expect(portrait && portrait.h > portrait.w).toBe(true);
		expect(landscape && landscape.w > landscape.h).toBe(true);
		// A5 is smaller than A4 at the same zoom.
		expect(a5 && portrait && a5.w < portrait.w).toBe(true);
	});

	test("text je ostrý i při velkém přiblížení", async ({ page }) => {
		for (let i = 0; i < 4; i++) {
			await page.getByRole("button", { name: "Přiblížit" }).click();
		}
		const firstPage = page.locator(".page").first();
		await expect(firstPage.locator("canvas").first()).toBeVisible();
		// At high zoom pdf.js renders the whole page at a lower resolution and the
		// visible part once more sharply onto a second ("detail") canvas. The
		// sharpest one decides: its resolution matches the screen.
		await expect
			.poll(
				async () =>
					firstPage.locator("canvas").evaluateAll((canvases) =>
						Math.max(
							...canvases.map((c) => {
								const canvas = c as HTMLCanvasElement;
								const cssWidth = canvas.getBoundingClientRect().width;
								return canvas.width / (cssWidth * window.devicePixelRatio);
							}),
						),
					),
				{ timeout: 10_000 },
			)
			.toBeGreaterThan(0.95);
	});
});

test("dokument s 200 stránkami ukáže první stránku do 2 sekund a vykresluje jen viditelné @vykon", async ({
	page,
}) => {
	await gotoApp(page);
	const start = Date.now();
	await openViaPicker(page, DATA_FILES.long);
	await expect(page.locator(".page").first().locator("canvas")).toBeVisible();
	expect(Date.now() - start).toBeLessThan(2000);
	await expect(page.locator("#page-count")).toHaveText("/ 200");

	const rendered = await page.locator(".page canvas").count();
	expect(rendered).toBeLessThan(20);

	await page.keyboard.press("End");
	await expect(pageInput(page)).toHaveValue("200");
	await expect(
		page.locator('.page[data-page-number="200"] canvas'),
	).toBeVisible();
});

test.describe("přiblížení", () => {
	test.beforeEach(async ({ page }) => openCzech(page));

	test("výchozí přiblížení je Na šířku – podle nejširší stránky (2026-12-20)", async ({
		page,
	}) => {
		// cesky.pdf: page 1 portrait A4, page 2 landscape A4 (the widest).
		await expect.poll(() => layout(page)).toMatchObject({ overflow: false });
		const { widths, containerWidth } = await layout(page);
		const [portrait = 0, landscape = 0] = widths;
		expect(landscape).toBeGreaterThan(containerWidth * 0.9);
		expect(landscape).toBeLessThanOrEqual(containerWidth);
		expect(portrait).toBeLessThan(landscape);
	});

	test("Na šířku: otočení stránky ani přechod na jinou stránku přiblížení nezmění, žádný vodorovný posuvník (oprava 2026-12-20)", async ({
		page,
	}) => {
		await expect.poll(() => layout(page)).toMatchObject({ overflow: false });
		const before = await zoomPercent(page);
		// Rotate page 1 (portrait → landscape): the widest page stays as wide.
		await page.getByRole("option", { name: "Stránka 1" }).click();
		await page.getByRole("button", { name: "Otočit vpravo" }).click();
		await expect(page).toHaveTitle(/^\*/);
		await expect.poll(() => zoomPercent(page)).toBe(before);
		// On the narrower page 3 (A5) a change of the window size keeps the zoom.
		await pageInput(page).fill("3");
		await pageInput(page).press("Enter");
		await expect(pageInput(page)).toHaveValue("3");
		const size = page.viewportSize() ?? { width: 1280, height: 720 };
		await page.setViewportSize({
			width: size.width - 120,
			height: size.height,
		});
		await page.setViewportSize(size);
		await expect.poll(() => zoomPercent(page)).toBe(before);
		await expect.poll(() => layout(page)).toMatchObject({ overflow: false });
	});

	test("Na šířku vedle úzkých stránek široká stránka nikdy nepřeteče (náhodné klikání 2026-12-20)", async ({
		page,
	}) => {
		const doc = await PDFDocument.create();
		for (const size of [
			[1500, 1125],
			[300, 700],
			[420, 594],
			[1500, 1125],
			[300, 700],
		] as const) {
			doc.addPage([...size]);
		}
		await openBytes(page, "ruzne.pdf", await doc.save());
		await expectOpened(page, "ruzne.pdf", 5);
		// The last, narrow page: changing the zoom scrolls back to the wide one.
		for (const number of [5, 1, 3]) {
			await pageInput(page).fill(String(number));
			await pageInput(page).press("Enter");
			await (await fromMenu(page, "Na šířku")).click();
			await expect
				.poll(() => layout(page), { message: `strana ${number}` })
				.toMatchObject({ overflow: false });
		}
	});

	for (const zoom of ["Celá stránka", "Na šířku", "100 %"]) {
		test(`${zoom}: po otočení zůstane v okně otočená stránka i mezi různě velkými (náhodné klikání 2026-12-20)`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: 1024, height: 700 });
			const doc = await PDFDocument.create();
			for (const size of [
				[650, 500],
				[500, 650],
				[1500, 1125],
				[842, 596],
				[300, 700],
				[500, 650],
				[612, 792],
			] as const) {
				doc.addPage([...size]);
			}
			await openBytes(page, "ruzne.pdf", await doc.save());
			await expectOpened(page, "ruzne.pdf", 7);
			await (await fromMenu(page, zoom)).click();
			await page.getByRole("option", { name: "Stránka 5" }).click();
			for (const title of [/^\*/, /^[^*]/]) {
				// First the rotation, then Undo.
				if (title.source.startsWith("^\\*")) {
					await page.getByRole("button", { name: "Otočit vlevo" }).click();
				} else {
					await page.keyboard.press("Control+Z");
				}
				await expect(page).toHaveTitle(title);
				// Also after the sizes of all pages are known.
				await page.waitForTimeout(400);
				await expect(pageInput(page)).toHaveValue("5");
				await expect(
					page.locator('.page[data-page-number="5"]'),
				).toBeInViewport({ ratio: 0.5 });
			}
		});
	}

	test("tlačítka +/−, 100 %, Celá stránka a Na šířku", async ({ page }) => {
		await (await fromMenu(page, "100 %")).click();
		await expect(page.locator("#zoom-value")).toHaveText("100 %");
		await page.getByRole("button", { name: "Přiblížit" }).click();
		await expect(page.locator("#zoom-value")).toHaveText("125 %");
		await page.getByRole("button", { name: "Oddálit" }).click();
		await page.getByRole("button", { name: "Oddálit" }).click();
		await expect(page.locator("#zoom-value")).toHaveText("75 %");

		await (await fromMenu(page, "Celá stránka")).click();
		const fit = await page.evaluate(() => {
			const container = document.getElementById("viewer-container");
			// The page itself without the transparent margin pdf.js draws around it.
			const first = document.querySelector(".page .canvasWrapper");
			return {
				pageHeight: first?.getBoundingClientRect().height ?? 0,
				containerHeight: container?.clientHeight ?? 0,
			};
		});
		expect(fit.pageHeight).toBeLessThanOrEqual(fit.containerHeight);

		// "Page width" again: the widest (landscape) page fills the window.
		await (await fromMenu(page, "Na šířku")).click();
		const { widths, containerWidth } = await layout(page);
		expect(Math.max(...widths)).toBeGreaterThan(containerWidth * 0.9);
		expect(Math.max(...widths)).toBeLessThanOrEqual(containerWidth);
	});

	test("klávesy Ctrl+plus, Ctrl+minus a Ctrl+0", async ({ page }) => {
		await (await fromMenu(page, "100 %")).click();
		await page.keyboard.press("Control+=");
		await expect(page.locator("#zoom-value")).toHaveText("125 %");
		await page.keyboard.press("Control+-");
		await expect(page.locator("#zoom-value")).toHaveText("100 %");
		await page.keyboard.press("Control+0");
		// Whole page: portrait A4 fits by height, i.e. below "Page width".
		expect(await zoomPercent(page)).toBeLessThan(100);
	});

	test("Ctrl+kolečko přibližuje dokument", async ({ page }) => {
		await (await fromMenu(page, "100 %")).click();
		await page.mouse.move(400, 300);
		await page.keyboard.down("Control");
		await page.mouse.wheel(0, -100);
		await page.keyboard.up("Control");
		await expect(page.locator("#zoom-value")).toHaveText("125 %");
	});

	test("rozsah je 10 % až 800 %", async ({ page }) => {
		const zoomIn = page.getByRole("button", { name: "Přiblížit" });
		const zoomOut = page.getByRole("button", { name: "Oddálit" });
		for (let i = 0; i < 15; i++) {
			await zoomIn.click();
		}
		await expect(page.locator("#zoom-value")).toHaveText("800 %");
		for (let i = 0; i < 15; i++) {
			await zoomOut.click();
		}
		await expect(page.locator("#zoom-value")).toHaveText("10 %");
	});

	test("při změně přiblížení zůstane uživatel na stejné stránce", async ({
		page,
	}) => {
		await pageInput(page).fill("2");
		await pageInput(page).press("Enter");
		await expect(pageInput(page)).toHaveValue("2");
		await page.getByRole("button", { name: "Přiblížit" }).click();
		await page.getByRole("button", { name: "Přiblížit" }).click();
		await expect(pageInput(page)).toHaveValue("2");
		await page.getByRole("button", { name: "Oddálit" }).click();
		await expect(pageInput(page)).toHaveValue("2");
	});
});

test("skok na stránku hned po úpravě se po načtení dokumentu nevrátí zpět", async ({
	page,
}) => {
	await gotoApp(page);
	await openViaPicker(page, DATA_FILES.long);
	await expectOpened(page, DATA_FILES.long, LONG_DOCUMENT_PAGES);
	// After an edit the document is loaded again. Jump at the moment its pages
	// appear, before pdf.js knows the sizes of all of them (then the program
	// repeats the view from before the edit).
	await page.evaluate(() => {
		const viewer = document.querySelector("#viewer");
		const input = document.querySelector("#page-input");
		if (viewer === null || !(input instanceof HTMLInputElement)) {
			throw new Error("Chybí prohlížeč nebo pole s číslem stránky.");
		}
		const old = viewer.querySelector(".page");
		const observer = new MutationObserver(() => {
			const first = viewer.querySelector(".page");
			if (first === null || first === old) {
				return;
			}
			observer.disconnect();
			setTimeout(() => {
				input.focus();
				input.value = "150";
				input.dispatchEvent(
					new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
				);
			});
		});
		observer.observe(viewer, { childList: true });
	});
	await page
		.locator("#thumbnail-panel")
		.getByRole("button", { name: "Otočit vpravo" })
		.click();
	await expect(page.getByLabel("Číslo stránky")).toHaveValue("150");
	// Laid out: the jump would be taken back by now.
	await expect(
		page.locator('.page[data-page-number="150"] .textLayer span').first(),
	).toBeInViewport();
	await page.waitForTimeout(500);
	await expect(page.getByLabel("Číslo stránky")).toHaveValue("150");
	await expect(page.locator('.page[data-page-number="150"]')).toBeInViewport();
});
