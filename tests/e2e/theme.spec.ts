// Spec 010 – Appearance: colours, dark mode, contrast.

import { DATA_FILES } from "../data/test-data.ts";
import { contrast, luminance } from "../support/contrast.ts";
import { pageWithRows } from "../support/hiding.ts";
import {
	expectOpened,
	fromMenu,
	gotoApp,
	openBytes,
	openViaPicker,
} from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

async function colors(
	page: Page,
	selector: string,
): Promise<{ color: string; background: string }> {
	return page
		.locator(selector)
		.first()
		.evaluate((element) => {
			// A semi-transparent background (dark mode) is composited with the background
			// below it, as the eye sees it.
			const parse = (value: string): number[] => {
				const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/g) ?? []).map(
					Number,
				);
				// A mixed colour is written with parts from 0 to 1.
				const whole = value.startsWith("color(") ? 255 : 1;
				return [r * whole, g * whole, b * whole, a];
			};
			const layers: number[][] = [];
			for (
				let node: Element | null = element;
				node !== null;
				node = node.parentElement
			) {
				const [r = 0, g = 0, b = 0, a = 1] = parse(
					getComputedStyle(node).backgroundColor,
				);
				if (a > 0) {
					layers.push([r, g, b, a]);
				}
				if (a >= 1) {
					break;
				}
			}
			let rgb = [255, 255, 255];
			for (const [r = 0, g = 0, b = 0, a = 1] of layers.reverse()) {
				rgb = [r, g, b].map((c, i) => c * a + (rgb[i] ?? 0) * (1 - a));
			}
			return {
				color: getComputedStyle(element).color,
				background: `rgb(${rgb.map(Math.round).join(", ")})`,
			};
		});
}

for (const scheme of ["light", "dark"] as const) {
	test(`stránky mají viditelný okraj a mezeru, světlé i tmavé fotky nesplynou (${scheme}, oprava 2026-12-20)`, async ({
		page,
	}) => {
		await page.emulateMedia({ colorScheme: scheme });
		await openDocument(page);
		await expect(page.locator(".page").nth(1)).toBeAttached();
		const edge = await page.evaluate(() => {
			const [first, second] = document.querySelectorAll(".page");
			const container = document.getElementById("viewer-container");
			if (!first || !second || !container) {
				throw new Error("pages not found");
			}
			const style = getComputedStyle(first);
			const border = Number.parseFloat(style.borderTopWidth);
			return {
				color: style.outlineColor,
				style: style.outlineStyle,
				width: Number.parseFloat(style.outlineWidth),
				// The line lies right outside the page, not at the invisible border.
				offset: Number.parseFloat(style.outlineOffset) + border,
				background: getComputedStyle(container).backgroundColor,
				gap:
					second.getBoundingClientRect().top -
					first.getBoundingClientRect().bottom +
					2 * border,
			};
		});
		expect(edge.style).toBe("solid");
		expect(edge.width).toBeGreaterThanOrEqual(1);
		expect(edge.offset).toBe(0);
		expect(edge.gap).toBeGreaterThanOrEqual(16);
		expect(contrast(edge.color, edge.background)).toBeGreaterThan(2);
	});
}

async function openDocument(page: Page): Promise<void> {
	await gotoApp(page);
	await openViaPicker(page, DATA_FILES.textEdit);
	await expectOpened(page, DATA_FILES.textEdit, 5);
}

for (const scheme of ["light", "dark"] as const) {
	test(`${scheme === "dark" ? "tmavý" : "světlý"} Windows: lišta, panel a tlačítka v odpovídajících barvách s dostatečným kontrastem`, async ({
		page,
	}) => {
		await page.emulateMedia({ colorScheme: scheme });
		await openDocument(page);
		const toolbar = await colors(page, ".toolbar");
		const dark = luminance(toolbar.background) < 0.1;
		expect(dark).toBe(scheme === "dark");
		// Main elements: toolbar text, a button, the active mode, a message.
		const checks = [
			await colors(page, "#open-button"),
			await colors(page, "#find-button"),
		];
		await page.getByRole("button", { name: "Upravit text" }).click();
		checks.push(await colors(page, "#edit-text-button"));
		await page
			.getByRole("button", { name: "Rozpoznat text" })
			.click({ force: true });
		await expect(page.getByRole("alert")).toBeVisible();
		checks.push(await colors(page, "#message"));
		for (const { color, background } of checks) {
			expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5);
		}
		// The document page stays white.
		const pageBackground = await page
			.locator(".page canvas")
			.first()
			.evaluate((canvas) => {
				const context = (canvas as HTMLCanvasElement).getContext("2d");
				const pixel = context?.getImageData(5, 5, 1, 1).data;
				return pixel === undefined ? [] : [...pixel];
			});
		expect(pageBackground.slice(0, 3)).toEqual([255, 255, 255]);
	});
}

test("ručně zvolený vzhled má přednost před Windows a pamatuje si ho aplikace", async ({
	page,
}) => {
	await page.emulateMedia({ colorScheme: "light" });
	await gotoApp(page);
	await page.evaluate(() =>
		window.localStorage.setItem("pentimento-pdf.theme", "dark"),
	);
	await page.reload();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	const toolbar = await colors(page, ".toolbar");
	expect(luminance(toolbar.background)).toBeLessThan(0.1);
	// An invalid stored value = follow the system.
	await page.evaluate(() =>
		window.localStorage.setItem("pentimento-pdf.theme", "modrý"),
	);
	await page.reload();
	await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
	expect(
		luminance((await colors(page, ".toolbar")).background),
	).toBeGreaterThan(0.8);
});

test("podle systému: změna režimu Windows se projeví hned, bez restartu", async ({
	page,
}) => {
	await page.emulateMedia({ colorScheme: "light" });
	await gotoApp(page);
	expect(
		luminance((await colors(page, ".toolbar")).background),
	).toBeGreaterThan(0.8);
	await page.emulateMedia({ colorScheme: "dark" });
	await expect
		.poll(async () => luminance((await colors(page, ".toolbar")).background))
		.toBeLessThan(0.1);
});

for (const scheme of ["light", "dark"] as const) {
	test(`${scheme === "dark" ? "tmavý" : "světlý"} režim: pole pro úpravu řádku je neprůhledné, černé písmo na bílém (zakryje původní text)`, async ({
		page,
	}) => {
		// Bug from the manual test (2026-11-12): the general rules for text fields
		// from 010 overrode the edit field's style — in dark mode it was
		// semi-transparent with white text and the original text showed through.
		await page.emulateMedia({ colorScheme: scheme });
		await gotoApp(page);
		await openViaPicker(page, DATA_FILES.czech);
		await expectOpened(page, DATA_FILES.czech, 3);
		await page.getByRole("button", { name: "Upravit text" }).click();
		await page
			.locator('.page[data-page-number="1"] .textLayer span')
			.filter({ hasText: "Druhý kůň" })
			.first()
			.dblclick();
		const field = page.getByLabel("Upravit řádek textu");
		await expect(field).toBeVisible();
		const style = await field.evaluate((element) => {
			const computed = getComputedStyle(element);
			return { background: computed.backgroundColor, color: computed.color };
		});
		expect(style).toEqual({
			background: "rgb(255, 255, 255)",
			color: "rgb(0, 0, 0)",
		});
	});
}

for (const scheme of ["light", "dark"] as const) {
	test(`${scheme === "dark" ? "tmavý" : "světlý"} režim: úvodní plocha, nabídka, dialog a chyba mají dostatečný kontrast`, async ({
		page,
	}) => {
		await page.emulateMedia({ colorScheme: scheme });
		await gotoApp(page);
		const checks = [
			await colors(page, ".welcome-title"),
			await colors(page, ".welcome-text"),
			await colors(page, "#welcome-open"),
		];
		await openViaPicker(page, DATA_FILES.notPdf);
		await expect(page.getByRole("alert")).toBeVisible();
		checks.push(await colors(page, "#message-text"));
		await openDocument(page);
		await page.getByRole("button", { name: "Další možnosti" }).click();
		checks.push(await colors(page, "#split-button"));
		checks.push(await colors(page, ".menu-heading"));
		await page.getByRole("menuitem", { name: "Rozdělit" }).click();
		await expect(page.locator("#split-dialog")).toBeVisible();
		checks.push(await colors(page, "#split-title"));
		checks.push(await colors(page, "#split-confirm"));
		for (const { color, background } of checks) {
			expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5);
		}
	});
}

for (const scheme of ["light", "dark"] as const) {
	test(`${scheme === "dark" ? "tmavý" : "světlý"} režim: panel pro skrytí údajů má dostatečný kontrast (027, 028)`, async ({
		page,
	}) => {
		await page.emulateMedia({ colorScheme: scheme });
		await gotoApp(page);
		await openBytes(
			page,
			"smlouva.pdf",
			await pageWithRows("Jan Novák", "paní Nováková", "Contoso"),
		);
		await expectOpened(page, "smlouva.pdf", 1);
		await (await fromMenu(page, "Skrýt citlivé údaje…")).click();
		const add = async (text: string): Promise<void> => {
			await page.locator("#hiding-text").fill(text);
			await page.locator("#hiding-text").press("Enter");
			await expect(page.locator("#hiding-text")).toHaveValue("");
		};
		await add("Jan Novák");
		await add("Contoso");
		// The same label twice, one item, form and place left visible.
		const checks = async (...selectors: string[]): Promise<void> => {
			for (const selector of selectors) {
				const { color, background } = await colors(page, selector);
				expect
					.soft(
						contrast(color, background),
						`${selector}: ${color}, ${background}`,
					)
					.toBeGreaterThanOrEqual(4.5);
			}
		};
		await page.locator("#hiding-open-u2").click();
		await page.locator(".hiding-label").fill("[JMÉNO 1]");
		await page.locator(".hiding-label").press("Tab");
		await page.locator("#hiding-item-u2").uncheck();
		await page.mouse.move(0, 0);
		await checks(
			"#hiding-open-u1 .hiding-check",
			"#hiding-open-u1 .hiding-tile",
			"#hiding-open-u2 .hiding-tile",
		);
		await page.locator("#hiding-open-u1").click();
		await checks(
			".hiding-form-chip:has(:checked)",
			"#hiding-go-u1-0 mark",
			"#hiding-go-u1-1 mark",
		);
		await page.locator("#hiding-form-u1-0").uncheck();
		await page.locator("#hiding-place-u1-0").uncheck();
		await page.locator("#hiding-text").fill("Dvořák");
		await page.locator("#hiding-text").press("Enter");
		await expect(page.locator("#hiding-error")).not.toBeEmpty();
		await checks(
			"#hiding-title",
			"#hiding-total",
			"#hiding-error",
			"#hiding-list-title",
			"#hiding-none",
			"#hiding-text",
			".hiding-kind:has(:checked)",
			".hiding-kind:has(input:not(:checked))",
			"#hiding-add",
			"#hiding-area",
			".hiding-label",
			".hiding-caption",
			"#hiding-open-u1 b",
			"#hiding-about-u1",
			"#hiding-open-u2 b",
			"#hiding-about-u2",
			"#hiding-repeated-u1",
			".hiding-form-chip:has(input:not(:checked))",
			"#hiding-go-u1-0",
			"#hiding-go-u1-0 small",
			"#hiding-go-u1-0 mark",
			".hiding-remove",
			"#hiding-save",
			"#hiding-copy",
		);
		await page.locator("#hiding-place-u1-0").check();
		await page.locator("#hiding-save").click();
		for (const selector of ["#hiding-summary", "#hiding-confirm"]) {
			const { color, background } = await colors(page, selector);
			expect(contrast(color, background), selector).toBeGreaterThanOrEqual(4.5);
		}
	});
}
