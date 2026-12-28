// Spec 023 – filled-in form fields and comments are seen on the page as in
// Adobe Reader, only for reading.

import {
	PDFDocument,
	PDFName,
	type PDFPage,
	PDFString,
	StandardFonts,
} from "@cantoo/pdf-lib";
import { DATA_FILES, FORM, TEST_PASSWORD } from "../data/test-data.ts";
import { readSimulatedFile, seedFile, setNextOpen } from "./fs-mock.ts";
import {
	asksWhenClosing,
	expectOpened,
	gotoApp,
	openBytes,
	openViaPicker,
} from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

type Area = readonly [number, number, number, number];
/** Turned clockwise by degrees; the coordinates stay those of the PDF page. */
type Turn = 0 | 90;

const A4 = [595.28, 841.89] as const;
const FILE = DATA_FILES.formAndComments;

const pageOf = (page: Page, number: number) =>
	page.locator(`.page[data-page-number="${number}"]`);
const large = (page: Page, number: number) =>
	pageOf(page, number).locator(".canvasWrapper");
const small = (page: Page, number: number) =>
	page.locator(`.thumb[data-index="${number - 1}"] canvas`);
const bubble = (page: Page) => page.getByRole("tooltip");
const message = (page: Page) => page.locator("#message");
const editButton = (page: Page) =>
	page.getByRole("button", { name: "Upravit text" });

async function openForm(page: Page): Promise<void> {
	// Without the colour of the fields (026) the values can be measured.
	await page.addInitScript(() =>
		localStorage.setItem("pentimento-pdf.form-highlight", "off"),
	);
	await gotoApp(page);
	await openViaPicker(page, FILE);
	await expectOpened(page, FILE, 3);
}

async function goTo(page: Page, number: number): Promise<void> {
	await page.locator("#page-input").fill(String(number));
	await page.locator("#page-input").press("Enter");
	// Drawn only when it is seen.
	await expect(pageOf(page, number).locator(".textLayer")).toBeAttached();
	await expect(pageOf(page, number).locator(".annotationLayer")).toBeAttached();
}

/** Where an area of the PDF page is on the screen. */
async function onScreen(
	picture: ReturnType<typeof large>,
	[x0, y0, x1, y1]: Area,
	turn: Turn = 0,
) {
	const box = await picture.boundingBox();
	if (box === null) {
		throw new Error("The page isn't seen.");
	}
	const [width, height] = A4;
	const [left, top, right, bottom] =
		turn === 0
			? [x0 / width, 1 - y1 / height, x1 / width, 1 - y0 / height]
			: [y0 / height, x0 / width, y1 / height, x1 / width];
	return {
		x: box.x + left * box.width,
		y: box.y + top * box.height,
		width: (right - left) * box.width,
		height: (bottom - top) * box.height,
	};
}

async function centerOf(page: Page, number: number, area: Area) {
	const box = await onScreen(large(page, number), area);
	return [box.x + box.width / 2, box.y + box.height / 2] as const;
}

/** How much of the area isn't white (0–1), from a real picture of the window. */
async function painted(
	page: Page,
	picture: ReturnType<typeof large>,
	area: Area,
	turn: Turn = 0,
): Promise<number> {
	const png = await page.screenshot({
		clip: await onScreen(picture, area, turn),
	});
	return page.evaluate(async (base64) => {
		const image = new Image();
		image.src = `data:image/png;base64,${base64}`;
		await image.decode();
		const canvas = new OffscreenCanvas(image.width, image.height);
		const context = canvas.getContext("2d");
		if (context === null) {
			throw new Error("No 2D canvas.");
		}
		context.drawImage(image, 0, 0);
		const { data } = context.getImageData(0, 0, image.width, image.height);
		let count = 0;
		for (let i = 0; i < data.length; i += 4) {
			if (Math.min(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0) < 225) {
				count++;
			}
		}
		return count / (data.length / 4);
	}, png.toString("base64"));
}

/** The inside of a field, without its frame. */
const inside = ([x0, y0, x1, y1]: Area): Area => [
	x0 + 2,
	y0 + 2,
	x1 - 2,
	y1 - 2,
];

/** Only the letters: the inside of a field where its value is written. */
const valueIn = ([x0, y0, , y1]: Area): Area => [
	x0 + 2,
	y0 + 3,
	x0 + 50,
	y1 - 3,
];

const seen = (
	page: Page,
	picture: ReturnType<typeof large>,
	area: Area,
	name: string,
	turn: Turn = 0,
) =>
	expect
		.poll(() => painted(page, picture, area, turn), { message: name })
		.toBeGreaterThan(0.02);

test.describe("co je vidět (023)", () => {
	const fields = {
		"textové pole": valueIn(FORM.name.box),
		"pole jen pro čtení": valueIn(FORM.readOnly.box),
		"pole bez hotového vzhledu": valueIn(FORM.noLook.box),
		"rozbalovací seznam": valueIn(FORM.choice.box),
		"seznam bez hotového vzhledu": valueIn(FORM.choiceNoLook.box),
		"vybraná položka seznamu": inside(FORM.list.box),
		"zaškrtnuté políčko": inside(FORM.checked.box),
		"vybraný přepínač": inside(FORM.radio.chosen),
		tlačítko: inside(FORM.button.box),
	} as const;

	test("vyplněná pole na stránce i v náhledu; skryté pole ne", async ({
		page,
	}) => {
		await openForm(page);
		for (const picture of [large(page, 1), small(page, 1)]) {
			for (const [name, area] of Object.entries(fields)) {
				await seen(page, picture, area, name);
			}
			expect(await painted(page, picture, FORM.hidden.box)).toBe(0);
		}
		// A ticked box differs from an empty one, a chosen option from the other.
		const ink = (area: Area) => painted(page, large(page, 1), inside(area));
		expect(await ink(FORM.checked.box)).toBeGreaterThan(
			(await ink(FORM.unchecked.box)) + 0.05,
		);
		expect(await ink(FORM.radio.chosen)).toBeGreaterThan(
			(await ink(FORM.radio.other)) + 0.05,
		);
	});

	test("komentáře na stránce i v náhledu; skrytý komentář ne", async ({
		page,
	}) => {
		await openForm(page);
		await goTo(page, 2);
		const { comments, note } = FORM;
		const [hx, hy, , hTop] = comments.highlight;
		for (const picture of [large(page, 2), small(page, 2)]) {
			for (const [name, area] of Object.entries({
				// To the right of the letters there is only the comment.
				zvýraznění: [hx + 162, hy + 2, hx + 168, hTop - 2],
				podtržení: [212, 714, 219, 720],
				přeškrtnutí: [212, 681, 219, 691],
				"text na stránce": valueIn(comments.freeText.box),
				razítko: comments.stamp.box,
				tvar: comments.square,
				kresba: comments.ink,
				"ikona poznámky": note.box,
			} satisfies Record<string, Area>)) {
				await seen(page, picture, area, name);
			}
			expect(await painted(page, picture, comments.hidden)).toBe(0);
		}
	});

	test("na otočené stránce a po otočení stránky", async ({ page }) => {
		await openForm(page);
		await goTo(page, 3);
		const turned = valueIn(FORM.turned.box);
		await seen(page, large(page, 3), turned, "pole na stránce", 90);
		await seen(page, small(page, 3), turned, "pole v náhledu", 90);
		await page.locator('.thumb[data-index="0"]').click();
		await page.locator("#rotate-right").click();
		await expect(page).toHaveTitle(`*${FILE} – Pentimento PDF`);
		for (const [name, area] of Object.entries(fields)) {
			await seen(page, large(page, 1), area, name, 90);
			await seen(page, small(page, 1), area, name, 90);
		}
	});

	test("při přiblížení je obraz pole ostrý jako stránka", async ({ page }) => {
		await openForm(page);
		for (const zoom of ["200", "50"]) {
			const button = zoom === "200" ? "#zoom-in" : "#zoom-out";
			for (let i = 0; i < 4; i++) {
				await page.locator(button).click();
			}
			// Some fields have a picture of their own above the page.
			await expect
				.poll(() =>
					pageOf(page, 1)
						.locator(".annotationLayer canvas")
						.evaluateAll((pictures) =>
							Math.min(
								...pictures.map(
									(canvas) =>
										(canvas as HTMLCanvasElement).width /
										canvas.getBoundingClientRect().width /
										window.devicePixelRatio,
								),
							),
						),
				)
				.toBeGreaterThan(0.95);
			await seen(
				page,
				large(page, 1),
				valueIn(FORM.readOnly.box),
				"pole jen pro čtení",
			);
		}
	});

	test("vzhled elektronického podpisu; program o platnosti nic netvrdí", async ({
		page,
	}) => {
		const doc = await PDFDocument.create();
		const font = await doc.embedFont(StandardFonts.Helvetica);
		const sheet = doc.addPage([...A4]);
		const { context } = doc;
		const look = context.register(
			context.flateStream(
				"0 0 1 RG 1 1 178 38 re S BT /F1 14 Tf 10 14 Td (Podepsal Klient A) Tj ET",
				{
					Type: "XObject",
					Subtype: "Form",
					BBox: [0, 0, 180, 40],
					Resources: { Font: { F1: font.ref } },
				},
			),
		);
		addAnnotation(sheet, {
			Subtype: "Widget",
			FT: "Sig",
			T: PDFString.of("podpis"),
			Rect: [100, 600, 280, 640],
			F: 132,
			AP: { N: look },
		});
		await gotoApp(page);
		await openBytes(page, "podepsane.pdf", await doc.save());
		await expectOpened(page, "podepsane.pdf", 1);
		await seen(page, large(page, 1), [105, 605, 275, 635], "podpis");
		await seen(page, small(page, 1), [105, 605, 275, 635], "podpis v náhledu");
		await expect(page.locator("body")).not.toContainText(/platný podpis/i);
	});

	test("dokument s heslem", async ({ page }) => {
		const doc = await PDFDocument.load(await formBytes(page));
		doc.encrypt({
			userPassword: TEST_PASSWORD,
			ownerPassword: TEST_PASSWORD,
			permissions: {},
		});
		await openBytes(
			page,
			"tajne.pdf",
			await doc.save({ updateFieldAppearances: false }),
		);
		await page.locator("#password-input").fill(TEST_PASSWORD);
		await page.locator("#password-input").press("Enter");
		await expectOpened(page, "tajne.pdf", 3);
		await seen(page, large(page, 1), valueIn(FORM.name.box), "pole");
		await seen(page, large(page, 1), valueIn(FORM.noLook.box), "bez vzhledu");
	});
});

type Entries = NonNullable<Parameters<PDFDocument["context"]["stream"]>[1]>;

function addAnnotation(page: PDFPage, entries: Entries): void {
	const { context } = page.doc;
	page.node.addAnnot(context.register(context.obj(entries)));
}

/** The sample as bytes (from the simulated disk). */
async function formBytes(page: Page): Promise<Uint8Array> {
	await openForm(page);
	const bytes = await readSimulatedFile(page, FILE);
	if (bytes === null) {
		throw new Error("The sample isn't there.");
	}
	return bytes;
}

test.describe("poznámky (023)", () => {
	test("po najetí myší ukáže autora a text, po odjetí zmizí", async ({
		page,
	}) => {
		await openForm(page);
		await goTo(page, 2);
		await expect(bubble(page)).toBeHidden();
		const [x, y] = await centerOf(page, 2, FORM.note.box);
		await page.mouse.move(x, y);
		await expect(bubble(page)).toBeVisible();
		await expect(bubble(page)).toContainText(FORM.note.author);
		await expect(bubble(page)).toContainText("Prosím doplnit datum.");
		await expect(bubble(page)).toContainText("Děkuji.");
		// Only text: nothing to type into and nothing to click.
		await expect(
			bubble(page).locator("input, textarea, button, a, [contenteditable]"),
		).toHaveCount(0);
		await page.mouse.move(x + 150, y + 150);
		await expect(bubble(page)).toBeHidden();
		// Also away from the page at once.
		await page.mouse.move(x, y);
		await expect(bubble(page)).toBeVisible();
		await page.mouse.move(5, 5);
		await expect(bubble(page)).toBeHidden();
	});

	test("dlouhá poznámka na okraji: bublina je celá v okně a jde v ní posouvat", async ({
		page,
	}) => {
		const doc = await PDFDocument.create();
		const sheet = doc.addPage([...A4]);
		addAnnotation(sheet, {
			Subtype: "Text",
			Rect: [570, 600, 590, 620],
			F: 28,
			// A name of an icon nobody knows must not leave a broken picture.
			Name: "Neznama",
			Contents: PDFString.of(`${"Dlouhy text. ".repeat(300)}KONEC`),
		});
		await gotoApp(page);
		await openBytes(page, "poznamka.pdf", await doc.save());
		await expectOpened(page, "poznamka.pdf", 1);
		const area = [570, 598, 592, 620] as const;
		await seen(page, large(page, 1), area, "ikona");
		await seen(page, small(page, 1), area, "ikona v náhledu");
		const [x, y] = await centerOf(page, 1, area);
		await page.mouse.move(x, y);
		await expect(bubble(page)).toBeInViewport({ ratio: 1 });
		const box = await bubble(page).boundingBox();
		await page.mouse.move(
			(box?.x ?? 0) + (box?.width ?? 0) / 2,
			(box?.y ?? 0) + (box?.height ?? 0) / 2,
		);
		await page.mouse.wheel(0, 300);
		await expect
			.poll(() => bubble(page).evaluate((element) => element.scrollTop))
			.toBeGreaterThan(50);
		await expect(bubble(page)).toBeVisible();
	});

	test("bublina je hned u své poznámky i po krátké poznámce na okraji", async ({
		page,
	}) => {
		const doc = await PDFDocument.create();
		const sheet = doc.addPage([...A4]);
		doc.addPage([...A4]);
		const edge = [570, 600, 592, 622] as const;
		const low = [200, 400, 222, 422] as const;
		for (const [rect, text] of [
			[edge, "A"],
			[low, "Delsi text poznamky. ".repeat(15)],
		] as const) {
			addAnnotation(sheet, {
				Subtype: "Text",
				Rect: [...rect],
				F: 28,
				Name: "Note",
				Contents: PDFString.of(text),
			});
		}
		await gotoApp(page);
		await openBytes(page, "poznamky.pdf", await doc.save());
		await expectOpened(page, "poznamky.pdf", 2);
		await seen(page, large(page, 1), edge, "ikona");
		// The second note is close to the bottom of the window: its bubble is above.
		const before = await onScreen(large(page, 1), low);
		await page.locator("#viewer-container").evaluate((element, bottom) => {
			element.scrollTop += bottom + 40 - window.innerHeight;
		}, before.y + before.height);
		await page.mouse.move(...(await centerOf(page, 1, edge)));
		await expect(bubble(page)).toHaveText("A");
		await page.mouse.move(...(await centerOf(page, 1, low)));
		await expect(bubble(page)).toContainText("Delsi text");
		const icon = await onScreen(large(page, 1), low);
		const box = await bubble(page).boundingBox();
		const gap = icon.y - ((box?.y ?? 0) + (box?.height ?? 0));
		expect(Math.abs(gap)).toBeLessThan(3);
	});
});

test.describe("nic se nemění (023)", () => {
	test("kliknutí na pole jen pro čtení, na tlačítko se skriptem, komentář ani odkaz nic nezmění", async ({
		page,
		context,
	}) => {
		await openForm(page);
		page.on("dialog", (dialog) => {
			throw new Error(`Nečekané okno: ${dialog.message()}`);
		});
		const address = page.url();
		const click = async (number: number, area: Area) => {
			const [x, y] = await centerOf(page, number, area);
			await page.mouse.click(x, y);
			await page.mouse.dblclick(x, y);
		};
		// The other fields can be filled in since 026 (forms.spec.ts).
		await click(1, FORM.readOnly.box);
		await expect(message(page)).toBeHidden();
		// Since 026 a button at least says why it does nothing.
		await click(1, FORM.button.box);
		await expect(message(page)).toContainText("spouští skript");
		await page.locator("#message-close").click();
		await page.keyboard.type("x");
		await goTo(page, 2);
		for (const area of [
			FORM.comments.freeText.box,
			FORM.comments.stamp.box,
			FORM.links.web.box,
			FORM.links.page,
			FORM.note.box,
		]) {
			await click(2, area);
		}
		await expect(page.locator("#page-input")).toHaveValue("2");
		expect(page.url()).toBe(address);
		expect(context.pages()).toHaveLength(1);
		// Nor can the keyboard get to a link or what pdf.js makes of a field.
		for (const layer of await page.locator(".annotationLayer").all()) {
			await expect(layer).toHaveJSProperty("inert", true);
		}
		await expect(page.locator(".annotationLayer input")).toHaveCount(0);
		await expect(page.locator("#save-button")).toBeDisabled();
		await expect(page).toHaveTitle(`${FILE} – Pentimento PDF`);
		expect(await asksWhenClosing(page)).toBe(false);
		await expect(message(page)).toBeHidden();
	});

	test("po úpravě a uložení zůstanou všechna pole i komentáře a pole jde vyplnit", async ({
		page,
	}) => {
		await openForm(page);
		await page.locator('.thumb[data-index="2"]').click();
		await page.locator("#rotate-right").click();
		await expect(page).toHaveTitle(`*${FILE} – Pentimento PDF`);
		await page.keyboard.press("Control+S");
		await expect(page).toHaveTitle(`${FILE} – Pentimento PDF`);
		const bytes = await readSimulatedFile(page, FILE);
		const doc = await PDFDocument.load(bytes ?? new Uint8Array());
		const form = doc.getForm();
		expect(form.getTextField("jmeno").getText()).toBe(FORM.name.value);
		expect(form.getTextField("skryte").getText()).toBe(FORM.hidden.value);
		expect(form.getTextField("smlouva").isReadOnly()).toBe(true);
		expect(form.getDropdown("mesto").getSelected()).toEqual([
			FORM.choice.value,
		]);
		expect(form.getCheckBox("souhlas").isChecked()).toBe(true);
		expect(form.getRadioGroup("doprava").getSelected()).toBe("posta");
		// The program doesn't add a look to a field on its own.
		const [noLook] = form.getTextField("bezVzhledu").acroField.getWidgets();
		expect(noLook?.dict.has(PDFName.of("AP"))).toBe(false);
		const annotations = doc.getPage(1).node.Annots();
		expect(annotations?.size()).toBe(11);
		form.getTextField("jmeno").setText("Klient D");
		expect(form.getTextField("jmeno").getText()).toBe("Klient D");
	});
});

test.describe("úpravy textu (023)", () => {
	test("dvojklik na pole jen pro čtení a na text komentáře řekne, proč upravit nejde", async ({
		page,
	}) => {
		await openForm(page);
		await editButton(page).click();
		const outline = page.locator(".text-line-outline");
		const readOnly = await centerOf(page, 1, FORM.readOnly.box);
		await page.mouse.move(...readOnly);
		await expect(outline).toHaveAttribute("title", /pole formuláře/);
		await page.mouse.dblclick(...readOnly);
		await expect(message(page)).toContainText("pole formuláře");
		await expect(message(page)).toContainText("jen ke čtení");
		await expect(page.locator(".text-line-editor")).toHaveCount(0);
		await page.locator("#message-close").click();
		await goTo(page, 2);
		const text = await centerOf(page, 2, FORM.comments.freeText.box);
		await page.mouse.move(...text);
		await expect(outline).toHaveAttribute("title", /komentář/);
		await page.mouse.dblclick(...text);
		await expect(message(page)).toContainText("komentář");
		await expect(message(page)).toContainText("Adobe Readeru");
	});

	test("řádek vedle pole a zvýrazněný řádek jdou upravit jako dosud", async ({
		page,
	}) => {
		await openForm(page);
		await editButton(page).click();
		const editor = page.locator(".text-line-editor");
		await pageOf(page, 1).getByText("Jméno:").dblclick({ force: true });
		await expect(editor).toHaveValue("Jméno:");
		await editor.fill("Klient:");
		await page.keyboard.press("Enter");
		await expect(
			pageOf(page, 1).locator(".textLayer").getByText("Klient:"),
		).toBeAttached();
		// The edit kept the fields (also those without a look).
		await seen(page, large(page, 1), valueIn(FORM.name.box), "pole");
		await seen(page, large(page, 1), valueIn(FORM.noLook.box), "bez vzhledu");
		await goTo(page, 2);
		const [x0, y0, , y1] = FORM.comments.highlight;
		await page.mouse.dblclick(
			...(await centerOf(page, 2, [x0, y0, x0 + 100, y1])),
		);
		await expect(editor).toHaveValue(FORM.markedLine);
	});

	test("označování textu a hledání vedle polí fungují jako dosud", async ({
		page,
	}) => {
		await openForm(page);
		const line = pageOf(page, 1).locator(".textLayer").getByText(FORM.line);
		const box = await line.boundingBox();
		await page.mouse.dblclick((box?.x ?? 0) + 10, (box?.y ?? 0) + 8);
		await expect
			.poll(() => page.evaluate(() => getSelection()?.toString().trim()))
			.toBe("Vedle");
		await page.keyboard.press("Control+F");
		await page.keyboard.type("obyčejný");
		await page.keyboard.press("Enter");
		await expect(page.locator("#find-result")).toContainText("1");
		await expect(page.locator(".textLayer .highlight.selected")).toHaveText(
			"obyčejný",
		);
	});

	test("přidaný text přes pole: vloží se, program upozorní; jde přesunout i vrátit", async ({
		page,
	}) => {
		await openForm(page);
		await editButton(page).click();
		await page.getByRole("button", { name: "Přidat text" }).click();
		const [x0, , , top] = FORM.name.box;
		const at = await onScreen(large(page, 1), [
			x0 + 60,
			top - 6,
			x0 + 61,
			top - 5,
		]);
		await page.mouse.click(at.x, at.y);
		await expect(page.locator(".text-add-editor")).toBeFocused();
		await page.keyboard.type("Jan Novák");
		await page.keyboard.press("Control+Enter");
		const added = pageOf(page, 1).locator(".textLayer").getByText("Jan Novák");
		await expect(added).toBeAttached();
		await expect(message(page)).toContainText("pole formuláře");
		await expect(message(page)).toContainText("zakrýt");
		await page.locator("#message-close").click();
		// The added text itself can still be edited there.
		await added.dblclick({ force: true });
		await expect(page.locator(".text-line-editor")).toHaveValue("Jan Novák");
		await page.keyboard.press("Escape");
		// Dragged into the empty space there is nothing to report.
		const box = await added.boundingBox();
		const [x, y] = [
			(box?.x ?? 0) + (box?.width ?? 0) / 2,
			(box?.y ?? 0) + (box?.height ?? 0) / 2,
		];
		await page.mouse.move(x, y);
		await expect(page.locator(".text-line-outline")).toHaveAttribute(
			"title",
			/přesunout/,
		);
		await page.mouse.down();
		await page.mouse.move(x + 250, y, { steps: 5 });
		await page.mouse.up();
		await expect
			.poll(async () => (await added.boundingBox())?.x ?? 0)
			.toBeGreaterThan((box?.x ?? 0) + 200);
		await expect(message(page)).toBeHidden();
		await page.keyboard.press("Control+Z");
		await page.keyboard.press("Control+Z");
		await expect(added).toHaveCount(0);
		await expect(page).toHaveTitle(`${FILE} – Pentimento PDF`);
	});
});

test.describe("anglicky (023)", () => {
	test.use({ locale: "en-US" });

	test("hláška u pole je anglicky", async ({ page }) => {
		await openForm(page);
		await page.getByRole("button", { name: "Edit text" }).click();
		await page.mouse.dblclick(...(await centerOf(page, 1, FORM.readOnly.box)));
		await expect(message(page)).toContainText("This form field can't");
	});
});

test("formulář s 200 stránkami ukáže první stránku i s poli do 2 sekund @vykon", async ({
	page,
}) => {
	const doc = await PDFDocument.create();
	const form = doc.getForm();
	for (let number = 1; number <= 200; number++) {
		const sheet = doc.addPage([...A4]);
		for (let i = 0; i < 5; i++) {
			const field = form.createTextField(`pole.${number}.${i}`);
			field.setText(`Klient ${number}`);
			field.addToPage(sheet, { x: 100, y: 700 - i * 40, width: 200 });
			// The slowest case: the look of every field has to be made.
			for (const { dict } of field.acroField.getWidgets()) {
				dict.delete(PDFName.of("AP"));
			}
		}
	}
	const bytes = await doc.save({ updateFieldAppearances: false });
	await gotoApp(page);
	await seedFile(page, "dlouhy-formular.pdf", bytes);
	await setNextOpen(page, ["dlouhy-formular.pdf"]);
	const start = Date.now();
	await page.locator("#open-button").click();
	await expect(pageOf(page, 1).locator("canvas").first()).toBeVisible();
	await expect
		.poll(() => painted(page, large(page, 1), [102, 705, 150, 745]), {
			intervals: [50],
		})
		.toBeGreaterThan(0.02);
	expect(Date.now() - start).toBeLessThan(2000);
	// A page the user jumps to is prepared only then.
	await goTo(page, 150);
	await seen(
		page,
		large(page, 150),
		[102, 705, 150, 745],
		"pole na straně 150",
	);
	await seen(page, small(page, 150), [102, 705, 150, 745], "náhled strany 150");
});
