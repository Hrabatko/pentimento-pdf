// One random walk through the app (tests/e2e/random-walk.spec.ts): does random
// steps like a user who tries everything, keeps its own model of the document
// (walk-model.ts) and after every step checks that the app matches it.
// Elements are found by ids, so that the walk may also switch the language.
import { expect, type Locator, type Page } from "@playwright/test";
import {
	readSimulatedFile,
	seedFile,
	setNextOpen,
	setNextSave,
} from "../e2e/fs-mock.ts";
import { pageFacts, pageTexts } from "../e2e/pdf-inspect.ts";
import type { ErrorWatch } from "./error-watch.ts";
import type { Random } from "./random.ts";
import {
	DocumentModel,
	insertedPages,
	type ModelPage,
	type ModelPages,
	pdfOf,
	shownSize,
	startPages,
} from "./walk-model.ts";
import { expectSameInWindows } from "./windows-reader.ts";

const FILE = "prochazka.pdf";

/** Window sizes from a small laptop window to a large monitor. */
const WINDOWS = [
	[1280, 860],
	[1024, 700],
	[900, 640],
	[1600, 900],
	[1920, 1080],
] as const;

interface Step {
	readonly name: string;
	readonly weight: number;
	/** false = the step makes no sense now (e.g. nothing to undo). */
	possible?(): boolean;
	/** Returns what exactly it did, for the log. */
	run(): Promise<string>;
}

/** What the app shows, read at once in the page. */
interface Shown {
	readonly title: string;
	readonly pageCount: string;
	readonly canUndo: boolean;
	readonly canRedo: boolean;
	readonly canSave: boolean;
	/** Height / width of the pages in the document view. */
	readonly pages: number[];
	/** Height / width of the already drawn thumbnails (index → ratio). */
	readonly thumbs: Array<number | null>;
	readonly pageInput: number;
	readonly currentThumbs: number[];
	/** The page with the shown number is in the window (up and down partly, sideways at least half). */
	readonly currentVisible: boolean;
	/** Things outside the window, covered or overflowing. */
	readonly layout: string[];
	readonly errorMessage: string | null;
}

/** Runs in the page (must not use anything from the surroundings). */
function readShown(fitsWidth: boolean): Shown {
	const one = <T extends HTMLElement>(id: string) =>
		document.getElementById(id) as T;
	const container = one("viewer-container");
	const area = container.getBoundingClientRect();
	const pages = [...document.querySelectorAll<HTMLElement>("#viewer .page")];
	const thumbs = [...document.querySelectorAll<HTMLElement>(".thumb")];
	const pageInput = Number(one<HTMLInputElement>("page-input").value);
	const current = pages[pageInput - 1]?.getBoundingClientRect();
	const across =
		current === undefined
			? 0
			: Math.min(current.right, area.right) - Math.max(current.left, area.left);
	const layout: string[] = [];
	const name = (element: Element) =>
		element.id || element.getAttribute("aria-label") || element.className;
	for (const button of document.querySelectorAll(
		"header.toolbar button, header.toolbar input, .panel-tools button",
	)) {
		const box = button.getBoundingClientRect();
		if (box.width === 0) {
			continue;
		}
		if (
			box.left < -0.5 ||
			box.right > window.innerWidth + 0.5 ||
			box.bottom > window.innerHeight + 0.5
		) {
			layout.push(`mimo okno: ${name(button)}`);
			continue;
		}
		const top = document.elementFromPoint(
			box.left + box.width / 2,
			box.top + box.height / 2,
		);
		if (top === null || !(button.contains(top) || top.contains(button))) {
			layout.push(`zakryto: ${name(button)}`);
		}
	}
	if (document.documentElement.scrollWidth > window.innerWidth) {
		layout.push("celé okno jde posouvat do strany");
	}
	if (fitsWidth && container.scrollWidth > container.clientWidth + 1) {
		const widths = pages.map((page) => page.offsetWidth).join(", ");
		layout.push(
			`stránky přetékají přes šířku okna: ${container.scrollWidth} > ${container.clientWidth}, stránky ${widths}`,
		);
	}
	const message = one("message");
	return {
		title: document.title,
		pageCount: one("page-count").textContent ?? "",
		canUndo: !one<HTMLButtonElement>("undo-button").disabled,
		canRedo: !one<HTMLButtonElement>("redo-button").disabled,
		canSave: one("save-button").getAttribute("aria-disabled") !== "true",
		pages: pages.map((page) => page.clientHeight / page.clientWidth),
		thumbs: thumbs.map((thumb) => {
			const canvas = thumb.querySelector("canvas");
			// Not drawn yet, or the panel is hidden.
			return canvas === null ||
				thumb.dataset["rendered"] === undefined ||
				canvas.clientWidth === 0
				? null
				: canvas.clientHeight / canvas.clientWidth;
		}),
		pageInput,
		currentThumbs: thumbs.flatMap((thumb, index) =>
			thumb.classList.contains("current") ? [index + 1] : [],
		),
		currentVisible:
			current !== undefined &&
			current.bottom > area.top &&
			current.top < area.bottom &&
			// Also sideways: at least half of it, or half of the window.
			across >= Math.min(current.width, area.width) / 2 - 1,
		layout,
		errorMessage:
			message.hidden || message.classList.contains("info")
				? null
				: message.textContent,
	};
}

/** The same ratio up to rounding to whole pixels of small thumbnails. */
const sameRatio = (a: number, b: number): boolean => Math.abs(a / b - 1) < 0.03;

const sortedLetters = (text: string): string =>
	[...text.replace(/\s/g, "")].sort().join("");

/** The saved file has exactly the pages and texts of the model. */
export async function expectFile(
	bytes: Uint8Array,
	pages: ModelPages,
): Promise<void> {
	expect(await pageFacts(bytes), "stránky v souboru").toEqual(
		pages.map(({ width, height, rotation }) => ({ width, height, rotation })),
	);
	const texts = await pageTexts(bytes);
	pages.forEach((page, index) => {
		const lines = page.texts.flatMap((text) => text.lines);
		const found = texts[index] ?? "";
		expect(
			sortedLetters(found),
			`text strany ${index + 1} v souboru: „${found}“`,
		).toEqual(sortedLetters(lines.join("")));
		for (const line of lines) {
			expect(found.replace(/\s/g, "")).toContain(line.replace(/\s/g, ""));
		}
	});
}

export class Walk {
	readonly log: string[] = [];
	readonly #page: Page;
	readonly #random: Random;
	readonly #errors: ErrorWatch;
	#model = new DocumentModel(startPages());
	/** Number for texts and inserted files, so that every one is different. */
	#counter = 0;
	#editing = false;
	#fitsWidth = true;
	readonly #steps: readonly Step[];

	constructor(page: Page, random: Random, errors: ErrorWatch) {
		this.#page = page;
		this.#random = random;
		this.#errors = errors;
		this.#steps = this.#createSteps();
		// A step that can't be done fails soon, not only with the whole test.
		page.setDefaultTimeout(10_000);
	}

	async open(): Promise<void> {
		await seedFile(this.#page, FILE, await pdfOf(this.#model.pages));
		await this.#openFile();
		await this.#check();
	}

	/** Marks what the app shows now, to recognise when an edit replaces it. */
	async #markShown(): Promise<void> {
		await this.#page.evaluate(() => {
			for (const thumb of document.querySelectorAll<HTMLElement>(".thumb")) {
				thumb.dataset["before"] = "";
			}
		});
	}

	/** Does `count` random steps; an error says how to repeat the walk. */
	async run(count: number): Promise<void> {
		for (let i = 0; i < count; i++) {
			const step = this.#random.weighted(
				this.#steps.filter((s) => s.possible?.() ?? true),
			);
			this.log.push(step.name);
			const before = this.#model.pages;
			await this.#markShown();
			const detail = await step.run();
			if (this.#model.pages !== before) {
				// The result of the edit is shown (the state before may look the same).
				await expect(this.#page.locator(".thumb[data-before]")).toHaveCount(0);
			}
			this.log[this.log.length - 1] = `${step.name} ${detail}`.trim();
			await this.#check();
		}
	}

	/** At the end: the file on disk, all the way back and forward again. */
	async finish(): Promise<void> {
		this.log.push("závěr: uložit a zkontrolovat soubor");
		await this.#saveAndCheck();
		this.log.push("závěr: Zpět až na začátek");
		while (this.#model.canUndo) {
			await this.#undo();
			await this.#check();
		}
		await this.#saveAndCheck();
		this.log.push("závěr: Znovu až na konec");
		while (this.#model.canRedo) {
			await this.#redo();
			await this.#check();
		}
		this.log.push("závěr: stejný vzhled ve čtečce Windows");
		await expectSameInWindows(this.#page, await this.#saveAndCheck());
	}

	/**
	 * Clicks fast without waiting for the app (actions queue up). What exactly
	 * happens then depends on timing, so there is no model: at the end the
	 * window and the saved file must agree, and Undo must lead to the start.
	 */
	async hurry(count: number): Promise<void> {
		const page = this.#page;
		const { keyboard } = page;
		const click = (selector: string) => () => page.locator(selector).click();
		const thumb = () => {
			const index = this.#random.whole(0, 2);
			return page.locator(`.thumb[data-index="${index}"]`).click();
		};
		const actions: ReadonlyArray<readonly [string, () => Promise<void>]> = [
			["vybrat náhled", thumb],
			["vybrat náhled", thumb],
			["otočit", click("#rotate-right")],
			["otočit", click("#rotate-left")],
			["smazat stránku", click("#delete-pages")],
			["Zpět", () => keyboard.press("Control+Z")],
			["Zpět", () => keyboard.press("Control+Z")],
			["Znovu", () => keyboard.press("Control+Y")],
			["uložit", () => keyboard.press("Control+S")],
			["End", () => keyboard.press("End")],
			["Home", () => keyboard.press("Home")],
			["přiblížit", () => keyboard.press("Control++")],
			["celá stránka", () => keyboard.press("Control+0")],
			["panel", click("#panel-toggle")],
			[
				"velikost okna",
				async () => {
					const [width, height] = this.#random.pick(WINDOWS);
					await page.setViewportSize({ width, height });
				},
			],
		];
		this.#fitsWidth = false;
		for (let i = 0; i < count; i++) {
			// Tools of the hidden panel can't be clicked.
			await this.#showPanel();
			// At least one page always stays (the app refuses to delete the last one).
			const pages = await page.locator(".thumb").count();
			const [name, run] = this.#random.pick(
				actions.filter(([name]) => name !== "smazat stránku" || pages > 4),
			);
			this.log.push(name);
			await run();
		}
		this.log.push("závěr: uložit a porovnat soubor s oknem");
		const { shown, file } = await this.#saveHurried();
		expect(shown).toHaveLength(file.length);
		expect(
			file.flatMap((ratio, i) =>
				sameRatio(shown[i] ?? 0, ratio) ? [] : [`strana ${i + 1}`],
			),
			"okno ukazuje něco jiného, než je v souboru",
		).toEqual([]);
		this.log.push("závěr: Zpět až na začátek");
		const undo = page.locator("#undo-button");
		while (await undo.isEnabled()) {
			await this.#markShown();
			await undo.click();
			await expect(page.locator(".thumb[data-before]")).toHaveCount(0);
		}
		await this.#check({ pagesOnly: true });
	}

	/** Saves; returns height / width of pages in the window and in the file. */
	async #saveHurried(): Promise<{ shown: number[]; file: number[] }> {
		// Save as goes to the queue too and always writes, so it ends the queue.
		await setNextSave(this.#page, "spech.pdf");
		await this.#page.keyboard.press("Control+Shift+S");
		await expect(this.#page).toHaveTitle("spech.pdf – Pentimento PDF");
		const bytes = await readSimulatedFile(this.#page, "spech.pdf");
		const facts = await pageFacts(bytes ?? new Uint8Array());
		const shown = await this.#page.evaluate(readShown, false);
		// Deleting the last page twice in a row: there is nothing to delete then.
		if (shown.errorMessage?.includes("Nejsou vybrané žádné stránky")) {
			await this.#page.locator("#message-close").click();
		} else {
			expect(shown.errorMessage, "chybová hláška").toBeNull();
		}
		return {
			shown: shown.pages,
			file: facts.map(({ width, height, rotation }) => {
				const turned = rotation % 180 !== 0;
				return turned ? width / height : height / width;
			}),
		};
	}

	// --- Checks ----------------------------------------------------------------

	/** The app matches the model (`pagesOnly`: not the history and the name). */
	async #check({ pagesOnly = false } = {}): Promise<void> {
		const { pages, dirty, canUndo, canRedo } = this.#model;
		const history = {
			title: `${dirty ? "*" : ""}${FILE} – Pentimento PDF`,
			canUndo,
			canRedo,
			canSave: dirty,
		};
		await expect(async () => {
			const shown = await this.#page.evaluate(readShown, this.#fitsWidth);
			expect(shown.errorMessage, "chybová hláška").toBeNull();
			expect({
				title: shown.title,
				pageCount: shown.pageCount,
				canUndo: shown.canUndo,
				canRedo: shown.canRedo,
				canSave: shown.canSave,
				pages: shown.pages.length,
				thumbs: shown.thumbs.length,
			}).toMatchObject({
				pageCount: `/ ${pages.length}`,
				pages: pages.length,
				thumbs: pages.length,
				...(pagesOnly ? {} : history),
			});
			const wrong = pages.flatMap((page, index) => {
				const { width, height } = shownSize(page);
				const thumb = shown.thumbs[index] ?? null;
				return [
					...(sameRatio(shown.pages[index] ?? 0, height / width)
						? []
						: [`strana ${index + 1}`]),
					...(thumb === null || sameRatio(thumb, height / width)
						? []
						: [`náhled ${index + 1}`]),
				];
			});
			expect(wrong, "jiná stránka, než má být").toEqual([]);
			expect(shown.currentThumbs, "označený náhled").toEqual([shown.pageInput]);
			expect(
				shown.currentVisible,
				`strana ${shown.pageInput} podle čísla nahoře je vidět`,
			).toBe(true);
			expect(shown.layout, "rozložení okna").toEqual([]);
		}).toPass({ timeout: 5000, intervals: [20, 50, 100, 200] });
		expect(await this.#errors.unexpected(), "chyby aplikace").toEqual([]);
	}

	/** Returns the saved file. */
	async #saveAndCheck(): Promise<Uint8Array> {
		await this.#page.keyboard.press("Control+S");
		this.#model.save();
		await this.#check();
		const bytes = await readSimulatedFile(this.#page, FILE);
		await expectFile(bytes ?? new Uint8Array(), this.#model.pages);
		return bytes ?? new Uint8Array();
	}

	// --- Steps -----------------------------------------------------------------

	#createSteps(): Step[] {
		const random = this.#random;
		const page = this.#page;
		const randomIndex = () => random.whole(0, this.#model.pages.length - 1);
		const click = (selector: string) => page.locator(selector).click();
		const key = (weight: number, name: string): Step => ({
			name: `klávesa ${name}`,
			weight,
			run: async () => {
				await page.locator("#viewer-container").focus();
				await page.keyboard.press(name);
				await this.#scrollingEnds();
				return "";
			},
		});
		const pagesWith = (what: (page: ModelPage) => boolean) =>
			this.#model.pages.flatMap((item, index) => (what(item) ? [index] : []));
		const hasEditable = (item: ModelPage) => item.texts.some((t) => !t.turned);
		const hasAdded = (item: ModelPage) => item.texts.some((t) => t.added);
		return [
			// Looking around.
			{
				name: "přejít na stranu",
				weight: 5,
				run: async () => {
					const index = randomIndex();
					await this.#goTo(index);
					await expect(page.locator("#page-input")).toHaveValue(
						String(index + 1),
					);
					return String(index + 1);
				},
			},
			{
				name: "kolečko myši",
				weight: 6,
				run: async () => {
					const distance = random.whole(-12, 15) * 100;
					await page.locator("#viewer-container").hover();
					await page.mouse.wheel(0, distance);
					await this.#scrollingEnds();
					return String(distance);
				},
			},
			key(2, "End"),
			key(2, "Home"),
			key(2, "PageDown"),
			key(1, "PageUp"),
			{
				name: "přiblížení",
				weight: 4,
				run: async () => {
					const button = random.pick(["#zoom-in", "#zoom-out"]);
					this.#fitsWidth = false;
					if (await page.locator(button).isVisible()) {
						await click(button);
					} else {
						await page.keyboard.press(
							button === "#zoom-in" ? "Control++" : "Control+-",
						);
					}
					return button;
				},
			},
			{
				name: "nabídka přiblížení",
				weight: 4,
				run: async () => {
					const item = random.pick([
						"#zoom-page-width",
						"#zoom-page-fit",
						"#zoom-actual",
					]);
					await click("#more-button");
					await click(item);
					this.#fitsWidth = item === "#zoom-page-width";
					return item;
				},
			},
			{
				name: "velikost okna",
				weight: 4,
				run: async () => {
					const [width, height] = random.pick(WINDOWS);
					await page.setViewportSize({ width, height });
					return `${width} × ${height}`;
				},
			},
			{
				name: "panel náhledů",
				weight: 2,
				run: async () => {
					await click("#panel-toggle");
					return "";
				},
			},
			{
				name: "režim úprav",
				weight: 2,
				run: async () => {
					await this.#setEditing(!this.#editing);
					return this.#editing ? "zapnout" : "vypnout";
				},
			},
			{
				name: "vzhled a jazyk",
				weight: 1,
				run: async () => {
					const option = random.pick([
						'[data-theme-option="dark"]',
						'[data-theme-option="light"]',
						'[data-language-option="en"]',
						'[data-language-option="cs"]',
					]);
					await click("#more-button");
					await click(`#more-menu ${option}`);
					await page.keyboard.press("Escape");
					// Esc with the menu closed by the choice turns the edit mode off.
					this.#editing =
						(await page
							.locator("#edit-text-button")
							.getAttribute("aria-pressed")) === "true";
					return option;
				},
			},
			{
				name: "hledat",
				weight: 3,
				possible: () => pagesWith((item) => item.texts.length > 0).length > 0,
				run: async () => {
					const index = random.pick(pagesWith((item) => item.texts.length > 0));
					const line = random.pick(
						this.#model.pages[index]?.texts.flatMap((t) => t.lines) ?? [],
					);
					const expected = this.#model.pages
						.flatMap((item) => item.texts.flatMap((text) => text.lines))
						.filter((other) => other.includes(line)).length;
					await page.keyboard.press("Control+F");
					await page.locator("#find-input").fill(line);
					await expect(page.locator("#find-result")).toHaveText(
						new RegExp(`\\D${expected}$`),
					);
					await page.keyboard.press("Escape");
					return `„${line}“`;
				},
			},
			// Pages.
			{
				name: "otočit",
				weight: 5,
				run: async () => {
					const selected = await this.#select(randomIndex());
					const left = random.next() < 0.5;
					await click(left ? "#rotate-left" : "#rotate-right");
					this.#model.edit(
						this.#model.pages.map((item, index) =>
							selected.includes(index)
								? {
										...item,
										rotation: (item.rotation + (left ? 270 : 90)) % 360,
									}
								: item,
						),
					);
					return `${selected.map((i) => i + 1)} ${left ? "vlevo" : "vpravo"}`;
				},
			},
			{
				name: "smazat stránky",
				weight: 3,
				possible: () => this.#model.pages.length > 3,
				run: async () => {
					const selected = await this.#select(randomIndex());
					await click("#delete-pages");
					this.#model.edit(
						this.#model.pages.filter((_, index) => !selected.includes(index)),
					);
					return String(selected.map((i) => i + 1));
				},
			},
			{
				name: "přesunout stránku",
				weight: 4,
				run: async () => {
					const from = random.whole(0, this.#model.pages.length - 2);
					await this.#showPanel();
					await page.locator(`.thumb[data-index="${from}"]`).click();
					const next = page.locator(`.thumb[data-index="${from + 1}"]`);
					await next.scrollIntoViewIfNeeded();
					// A thumbnail gets its final height only when it is drawn.
					for (const index of [from, from + 1]) {
						await this.#thumbDrawn(index);
					}
					const height = (await next.boundingBox())?.height ?? 0;
					await page
						.locator(`.thumb[data-index="${from}"]`)
						.dragTo(next, { targetPosition: { x: 20, y: height - 4 } });
					const pages = [...this.#model.pages];
					pages.splice(from + 1, 0, ...pages.splice(from, 1));
					this.#model.edit(pages);
					return `${from + 1} za ${from + 2}`;
				},
			},
			{
				name: "vložit z PDF",
				weight: 3,
				possible: () => this.#model.pages.length < 14,
				run: async () => {
					const pages = insertedPages(++this.#counter);
					const name = `vlozit-${this.#counter}.pdf`;
					await seedFile(page, name, await pdfOf(pages));
					await setNextOpen(page, [name]);
					const selected = await this.#select(randomIndex());
					await click("#insert-pages");
					await click('#insert-menu [data-action="insert"]');
					const position = random.pick(["before", "after", "start", "end"]);
					const dialog = page.locator("#insert-dialog");
					await dialog.locator(`input[value="${position}"]`).check();
					await dialog.locator('button[value="ok"]').click();
					const all = this.#model.pages;
					const at = {
						before: selected[0] ?? 0,
						after: (selected.at(-1) ?? 0) + 1,
						start: 0,
						end: all.length,
					}[position];
					this.#model.edit([...all.slice(0, at), ...pages, ...all.slice(at)]);
					return `${name} ${position} ${selected.map((i) => i + 1)}`;
				},
			},
			// Text.
			{
				name: "přepsat řádek",
				weight: 6,
				possible: () => pagesWith(hasEditable).length > 0,
				run: async () => {
					const index = random.pick(pagesWith(hasEditable));
					const texts = this.#model.pages[index]?.texts ?? [];
					const t = random.pick(
						texts.flatMap((text, i) => (text.turned ? [] : [i])),
					);
					const lines = texts[t]?.lines ?? [];
					const l = random.whole(0, lines.length - 1);
					const before = lines[l] ?? "";
					const after = random.pick([
						`Novy radek ${++this.#counter}`,
						`Nový řádek ${this.#counter} ščř`,
					]);
					await this.#setEditing(true);
					const at = await this.#lineOnScreen(index, before);
					await page.mouse.dblclick(at.x, at.y);
					const field = page.locator(".text-line-editor");
					await expect(field).toHaveValue(before);
					await field.fill(after);
					await field.press("Enter");
					this.#model.editPage(index, (item) => ({
						...item,
						texts: item.texts.map((text, i) =>
							i === t
								? {
										...text,
										lines: text.lines.map((line, j) =>
											j === l ? after : line,
										),
									}
								: text,
						),
					}));
					return `strana ${index + 1}: „${before}“ → „${after}“`;
				},
			},
			{
				name: "přidat text",
				weight: 5,
				run: async () => {
					const index = randomIndex();
					await this.#setEditing(true);
					await this.#showTexts(index);
					const at = await this.#freePlace(index);
					if (at === null) {
						return `strana ${index + 1}: není volné místo`;
					}
					const lines = [`Přidáno ${++this.#counter}`];
					if (random.next() < 0.4) {
						lines.push(`druhý ${this.#counter}`);
					}
					await click("#add-text-button");
					await page.mouse.click(at.x, at.y);
					await expect(page.locator(".text-add-editor")).toBeFocused();
					if (random.next() < 0.3) {
						await page.keyboard.press(
							random.pick(["Control+B", "Control+I", "Control+U"]),
						);
					}
					for (const [i, line] of lines.entries()) {
						if (i > 0) {
							await page.keyboard.press("Enter");
						}
						await page.keyboard.type(line);
					}
					await page.keyboard.press("Control+Enter");
					this.#model.editPage(index, (item) => ({
						...item,
						texts: [
							...item.texts,
							{ added: true, lines, turned: item.rotation !== 0 },
						],
					}));
					return `strana ${index + 1}: „${lines.join("/")}“`;
				},
			},
			{
				name: "přesunout přidaný text",
				weight: 3,
				possible: () => pagesWith(hasAdded).length > 0,
				run: async () => {
					const index = random.pick(pagesWith(hasAdded));
					const { t, grabbed } = await this.#pickAdded(index);
					const target = await this.#freePlace(index);
					if (target === null) {
						return `strana ${index + 1}: není volné místo`;
					}
					await page.mouse.down();
					// The whole text must stay on the page, not only the grabbed middle.
					await page.mouse.move(target.x + grabbed.x, target.y + grabbed.y, {
						steps: 4,
					});
					await page.mouse.up();
					this.#model.editPage(index, (item) => ({ ...item }));
					return `strana ${index + 1}: text ${t + 1}`;
				},
			},
			{
				name: "smazat přidaný text",
				weight: 2,
				possible: () => pagesWith(hasAdded).length > 0,
				run: async () => {
					const index = random.pick(pagesWith(hasAdded));
					const { t } = await this.#pickAdded(index);
					await page.mouse.down();
					await page.mouse.up();
					await expect(page.locator(".added-text-frame")).toBeVisible();
					await page.keyboard.press("Delete");
					this.#model.editPage(index, (item) => ({
						...item,
						texts: item.texts.filter((_, i) => i !== t),
					}));
					return `strana ${index + 1}: text ${t + 1}`;
				},
			},
			// History and the file.
			{
				name: "Zpět",
				weight: 8,
				possible: () => this.#model.canUndo,
				run: async () => {
					await this.#undo();
					return "";
				},
			},
			{
				name: "Znovu",
				weight: 6,
				possible: () => this.#model.canRedo,
				run: async () => {
					await this.#redo();
					return "";
				},
			},
			{
				name: "uložit",
				weight: 4,
				run: async () => {
					await this.#saveAndCheck();
					return "";
				},
			},
			{
				name: "uložit a znovu otevřít",
				weight: 2,
				run: async () => {
					await this.#saveAndCheck();
					await this.#openFile();
					this.#model = new DocumentModel(this.#model.pages);
					return "";
				},
			},
		];
	}

	async #openFile(): Promise<void> {
		await setNextOpen(this.#page, [FILE]);
		await this.#markShown();
		await this.#page.locator("#open-button").click();
		await expect(this.#page.locator(".thumb")).not.toHaveCount(0);
		await expect(this.#page.locator(".thumb[data-before]")).toHaveCount(0);
		// Opening starts at the first page, fitted to the width, without editing.
		await expect(this.#page.locator("#page-input")).toHaveValue("1");
		await expect(this.#page.locator("#undo-button")).toBeDisabled();
		this.#editing = false;
		this.#fitsWidth = true;
	}

	async #undo(): Promise<void> {
		await this.#page.locator("#undo-button").click();
		this.#model.undo();
	}

	async #redo(): Promise<void> {
		await this.#page.locator("#redo-button").click();
		this.#model.redo();
	}

	/** Scrolling by a key or the wheel is smooth: it goes on for a moment. */
	async #scrollingEnds(): Promise<void> {
		await this.#page.locator("#viewer-container").evaluate(
			(container) =>
				new Promise<void>((resolve) => {
					let last = container.scrollTop;
					let same = 0;
					const look = () => {
						same = container.scrollTop === last ? same + 1 : 0;
						last = container.scrollTop;
						if (same >= 5) {
							resolve();
						} else {
							requestAnimationFrame(look);
						}
					};
					requestAnimationFrame(look);
				}),
		);
	}

	async #goTo(index: number): Promise<void> {
		const input = this.#page.locator("#page-input");
		await input.fill(String(index + 1));
		await input.press("Enter");
	}

	async #showPanel(): Promise<void> {
		if (await this.#page.locator("#thumbnail-panel").isHidden()) {
			await this.#page.locator("#panel-toggle").click();
		}
	}

	async #thumbDrawn(index: number): Promise<void> {
		const page = this.#model.pages[index];
		if (page === undefined) {
			throw new Error(`Strana ${index + 1} není.`);
		}
		const { width, height } = shownSize(page);
		await expect
			.poll(async () => {
				const ratio = await this.#page
					.locator(`.thumb[data-index="${index}"] canvas`)
					.evaluate((canvas) => canvas.clientHeight / canvas.clientWidth);
				return sameRatio(ratio, height / width);
			})
			.toBe(true);
	}

	/**
	 * Selects the page and sometimes another one too. Returns the pages the app
	 * shows as selected: exactly those must be affected by the next action.
	 */
	async #select(index: number): Promise<number[]> {
		await this.#showPanel();
		const thumb = (i: number) =>
			this.#page.locator(`.thumb[data-index="${i}"]`);
		await thumb(index).click();
		const other = this.#random.whole(0, this.#model.pages.length - 1);
		if (other !== index && this.#random.next() < 0.3) {
			await thumb(other).click({ modifiers: ["Control"] });
		}
		return this.#page
			.locator(".thumb.selected")
			.evaluateAll((items) =>
				items.map((item) => Number((item as HTMLElement).dataset["index"])),
			);
	}

	async #setEditing(on: boolean): Promise<void> {
		if (on !== this.#editing) {
			await this.#page.locator("#edit-text-button").click();
			this.#editing = on;
		}
	}

	/** Shows the page and waits until it has all its texts in place. */
	async #showTexts(index: number): Promise<void> {
		await this.#goTo(index);
		const lines = this.#model.pages[index]?.texts.flatMap((t) => t.lines) ?? [];
		const layer = this.#page.locator(
			`.page[data-page-number="${index + 1}"] .textLayer`,
		);
		await expect(layer).toBeAttached();
		for (const line of lines) {
			await expect(
				layer.getByText(line, { exact: true }).first(),
			).toBeAttached();
		}
	}

	#lineSpan(index: number, line: string): Locator {
		return this.#page
			.locator(`.page[data-page-number="${index + 1}"] .textLayer`)
			.getByText(line, { exact: true })
			.first();
	}

	/** Scrolls a line of text into the window; returns its middle. */
	async #lineOnScreen(
		index: number,
		line: string,
	): Promise<{ x: number; y: number }> {
		await this.#showTexts(index);
		const span = this.#lineSpan(index, line);
		await span.scrollIntoViewIfNeeded();
		// A notice in the corner may cover the line; a user would close it.
		const close = this.#page.locator("#message-close");
		if (await close.isVisible()) {
			await close.click();
		}
		const box = await span.boundingBox();
		if (box === null) {
			throw new Error(`Řádek „${line}“ není na obrazovce.`);
		}
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	}

	/** Moves the mouse over a random added text of the page; returns its order and where in it. */
	async #pickAdded(
		index: number,
	): Promise<{ t: number; grabbed: { x: number; y: number } }> {
		await this.#setEditing(true);
		const texts = this.#model.pages[index]?.texts ?? [];
		const t = this.#random.pick(
			texts.flatMap((text, i) => (text.added ? [i] : [])),
		);
		const lines = texts[t]?.lines ?? [];
		const at = await this.#lineOnScreen(index, lines[0] ?? "");
		// All its lines must stay on the page when it is moved (020).
		const boxes = await Promise.all(
			lines.map((line) => this.#lineSpan(index, line).boundingBox()),
		);
		const left = Math.min(...boxes.map((box) => box?.x ?? at.x));
		const top = Math.min(...boxes.map((box) => box?.y ?? at.y));
		// The text shows it can be grabbed once the app knows about it.
		await expect(async () => {
			await this.#page.mouse.move(at.x + 1, at.y);
			await this.#page.mouse.move(at.x, at.y);
			await expect(this.#page.locator("#viewer-container")).toHaveClass(
				/over-added-text/,
				{ timeout: 300 },
			);
		}).toPass({ timeout: 5000 });
		return { t, grabbed: { x: at.x - left, y: at.y - top } };
	}

	/** A visible place on the page for a text, clear of the others; null = none. */
	async #freePlace(index: number): Promise<{ x: number; y: number } | null> {
		const places = await this.#page.evaluate((number) => {
			const area = document
				.getElementById("viewer-container")
				?.getBoundingClientRect();
			const page = document.querySelector(
				`.page[data-page-number="${number}"]`,
			);
			if (area === undefined || page === null) {
				return [];
			}
			const box = page.getBoundingClientRect();
			const taken = [...page.querySelectorAll(".textLayer span")].map((s) =>
				s.getBoundingClientRect(),
			);
			const result: Array<{ x: number; y: number }> = [];
			const [width, height] = [190, 70];
			const right = Math.min(box.right, area.right - 20) - width;
			const bottom = Math.min(box.bottom, area.bottom - 20) - height;
			for (let y = Math.max(box.top, area.top) + 20; y < bottom; y += 40) {
				for (let x = Math.max(box.left, area.left) + 20; x < right; x += 60) {
					// Not under a message or the find bar either.
					const top = document.elementFromPoint(x, y);
					if (
						top !== null &&
						page.contains(top) &&
						taken.every(
							(t) =>
								t.right < x - 20 ||
								t.left > x + width ||
								t.bottom < y - 20 ||
								t.top > y + height,
						)
					) {
						result.push({ x, y });
					}
				}
			}
			return result;
		}, index + 1);
		return places.length === 0 ? null : this.#random.pick(places);
	}
}
