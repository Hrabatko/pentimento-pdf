// Spec 026 – filling in forms on the page.
import {
	PDFArray,
	PDFBool,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	type PDFObject,
	PDFString,
} from "@cantoo/pdf-lib";
import { annotationRefs } from "../../src/core/form-fields.ts";
import { fieldName } from "../../src/core/forms/field-dicts.ts";
import { prepareForEditing } from "../../src/core/pdf-editing.ts";
import { DATA_FILES, TEST_PASSWORD } from "../data/test-data.ts";
import {
	FILLABLE,
	type FillableOptions,
	fillableForm,
	RAN,
} from "../support/fillable-form.ts";
import { foundIn } from "../support/whole-file.ts";
import { expectSameInWindows } from "../support/windows-reader.ts";
import {
	fsState,
	readSimulatedFile,
	seedFile,
	setNextOpen,
	setNextSave,
} from "./fs-mock.ts";
import {
	asksWhenClosing,
	expectOpened,
	gotoApp,
	openBytes,
	openViaPicker,
} from "./helpers.ts";
import { expect, type Locator, type Page, test } from "./test.ts";

const FILE = DATA_FILES.fillable;
const CZECH = "Žluťoučký kůň Příšerně";
/** pdf-lib would draw the values itself. */
const AS_IS = { updateFieldAppearances: false };

const field = (page: Page, { label }: { label: string }) =>
	page.locator(".form-layer").getByLabel(label, { exact: true });
const box = (page: Page, of: { label: string }) =>
	page.locator(".form-field", {
		has: page.getByLabel(of.label, { exact: true }),
	});
const picture = (page: Page, of: { label: string }) =>
	box(page, of).locator(".form-picture");
const radio = (page: Page, state: string) =>
	page.locator(".form-layer").getByLabel(`doprava: ${state}`);
const message = (page: Page) => page.locator("#message");
const undo = (page: Page) => page.locator("#undo-button");

/** A signature drawn by the test, not a real one. */
async function addSignature(page: Page, name: string): Promise<void> {
	const drawn = await page.evaluate(() => {
		const canvas = document.createElement("canvas");
		[canvas.width, canvas.height] = [400, 200];
		const context = canvas.getContext("2d");
		if (context !== null) {
			context.lineWidth = 12;
			context.strokeRect(40, 40, 320, 120);
		}
		return canvas.toDataURL("image/png").split(",")[1] ?? "";
	});
	await seedFile(page, "podpis.png", Buffer.from(drawn, "base64"));
	await setNextOpen(page, ["podpis.png"]);
	await page.getByRole("button", { name: "Podepsat" }).click();
	const dialog = page.getByRole("dialog", { name: "Přidat podpis" });
	await dialog.getByRole("button", { name: "Vybrat obrázek…" }).click();
	await expect(dialog.getByRole("img")).toBeVisible();
	await dialog.getByLabel("Název").fill(name);
	await dialog.getByRole("button", { name: "Uložit podpis" }).click();
	await expect(dialog).toBeHidden();
}

async function openForm(
	page: Page,
	options: FillableOptions = {},
): Promise<void> {
	await gotoApp(page);
	// Made here: the file in tests/data is for trying it by hand, so it may be
	// filled in or open in another program.
	await openBytes(page, FILE, await (await fillableForm(options)).save(AS_IS));
	await expectOpened(page, FILE, 2);
	await expect(field(page, FILLABLE.name)).toBeEnabled();
}

/** Values in the saved file by the names of the fields. */
async function savedValues(
	page: Page,
	name: string = FILE,
): Promise<Record<string, unknown>> {
	await page.keyboard.press("Control+S");
	await expect(page).toHaveTitle(`${name} – Pentimento PDF`);
	return valuesIn((await readSimulatedFile(page, name)) ?? new Uint8Array());
}

const plain = (value: PDFObject | undefined): unknown =>
	value instanceof PDFString || value instanceof PDFHexString
		? value.decodeText()
		: value instanceof PDFName
			? value.decodeText()
			: value instanceof PDFArray
				? value.asArray().map(plain)
				: undefined;

async function valuesIn(bytes: Uint8Array): Promise<Record<string, unknown>> {
	const doc = await PDFDocument.load(bytes);
	const values: Record<string, unknown> = {};
	for (const page of doc.getPages()) {
		for (const ref of annotationRefs(page)) {
			const widget = doc.context.lookup(ref, PDFDict);
			const parent = widget.lookup(PDFName.of("Parent"));
			const holder = parent instanceof PDFDict ? parent : widget;
			const value = plain(holder.lookup(PDFName.of("V")));
			if (value !== undefined && value !== "Off") {
				values[fieldName(widget)] = value;
			}
		}
	}
	return values;
}

/** 0 = white, 1 = black. */
const darkness = (page: Page, image: Buffer): Promise<number> =>
	page.evaluate(async (png) => {
		const loaded = new Image();
		loaded.src = `data:image/png;base64,${png}`;
		await loaded.decode();
		const canvas = new OffscreenCanvas(loaded.width, loaded.height);
		const context = canvas.getContext("2d");
		context?.drawImage(loaded, 0, 0);
		const { data } = context?.getImageData(
			0,
			0,
			loaded.width,
			loaded.height,
		) ?? { data: [] };
		const reds = [...data].filter((_, i) => i % 4 === 0);
		return 1 - reds.reduce((sum, red) => sum + red, 0) / reds.length / 255;
	}, image.toString("base64"));

/** The middle of the blue band of the chosen item, from the top of the box. */
async function chosenRow(page: Page, of: { label: string }): Promise<number> {
	const image = await box(page, of).screenshot();
	return page.evaluate(async (png) => {
		const loaded = new Image();
		loaded.src = `data:image/png;base64,${png}`;
		await loaded.decode();
		const canvas = new OffscreenCanvas(loaded.width, loaded.height);
		const context = canvas.getContext("2d");
		context?.drawImage(loaded, 0, 0);
		// On the right, where there are no letters; without the frame.
		const x = loaded.width - 20;
		const found: number[] = [];
		for (let y = 3; y < loaded.height - 3; y++) {
			const [red = 0, , blue = 0] =
				context?.getImageData(x, y, 1, 1).data ?? [];
			if (blue - red > 60) {
				found.push(y);
			}
		}
		return ((found.at(0) ?? -99) + (found.at(-1) ?? -99) + 1) / 2;
	}, image.toString("base64"));
}

/** The share of the box that isn't white, in the page and over it. */
const ink = (page: Page, of: { label: string }): Promise<number> =>
	inkIn(page, box(page, of));

async function inkIn(page: Page, area: Locator): Promise<number> {
	const image = await area.screenshot();
	return page.evaluate(async (png) => {
		const loaded = new Image();
		loaded.src = `data:image/png;base64,${png}`;
		await loaded.decode();
		const canvas = new OffscreenCanvas(loaded.width, loaded.height);
		const context = canvas.getContext("2d");
		context?.drawImage(loaded, 0, 0);
		const { data } = context?.getImageData(
			4,
			4,
			loaded.width - 8,
			loaded.height - 8,
		) ?? { data: [] };
		let dark = 0;
		for (let i = 0; i < data.length; i += 4) {
			dark += Number(data[i] ?? 255) < 128 ? 1 : 0;
		}
		return dark / (data.length / 4);
	}, image.toString("base64"));
}

test.describe("vyplnění (026)", () => {
	test("kliknutí a psaní; Enter nebo kliknutí jinam potvrdí, Esc vrátí", async ({
		page,
	}) => {
		await openForm(page);
		await box(page, FILLABLE.name).click();
		await page.keyboard.type(CZECH);
		await page.keyboard.press("Enter");
		await expect(field(page, FILLABLE.name)).not.toBeFocused();
		await expect(picture(page, FILLABLE.name)).toBeVisible();
		await expect(page).toHaveTitle(`*${FILE} – Pentimento PDF`);

		await box(page, FILLABLE.amount).click();
		await page.keyboard.type("1 250,00");
		await page.locator('.page[data-page-number="1"]').click({
			position: { x: 20, y: 20 },
		});
		await expect(picture(page, FILLABLE.amount)).toBeVisible();

		await box(page, FILLABLE.name).click();
		await page.keyboard.type(" a něco navíc");
		await page.keyboard.press("Escape");
		await expect(field(page, FILLABLE.name)).toHaveValue(CZECH);
		await expect(field(page, FILLABLE.name)).not.toBeFocused();
		expect(await savedValues(page)).toMatchObject({
			jmeno: CZECH,
			castka: "1 250,00",
		});
	});

	test("víceřádkové pole: Enter začne nový řádek, dlouhý text se zalomí", async ({
		page,
	}) => {
		await openForm(page);
		await box(page, FILLABLE.note).click();
		await page.keyboard.type("Dodání do 14 dnů, prosím zavolat předem.");
		await page.keyboard.press("Enter");
		await page.keyboard.type("Druhý řádek");
		await expect(field(page, FILLABLE.note)).toBeFocused();
		await expect(field(page, FILLABLE.note)).toHaveValue(
			"Dodání do 14 dnů, prosím zavolat předem.\nDruhý řádek",
		);
		// One line would have about a half of the ink.
		await box(page, FILLABLE.name).click();
		await expect(picture(page, FILLABLE.note)).toBeVisible();
		expect((await savedValues(page))["poznamka"]).toBe(
			"Dodání do 14 dnů, prosím zavolat předem.\rDruhý řádek",
		);
	});

	test("políčko a přepínač se změní jedním kliknutím, ve skupině je vybraný jeden", async ({
		page,
	}) => {
		await openForm(page);
		await box(page, FILLABLE.consent).click();
		await expect(field(page, FILLABLE.consent)).toBeChecked();
		await expect.poll(() => ink(page, FILLABLE.consent)).toBeGreaterThan(0.05);
		// A box whose file has no picture of the mark.
		await box(page, FILLABLE.plainCheck).click();
		await expect
			.poll(() => ink(page, FILLABLE.plainCheck))
			.toBeGreaterThan(0.05);
		await radio(page, "posta").click();
		await radio(page, "osobne").click();
		await expect(radio(page, "osobne")).toBeChecked();
		await expect(radio(page, "posta")).not.toBeChecked();
		// The form doesn't allow a group with nothing chosen.
		await radio(page, "osobne").click();
		await expect(radio(page, "osobne")).toBeChecked();
		expect(await savedValues(page)).toEqual({
			souhlas: "Ano",
			novinky: "Yes",
			doprava: "osobne",
			smlouva: "2026-001",
			// Calculated after every change, as in Acrobat.
			celkem: "0",
		});
		await box(page, FILLABLE.consent).click();
		await expect(field(page, FILLABLE.consent)).not.toBeChecked();
		await expect.poll(() => ink(page, FILLABLE.consent)).toBeLessThan(0.01);
		expect(await savedValues(page)).not.toHaveProperty("souhlas");
	});

	test("seznamy: položka, vlastní hodnota a víc položek", async ({ page }) => {
		await openForm(page);
		await field(page, FILLABLE.city).selectOption("Brno");
		await expect(picture(page, FILLABLE.city)).toBeVisible();

		// From the list by the mouse, then a value of one's own.
		await box(page, FILLABLE.colour).click();
		await box(page, FILLABLE.colour)
			.getByRole("button", { name: "Otevřít seznam" })
			.click();
		await page.getByRole("option", { name: "modrá" }).click();
		await expect(field(page, FILLABLE.colour)).toHaveValue("modrá");
		await expect(picture(page, FILLABLE.colour)).toBeVisible();
		await box(page, FILLABLE.colour).click();
		await field(page, FILLABLE.colour).fill("žlutozelená");
		await page.keyboard.press("Enter");

		await field(page, FILLABLE.days).selectOption(["ut", "ct"]);
		await expect(picture(page, FILLABLE.days)).toBeVisible();
		expect(await savedValues(page)).toMatchObject({
			mesto: "Brno",
			barva: "žlutozelená",
			dny: ["ut", "ct"],
		});
	});

	test("seznam: řádky jsou při vybírání tam, kde na stránce, a klikne se na ten, který je vidět", async ({
		page,
	}) => {
		await openForm(page);
		const list = field(page, FILLABLE.days);
		const leave = () => field(page, FILLABLE.name).focus();
		const at = await list.boundingBox();
		const [left, top] = [at?.x ?? 0, at?.y ?? 0];
		const rows = new Map<string, number>();
		for (const [value] of FILLABLE.days.options) {
			await list.selectOption(value);
			await list.focus();
			const chosen = await chosenRow(page, FILLABLE.days);
			await leave();
			await expect(picture(page, FILLABLE.days)).toBeVisible();
			await page.mouse.move(left - 50, top);
			await expect
				.poll(async () =>
					Math.abs((await chosenRow(page, FILLABLE.days)) - chosen),
				)
				.toBeLessThan(1.5);
			rows.set(value, await chosenRow(page, FILLABLE.days));
		}
		// All four fit in, so each has a place of its own.
		expect([...rows.values()]).toEqual(
			[...new Set(rows.values())].sort((a, b) => a - b),
		);
		for (const [value, y] of [...rows].reverse()) {
			await page.mouse.click(left + 40, top + y);
			await expect(list).toHaveValues([value]);
			expect(Math.abs((await chosenRow(page, FILLABLE.days)) - y)).toBeLessThan(
				1.5,
			);
			await leave();
		}
	});

	test("dlouhý seznam: kolečkem dolů, kliknutí vybere položku pod myší a zůstane vidět", async ({
		page,
	}) => {
		const doc = await fillableForm();
		const list = annotationRefs(doc.getPage(0))
			.map((ref) => doc.context.lookup(ref, PDFDict))
			.find((widget) => fieldName(widget) === "dny");
		const items = Array.from({ length: 12 }, (_, i) => `Položka ${i + 1}`);
		list?.set(
			PDFName.of("Opt"),
			doc.context.obj(items.map((item) => PDFHexString.fromText(item))),
		);
		await gotoApp(page);
		await openBytes(page, "dlouhy-seznam.pdf", await doc.save(AS_IS));
		await expectOpened(page, "dlouhy-seznam.pdf", 2);
		const days = field(page, FILLABLE.days);
		await expect(days).toBeEnabled();
		const at = await days.boundingBox();
		const [left, top, height] = [at?.x ?? 0, at?.y ?? 0, at?.height ?? 0];
		await page.mouse.move(left + 40, top + height / 2);
		await page.mouse.wheel(0, 2000);
		const scrolled = () => days.evaluate((element) => element.scrollTop);
		await expect.poll(scrolled).toBeGreaterThan(100);
		await page.mouse.click(left + 40, top + height - 8);
		await expect(days).toHaveValues(["Položka 12"]);

		await field(page, FILLABLE.name).focus();
		await page.mouse.move(left - 50, top);
		const row = () => chosenRow(page, FILLABLE.days);
		await expect.poll(row).toBeGreaterThan(height / 2);
		// The mouse over it doesn't move the rows, so the click hits the same one.
		const y = await row();
		await page.mouse.move(left + 40, top + y);
		expect(Math.abs((await row()) - y)).toBeLessThan(2);
		await page.mouse.click(left + 40, top + y - 18);
		await expect(days).toHaveValues(["Položka 11"]);
	});

	test("přepínač, ke kterému formulář nemá obrázek, ukáže tečku hned po kliknutí", async ({
		page,
	}) => {
		const doc = await fillableForm();
		for (const ref of annotationRefs(doc.getPage(0))) {
			const widget = doc.context.lookup(ref, PDFDict);
			if (widget.has(PDFName.of("Parent"))) {
				widget.delete(PDFName.of("AP"));
			}
		}
		await gotoApp(page);
		await openBytes(page, "bez-obrazku.pdf", await doc.save(AS_IS));
		await expectOpened(page, "bez-obrazku.pdf", 2);
		const radios = page.locator(".form-layer input[type=radio]");
		await expect(radios).toHaveCount(2);
		const dark = async (index: number): Promise<number> => {
			const at = await radios.nth(index).boundingBox();
			const middle = {
				x: (at?.x ?? 0) + (at?.width ?? 0) / 2 - 2,
				y: (at?.y ?? 0) + (at?.height ?? 0) / 2 - 2,
				width: 4,
				height: 4,
			};
			return darkness(page, await page.screenshot({ clip: middle }));
		};
		for (const chosen of [0, 1]) {
			await radios.nth(chosen).click();
			await page.mouse.move(0, 0);
			await expect.poll(() => dark(chosen)).toBeGreaterThan(0.8);
			await expect.poll(() => dark(1 - chosen)).toBeLessThan(0.3);
		}
	});

	test("pole bez obrázku v souboru: rámeček je vidět i s vypnutým podbarvením, také v náhledu", async ({
		page,
	}) => {
		await openForm(page);
		await page.getByRole("button", { name: "Další možnosti" }).click();
		await page
			.getByRole("menuitemcheckbox", { name: "Zvýraznit pole formuláře" })
			.click();
		await expect(page.locator(".form-layer")).not.toHaveClass(/is-highlighted/);
		await page.mouse.move(0, 0);
		/** The share of grey pixels: the frames and the lines between digits. */
		const grey = async (image: Buffer): Promise<number> =>
			darkness(page, image);
		for (const each of [
			FILLABLE.name,
			FILLABLE.number,
			FILLABLE.note,
			FILLABLE.city,
			FILLABLE.days,
		]) {
			await expect
				.poll(async () => grey(await box(page, each).screenshot()), each.label)
				.toBeGreaterThan(0.01);
		}
		// Lines between the boxes for digits, not just the frame around them.
		expect(
			await grey(await box(page, FILLABLE.number).screenshot()),
		).toBeGreaterThan(
			1.2 * (await grey(await box(page, FILLABLE.name).screenshot())),
		);
		const thumbnail = page.locator('.thumb[data-index="1"] canvas');
		await expect
			.poll(async () => grey(await thumbnail.screenshot()))
			.toBeGreaterThan(0.001);
	});

	test("seznam bez obrázku ve formuláři, který si o obrázky říká, není nakreslený dvakrát", async ({
		page,
	}) => {
		const inks: number[] = [];
		for (const needsPictures of [false, true]) {
			const doc = await fillableForm();
			doc.catalog
				.lookup(PDFName.of("AcroForm"), PDFDict)
				.set(
					PDFName.of("NeedAppearances"),
					needsPictures ? PDFBool.True : PDFBool.False,
				);
			const name = `seznam-${needsPictures}.pdf`;
			await gotoApp(page);
			await openBytes(page, name, await doc.save(AS_IS));
			await expectOpened(page, name, 2);
			await expect(picture(page, FILLABLE.days)).toBeVisible();
			await expect.poll(() => ink(page, FILLABLE.days)).toBeGreaterThan(0.01);
			inks.push(await ink(page, FILLABLE.days));
		}
		expect(inks[1]).toBeCloseTo(inks[0] ?? 0, 3);
	});

	test("omezení polí: délka, políčka po znaku, heslo, jen ke čtení", async ({
		page,
	}) => {
		await openForm(page);
		await box(page, FILLABLE.postcode).click();
		await page.keyboard.type("ABCDEF");
		await box(page, FILLABLE.number).click();
		await page.keyboard.type("855101000612345");
		await expect(field(page, FILLABLE.number)).toHaveValue("8551010006");
		// The first character stays seen even when the field is full.
		expect(
			await field(page, FILLABLE.number).evaluate((input) => input.scrollLeft),
		).toBe(0);

		await box(page, FILLABLE.password).click();
		await expect(field(page, FILLABLE.password)).toHaveAttribute(
			"type",
			"password",
		);
		await page.keyboard.type("tajne");
		await page.keyboard.press("Enter");
		await expect(message(page)).toContainText("Heslo by v souboru");
		await expect(field(page, FILLABLE.password)).toHaveValue("");

		await expect(field(page, FILLABLE.readOnly)).toHaveCount(0);
		expect(await savedValues(page)).toEqual({
			zkratka: "ABCD",
			rodneCislo: "8551010006",
			smlouva: "2026-001",
			celkem: "0",
		});
	});

	test("pole se stejným názvem ukáže stejnou hodnotu i na otočené stránce", async ({
		page,
	}) => {
		await openForm(page);
		const same = page.locator(".form-layer").getByLabel("klient");
		await same.first().fill("Klient Ž");
		await page.keyboard.press("Enter");
		await expect(same).toHaveCount(2);
		await expect(same.nth(1)).toHaveValue("Klient Ž");
		await same.nth(1).fill("Klient B");
		await page.keyboard.press("Enter");
		await expect(same.first()).toHaveValue("Klient B");
		expect((await savedValues(page))["klient"]).toBe("Klient B");
	});

	test("znak, který písmo nemá: program to řekne a hodnotu vrátí", async ({
		page,
	}) => {
		await openForm(page);
		await field(page, FILLABLE.name).fill("Jan");
		await page.keyboard.press("Enter");
		await field(page, FILLABLE.name).fill("日本");
		await page.keyboard.press("Enter");
		await expect(message(page)).toContainText("日 本");
		await expect(field(page, FILLABLE.name)).toHaveValue("Jan");
		expect((await savedValues(page))["jmeno"]).toBe("Jan");
	});

	test("zvětšení a změna okna během psaní pole nezavře", async ({ page }) => {
		await openForm(page);
		await box(page, FILLABLE.name).click();
		await page.keyboard.type("Jan");
		await page.keyboard.press("Control+=");
		await page.keyboard.press("Control+=");
		await page.setViewportSize({ width: 1000, height: 600 });
		await page.keyboard.type(" Novák");
		await expect(field(page, FILLABLE.name)).toBeFocused();
		await expect(field(page, FILLABLE.name)).toHaveValue("Jan Novák");
		// It still lies over the same place of the page.
		await expect
			.poll(async () => {
				const sheet = await page
					.locator('.page[data-page-number="1"] .canvasWrapper')
					.boundingBox();
				const at = await box(page, FILLABLE.name).boundingBox();
				return sheet === null || at === null
					? 0
					: (at.x - sheet.x) / sheet.width;
			})
			.toBeCloseTo(FILLABLE.name.box[0] / 595.28, 2);
	});
});

test.describe("kam psát (026)", () => {
	const isTinted = (page: Page): Promise<boolean> =>
		box(page, FILLABLE.name).evaluate(
			(element) => getComputedStyle(element, "::after").content !== "none",
		);
	const menuItem = async (page: Page) => {
		await page.getByRole("button", { name: "Další možnosti" }).click();
		return page.getByRole("menuitemcheckbox", {
			name: "Zvýraznit pole formuláře",
		});
	};

	test("pole jsou podbarvená, vypnout jde v nabídce a volba se pamatuje", async ({
		page,
	}) => {
		await openForm(page);
		expect(await isTinted(page)).toBe(true);
		await expect(box(page, FILLABLE.amount)).toHaveCSS(
			"outline-color",
			"rgb(209, 52, 56)",
		);
		const item = await menuItem(page);
		await expect(item).toHaveAttribute("aria-checked", "true");
		await item.click();
		expect(await isTinted(page)).toBe(false);

		await openForm(page);
		expect(await isTinted(page)).toBe(false);
		await expect(await menuItem(page)).toHaveAttribute("aria-checked", "false");
	});

	test("u dokumentu bez polí položka v nabídce není", async ({ page }) => {
		await openForm(page);
		await openViaPicker(page, DATA_FILES.textEdit);
		await expectOpened(page, DATA_FILES.textEdit, 5);
		await expect(await menuItem(page)).toHaveCount(0);
		await expect(page.locator(".form-field")).toHaveCount(0);
	});
});

/** The label of the field the user is in; "" = none. */
const current = (page: Page): Promise<string> =>
	page.evaluate(
		() =>
			document.activeElement
				?.closest(".form-layer [aria-label]")
				?.getAttribute("aria-label") ?? "",
	);

test.describe("klávesa Tab (026)", () => {
	/** The first page by rows; the field only for reading is left out. */
	const FIRST_PAGE = [
		FILLABLE.name.label,
		FILLABLE.amount.label,
		FILLABLE.number.label,
		FILLABLE.postcode.label,
		FILLABLE.note.label,
		FILLABLE.fitted.label,
		FILLABLE.city.label,
		FILLABLE.colour.label,
		FILLABLE.days.label,
		FILLABLE.consent.label,
		FILLABLE.plainCheck.label,
		"doprava: posta",
		"doprava: osobne",
		FILLABLE.password.label,
		FILLABLE.button.label,
		"klient",
		FILLABLE.quantity.label,
		FILLABLE.price.label,
		FILLABLE.signature.label,
	];

	test("jde po polích, jak jsou na stránce, i na stránku, která ještě není vidět, a zpátky", async ({
		page,
	}) => {
		const doc = await fillableForm();
		for (let i = 0; i < 8; i++) {
			doc.insertPage(1);
		}
		await gotoApp(page);
		await openBytes(page, "dlouhy.pdf", await doc.save(AS_IS));
		await expectOpened(page, "dlouhy.pdf", 10);
		await expect(field(page, FILLABLE.name)).toBeEnabled();
		await field(page, FILLABLE.name).focus();
		const passed = [await current(page)];
		for (let i = 1; i < FIRST_PAGE.length; i++) {
			await page.keyboard.press("Tab");
			passed.push(await current(page));
		}
		expect(passed.map((label) => label.toLowerCase())).toEqual(
			FIRST_PAGE.map((label) => label.toLowerCase()),
		);

		const last = page.locator('.page[data-page-number="10"]');
		await expect(last.locator("canvas")).toHaveCount(0);
		await page.keyboard.press("Tab");
		const turned = page.locator(".form-layer").getByLabel("klient").nth(1);
		await expect(turned).toBeFocused();
		await expect(turned).toBeInViewport();
		await page.keyboard.type("Klient A");
		await expect(last.locator("canvas").first()).toBeVisible();
		await expect(turned).toHaveValue("Klient A");

		await page.keyboard.press("Shift+Tab");
		await expect(field(page, FILLABLE.signature)).toBeFocused();
		await expect(field(page, FILLABLE.signature)).toBeInViewport();
		for (let i = 0; i < 3; i++) {
			await page.keyboard.press("Shift+Tab");
		}
		const client = page.locator(".form-layer").getByLabel("klient").first();
		await expect(client).toBeFocused();
		await expect(client).toHaveValue("Klient A");

		// After the last field out of the form, not back to the first one.
		await turned.focus();
		await page.keyboard.press("Tab");
		await expect(page.locator("#viewer-container")).toBeFocused();
	});

	test("potvrdí hodnotu, další pole nahradí psaním a mezerník zaškrtne políčko", async ({
		page,
	}) => {
		await openForm(page);
		await field(page, FILLABLE.amount).fill("staré");
		await box(page, FILLABLE.name).click();
		await page.keyboard.type("Jan");
		await page.keyboard.press("Tab");
		await page.keyboard.type("100");
		await page.keyboard.press("Tab");
		await expect(field(page, FILLABLE.amount)).toHaveValue("100");
		await field(page, FILLABLE.days).focus();
		await page.keyboard.press("Tab");
		await expect(field(page, FILLABLE.consent)).toBeFocused();
		await page.keyboard.press("Space");
		await expect(field(page, FILLABLE.consent)).toBeChecked();
		await page.keyboard.press("Tab");
		await page.keyboard.press("Tab");
		await page.keyboard.press("Space");
		await expect(radio(page, "posta")).toBeChecked();
		await page.keyboard.press("ArrowDown");
		await expect(radio(page, "osobne")).toBeChecked();
		await expect(radio(page, "osobne")).toBeFocused();
		expect(await savedValues(page)).toMatchObject({
			jmeno: "Jan",
			castka: "100",
			souhlas: "Ano",
			doprava: "osobne",
		});
	});

	test("přepínač je podbarvený do kulata a má jen jeden rámeček", async ({
		page,
	}) => {
		await openForm(page);
		const post = page.locator(".form-field", {
			has: page.getByLabel("doprava: posta"),
		});
		const roundness = (pseudo?: string) =>
			post.evaluate(
				(element, of) => getComputedStyle(element, of).borderTopLeftRadius,
				pseudo,
			);
		expect(await roundness()).toBe("50%");
		expect(await roundness("::after")).toBe("50%");
		await field(page, FILLABLE.plainCheck).focus();
		await page.keyboard.press("Tab");
		await expect(radio(page, "posta")).toBeFocused();
		await expect(radio(page, "posta")).toHaveCSS("outline-style", "none");
		await expect(post).toHaveCSS("outline-style", "solid");
		// A box to tick stays square.
		await expect(box(page, FILLABLE.consent)).toHaveCSS(
			"border-top-left-radius",
			"0px",
		);
	});
});

test.describe("výpočty a čísla (026)", () => {
	test("součin se přepočítá po každé změně a Zpět ho vrátí", async ({
		page,
	}) => {
		await openForm(page);
		await field(page, FILLABLE.quantity).fill("2");
		await field(page, FILLABLE.price).fill("1 250,50");
		await page.keyboard.press("Enter");
		// While typing, the number is without thousands and the currency.
		await expect(field(page, FILLABLE.price)).toHaveValue("1250,50");
		expect(await savedValues(page)).toMatchObject({ celkem: "2501" });
		await field(page, FILLABLE.quantity).fill("4");
		await page.keyboard.press("Enter");
		expect(await savedValues(page)).toMatchObject({ celkem: "5002" });
		await undo(page).click();
		await expect(field(page, FILLABLE.quantity)).toHaveValue("2");
		expect(await savedValues(page)).toMatchObject({
			pocet: "2",
			celkem: "2501",
		});
	});

	test("součet je vidět i přes obrázek, který má pole v souboru: prázdný i s minulým součtem", async ({
		page,
	}) => {
		const quantity = field(page, FILLABLE.quantity);
		// Read-only: the contract number is the first one, then the total.
		const total = page.locator(".form-field:not(:has(.form-control))").nth(1);
		const seen = () => inkIn(page, total);
		await openForm(page, { pictured: true });
		await quantity.fill("3");
		await field(page, FILLABLE.price).fill("1 234,5");
		await page.keyboard.press("Enter");
		await expect.poll(seen).toBeGreaterThan(0.02);

		// The saved picture shows the total; the new one replaces it.
		const reopen = async (name: string, from: string) => {
			const saved = await readSimulatedFile(page, from);
			await openBytes(page, name, saved ?? new Uint8Array());
			await expectOpened(page, name, 2);
			await expect.poll(seen).toBeGreaterThan(0.02);
		};
		expect(await savedValues(page)).toMatchObject({ celkem: "3703.5" });
		await reopen("podruhe.pdf", FILE);
		const before = await seen();
		await quantity.fill("");
		await field(page, FILLABLE.price).fill("1");
		await quantity.fill("1");
		await page.keyboard.press("Enter");
		await expect.poll(seen).toBeLessThan(0.8 * before);
		const after = await seen();
		expect(await savedValues(page, "podruhe.pdf")).toMatchObject({
			celkem: "1",
		});
		await reopen("potreti.pdf", "podruhe.pdf");
		await expect
			.poll(async () => Math.abs((await seen()) / after - 1))
			.toBeLessThan(0.15);

		// Another zoom draws the page again.
		await quantity.fill("4444444");
		await page.keyboard.press("Enter");
		await expect.poll(seen).toBeGreaterThan(1.3 * after);
		await page.getByRole("button", { name: "Přiblížit" }).click();
		await page.waitForTimeout(500);
		await expect.poll(seen).toBeGreaterThan(1.3 * after);
	});

	test("do pole na číslo nejde napsat něco jiného; stejné číslo není změna", async ({
		page,
	}) => {
		await openForm(page);
		await field(page, FILLABLE.price).fill("12,5");
		await page.keyboard.press("Enter");
		await field(page, FILLABLE.price).fill("dvanáct");
		await page.keyboard.press("Enter");
		await expect(message(page)).toContainText("patří číslo");
		await expect(field(page, FILLABLE.price)).toHaveValue("12,5");
		await field(page, FILLABLE.price).fill("12,5 Kč");
		await page.keyboard.press("Enter");
		await expect(field(page, FILLABLE.price)).toHaveValue("12,5");
		await undo(page).click();
		await expect(field(page, FILLABLE.price)).toHaveValue("");
		await expect(undo(page)).toBeDisabled();
	});
});

test.describe("skripty se nespouští (026)", () => {
	test("výpočet, který program nezná: upozorní jednou, zpráva počká na zavření a výsledek jde doplnit", async ({
		page,
	}) => {
		await page.clock.install();
		const dialogs: string[] = [];
		const requests: string[] = [];
		page.on("dialog", (dialog) => {
			dialogs.push(dialog.message());
			void dialog.dismiss();
		});
		page.on("request", (request) => requests.push(request.url()));
		await openForm(page, { scripts: true });
		await expect(message(page)).toBeHidden();
		await field(page, FILLABLE.name).fill("Jan");
		await page.keyboard.press("Enter");
		await expect(message(page)).toContainText("kvůli bezpečnosti nespouští");
		await page.clock.fastForward(60_000);
		await expect(message(page)).toBeVisible();
		await page.locator("#message-close").click();
		await expect(message(page)).toBeHidden();

		await field(page, FILLABLE.quantity).fill("2");
		await field(page, FILLABLE.price).fill("10");
		// Only for reading in the form, but nobody else would fill it in.
		await field(page, FILLABLE.discount).fill("5");
		await page.keyboard.press("Enter");
		await field(page, FILLABLE.button).click();
		await expect(message(page)).toContainText("spouští skript");
		const saved = await savedValues(page);
		expect(saved).toMatchObject({ jmeno: "Jan", celkem: "20", sleva: "5" });
		expect(JSON.stringify(saved)).not.toContain(RAN);
		expect(dialogs).toEqual([]);
		expect(requests.filter((url) => /quickjs|sandbox/i.test(url))).toEqual([]);
	});

	test("formulář jen s běžnými výpočty neupozorňuje", async ({ page }) => {
		await openForm(page);
		await field(page, FILLABLE.quantity).fill("2");
		await page.keyboard.press("Enter");
		await expect(picture(page, FILLABLE.quantity)).toBeVisible();
		await expect(message(page)).toBeHidden();
	});
});

test.describe("tlačítka a místo pro podpis (026)", () => {
	/** The same form with a button that sends it, without a script. */
	async function openWithSending(page: Page): Promise<void> {
		const doc = await fillableForm();
		for (const ref of annotationRefs(doc.getPage(0))) {
			const widget = doc.context.lookup(ref, PDFDict);
			if (fieldName(widget) === "odeslat") {
				widget.set(
					PDFName.of("A"),
					doc.context.obj({
						S: "SubmitForm",
						F: PDFString.of("https://example.com/formular"),
					}),
				);
			}
		}
		await gotoApp(page);
		await openBytes(page, FILE, await doc.save(AS_IS));
		await expectOpened(page, FILE, 2);
	}

	test("tlačítko nic neudělá a řekne proč, myší i klávesou", async ({
		page,
	}) => {
		const requests: string[] = [];
		page.on("request", (request) => requests.push(request.url()));
		await openWithSending(page);
		await field(page, FILLABLE.button).click();
		await expect(message(page)).toContainText("neodešlou ho ani nevymažou");
		await page.locator("#message-close").click();
		await field(page, FILLABLE.button).focus();
		await page.keyboard.press("Enter");
		await expect(message(page)).toContainText("neodešlou ho ani nevymažou");
		await expect(undo(page)).toBeDisabled();
		expect(requests.filter((url) => url.includes("example.com"))).toEqual([]);
	});

	test("tlačítko i místo pro podpis bez obrázku v souboru jsou vidět", async ({
		page,
	}) => {
		await openForm(page);
		await expect(picture(page, FILLABLE.button)).toBeVisible();
		await page.mouse.move(0, 0);
		const dark = async (of: { label: string }) =>
			darkness(page, await box(page, of).screenshot());
		// The frame and the caption; the place to sign has just the frame.
		await expect.poll(() => ink(page, FILLABLE.button)).toBeGreaterThan(0.01);
		await expect.poll(() => dark(FILLABLE.signature)).toBeGreaterThan(0.01);
	});

	test("místo pro podpis pošle do Readeru a nabídne obrázek podpisu", async ({
		page,
	}) => {
		await openForm(page);
		await field(page, FILLABLE.signature).click();
		await expect(message(page)).toContainText("Adobe Readeru");
		await expect(message(page)).toContainText("tlačítkem „Podepsat“");
		await page.locator("#message-close").click();

		// The picture lies over the place then, so the click belongs to it.
		await addSignature(page, "Jan");
		await page.locator("#message-close").click();
		await page.getByRole("button", { name: "Podepsat" }).click();
		await page.getByRole("menuitem", { name: "Jan", exact: true }).click();
		const at = await box(page, FILLABLE.signature).boundingBox();
		// Low enough not to reach the field above.
		const [x, y] = [(at?.x ?? 0) + 60, (at?.y ?? 0) + (at?.height ?? 0) - 4];
		await page.mouse.move(x, y);
		await page.mouse.click(x, y);
		const frame = page.locator(".signature-frame");
		await expect(frame).toBeVisible();
		await expect(message(page)).toBeHidden();
		await expect(field(page, FILLABLE.signature)).toBeEnabled();
		await page.keyboard.press("Escape");
		await expect(frame).toBeHidden();
		await page.mouse.click(x, y);
		await expect(frame).toBeVisible();
		await expect(message(page)).toBeHidden();
	});
});

test.describe("formuláře XFA (026)", () => {
	// Official forms are often protected against changes, so the app only shows
	// them; the reason to go to Adobe Reader is the same.
	for (const isProtected of [false, true]) {
		test(`formulář jen pro Adobe Reader${isProtected ? " chráněný proti úpravám" : ""}: po otevření to program řekne`, async ({
			page,
		}) => {
			const doc = await PDFDocument.create();
			doc.addPage().drawText("Please wait...", { x: 50, y: 700 });
			const { context } = doc;
			doc.catalog.set(
				PDFName.of("AcroForm"),
				context.obj({
					Fields: [],
					XFA: context.register(context.flateStream("<xdp:xdp/>")),
				}),
			);
			if (isProtected) {
				doc.encrypt({ ownerPassword: TEST_PASSWORD, permissions: {} });
			}
			await gotoApp(page);
			await openBytes(page, "xfa.pdf", await doc.save());
			await expectOpened(page, "xfa.pdf", 1);
			await expect(message(page)).toContainText("jen Adobe Reader");
			await expect(message(page)).toHaveClass(/stays/);
		});
	}

	test("formulář s oběma popisy jde vyplnit a starší popis se odstraní", async ({
		page,
	}) => {
		await openForm(page, { xfa: true });
		await expect(message(page)).toBeHidden();
		await field(page, FILLABLE.name).fill("Jan");
		expect(await savedValues(page)).toMatchObject({ jmeno: "Jan" });
		const saved = (await readSimulatedFile(page, FILE)) ?? new Uint8Array();
		const form = (await PDFDocument.load(saved)).catalog.lookup(
			PDFName.of("AcroForm"),
			PDFDict,
		);
		expect(form.has(PDFName.of("XFA"))).toBe(false);
	});
});

test.describe("Zpět a uložení (026)", () => {
	test("každé pole je jeden krok Zpět a program ukáže, kde se to stalo", async ({
		page,
	}) => {
		await openForm(page);
		await field(page, FILLABLE.name).fill("Jan");
		await field(page, FILLABLE.amount).fill("100");
		await box(page, FILLABLE.consent).click();
		// Nothing is typed in the box, so the keys mean the document.
		await page.keyboard.press("Control+Z");
		await expect(field(page, FILLABLE.consent)).not.toBeChecked();
		await expect(page.locator(".change-highlight")).toBeVisible();
		await undo(page).click();
		await expect(field(page, FILLABLE.amount)).toHaveValue("");
		await expect(field(page, FILLABLE.name)).toHaveValue("Jan");
		await expect(picture(page, FILLABLE.name)).toBeVisible();
		await undo(page).click();
		await expect(field(page, FILLABLE.name)).toHaveValue("");
		await expect(undo(page)).toBeDisabled();
		await expect(page).toHaveTitle(`${FILE} – Pentimento PDF`);
		await page.locator("#redo-button").click();
		await expect(field(page, FILLABLE.name)).toHaveValue("Jan");
		await page.locator("#redo-button").click();
		await page.locator("#redo-button").click();
		await expect(field(page, FILLABLE.consent)).toBeChecked();
		await expect.poll(() => ink(page, FILLABLE.consent)).toBeGreaterThan(0.05);
	});

	test("Ctrl+Z v poli s rozepsaným textem vrací jen psaní", async ({
		page,
	}) => {
		await openForm(page);
		await field(page, FILLABLE.name).fill("Jan");
		await box(page, FILLABLE.amount).click();
		await page.keyboard.type("100");
		await page.keyboard.press("Control+Z");
		await expect(field(page, FILLABLE.name)).toHaveValue("Jan");
		await expect(field(page, FILLABLE.amount)).toBeFocused();
	});

	test("procházení položek seznamu je jeden krok Zpět", async ({ page }) => {
		await openForm(page);
		await field(page, FILLABLE.city).focus();
		await field(page, FILLABLE.city).selectOption("Praha");
		await field(page, FILLABLE.city).selectOption("Brno");
		await field(page, FILLABLE.city).selectOption("Ostrava");
		await undo(page).click();
		await expect(field(page, FILLABLE.city)).toHaveValue("");
		await expect(undo(page)).toBeDisabled();
	});

	test("rozepsané pole se uloží a zavření se na něj zeptá", async ({
		page,
	}) => {
		await openForm(page);
		expect(await asksWhenClosing(page)).toBe(false);
		await box(page, FILLABLE.name).click();
		await page.keyboard.type("Jan");
		expect(await asksWhenClosing(page)).toBe(true);
		expect((await savedValues(page))["jmeno"]).toBe("Jan");
		expect(await asksWhenClosing(page)).toBe(false);
	});

	test("zavření dokumentu rozepsané pole potvrdí a zeptá se", async ({
		page,
	}) => {
		await openForm(page);
		await box(page, FILLABLE.name).click();
		await page.keyboard.type("Jan");
		await page.keyboard.press("Control+W");
		await page
			.getByRole("dialog")
			.getByRole("button", { name: "Uložit", exact: true })
			.click();
		await expect(page.locator("#empty-state")).toBeVisible();
		const saved = await readSimulatedFile(page, FILE);
		expect((await valuesIn(saved ?? new Uint8Array()))["jmeno"]).toBe("Jan");
	});

	test("elektronicky podepsaný formulář: před uložením upozorní, že podpis přestane platit", async ({
		page,
	}) => {
		const doc = await fillableForm();
		const { context } = doc;
		const widget = context.register(
			context.obj({
				Type: "Annot",
				Subtype: "Widget",
				FT: "Sig",
				T: PDFString.of("Podpis1"),
				Rect: [0, 0, 0, 0],
				F: 132,
				V: { Type: "Sig", ByteRange: [0, 0, 0, 0] },
			}),
		);
		doc.getPage(0).node.addAnnot(widget);
		doc.catalog
			.lookup(PDFName.of("AcroForm"), PDFDict)
			.lookup(PDFName.of("Fields"), PDFArray)
			.push(widget);
		await gotoApp(page);
		await openBytes(page, "podepsany.pdf", await doc.save(AS_IS));
		await expectOpened(page, "podepsany.pdf", 2);
		await box(page, FILLABLE.name).click();
		await page.keyboard.type("Jan");
		await page.keyboard.press("Control+S");
		const warning = page.getByRole("dialog", {
			name: /elektronicky podepsaný/,
		});
		await expect(warning).toContainText("přestane elektronický podpis platit");
		await warning.getByRole("button", { name: "Zrušit" }).click();
		expect(await fsState(page, "writes")).toEqual([]);
		await expect(field(page, FILLABLE.name)).toHaveValue("Jan");
		await page.keyboard.press("Control+S");
		await warning.getByRole("button", { name: "Uložit" }).click();
		await expect(page).toHaveTitle("podepsany.pdf – Pentimento PDF");
		const saved = await readSimulatedFile(page, "podepsany.pdf");
		expect((await valuesIn(saved ?? new Uint8Array()))["jmeno"]).toBe("Jan");
	});

	test("vyplněný formulář vypadá stejně v programu, po otevření i ve čtečce Windows", async ({
		page,
	}) => {
		await openForm(page);
		await field(page, FILLABLE.name).fill(CZECH);
		await field(page, FILLABLE.amount).fill("1 250,00 Kč");
		await field(page, FILLABLE.number).fill("8551010006");
		await field(page, FILLABLE.note).fill(
			"Dodání do 14 dnů, prosím zavolat předem na uvedené číslo.\nDruhý řádek",
		);
		await field(page, FILLABLE.fitted).fill("Přihláška ke členství");
		await field(page, FILLABLE.city).selectOption("Ostrava");
		await field(page, FILLABLE.days).selectOption(["ut", "ct"]);
		await box(page, FILLABLE.consent).click();
		await box(page, FILLABLE.plainCheck).click();
		await radio(page, "osobne").click();
		await page.locator(".form-layer").getByLabel("klient").first().fill("Ž");
		// The total has the currency; the file holds the bare numbers.
		await field(page, FILLABLE.quantity).fill("3");
		await field(page, FILLABLE.price).fill("1 234,5");
		expect(await savedValues(page)).toMatchObject({
			cena: "1234.5",
			celkem: "3703.5",
		});
		const bytes = (await readSimulatedFile(page, FILE)) ?? new Uint8Array();
		await expectSameInWindows(page, bytes);

		await openBytes(page, "znovu.pdf", bytes);
		await expectOpened(page, "znovu.pdf", 2);
		await expect(field(page, FILLABLE.name)).toHaveValue(CZECH);
		// Now the pictures are in the file; the app paints just the empty fields.
		await expect(page.locator(".form-picture:not(.is-bare)")).toHaveCount(0);
		await expect(page.locator(".form-picture")).toHaveCount(5);
		await expectSameInWindows(page, bytes);
	});

	test("už vyplněný formulář: nová hodnota nahradí starou i na obrazovce", async ({
		page,
	}) => {
		await gotoApp(page);
		const form = await fillableForm({ filled: true });
		await openBytes(page, "vyplneny.pdf", await form.save(AS_IS));
		await expectOpened(page, "vyplneny.pdf", 2);
		// Only the value is in the file, without a picture of it.
		const client = page.locator(".form-layer").getByLabel("klient").first();
		await expect(client).toHaveValue("Klient A");
		await client.fill("");
		await field(page, FILLABLE.name).fill(CZECH);
		await savedValues(page, "vyplneny.pdf");
		const saved = await readSimulatedFile(page, "vyplneny.pdf");
		await openBytes(page, "znovu.pdf", saved ?? new Uint8Array());
		await expectOpened(page, "znovu.pdf", 2);
		await expect(client).toHaveValue("");
		const old = CZECH;
		await expect(field(page, FILLABLE.name)).toHaveValue(old);
		await expect.poll(() => ink(page, FILLABLE.name)).toBeGreaterThan(0.005);
		await field(page, FILLABLE.name).fill("");
		await page.keyboard.press("Enter");
		// Nothing of the old value may stay under the empty field.
		await expect.poll(() => ink(page, FILLABLE.name)).toBeLessThan(0.001);
		await expect(picture(page, FILLABLE.name)).not.toHaveClass(/covers/);
		await expect.poll(() => ink(page, FILLABLE.name)).toBeLessThan(0.001);
		await undo(page).click();
		await expect(field(page, FILLABLE.name)).toHaveValue(old);
		await expect.poll(() => ink(page, FILLABLE.name)).toBeGreaterThan(0.005);
	});

	test("hodnota je i v náhledu stránky", async ({ page }) => {
		await openForm(page);
		const thumbnail = page.locator('.thumb[data-index="0"] canvas');
		const drawn = () =>
			thumbnail.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
		await expect.poll(async () => (await drawn()).length).toBeGreaterThan(2000);
		const before = await drawn();
		await field(page, FILLABLE.name).fill(CZECH);
		await page.keyboard.press("Enter");
		await expect.poll(drawn).not.toBe(before);
	});
});

/** ⋯ → Uložit uzamčenou kopii… under the name; returns the message. */
async function saveLocked(page: Page, name: string): Promise<string> {
	await setNextSave(page, name);
	await page.getByRole("button", { name: "Další možnosti" }).click();
	await page.getByRole("menuitem", { name: "Uložit uzamčenou kopii…" }).click();
	await expect(message(page)).toContainText(`„${name}“ je uložená`);
	return (await message(page).textContent()) ?? "";
}

test.describe("uzamčená kopie (026)", () => {
	test("vypadá jako vyplněný formulář, údaje jsou text a otevřený dokument se nezmění", async ({
		page,
	}) => {
		await openForm(page, { scripts: true });
		await field(page, FILLABLE.name).fill(CZECH);
		await field(page, FILLABLE.number).fill("8551010006");
		await field(page, FILLABLE.city).selectOption("Ostrava");
		await field(page, FILLABLE.days).selectOption(["ut", "ct"]);
		await box(page, FILLABLE.consent).click();
		await radio(page, "osobne").click();
		await field(page, FILLABLE.quantity).fill("3");
		// Still being typed when the copy is made.
		await field(page, FILLABLE.price).fill("1 234,5");
		await page.locator("#message-close").click();
		expect(await saveLocked(page, "kopie.pdf")).not.toContain("podpis");
		expect(await fsState(page, "lastSuggestedName")).toBe(
			FILE.replace(".pdf", " – uzamčeno.pdf"),
		);
		expect(await fsState(page, "writes")).toEqual(["kopie.pdf"]);
		// The form is as it was: not saved, still to be filled in and to go back.
		await expect(page).toHaveTitle(`*${FILE} – Pentimento PDF`);
		await expect(field(page, FILLABLE.name)).toHaveValue(CZECH);
		await expect(field(page, FILLABLE.price)).toBeEnabled();
		await expect(undo(page)).toBeEnabled();
		const copy = (await readSimulatedFile(page, "kopie.pdf")) ?? undefined;
		expect(copy).toBeDefined();
		const bytes = copy ?? new Uint8Array();
		expect(await foundIn(bytes, ["/Widget", "/AcroForm", "/JS", RAN])).toEqual(
			[],
		);
		await expectSameInWindows(page, bytes, { isLocked: true });

		await openBytes(page, "kopie.pdf", bytes);
		await expectOpened(page, "kopie.pdf", 2);
		await expect(page.locator(".form-field")).toHaveCount(0);
		const written = page.locator(
			'#viewer .page[data-page-number="1"] .textLayer',
		);
		for (const text of [CZECH, "Ostrava", "Čtvrtek", "3.703,50 Kč"]) {
			await expect(written).toContainText(text);
		}
		await expectSameInWindows(page, bytes);
	});

	test("původní soubor nejde přepsat", async ({ page }) => {
		await openForm(page);
		await field(page, FILLABLE.name).fill("Jan");
		await setNextSave(page, FILE);
		await page.getByRole("button", { name: "Další možnosti" }).click();
		await page
			.getByRole("menuitem", { name: "Uložit uzamčenou kopii…" })
			.click();
		const dialog = page.getByRole("dialog", {
			name: "Původní soubor nejde přepsat",
		});
		await expect(dialog).toContainText("jde dál vyplňovat");
		await setNextSave(page, "kopie.pdf");
		await dialog.getByRole("button", { name: "Vybrat jiný název" }).click();
		await expect(message(page)).toContainText("„kopie.pdf“ je uložená");
		expect(await fsState(page, "writes")).toEqual(["kopie.pdf"]);
	});

	test("dokument bez polí položku v nabídce nemá", async ({ page }) => {
		await gotoApp(page);
		const doc = await PDFDocument.create();
		doc.addPage();
		await openBytes(page, "bez-poli.pdf", await doc.save());
		await expectOpened(page, "bez-poli.pdf", 1);
		await page.getByRole("button", { name: "Další možnosti" }).click();
		await expect(
			page.getByRole("menuitem", { name: "Uložit jako…" }),
		).toBeVisible();
		await expect(page.locator("#locked-copy-button")).toBeHidden();
	});

	test("kopie zaheslovaného dokumentu má stejné heslo; u podepsaného program řekne, že podpis v ní není", async ({
		page,
	}) => {
		const doc = await fillableForm({ filled: true });
		const signature = doc
			.getPage(0)
			.node.lookup(PDFName.of("Annots"), PDFArray)
			.asArray()
			.map((ref) => doc.context.lookup(ref, PDFDict))
			.find((widget) => fieldName(widget) === "podpis");
		signature?.set(
			PDFName.of("V"),
			doc.context.obj({ Type: "Sig", ByteRange: [0, 0, 0, 0] }),
		);
		doc.encrypt({ userPassword: TEST_PASSWORD, ownerPassword: TEST_PASSWORD });
		await gotoApp(page);
		await openBytes(page, "heslo.pdf", await doc.save(AS_IS));
		await page.getByRole("dialog").getByRole("textbox").fill(TEST_PASSWORD);
		await page.keyboard.press("Enter");
		await expectOpened(page, "heslo.pdf", 2);
		await expect(field(page, FILLABLE.name)).toBeEnabled();
		expect(await saveLocked(page, "kopie.pdf")).toContain(
			"Elektronický podpis do kopie přejít nemůže",
		);
		const saved = await readSimulatedFile(page, "kopie.pdf");
		const opened = await prepareForEditing(
			saved ?? new Uint8Array(),
			TEST_PASSWORD,
		);
		expect(opened.ok && opened.value.wasEncrypted).toBe(true);
		expect(opened.ok && opened.value.signed).toBe(false);
	});

	test("vložený podpis je v kopii na svém místě", async ({ page }) => {
		await openForm(page);
		await addSignature(page, "Jan");
		await page.getByRole("button", { name: "Podepsat" }).click();
		await page.getByRole("menuitem", { name: "Jan", exact: true }).click();
		const at = await box(page, FILLABLE.amount).boundingBox();
		await page.mouse.move((at?.x ?? 0) + 60, (at?.y ?? 0) + 10);
		await page.mouse.click((at?.x ?? 0) + 60, (at?.y ?? 0) + 10);
		await expect(page.locator(".signature-frame")).toBeVisible();
		await page.keyboard.press("Escape");
		await saveLocked(page, "kopie.pdf");
		const saved = await readSimulatedFile(page, "kopie.pdf");
		await expectSameInWindows(page, saved ?? new Uint8Array(), {
			isLocked: true,
		});
	});
});

test.describe("spolu s ostatními funkcemi (026)", () => {
	test("po přesunutí stránek jdou pole dál vyplnit a hodnoty zůstanou", async ({
		page,
	}) => {
		await openForm(page);
		await field(page, FILLABLE.name).fill("Jan");
		const thumb = (index: number) =>
			page.locator(`.thumb[data-index="${index}"]`);
		const last = await thumb(1).boundingBox();
		await thumb(0).dragTo(thumb(1), {
			targetPosition: { x: 40, y: (last?.height ?? 0) - 4 },
		});
		await expect(page.locator("#page-input")).toHaveValue("2");
		await expect(field(page, FILLABLE.name)).toHaveValue("Jan");
		await field(page, FILLABLE.amount).fill("100");
		await page.keyboard.press("Enter");
		await page.locator("#page-input").fill("1");
		await page.locator("#page-input").press("Enter");
		const client = page.locator(".form-layer").getByLabel("klient").first();
		await client.fill("Klient B");
		await page.keyboard.press("Enter");
		expect(await savedValues(page)).toMatchObject({
			jmeno: "Jan",
			castka: "100",
			klient: "Klient B",
		});
	});

	for (const [name, isConfirmed] of [
		[
			"hodnota potvrzená, než se dokončí otočení stránky, je vidět i uložená",
			true,
		],
		["text rozepsaný, když se dokončí otočení stránky, se neztratí", false],
	] as const) {
		test(name, async ({ page }) => {
			await openForm(page);
			await field(page, FILLABLE.price).fill("10");
			await page.keyboard.press("Enter");
			// In one go: the turned page can't be shown earlier.
			await page.evaluate(
				([label, confirms]) => {
					document.getElementById("rotate-right")?.click();
					const input = document.querySelector<HTMLInputElement>(
						`.form-layer input[aria-label="${label}"]`,
					);
					if (input === null) {
						throw new Error("no field");
					}
					input.focus();
					input.value = "7";
					input.dispatchEvent(new Event("input", { bubbles: true }));
					if (confirms) {
						input.blur();
					}
				},
				[FILLABLE.quantity.label, isConfirmed] as const,
			);
			const sheet = page.locator('.page[data-page-number="1"]');
			await expect
				.poll(async () => {
					const size = await sheet.boundingBox();
					return size !== null && size.width > size.height;
				})
				.toBe(true);
			await expect(field(page, FILLABLE.quantity)).toHaveValue("7");
			await expect(picture(page, FILLABLE.quantity)).toBeVisible();
			expect(await savedValues(page)).toMatchObject({
				pocet: "7",
				celkem: "70",
			});
			await expect(field(page, FILLABLE.quantity)).toHaveValue("7");
		});
	}

	test("po otočení a smazání stránky hodnoty zůstanou a jdou dál měnit", async ({
		page,
	}) => {
		await openForm(page);
		const same = page.locator(".form-layer").getByLabel("klient");
		await field(page, FILLABLE.name).fill("Jan");
		await same.first().fill("Klient A");
		await page.locator('.thumb[data-index="0"]').click();
		await page.locator("#rotate-right").click();
		await expect(field(page, FILLABLE.name)).toHaveValue("Jan");
		await field(page, FILLABLE.amount).fill("100");
		await page.keyboard.press("Enter");
		await page.locator("#delete-pages").click();
		await expect(page.locator("#page-count")).toHaveText("/ 1");
		await expect(same).toHaveCount(1);
		await expect(same).toHaveValue("Klient A");
		await same.fill("Klient B");
		await page.keyboard.press("Enter");
		expect(await savedValues(page)).toEqual({ klient: "Klient B" });
	});

	test("při přidávání textu patří kliknutí novému textu, v úpravě textu poli", async ({
		page,
	}) => {
		await openForm(page);
		await page.getByRole("button", { name: "Upravit text" }).click();
		await box(page, FILLABLE.name).dblclick();
		await expect(field(page, FILLABLE.name)).toBeFocused();
		await page.keyboard.type("Jan");
		await page.keyboard.press("Enter");
		await expect(picture(page, FILLABLE.name)).toBeVisible();
		await expect(message(page)).toBeHidden();

		await page.getByRole("button", { name: "Přidat text" }).click();
		const at = await box(page, FILLABLE.amount).boundingBox();
		await page.mouse.click((at?.x ?? 0) + 20, (at?.y ?? 0) + 10);
		await expect(
			page.getByLabel("Nový text (Enter = nový řádek, Ctrl+Enter = vložit)"),
		).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(field(page, FILLABLE.amount)).not.toBeFocused();
	});

	test("podpis přes pole: kliknutí i tažení patří podpisu", async ({
		page,
	}) => {
		await openForm(page);
		await addSignature(page, "Jan");
		await page.getByRole("button", { name: "Podepsat" }).click();
		await page.getByRole("menuitem", { name: "Jan", exact: true }).click();
		const at = await box(page, FILLABLE.amount).boundingBox();
		const [x, y] = [(at?.x ?? 0) + 30, (at?.y ?? 0) + 10];
		await page.mouse.move(x, y);
		await page.mouse.click(x, y);
		const frame = page.locator(".signature-frame");
		await expect(frame).toBeVisible();
		await expect(field(page, FILLABLE.amount)).toBeEnabled();
		await page.keyboard.press("Escape");
		await expect(frame).toBeHidden();

		await page.mouse.move(x + 1, y);
		await page.mouse.down();
		await expect(frame).toBeVisible();
		await page.mouse.up();
		await expect(field(page, FILLABLE.amount)).not.toBeFocused();
		await page.keyboard.press("Delete");
		await expect(frame).toBeHidden();
		await expect(undo(page)).toBeEnabled();
		// The field can be filled in again. While the page is still being drawn
		// without the signature, the click doesn't stay in the field (Z-065).
		await expect(async () => {
			await page.mouse.click(x, y);
			await expect(field(page, FILLABLE.amount)).toBeFocused({ timeout: 500 });
		}).toPass();
	});

	test("po odstranění skriptů formulář už nic nepočítá a na skripty neupozorňuje", async ({
		page,
	}) => {
		await openForm(page, { scripts: true });
		await page.keyboard.press("Control+D");
		const dialog = page.getByRole("dialog");
		await dialog
			.getByRole("button", { name: "Odstranit skryté údaje…" })
			.click();
		await dialog
			.getByRole("button", { name: "Odstranit", exact: true })
			.click();
		await expect(dialog).toBeHidden();
		await expect(undo(page)).toBeEnabled();
		await page.locator("#message-close").click();
		await field(page, FILLABLE.quantity).fill("2");
		await field(page, FILLABLE.price).fill("10");
		await page.keyboard.press("Enter");
		await expect(picture(page, FILLABLE.price)).toBeVisible();
		await expect(message(page)).toBeHidden();
		expect(await savedValues(page)).not.toHaveProperty("celkem");
	});

	test("Skrýt citlivé údaje najde i právě vyplněnou hodnotu", async ({
		page,
	}) => {
		await openForm(page);
		await box(page, FILLABLE.name).click();
		await page.keyboard.type("jan.novak@example.com");
		await page.getByRole("button", { name: "Další možnosti" }).click();
		await page.getByRole("menuitem", { name: "Skrýt citlivé údaje…" }).click();
		await expect(page.locator("#hiding-panel")).toContainText(
			"jan.novak@example.com",
		);
		// The clicks belong to the panel now.
		await expect(field(page, FILLABLE.amount)).toBeHidden();
	});

	test("dokument s heslem a uložení pod jiným názvem", async ({ page }) => {
		const doc = await fillableForm();
		doc.encrypt({ userPassword: TEST_PASSWORD, ownerPassword: TEST_PASSWORD });
		await gotoApp(page);
		await openBytes(page, "heslo.pdf", await doc.save(AS_IS));
		await page.getByRole("dialog").getByRole("textbox").fill(TEST_PASSWORD);
		await page.keyboard.press("Enter");
		await expectOpened(page, "heslo.pdf", 2);
		await field(page, FILLABLE.name).fill("Jan");
		await setNextSave(page, "nove.pdf");
		await page.keyboard.press("Control+Shift+S");
		await expect.poll(() => fsState(page, "writes")).toEqual(["nove.pdf"]);
		const saved = await readSimulatedFile(page, "nove.pdf");
		const opened = await prepareForEditing(
			saved ?? new Uint8Array(),
			TEST_PASSWORD,
		);
		expect(opened.ok && opened.value.wasEncrypted).toBe(true);
		expect(opened.ok && (await valuesIn(opened.value.bytes))["jmeno"]).toBe(
			"Jan",
		);
	});
});

test.describe("anglicky (026)", () => {
	test.use({ locale: "en-US" });

	test("nabídka a hlášky jsou anglicky", async ({ page }) => {
		await openForm(page);
		await field(page, FILLABLE.password).fill("secret");
		await page.keyboard.press("Enter");
		await expect(message(page)).toContainText("Anyone could read a password");
		await field(page, FILLABLE.signature).click();
		await expect(message(page)).toContainText("use the “Sign” button");
		await field(page, FILLABLE.button).click();
		await expect(message(page)).toContainText("doesn't run scripts");
		await page.getByRole("button", { name: "More options" }).click();
		await expect(
			page.getByRole("menuitemcheckbox", { name: "Highlight form fields" }),
		).toBeVisible();
		await setNextSave(page, "copy.pdf");
		await page.getByRole("menuitem", { name: "Save locked copy…" }).click();
		await expect(message(page)).toContainText("The locked copy “copy.pdf”");
		expect(await fsState(page, "lastSuggestedName")).toBe(
			FILE.replace(".pdf", " – locked.pdf"),
		);
	});
});

test("200 stránek a 4000 polí: otevření do 2 sekund, další pole nečeká @vykon", async ({
	page,
}) => {
	const doc = await PDFDocument.create();
	const form = doc.getForm();
	for (let number = 1; number <= 200; number++) {
		const sheet = doc.addPage([595.28, 841.89]);
		for (let i = 0; i < 20; i++) {
			const each = form.createTextField(`pole.${number}.${i}`);
			each.addToPage(sheet, {
				x: 100,
				y: 780 - i * 35,
				width: 200,
				height: 20,
			});
		}
	}
	const bytes = await doc.save();
	await gotoApp(page);
	await seedFile(page, "dlouhy.pdf", bytes);
	await setNextOpen(page, ["dlouhy.pdf"]);
	const start = Date.now();
	await page.locator("#open-button").click();
	const each = (i: number) =>
		page.locator(".form-layer").getByLabel(`pole.1.${i}`, { exact: true });
	const first = each(0);
	await expect(first).toBeAttached();
	expect(Date.now() - start).toBeLessThan(2000);
	await first.click();
	for (let i = 0; i < 5; i++) {
		await expect(each(i)).toBeEnabled();
		const typing = Date.now();
		await each(i).fill(`Text ${i}`);
		await page.keyboard.press("Enter");
		await expect(page.locator(".form-picture")).toHaveCount(i + 1);
		expect(Date.now() - typing).toBeLessThan(500);
	}
});
