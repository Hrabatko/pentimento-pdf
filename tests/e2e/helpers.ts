// Shared helpers for UI tests.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import {
	installFsMock,
	seedDataFile,
	seedFile,
	setNextOpen,
} from "./fs-mock.ts";

export const dataFile = (name: string): string =>
	join(import.meta.dirname, "..", "data", name);

export interface Box {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
}

/**
 * Where something on a page is once it stays there. After an edit or a change
 * of the width the page is drawn again: things move, and for a moment they are
 * missing or hidden (their place is then 0, 0).
 */
export async function settledBox(
	page: Page,
	find: () => Promise<Box | null>,
): Promise<Box> {
	let last: Box | null = null;
	let same = 0;
	await expect(async () => {
		await page.evaluate(
			() =>
				new Promise((resolve) => {
					requestAnimationFrame(resolve);
				}),
		);
		const box = await find();
		const stays =
			box !== null &&
			box.width > 0 &&
			box.x === last?.x &&
			box.y === last.y &&
			box.width === last.width;
		same = stays ? same + 1 : 0;
		last = box;
		expect(same, "místo na stránce se ustálilo").toBeGreaterThanOrEqual(5);
	}).toPass({ intervals: [0], timeout: 5000 });
	if (last === null) {
		throw new Error("Místo na stránce není.");
	}
	return last;
}

/** Opens the app with simulated file dialogs (fs-mock.ts). */
export async function gotoApp(page: Page): Promise<void> {
	await installFsMock(page);
	await page.goto("/");
}

/** Opens a test file with the Open button (the dialog picks `name`). */
export async function openViaPicker(page: Page, name: string): Promise<void> {
	await seedDataFile(page, name);
	await setNextOpen(page, [name]);
	await page.locator("#open-button").click();
}

/** Opens a document from bytes (e.g. generated in the test) under the name `name`. */
export async function openBytes(
	page: Page,
	name: string,
	bytes: Uint8Array,
): Promise<void> {
	await seedFile(page, name, bytes);
	await setNextOpen(page, [name]);
	await page.locator("#open-button").click();
}

/** Closes the only document, which has nothing unsaved (015). */
export async function closeDocument(page: Page): Promise<void> {
	await page.keyboard.press("Control+W");
	await expect(page.locator("#empty-state")).toBeVisible();
}

/** Simulates dragging files from File Explorer into the app window. */
export async function dropFiles(page: Page, names: string[]): Promise<void> {
	const files = await Promise.all(
		names.map(async (name) => ({
			name,
			base64: (await readFile(dataFile(name))).toString("base64"),
		})),
	);
	await page.evaluate((items) => {
		const transfer = new DataTransfer();
		for (const item of items) {
			const bytes = Uint8Array.from(atob(item.base64), (c) => c.charCodeAt(0));
			transfer.items.add(
				new File([bytes], item.name, { type: "application/pdf" }),
			);
		}
		const init = { dataTransfer: transfer, bubbles: true, cancelable: true };
		window.dispatchEvent(new DragEvent("dragover", init));
		window.dispatchEvent(new DragEvent("drop", init));
	}, files);
}

/** Waits until the document is open and the first page is drawn. */
export async function expectOpened(
	page: Page,
	fileName: string,
	pageCount: number,
): Promise<void> {
	await expect(page).toHaveTitle(`${fileName} – Pentimento PDF`);
	await expect(page.locator("#page-count")).toHaveText(`/ ${pageCount}`);
	// At high zoom pdf.js draws a page onto two canvases; the first one is enough.
	await expect(
		page.locator(".page").first().locator("canvas").first(),
	).toBeVisible();
}

/** Would closing the window ask about unsaved changes? */
export function asksWhenClosing(page: Page): Promise<boolean> {
	return page.evaluate(() => {
		const event = new Event("beforeunload", { cancelable: true });
		window.dispatchEvent(event);
		return event.defaultPrevented;
	});
}

/**
 * The same question asked from inside the page at the moment the progress shows
 * `text`. Call it before the work starts: a short work could be over before a
 * question from the test gets to the page (GitHub 2027-01-02).
 */
export function asksWhenClosingDuring(
	page: Page,
	text: string,
): Promise<boolean> {
	return page.evaluate(
		(shown) =>
			new Promise<boolean>((resolve) => {
				const progress = document.querySelector("#progress-text");
				const observer = new MutationObserver(() => {
					if (progress?.textContent?.includes(shown) !== true) {
						return;
					}
					observer.disconnect();
					const event = new Event("beforeunload", { cancelable: true });
					window.dispatchEvent(event);
					resolve(event.defaultPrevented);
				});
				observer.observe(document.body, {
					childList: true,
					subtree: true,
					characterData: true,
				});
			}),
		text,
	);
}

/** Number from the zoom indicator ("125 %" → 125). */
export async function zoomPercent(page: Page): Promise<number> {
	const text = (await page.locator("#zoom-value").textContent()) ?? "";
	return Number(text.replace(/\D/g, ""));
}

/** Collects page and console errors, so that a test can check there were none. */
export function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") {
			errors.push(message.text());
		}
	});
	return errors;
}

/**
 * An item of the "⋯" menu (010): Save as, Split, Password…, zoom options.
 * When the menu is closed, opens it.
 */
export async function fromMenu(page: Page, name: string): Promise<Locator> {
	const item = page.getByRole("menuitem", { name, exact: true });
	if (!(await item.isVisible())) {
		await page.getByRole("button", { name: "Další možnosti" }).click();
	}
	return item;
}

/**
 * The next time page 1 is redrawn, clicks it in the first moment when it has no
 * picture yet (`event` = what the mode listens to; `button` = clicked before).
 */
export async function clickWhileRedrawn(
	page: Page,
	event: "click" | "pointerdown",
	button: string | null = null,
): Promise<void> {
	await page.evaluate(
		([type, selector]) => {
			const observer = new MutationObserver(() => {
				const first = document.querySelector(".page[data-page-number='1']");
				if (first === null || first.querySelector(".canvasWrapper") !== null) {
					return;
				}
				observer.disconnect();
				if (selector !== null) {
					document.querySelector<HTMLElement>(selector)?.click();
				}
				const { left, top, width } = first.getBoundingClientRect();
				first.dispatchEvent(
					new PointerEvent(type, {
						bubbles: true,
						cancelable: true,
						button: 0,
						clientX: left + width * 0.3,
						clientY: top + 200,
					}),
				);
			});
			observer.observe(document.body, { childList: true, subtree: true });
		},
		[event, button] as const,
	);
}
