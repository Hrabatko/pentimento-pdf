// One random walk through the app (tests/e2e/random-walk.spec.ts): does random
// steps like a user who tries everything, keeps its own model of the document
// (walk-model.ts) and after every step checks that the app matches it.
// Elements are found by ids, so that the walk may also switch the language.
import { expect, type Locator, type Page } from "@playwright/test";
import {
	listDirectory,
	readSimulatedFile,
	seedFile,
	setNextOpen,
	setNextSave,
} from "../e2e/fs-mock.ts";
import { numberedPdf, pageFacts } from "../e2e/pdf-inspect.ts";
import type { ErrorWatch } from "./error-watch.ts";
import type { Random } from "./random.ts";
import { writtenTightly } from "./sound-content.ts";
import { expectFile, filePages } from "./walk-files.ts";
import {
	DocumentModel,
	insertedPages,
	isReadableScan,
	type ModelPage,
	type ModelPages,
	type ModelSignature,
	type ModelText,
	PHOTO_SIZES,
	paragraphWords,
	pdfOf,
	photoPage,
	recognizedPages,
	SCAN_SIZE,
	SCAN_WORDS,
	type ScanWord,
	shownSize,
	startPages,
	TICKED,
	turnedSignature,
} from "./walk-model.ts";
import { expectSameInWindows } from "./windows-reader.ts";

const FILE = "prochazka.pdf";
/** Another document the walk visits in its own tab (015). */
const OTHER = "vedlejsi.pdf";
const OTHER_PAGES = 3;
/** The name of the signature prepared for the walk (012). */
const SIGNATURE = "Podpis zkouška";
/** Passwords the walk sets (005); with diacritics too. */
const PASSWORDS = ["Heslo-1234", "Řeřicha 2026"] as const;
/** The folder the simulated dialog picks when splitting (fs-mock.ts). */
const SPLIT_FOLDER = "vystup";
/** The copy without personal data (027). */
const HIDDEN_COPY = "bez-udaju.pdf";
/** The filled-in form as ordinary pages (026). */
const LOCKED_COPY = "uzamceno.pdf";
/** What the hurried walk hides; it is only on the second page. */
const HIDDEN_TITLE = "Nadpis strany 2";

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
	/** The step changes the document, but the app has no reason to show it again. */
	readonly showsNothing?: boolean;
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
	/** The page with the shown number is at least partly in the window (up and down). */
	readonly currentVisible: boolean;
	/** Things outside the window, covered or overflowing. */
	readonly layout: string[];
	readonly errorMessage: string | null;
	/** The lock in the toolbar: the document is saved with a password. */
	readonly locked: boolean;
	/** The form fields put over the pages: page, name and value (026). */
	readonly fields: ReadonlyArray<readonly [string, string]>;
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
	// Some page must be seen: the view moved sideways past narrow pages looks
	// like an empty grey window (random walk 2026-12-20).
	const seen = pages.some((page) => {
		const box = page.getBoundingClientRect();
		return (
			box.bottom > area.top &&
			box.top < area.bottom &&
			box.right > area.left &&
			box.left < area.right
		);
	});
	if (pages.length > 0 && !seen) {
		layout.push("prázdné okno: žádná stránka není vidět");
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
			current.top < area.bottom,
		layout,
		locked: !one("lock-indicator").hidden,
		fields: [
			...document.querySelectorAll<HTMLInputElement>(".form-layer input"),
		].map((input) => [
			input.getAttribute("aria-label") ?? "",
			input.type === "checkbox" ? (input.checked ? "ano" : "") : input.value,
		]),
		errorMessage:
			message.hidden || message.classList.contains("info")
				? null
				: message.textContent,
	};
}

/** The same ratio up to rounding to whole pixels of small thumbnails. */
const sameRatio = (a: number, b: number): boolean => Math.abs(a / b - 1) < 0.03;

/** "3" for one page, "2-4" for more (as the app names split files). */
const rangeText = (from: number, to: number): string =>
	from === to ? String(from) : `${from}-${to}`;

/** Ranges of n pages (the last one shorter). */
function everyN(count: number, n: number): Array<[number, number]> {
	const ranges: Array<[number, number]> = [];
	for (let from = 1; from <= count; from += n) {
		ranges.push([from, Math.min(from + n - 1, count)]);
	}
	return ranges;
}

/**
 * One to three random ranges; they may overlap (004), but not repeat (the
 * same file twice makes the app ask whether to overwrite it).
 */
function someRanges(count: number, random: Random): Array<[number, number]> {
	const ranges = new Map<string, [number, number]>();
	for (let i = random.whole(1, 3); i > 0; i--) {
		const from = random.whole(1, count);
		const to = random.whole(from, Math.min(count, from + 2));
		ranges.set(rangeText(from, to), [from, to]);
	}
	return [...ranges.values()];
}

export class Walk {
	readonly log: string[] = [];
	readonly #page: Page;
	readonly #random: Random;
	readonly #errors: ErrorWatch;
	#model = new DocumentModel(startPages());
	/** Number for texts and inserted files, so that every one is different. */
	#counter = 0;
	/** Number of every placed signature (the model tracks them, 012). */
	#signatureCount = 0;
	#editing = false;
	/** The state with a text running off the page; the walk always leaves it. */
	#cutOff: ModelPages | null = null;
	#fitsWidth = true;
	/** How many quarters the first page of the other document is turned (015). */
	#otherTurns = 0;
	readonly #withScan: boolean;
	readonly #steps: readonly Step[];

	/** `withScan`: the document already has a scanned page (008). */
	constructor(
		page: Page,
		random: Random,
		errors: ErrorWatch,
		{ withScan = false } = {},
	) {
		this.#withScan = withScan;
		this.#page = page;
		this.#random = random;
		this.#errors = errors;
		this.#steps = this.#createSteps();
		// A step that can't be done fails soon, not only with the whole test.
		page.setDefaultTimeout(10_000);
	}

	async open(): Promise<void> {
		await this.#prepareSignature();
		let picture: Uint8Array | undefined;
		if (this.#withScan) {
			const { bytes, scan } = await this.#scanPicture(
				"image/png",
				this.#random.pick(SCAN_WORDS),
			);
			picture = bytes;
			const page = { ...photoPage(SCAN_SIZE, "image"), scan };
			this.#model = new DocumentModel([...this.#model.pages, page]);
		}
		const bytes = await pdfOf(this.#model.pages, picture);
		// Every program writes the commands of a page its own way.
		const tightly = this.#random.pick([true, false]);
		this.log.push(`dokument ${tightly ? "zapsaný těsně" : "s mezerami"}`);
		await seedFile(
			this.#page,
			FILE,
			tightly ? await writtenTightly(bytes) : bytes,
		);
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
			const before = this.#model.state;
			await this.#markShown();
			const detail = await step.run();
			if (this.#model.state !== before && step.showsNothing !== true) {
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
		await this.#takeBackRedone();
		const saved = await this.#saveAndCheck();
		// The Windows reader doesn't know AES-256 (windows-reader.ts).
		if (this.#model.password === null) {
			this.log.push("závěr: stejný vzhled ve čtečce Windows");
			await expectSameInWindows(this.#page, saved);
		}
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
		const thumb = async () => {
			// Fast deleting may leave fewer pages than the walk counted with.
			const count = await page.locator(".thumb").count();
			const index = this.#random.whole(0, Math.min(2, count - 1));
			return page.locator(`.thumb[data-index="${index}"]`).click();
		};
		await this.#openOther();
		await page.locator(`.tab-name[title="${FILE}"]`).click();
		const actions: ReadonlyArray<readonly [string, () => Promise<void>]> = [
			[
				"jiná záložka a zpět",
				async () => {
					await keyboard.press("Control+Tab");
					await keyboard.press("Control+Shift+Tab");
				},
			],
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
				"skrýt údaj",
				async () => {
					await click("#more-button")();
					await click("#hide-data-button")();
					await page.locator("#hiding-text").fill(HIDDEN_TITLE);
					await page.locator('#hiding-kinds input[value="other"]').check();
					await page.locator("#hiding-text").press("Enter");
				},
			],
			[
				"vyplnit pole",
				async () => {
					// With the panel for hiding data the fields can't be filled in.
					const isThere = await page.evaluate(() => {
						const input = document.querySelector<HTMLInputElement>(
							'.form-layer input[type="text"]',
						);
						input?.focus();
						return input !== null && document.activeElement === input;
					});
					if (isThere) {
						await keyboard.type(`Spech ${++this.#counter}`);
						await keyboard.press("Enter");
					}
				},
			],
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
		const file = await this.#saveHurried();
		// pdf.js gives all the pages the size of the first one and corrects them
		// once that one is drawn, which takes a while on a busy computer.
		await expect(async () => {
			const { pages: shown } = await page.evaluate(readShown, false);
			expect(shown).toHaveLength(file.length);
			expect(
				file.flatMap((ratio, i) =>
					sameRatio(shown[i] ?? 0, ratio) ? [] : [`strana ${i + 1}`],
				),
				"okno ukazuje něco jiného, než je v souboru",
			).toEqual([]);
		}).toPass({ timeout: 5000 });
		await this.#checkHurriedFields();
		await this.#checkHurriedPanel();
		this.log.push("závěr: Zpět až na začátek");
		const undo = page.locator("#undo-button");
		while (await undo.isEnabled()) {
			await this.#markShown();
			await undo.click();
			await expect(page.locator(".thumb[data-before]")).toHaveCount(0);
		}
		await this.#check({ pagesOnly: true });
	}

	/**
	 * Marks a small rectangle in the corner of what is seen of the page, to be
	 * black in the copy (027); false = there is a text, which the model expects.
	 */
	async #blacken(): Promise<boolean> {
		const page = this.#page;
		const at = await page.evaluate(() => {
			const number = (document.getElementById("page-input") as HTMLInputElement)
				.value;
			const sheet = document.querySelector(
				`.page[data-page-number="${number}"] canvas`,
			);
			const seen = document.getElementById("viewer-container");
			if (sheet === null || seen === null) {
				return null;
			}
			const [a, b] = [
				sheet.getBoundingClientRect(),
				seen.getBoundingClientRect(),
			];
			const right = Math.min(a.right, b.left + seen.clientWidth) - 4;
			const bottom = Math.min(a.bottom, b.top + seen.clientHeight) - 4;
			const [left, top] = [right - 14, bottom - 14];
			const isFree =
				left > Math.max(a.left, b.left) &&
				top > Math.max(a.top, b.top) &&
				document.elementFromPoint(left, top)?.closest(".page") ===
					sheet.closest(".page") &&
				document.elementFromPoint(right, bottom)?.closest(".page") ===
					sheet.closest(".page") &&
				[...document.querySelectorAll(".textLayer span")].every((span) => {
					const box = span.getBoundingClientRect();
					return (
						box.right < left - 4 ||
						box.left > right + 4 ||
						box.bottom < top - 4 ||
						box.top > bottom + 4
					);
				});
			return isFree ? { left, top, right, bottom } : null;
		});
		if (at === null) {
			return false;
		}
		await page.locator("#hiding-area").click();
		await page.mouse.move(at.left, at.top);
		await page.mouse.down();
		await page.mouse.move(at.right, at.bottom, { steps: 2 });
		await page.mouse.up();
		await expect(page.locator("#hiding-area-list .hiding-item")).toHaveCount(1);
		return true;
	}

	/** Values of the fields as ordinary text of the page in a copy (026, 027). */
	#valuesOf({ fields = [] }: ModelPage): ModelText[] {
		return fields
			.filter(({ kind }) => kind === "text")
			.map(({ name }) => ({
				added: false,
				lines: [this.#model.values[name] ?? ""],
			}));
	}

	/** The fields on the screen have the values that are in the file (026). */
	async #checkHurriedFields(): Promise<void> {
		const bytes = await readSimulatedFile(this.#page, "spech.pdf");
		const pages = await filePages(bytes ?? new Uint8Array());
		const inFile = Object.assign({}, ...pages.map(({ values }) => values));
		const { fields } = await this.#page.evaluate(readShown, false);
		expect(fields, "hodnoty polí formuláře").toEqual(
			fields.map(([name]) => [name, inFile[name]]),
		);
	}

	/** The panel for hiding data (027) knows the document as it is at the end. */
	async #checkHurriedPanel(): Promise<void> {
		const item = this.#page.locator("#hiding-list .hiding-item");
		if ((await item.count()) === 0) {
			return;
		}
		const bytes = await readSimulatedFile(this.#page, "spech.pdf");
		const places = (await filePages(bytes ?? new Uint8Array())).filter(
			({ text }) => text.includes(HIDDEN_TITLE),
		).length;
		await expect(item).toHaveCount(1);
		if ((await item.locator(".hiding-more").count()) === 0) {
			await item.locator(".hiding-open").click();
		}
		await expect(item.locator(".hiding-place")).toHaveCount(places);
		await expect(this.#page.locator("#hiding-status")).toBeEmpty();
	}

	/** Saves; returns height / width of the pages in the file. */
	async #saveHurried(): Promise<number[]> {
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
		return facts.map(({ width, height, rotation }) => {
			const turned = rotation % 180 !== 0;
			return turned ? width / height : height / width;
		});
	}

	// --- Checks ----------------------------------------------------------------

	/** The app matches the model (`pagesOnly`: not the history and the name). */
	async #check({ pagesOnly = false } = {}): Promise<void> {
		const { pages, dirty, canUndo, canRedo, values } = this.#model;
		const history = {
			title: `${dirty ? "*" : ""}${FILE} – Pentimento PDF`,
			canUndo,
			canRedo,
			canSave: dirty,
			locked: this.#model.password !== null,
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
				locked: shown.locked,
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
			expect(shown.fields, "hodnoty polí formuláře").toEqual(
				shown.fields.map(([name]) => [name, values[name] ?? ""]),
			);
		}).toPass({ timeout: 5000, intervals: [20, 50, 100, 200] });
		expect(await this.#errors.unexpected(), "chyby aplikace").toEqual([]);
	}

	/** Returns the saved file. */
	async #saveAndCheck(): Promise<Uint8Array> {
		await this.#page.keyboard.press("Control+S");
		this.#model.save();
		await this.#check();
		const bytes = await readSimulatedFile(this.#page, FILE);
		await expectFile(
			bytes ?? new Uint8Array(),
			this.#model.pages,
			this.#model.password,
			this.#model.properties,
			this.#model.values,
		);
		return bytes ?? new Uint8Array();
	}

	// --- Steps -----------------------------------------------------------------

	#createSteps(): Step[] {
		const random = this.#random;
		const page = this.#page;
		const randomIndex = () => random.whole(0, this.#model.pages.length - 1);
		const click = (selector: string) => page.locator(selector).click();
		const turn = async () => {
			const selected = await this.#select(randomIndex());
			const left = random.next() < 0.5;
			await click(left ? "#rotate-left" : "#rotate-right");
			this.#model.edit(
				this.#model.pages.map((item, index) =>
					selected.includes(index)
						? {
								...item,
								rotation: (item.rotation + (left ? 270 : 90)) % 360,
								signatures: (item.signatures ?? []).map((signature) =>
									turnedSignature(signature, left ? 270 : 90),
								),
							}
						: item,
				),
			);
			return `${selected.map((i) => i + 1)} ${left ? "vlevo" : "vpravo"}`;
		};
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
		const hasFields = (item: ModelPage) => (item.fields ?? []).length > 0;
		const hasParagraph = (item: ModelPage) => item.paragraph !== undefined;
		const hasText = (item: ModelPage) => item.texts.length > 0;
		const hasAdded = (item: ModelPage) => item.texts.some((t) => t.added);
		/** Added texts edited as a whole: more lines, or on a turned page (020). */
		const isWhole = (text: ModelText) =>
			text.added && (text.lines.length > 1 || text.turned === true);
		const hasWhole = (item: ModelPage) => item.texts.some(isWhole);
		const pagesWithSignatures = () =>
			this.#model.pages.flatMap((_, index) =>
				this.#model.editableSignatures(index).length > 0 ? [index] : [],
			);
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
					const found = new RegExp(`\\D${expected}$`);
					await expect(page.locator("#find-result")).toHaveText(found);
					// Half of the time the document changes meanwhile (Z-059).
					let turned = "";
					if (random.next() < 0.5) {
						turned = `, otočit ${await turn()}`;
						const shown = this.#model.pages.findIndex((item) =>
							item.texts.some((text) =>
								text.lines.some((other) => other.includes(line)),
							),
						);
						await this.#goTo(shown);
						await expect(
							page
								.locator(`.page[data-page-number="${shown + 1}"] .highlight`)
								.first(),
						).toBeAttached();
						await expect(page.locator("#find-result")).toHaveText(found);
					}
					await click("#find-close");
					await expect(page.locator("#find-bar")).toBeHidden();
					return `„${line}“${turned}`;
				},
			},
			// Pages.
			{
				name: "otočit",
				weight: 5,
				run: turn,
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
					const thumb = (index: number) =>
						page.locator(`.thumb[data-index="${index}"]`);
					await thumb(from).click();
					// A thumbnail gets its final height only when it is drawn; one drawn
					// during the drag would move the others under the mouse.
					for (let index = 0; index < this.#model.pages.length; index++) {
						await thumb(index).scrollIntoViewIfNeeded();
						await this.#thumbDrawn(index);
					}
					// The dragged thumbnail at the top of the panel, the next one below
					// it: dropped on the lower half of the next one = after it. The mouse
					// is moved by hand, so that nothing scrolls the panel meanwhile.
					await thumb(from).evaluate((item) =>
						item.scrollIntoView({ block: "start", behavior: "instant" }),
					);
					const list = await page.locator("#thumbnail-list").boundingBox();
					const source = await thumb(from).boundingBox();
					const next = await thumb(from + 1).boundingBox();
					if (list === null || source === null || next === null) {
						throw new Error("Náhledy nejsou vidět.");
					}
					const y = Math.min(
						next.y + next.height - 3,
						list.y + list.height - 3,
					);
					if (y <= next.y + next.height / 2) {
						return `${from + 1}: náhledy se do panelu nevejdou`;
					}
					await page.mouse.move(source.x + 20, source.y + source.height / 2);
					await page.mouse.down();
					await page.mouse.move(source.x + 20, y, { steps: 8 });
					await page.mouse.up();
					const pages = [...this.#model.pages];
					pages.splice(from + 1, 0, ...pages.splice(from, 1));
					this.#model.edit(pages);
					return `${from + 1} za ${from + 2}`;
				},
			},
			{
				name: "vložit obrázky",
				weight: 3,
				possible: () => this.#model.pages.length < 14,
				run: async () => {
					const n = ++this.#counter;
					const photos: Array<{
						name: string;
						size: readonly [number, number];
						scan?: ScanWord;
					}> = [];
					for (let i = random.whole(1, 2) - 1; i >= 0; i--) {
						// Inserted by name (019): a…, b….
						const name = `${"ab"[photos.length]}-${n}.${random.pick(["jpg", "png"])}`;
						if (random.next() < 0.3) {
							const word = SCAN_WORDS[n % SCAN_WORDS.length] ?? "";
							const { bytes, scan } = await this.#scanPicture(
								name.endsWith(".png") ? "image/png" : "image/jpeg",
								word,
							);
							await seedFile(page, name, bytes);
							photos.push({ name, size: SCAN_SIZE, scan });
						} else {
							const size = random.pick(PHOTO_SIZES);
							await this.#seedPhoto(name, size);
							photos.push({ name, size });
						}
					}
					await setNextOpen(
						page,
						photos.map((photo) => photo.name),
					);
					const selected = await this.#select(randomIndex());
					await click("#insert-pages");
					await click('#insert-menu [data-action="insert-images"]');
					const dialog = page.locator("#images-dialog");
					const position = random.pick(["before", "after", "start", "end"]);
					// The page of a scan is the scan: its word is then easy to find.
					const mode = photos.some((photo) => photo.scan !== undefined)
						? "image"
						: random.pick(["a4", "image"] as const);
					await dialog.locator(`input[value="${position}"]`).check();
					await dialog.locator(`input[value="${mode}"]`).check();
					await dialog.locator("#images-confirm").click();
					const all = this.#model.pages;
					const at = {
						before: selected[0] ?? 0,
						after: (selected.at(-1) ?? 0) + 1,
						start: 0,
						end: all.length,
					}[position];
					this.#model.edit([
						...all.slice(0, at),
						...photos.map(({ size, scan }) => ({
							...photoPage(size, mode),
							...(scan === undefined ? {} : { scan }),
						})),
						...all.slice(at),
					]);
					return `${photos.map((p) => `${p.name} ${p.scan?.word ?? p.size.join("×")}`)} ${mode} ${position} ${selected.map((i) => i + 1)}`;
				},
			},
			{
				// Takes a few seconds, but mostly there is nothing to recognise: scans
				// are only in some walks' documents and in some inserted pictures.
				name: "rozpoznat text",
				weight: 20,
				possible: () => pagesWith(isReadableScan).length > 0,
				run: async () => {
					const readable = pagesWith(isReadableScan);
					const button = page.locator("#ocr-button");
					// The app looks for scans after every edit, when it has time.
					await expect(button).toHaveAttribute("aria-disabled", "false");
					await button.click();
					await expect(page.locator(".thumb[data-before]")).toHaveCount(0, {
						timeout: 90_000,
					});
					this.#model.edit(recognizedPages(this.#model.pages));
					const index = random.pick(readable);
					await this.#findScanWord(index);
					return `strany ${readable.map((i) => i + 1)}, hledat na straně ${index + 1}`;
				},
			},
			{
				name: "podepsat",
				weight: 3,
				run: async () => {
					const index = randomIndex();
					// Placing a signature turns the edit mode off (012).
					await this.#setEditing(false);
					await this.#showTexts(index);
					const at = await this.#freePlace(index);
					if (at === null) {
						return `strana ${index + 1}: není volné místo`;
					}
					const signature: ModelSignature = {
						id: ++this.#signatureCount,
						...(await this.#pagePart(index, at)),
					};
					await click("#sign-button");
					await page
						.locator("#signature-menu")
						.getByRole("menuitem", { name: SIGNATURE, exact: true })
						.click();
					await expect(page.locator("#viewer-container")).toHaveClass(
						/signature-placing/,
					);
					await page.mouse.move(at.x, at.y);
					await page.mouse.click(at.x, at.y);
					await expect(page.locator(".signature-frame:visible")).toBeVisible();
					this.#model.editPage(index, (item) => ({
						...item,
						images: item.images + 1,
						signatures: [...(item.signatures ?? []), signature],
					}));
					const remove = random.next() < 0.3;
					if (remove) {
						// The edit must be shown before the next one starts.
						await expect(page.locator(".thumb[data-before]")).toHaveCount(0);
						await this.#markShown();
						await page.keyboard.press("Delete");
						this.#removeSignature(index, signature);
					} else {
						await page.keyboard.press("Escape");
					}
					return `strana ${index + 1}${remove ? " a hned smazat" : ""}`;
				},
			},
			{
				// Later, after other edits — e.g. after rewriting a line on the same
				// page the signature couldn't be moved (code review 2026-12-21).
				name: "posunout podpis",
				weight: 3,
				possible: () => pagesWithSignatures().length > 0,
				run: async () => {
					const index = random.pick(pagesWithSignatures());
					const signature = random.pick(this.#model.editableSignatures(index));
					const grabbed = await this.#selectSignature(index, signature);
					if (grabbed === null) {
						return `strana ${index + 1}: podpis není vidět`;
					}
					const target = await this.#freePlace(index);
					if (
						target === null ||
						Math.hypot(target.x - grabbed.x, target.y - grabbed.y) < 10
					) {
						await page.keyboard.press("Escape");
						return `strana ${index + 1}: není kam`;
					}
					await page.mouse.move(grabbed.x, grabbed.y);
					await page.mouse.down();
					await page.mouse.move(target.x, target.y, { steps: 8 });
					await page.mouse.up();
					const moved = await this.#pagePart(index, target);
					this.#model.editPage(index, (item) => ({
						...item,
						signatures: (item.signatures ?? []).map((s) =>
							s.id === signature.id ? { ...s, ...moved } : s,
						),
					}));
					await expect(page.locator(".thumb[data-before]")).toHaveCount(0);
					await this.#expectSignatureFrameAt(target);
					await page.keyboard.press("Escape");
					return `strana ${index + 1}`;
				},
			},
			{
				name: "smazat podpis",
				weight: 2,
				possible: () => pagesWithSignatures().length > 0,
				run: async () => {
					const index = random.pick(pagesWithSignatures());
					const signature = random.pick(this.#model.editableSignatures(index));
					if ((await this.#selectSignature(index, signature)) === null) {
						return `strana ${index + 1}: podpis není vidět`;
					}
					await page.keyboard.press("Delete");
					this.#removeSignature(index, signature);
					return `strana ${index + 1}`;
				},
			},
			{
				name: "heslo",
				weight: 2,
				showsNothing: true,
				run: async () => {
					const current = this.#model.password;
					const remove = current !== null && random.next() < 0.5;
					const password = remove ? null : random.pick(PASSWORDS);
					await click("#more-button");
					await click("#password-button");
					const dialog = page.locator("#security-dialog");
					await expect(dialog).toBeVisible();
					if (password === null) {
						await dialog.locator("#security-remove").click();
					} else {
						await dialog.locator("#new-password").fill(password);
						await dialog.locator("#repeat-password").fill(password);
						await dialog.locator("#security-ok").click();
					}
					await expect(dialog).toBeHidden();
					this.#model.setPassword(password);
					return password === null
						? "odstranit"
						: current === null
							? "nastavit"
							: "změnit";
				},
			},
			{
				name: "vlastnosti dokumentu",
				weight: 2,
				run: async () => {
					const { title, producer } = this.#model.properties;
					await page.keyboard.press("Control+D");
					const dialog = page.locator("#properties-dialog");
					await expect(dialog).toBeVisible();
					const field = dialog.locator("#properties-title");
					await expect(field).toHaveValue(title ?? "");
					if (random.next() < 0.5) {
						const newTitle = `Název ${++this.#counter}`;
						await field.fill(newTitle);
						await field.press("Enter");
						await expect(dialog).toBeHidden();
						this.#model.setProperties({ title: newTitle, producer });
						return newTitle;
					}
					await dialog.locator("#properties-clean").click();
					const question = page.locator("#hidden-dialog");
					await expect(question).toBeVisible();
					if (title === null && !producer) {
						await expect(question.locator("#hidden-ok")).toBeHidden();
						await page.keyboard.press("Escape");
						await expect(question).toBeHidden();
						await page.keyboard.press("Escape");
						await expect(dialog).toBeHidden();
						return "není co odstranit";
					}
					await question.locator("#hidden-ok").click();
					await expect(dialog).toBeHidden();
					this.#model.setProperties({ title: null, producer: false });
					return "odstranit skryté údaje";
				},
			},
			{
				name: "kopie bez údajů",
				weight: 3,
				possible: () => pagesWith(hasText).length > 0,
				run: async () => {
					const index = random.pick(pagesWith(hasText));
					const text = random.pick(
						this.#model.pages[index]?.texts.flatMap(({ lines }) => lines) ?? [],
					);
					await click("#more-button");
					await click("#hide-data-button");
					// The panel ends the editing of the text.
					await expect(page.locator("#edit-text-button")).toHaveAttribute(
						"aria-pressed",
						"false",
					);
					this.#editing = false;
					const panel = page.locator("#hiding-panel");
					await panel.locator("#hiding-text").fill(text);
					await panel.locator('#hiding-kinds input[value="other"]').check();
					await panel.locator("#hiding-add").click();
					await expect(panel.locator("#hiding-list .hiding-item")).toHaveCount(
						1,
					);
					const black = random.whole(0, 1) === 1 && (await this.#blacken());
					// In the language the walk has chosen.
					await panel.locator("#hiding-list .hiding-open").click();
					const label = await panel.locator(".hiding-label").inputValue();
					expect(label).toMatch(/^\[(?:ÚDAJ|DATA) 1\]$/);
					await setNextSave(page, HIDDEN_COPY);
					await panel.locator("#hiding-save").click();
					await page.locator("#hiding-confirm").click();
					await expect(page.locator("#message-text")).toContainText(
						HIDDEN_COPY,
						{
							timeout: 30_000,
						},
					);
					await click("#message-close");
					await click("#hiding-close");
					await expect(panel).toBeHidden();
					// Spaces and capital letters don't matter in the search.
					const compared = (line: string): string =>
						line.replace(/\s/g, "").toLowerCase();
					await expectFile(
						(await readSimulatedFile(page, HIDDEN_COPY)) ?? new Uint8Array(),
						this.#model.pages.map((item) => ({
							...item,
							texts: [
								...item.texts.map((each) => ({
									...each,
									lines: each.lines.map((line) =>
										compared(line) === compared(text) ? label : line,
									),
								})),
								// The values become an ordinary text (027).
								...this.#valuesOf(item),
							],
							fields: [],
						})),
						null,
						{ title: null, producer: false },
						{},
					);
					return `strana ${index + 1}: „${text}“${black ? " a obdélník" : ""}`;
				},
			},
			{
				name: "rozdělit",
				weight: 2,
				run: async () => {
					const count = this.#model.pages.length;
					const way = random.pick(["each", "every", "ranges"] as const);
					const ranges: Array<[number, number]> =
						way === "each"
							? Array.from({ length: count }, (_, i): [number, number] => [
									i + 1,
									i + 1,
								])
							: way === "every"
								? everyN(count, random.whole(2, 3))
								: someRanges(count, random);
					await page.evaluate((folder) => {
						// A new empty folder: no questions about existing files.
						(
							window as unknown as {
								__testFs: { directories: Map<string, Map<string, Uint8Array>> };
							}
						).__testFs.directories.set(folder, new Map());
					}, SPLIT_FOLDER);
					await click("#more-button");
					await click("#split-button");
					const dialog = page.locator("#split-dialog");
					await dialog
						.locator(`input[name="split-mode"][value="${way}"]`)
						.check();
					if (way === "every") {
						await dialog
							.locator("#split-n")
							.fill(String((ranges[0]?.[1] ?? 1) - (ranges[0]?.[0] ?? 1) + 1));
					} else if (way === "ranges") {
						await dialog
							.locator("#split-ranges")
							.fill(ranges.map(([from, to]) => rangeText(from, to)).join(", "));
					}
					await dialog.locator("#split-confirm").click();
					const names = ranges.map(
						([from, to]) => `prochazka_${rangeText(from, to)}.pdf`,
					);
					await expect
						.poll(() => listDirectory(page, SPLIT_FOLDER))
						.toEqual([...new Set(names)].sort());
					for (const [i, [from, to]] of ranges.entries()) {
						const bytes = await readSimulatedFile(
							page,
							names[i] ?? "",
							SPLIT_FOLDER,
						);
						await expectFile(
							bytes ?? new Uint8Array(),
							this.#model.pages.slice(from - 1, to),
							this.#model.password,
							this.#model.properties,
							this.#model.values,
						);
					}
					return `${way}: ${ranges.map(([from, to]) => rangeText(from, to)).join(", ")}`;
				},
			},
			{
				name: "vyjmout stránky",
				weight: 2,
				run: async () => {
					const selected = await this.#select(randomIndex());
					const name = `vyjmuto-${++this.#counter}.pdf`;
					await setNextSave(page, name);
					await click("#extract-pages");
					await expect.poll(() => readSimulatedFile(page, name)).not.toBeNull();
					const bytes = await readSimulatedFile(page, name);
					await expectFile(
						bytes ?? new Uint8Array(),
						selected
							.map((i) => this.#model.pages[i])
							.filter((p) => p !== undefined),
						this.#model.password,
						this.#model.properties,
						this.#model.values,
					);
					return String(selected.map((i) => i + 1));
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
			// Form fields.
			{
				name: "vyplnit pole",
				weight: 6,
				// Only the field on the page changes, the document isn't loaded again.
				showsNothing: true,
				possible: () => pagesWith(hasFields).length > 0,
				run: async () => {
					const index = random.pick(pagesWith(hasFields));
					const field = random.pick(this.#model.pages[index]?.fields ?? []);
					await this.#goTo(index);
					// Any of its places; a page not drawn yet has no controls. One element
					// for all the steps: an earlier page drawn meanwhile may put another
					// place of the same field before it (walk 513026034).
					const control = await page
						.locator(".form-layer")
						.getByLabel(field.name, { exact: true })
						.first()
						.elementHandle();
					if (control === null) {
						throw new Error(`pole ${field.name} není na stránce`);
					}
					const old = this.#model.values[field.name] ?? "";
					if (field.kind === "check") {
						const value = old === "" ? TICKED : "";
						await control.press("Space");
						this.#model.fill(field.name, value);
						return `${field.name}: ${value === "" ? "ne" : "ano"}`;
					}
					const value = random.pick([
						`Hodnota ${++this.#counter}`,
						`Příliš žluťoučký ${++this.#counter}`,
						old === "" ? `X${++this.#counter}` : "",
					]);
					await control.fill(value);
					const way = random.pick(["Enter", "Escape", "jinam"] as const);
					if (way === "jinam") {
						await page.locator("#viewer-container").focus();
					} else {
						await control.press(way);
					}
					if (way !== "Escape") {
						this.#model.fill(field.name, value);
					}
					return `${field.name}: „${value}“ ${way}`;
				},
			},
			{
				name: "uzamčená kopie",
				weight: 3,
				possible: () => pagesWith(hasFields).length > 0,
				run: async () => {
					await setNextSave(page, LOCKED_COPY);
					await click("#more-button");
					await click("#locked-copy-button");
					await expect(page.locator("#message-text")).toContainText(
						LOCKED_COPY,
						{ timeout: 30_000 },
					);
					await click("#message-close");
					await expectFile(
						(await readSimulatedFile(page, LOCKED_COPY)) ?? new Uint8Array(),
						this.#model.pages.map((item) => ({
							...item,
							texts: [...item.texts, ...this.#valuesOf(item)],
							fields: [],
						})),
						this.#model.password,
						this.#model.properties,
						{},
					);
					return LOCKED_COPY;
				},
			},
			// Text.
			{
				name: "přepsat řádek",
				weight: 6,
				possible: () => pagesWith(hasText).length > 0,
				run: async () => {
					const index = random.pick(pagesWith(hasText));
					const texts = this.#model.pages[index]?.texts ?? [];
					const t = random.whole(0, texts.length - 1);
					const lines = texts[t]?.lines ?? [];
					const l = random.whole(0, lines.length - 1);
					const before = lines[l] ?? "";
					const after = random.pick([
						`Novy radek ${++this.#counter}`,
						`Nový řádek ${this.#counter} ščř`,
					]);
					await this.#setEditing(true);
					const at = await this.#lineOnScreen(index, before);
					// One line of an added text edited as a whole: with Alt.
					const text = texts[t];
					const alt = text !== undefined && isWhole(text);
					if (!alt && !(await this.#fitsOnPage(index, before, after))) {
						return `strana ${index + 1}: „${after}“ se na stránku nevejde`;
					}
					if (alt) {
						await page.keyboard.down("Alt");
					}
					await page.mouse.dblclick(at.x, at.y);
					if (alt) {
						await page.keyboard.up("Alt");
					}
					const field = page.locator(
						alt ? ".text-paragraph-editor" : ".text-line-editor",
					);
					await expect(field).toHaveValue(before);
					await this.#chooseWord(field);
					await this.#tryUnwritable(field, after, "Enter");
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
					const back = alt ? await this.#takeBackCutOff(index, [after]) : "";
					return `strana ${index + 1}: „${before}“ → „${after}“${back}`;
				},
			},
			{
				name: "přepsat odstavec",
				weight: 5,
				possible: () => pagesWith(hasParagraph).length > 0,
				run: async () => {
					const index = random.pick(pagesWith(hasParagraph));
					const before = this.#model.pages[index]?.paragraph ?? "";
					const [name = "", ...words] = before.split(" ");
					const change = random.whole(0, 2);
					const at = random.whole(0, words.length - 1);
					if (change === 0 && words.length > 20) {
						words.splice(at, random.whole(1, 5));
					} else if (change === 1 && words.length < 34) {
						const added = paragraphWords(random.whole(1, 5), ++this.#counter);
						words.splice(at, 0, ...added);
					} else {
						words.splice(at, 1, `č${++this.#counter}`);
					}
					const after = [name, ...words].join(" ");
					await this.#setEditing(true);
					const place = await this.#lineOnScreen(index, name);
					await page.mouse.dblclick(place.x, place.y);
					const field = page.locator(".text-paragraph-editor");
					await expect(field).toHaveValue(before);
					await this.#chooseWord(field);
					await this.#tryUnwritable(field, after, "Control+Enter");
					await field.fill(after);
					await field.press("Control+Enter");
					this.#model.editPage(index, (item) => ({
						...item,
						paragraph: after,
					}));
					return `strana ${index + 1}: „${after}“`;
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
					const field = page.locator(".text-add-editor");
					const typed = lines.join("\n");
					if (await this.#tryUnwritable(field, typed, "Control+Enter")) {
						await field.fill(typed);
					}
					await page.keyboard.press("Control+Enter");
					this.#model.editPage(index, (item) => ({
						...item,
						texts: [
							...item.texts,
							{ added: true, lines, turned: item.rotation !== 0 },
						],
					}));
					const back = await this.#takeBackCutOff(index, lines);
					return `strana ${index + 1}: „${lines.join("/")}“${back}`;
				},
			},
			{
				name: "přepsat přidaný text",
				weight: 4,
				possible: () => pagesWith(hasWhole).length > 0,
				run: async () => {
					const index = random.pick(pagesWith(hasWhole));
					const texts = this.#model.pages[index]?.texts ?? [];
					const t = random.pick(
						texts.flatMap((text, i) => (isWhole(text) ? [i] : [])),
					);
					const before = texts[t]?.lines ?? [];
					// Not more lines than before: they could lie over another text.
					const after = before.map((line) =>
						random.next() < 0.6 ? `Změna ${++this.#counter}` : line,
					);
					if (after.length > 1 && random.next() < 0.3) {
						after.splice(random.whole(0, after.length - 1), 1);
					}
					await this.#setEditing(true);
					const place = await this.#lineOnScreen(index, random.pick(before));
					await page.mouse.dblclick(place.x, place.y);
					const field = page.locator(".text-paragraph-editor");
					await expect(field).toHaveValue(before.join("\n"));
					await this.#chooseWord(field);
					await this.#tryUnwritable(field, after.join("\n"), "Control+Enter");
					await field.fill(after.join("\n"));
					await field.press("Control+Enter");
					// The same text isn't written: nothing is drawn again.
					if (after.join("\n") === before.join("\n")) {
						return `strana ${index + 1}: „${before.join("/")}“ beze změny`;
					}
					this.#model.editPage(index, (item) => ({
						...item,
						texts: item.texts.map((text, i) =>
							i === t ? { ...text, lines: after } : text,
						),
					}));
					const back = await this.#takeBackCutOff(index, after);
					return `strana ${index + 1}: „${before.join("/")}“ → „${after.join("/")}“${back}`;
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
					const lines = this.#model.pages[index]?.texts[t]?.lines ?? [];
					const back = await this.#takeBackCutOff(index, lines);
					return `strana ${index + 1}: text ${t + 1}${back}`;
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
					return this.#takeBackRedone();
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
				name: "jiná záložka",
				weight: 4,
				run: () => this.#visitOther(),
			},
			{
				name: "uložit a znovu otevřít",
				weight: 2,
				run: async () => {
					await this.#saveAndCheck();
					await page.keyboard.press("Control+W");
					await expect(page.locator(`.tab-name[title="${FILE}"]`)).toHaveCount(
						0,
					);
					await this.#openFile();
					// After opening, signatures are part of the page (012).
					this.#model = new DocumentModel(
						this.#model.pages.map((item) => ({ ...item, signatures: [] })),
						this.#model.password,
						this.#model.properties,
						this.#model.values,
					);
					return "";
				},
			},
		];
	}

	async #openFile(): Promise<void> {
		await setNextOpen(this.#page, [FILE]);
		await this.#markShown();
		await this.#page.locator("#open-button").click();
		const password = this.#model.password;
		if (password !== null) {
			await this.#page.locator("#password-input").fill(password);
			await this.#page.locator("#password-input").press("Enter");
		}
		await expect(this.#page.locator(".thumb")).not.toHaveCount(0);
		await expect(this.#page.locator(".thumb[data-before]")).toHaveCount(0);
		// Opening starts at the first page, fitted to the width, without editing.
		await expect(this.#page.locator("#page-input")).toHaveValue("1");
		await expect(this.#page.locator("#undo-button")).toBeDisabled();
		this.#editing = false;
		this.#fitsWidth = true;
	}

	async #openOther(): Promise<void> {
		const page = this.#page;
		await seedFile(page, OTHER, await numberedPdf(OTHER_PAGES));
		await setNextOpen(page, [OTHER]);
		await page.locator("#open-button").click();
		await expect(page).toHaveTitle(`${OTHER} – Pentimento PDF`);
		await expect(page.locator(".thumb")).toHaveCount(OTHER_PAGES);
		this.#otherTurns = 0;
	}

	/**
	 * Goes to another document and back (015): each of them has to stay as it
	 * was left. The check of the walk after the step looks at the main one.
	 */
	async #visitOther(): Promise<string> {
		const page = this.#page;
		const { keyboard } = page;
		const tab = (name: string) => page.locator(`.tab-name[title="${name}"]`);
		const done: string[] = [];
		const viewer = page.locator("#viewer-container");
		const place = () => viewer.evaluate((each) => each.scrollTop);
		const before = await place();
		if ((await tab(OTHER).count()) === 0) {
			await this.#openOther();
			done.push("otevřít");
		} else if (this.#random.pick([true, false])) {
			await keyboard.press("Control+Tab");
		} else {
			await tab(OTHER).click();
		}
		const isDirty = () => this.#otherTurns > 0;
		const title = () => `${isDirty() ? "*" : ""}${OTHER} – Pentimento PDF`;
		const ratio = () =>
			page
				.locator("#viewer .page")
				.first()
				.evaluate((each) => each.clientHeight / each.clientWidth);
		const expectTurned = () =>
			expect
				.poll(async () => (await ratio()) > 1)
				.toBe(this.#otherTurns % 2 === 0);
		await expect(page).toHaveTitle(title());
		await expect(page.locator(".thumb")).toHaveCount(OTHER_PAGES);
		await expectTurned();
		if (this.#random.pick([true, false])) {
			await page.locator('.thumb[data-index="0"]').click();
			await page.locator("#rotate-right").click();
			this.#otherTurns++;
			await expect(page).toHaveTitle(title());
			await expectTurned();
			done.push("otočit");
		}
		if (this.#random.pick([true, false, false])) {
			// From the other one or from the main one; the user ends in the main one.
			if (this.#random.pick([true, false])) {
				await tab(FILE).click();
				await page
					.locator(".tab", { has: tab(OTHER) })
					.locator(".tab-close")
					.click();
			} else {
				await keyboard.press("Control+W");
			}
			if (isDirty()) {
				await expect(page.locator("#choice-text")).toContainText(OTHER);
				// Save, Don't save, Cancel: in any language.
				await page.locator("#choice-buttons button").nth(1).click();
			}
			await expect(tab(OTHER)).toHaveCount(0);
			done.push("zavřít");
		} else if (this.#random.pick([true, false])) {
			await keyboard.press("Control+Shift+Tab");
		} else {
			await tab(FILE).click();
		}
		await expect(page).toHaveTitle(new RegExp(`^\\*?${FILE} `));
		expect(await place(), "místo v dokumentu po návratu").toBe(before);
		return done.join(", ");
	}

	/** A signature ready in the app's storage, as if added earlier (012). */
	async #prepareSignature(): Promise<void> {
		await this.#page.evaluate(async (name) => {
			const canvas = new OffscreenCanvas(600, 300);
			const context = canvas.getContext("2d");
			if (context === null) {
				throw new Error("No 2D canvas.");
			}
			context.strokeStyle = "#1a2a8a";
			context.lineWidth = 6;
			context.beginPath();
			context.moveTo(100, 200);
			context.bezierCurveTo(180, 40, 260, 260, 340, 120);
			context.bezierCurveTo(400, 60, 460, 220, 500, 150);
			context.stroke();
			const png = new Uint8Array(
				await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer(),
			);
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open("pentimento-pdf", 1);
				request.onupgradeneeded = () =>
					request.result.createObjectStore("signatures", { keyPath: "id" });
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const transaction = db.transaction("signatures", "readwrite");
			transaction
				.objectStore("signatures")
				.put({ id: "walk", name, png, width: 600, height: 300, created: 0 });
			await new Promise((resolve) => {
				transaction.oncomplete = resolve;
			});
			db.close();
		}, SIGNATURE);
	}

	/** A photo (JPG or PNG by the name) in the simulated disk: red top, blue bottom. */
	async #seedPhoto(
		name: string,
		[width, height]: readonly [number, number],
	): Promise<void> {
		const type = name.endsWith(".png") ? "image/png" : "image/jpeg";
		const bytes = await this.#page.evaluate(
			async ({ width, height, type }) => {
				const canvas = new OffscreenCanvas(width, height);
				const context = canvas.getContext("2d", { alpha: false });
				if (context === null) {
					throw new Error("No 2D canvas.");
				}
				context.fillStyle = "#cc2222";
				context.fillRect(0, 0, width, height / 2);
				context.fillStyle = "#2244cc";
				context.fillRect(0, height / 2, width, height / 2);
				const blob = await canvas.convertToBlob({ type, quality: 0.9 });
				return [...new Uint8Array(await blob.arrayBuffer())];
			},
			{ width, height, type },
		);
		await seedFile(this.#page, name, Uint8Array.from(bytes));
	}

	/** A picture of a text with one big word and two smaller lines (008). */
	async #scanPicture(
		type: "image/png" | "image/jpeg",
		word: string,
	): Promise<{ bytes: Uint8Array; scan: ScanWord }> {
		const [width, height] = SCAN_SIZE;
		const { bytes, x, y } = await this.#page.evaluate(
			async ({ width, height, type, word }) => {
				const canvas = new OffscreenCanvas(width, height);
				const context = canvas.getContext("2d", { alpha: false });
				if (context === null) {
					throw new Error("No 2D canvas.");
				}
				context.fillStyle = "#ffffff";
				context.fillRect(0, 0, width, height);
				context.fillStyle = "#111111";
				context.font = "32px Arial";
				context.fillText("Doklad o zaplacení", 60, 80);
				context.fillText("Celkem 1250 Kč", 60, 340);
				context.font = "64px Arial";
				context.fillText(word, 60, 210);
				const middle = 60 + context.measureText(word).width / 2;
				const blob = await canvas.convertToBlob({ type, quality: 0.92 });
				return {
					bytes: [...new Uint8Array(await blob.arrayBuffer())],
					x: middle / width,
					// The middle of the capital letters above the baseline.
					y: (210 - 64 * 0.36) / height,
				};
			},
			{ width, height, type, word },
		);
		return { bytes: Uint8Array.from(bytes), scan: { word, x, y } };
	}

	/** Search finds the recognised word at the place where the scan shows it. */
	async #findScanWord(index: number): Promise<void> {
		const page = this.#page;
		const scan = this.#model.pages[index]?.scan;
		if (scan === undefined) {
			throw new Error(`Strana ${index + 1} není sken.`);
		}
		await this.#goTo(index);
		await this.#closeMessage();
		await page.keyboard.press("Control+F");
		await page.locator("#find-input").fill(scan.word);
		await expect(page.locator("#find-result")).toHaveText(/\D[1-9]\d*$/);
		await page.keyboard.press("Escape");
		await this.#goTo(index);
		const span = page
			.locator(`.page[data-page-number="${index + 1}"] .textLayer span`)
			.filter({ hasText: scan.word })
			.first();
		await expect(span, `rozpoznané slovo „${scan.word}“`).toBeAttached();
		const box = await span.boundingBox();
		if (box === null) {
			throw new Error(`Slovo „${scan.word}“ není na stránce.`);
		}
		const middle = await this.#pagePart(index, {
			x: box.x + box.width / 2,
			y: box.y + box.height / 2,
		});
		expect(Math.abs(middle.x - scan.x), "slovo vodorovně").toBeLessThan(0.04);
		expect(Math.abs(middle.y - scan.y), "slovo svisle").toBeLessThan(0.05);
	}

	/** A double click in the open field changes nothing but the selection. */
	async #chooseWord(field: Locator): Promise<void> {
		if (this.#random.next() >= 0.3) {
			return;
		}
		const text = await field.inputValue();
		await field.dblclick();
		await expect(field).toBeFocused();
		await expect(field).toHaveValue(text);
	}

	/**
	 * Now and then the text has a character no font has: the document mustn't
	 * change and the field comes back with the text (finding Z-062).
	 */
	async #tryUnwritable(
		field: Locator,
		text: string,
		confirm: string,
	): Promise<boolean> {
		if (this.#random.next() >= 0.15) {
			return false;
		}
		const typed = `${text} ${this.#random.pick(["→", "✓", "😀"])}`;
		await field.fill(typed);
		await field.press(confirm);
		const notice = this.#page
			.locator("#message:visible")
			.getByText(/zapsat neumí|can't write these characters/);
		await expect(notice).toBeVisible();
		await expect(field).toBeFocused();
		await expect(field).toHaveValue(typed);
		return true;
	}

	/**
	 * A text in a large font may run off the page: the app says so and the user
	 * takes it back. Outside the page it can't be seen or found (finding Z-040).
	 */
	async #takeBackCutOff(
		index: number,
		lines: readonly string[],
	): Promise<string> {
		const changed = this.#page.locator(".thumb[data-before]");
		await expect(changed).toHaveCount(0);
		await this.#goTo(index);
		const notice = this.#page
			.locator("#message:visible")
			// In the language the walk has chosen (walk 632621005).
			.getByText(/je mimo stránku|is outside the page/);
		// Either the whole text is there, or the app says it isn't.
		let whole = false;
		await expect(async () => {
			const found = await Promise.all(
				lines.map((line) => this.#lineSpan(index, line).count()),
			);
			whole = !found.includes(0);
			expect(whole || (await notice.count()) > 0).toBe(true);
		}).toPass({ timeout: 5000 });
		if (whole) {
			return "";
		}
		this.#cutOff = this.#model.pages;
		return this.#takeBack();
	}

	/** Redo brings back a text cut off by the page edge: it's taken back again. */
	async #takeBackRedone(): Promise<string> {
		return this.#model.pages === this.#cutOff ? this.#takeBack() : "";
	}

	async #takeBack(): Promise<string> {
		const changed = this.#page.locator(".thumb[data-before]");
		await expect(changed).toHaveCount(0);
		await this.#markShown();
		await this.#undo();
		await expect(changed).toHaveCount(0);
		return " přes okraj stránky, vráceno";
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
		const paragraph = this.#model.pages[index]?.paragraph?.split(" ")[0];
		if (paragraph !== undefined) {
			await expect(this.#lineSpan(index, paragraph)).toBeAttached();
		}
	}

	/** The line; for the first word of a paragraph the row starting with it. */
	#lineSpan(index: number, line: string): Locator {
		const layer = this.#page.locator(
			`.page[data-page-number="${index + 1}"] .textLayer`,
		);
		return (
			line.startsWith("Odstavec")
				? layer.locator("span").filter({ hasText: line })
				: layer.getByText(line, { exact: true })
		).first();
	}

	/**
	 * Closes the notice in the corner, if there is one. Looking and closing are one
	 * step in the page: a notice disappears by itself after a while, and between
	 * two steps of the test it could be gone (walk 3, 2026-12-22).
	 */
	async #closeMessage(): Promise<void> {
		await this.#page.evaluate(() => {
			if (document.getElementById("message")?.hidden === false) {
				document.getElementById("message-close")?.click();
			}
		});
	}

	/** Scrolls a line of text into the window; returns its middle. */
	async #lineOnScreen(
		index: number,
		line: string,
	): Promise<{ x: number; y: number }> {
		await this.#showTexts(index);
		const span = this.#lineSpan(index, line);
		// Into the middle of the document view (at the edge it could be half under
		// the toolbar). The view itself is moved: scrollIntoView doesn't move it
		// sideways for a line of the text layer. For a moment after a change of the
		// zoom the texts have no size (walk 105, 2026-12-28).
		await expect
			.poll(() =>
				span.evaluate((element) => {
					const view = document.getElementById("viewer-container");
					const line = element.getBoundingClientRect();
					if (view === null || line.width === 0) {
						return false;
					}
					const area = view.getBoundingClientRect();
					view.scrollLeft +=
						line.left + line.width / 2 - (area.left + area.width / 2);
					view.scrollTop +=
						line.top + line.height / 2 - (area.top + area.height / 2);
					return true;
				}),
			)
			.toBe(true);
		// A notice in the corner may cover the line; a user would close it.
		await this.#closeMessage();
		const box = await span.boundingBox();
		if (box === null) {
			throw new Error(`Řádek „${line}“ není na obrazovce.`);
		}
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	}

	/**
	 * Is there room on the page for `text` in place of `line`? The app writes a
	 * longer one whole, but pdf.js doesn't return letters beyond the page edge,
	 * so the saved file couldn't be checked (walk 365057019, 2026-12-23).
	 */
	async #fitsOnPage(
		index: number,
		line: string,
		text: string,
	): Promise<boolean> {
		const span = await this.#lineSpan(index, line).boundingBox();
		const page = await this.#page
			.locator(`.page[data-page-number="${index + 1}"] .canvasWrapper`)
			.boundingBox();
		if (span === null || page === null) {
			throw new Error(`Řádek „${line}“ není na obrazovce.`);
		}
		// The text runs in the direction the page is turned to.
		const rotation = this.#model.pages[index]?.rotation ?? 0;
		const [long, room] =
			rotation === 90
				? [span.height, page.y + page.height - span.y]
				: rotation === 180
					? [span.width, span.x + span.width - page.x]
					: rotation === 270
						? [span.height, span.y + span.height - page.y]
						: [span.width, page.x + page.width - span.x];
		// Letters aren't equally wide, so a reserve.
		return (long / line.length) * text.length * 1.3 < room;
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

	/** A point on the screen as a part of the page as shown (from the top left). */
	async #pagePart(
		index: number,
		point: { x: number; y: number },
	): Promise<{ x: number; y: number }> {
		const box = await this.#page
			.locator(`.page[data-page-number="${index + 1}"] .canvasWrapper`)
			.boundingBox();
		if (box === null) {
			throw new Error(`Strana ${index + 1} není vidět.`);
		}
		return {
			x: (point.x - box.x) / box.width,
			y: (point.y - box.y) / box.height,
		};
	}

	#removeSignature(index: number, signature: ModelSignature): void {
		this.#model.editPage(index, (item) => ({
			...item,
			images: item.images - 1,
			signatures: (item.signatures ?? []).filter((s) => s.id !== signature.id),
		}));
	}

	/**
	 * Selects a signature of the model by a click on it (outside the edit mode)
	 * and checks the app selected that one; returns the middle of its frame.
	 * null = its place can't be shown on the screen.
	 */
	async #selectSignature(
		index: number,
		signature: ModelSignature,
	): Promise<{ x: number; y: number } | null> {
		await this.#setEditing(false);
		await this.#showTexts(index);
		await this.#closeMessage();
		const point = await this.#page.evaluate(
			([number, x, y]) => {
				const view = document.getElementById("viewer-container");
				const page = document.querySelector(
					`.page[data-page-number="${number}"]`,
				);
				const wrapper = page?.querySelector(".canvasWrapper");
				if (view === null || page == null || wrapper == null) {
					return null;
				}
				// Into the middle of the document view (as #lineOnScreen).
				const before = wrapper.getBoundingClientRect();
				const area = view.getBoundingClientRect();
				view.scrollLeft +=
					before.left + x * before.width - (area.left + area.width / 2);
				view.scrollTop +=
					before.top + y * before.height - (area.top + area.height / 2);
				const box = wrapper.getBoundingClientRect();
				const at = { x: box.left + x * box.width, y: box.top + y * box.height };
				const top = document.elementFromPoint(at.x, at.y);
				return top !== null && page.contains(top) ? at : null;
			},
			[index + 1, signature.x, signature.y] as const,
		);
		if (point === null) {
			return null;
		}
		await this.#page.mouse.click(point.x, point.y);
		const frame = this.#page.locator(".signature-frame:visible");
		await expect(frame).toBeVisible();
		const box = await frame.boundingBox();
		if (box === null) {
			throw new Error("Rámeček podpisu není vidět.");
		}
		expect(
			point.x >= box.x &&
				point.x <= box.x + box.width &&
				point.y >= box.y &&
				point.y <= box.y + box.height,
			"aplikace vybrala podpis z modelu",
		).toBe(true);
		return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	}

	/** The selected signature's frame is around the point (after a move). */
	async #expectSignatureFrameAt(point: {
		x: number;
		y: number;
	}): Promise<void> {
		const frame = this.#page.locator(".signature-frame:visible");
		await expect(async () => {
			const box = await frame.boundingBox();
			expect(
				box !== null &&
					point.x >= box.x &&
					point.x <= box.x + box.width &&
					point.y >= box.y &&
					point.y <= box.y + box.height,
				"podpis je na novém místě",
			).toBe(true);
		}).toPass({ timeout: 5000 });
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
			const taken = [
				...page.querySelectorAll(".textLayer span"),
				...document.querySelectorAll(".form-field"),
			].map((s) => s.getBoundingClientRect());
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
