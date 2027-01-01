// Microsoft Store screenshots (spec 016): creates a made-up but realistic demo
// document (a quote from the fictional company Contoso for "Client A", Czech
// and English) and takes screenshots of the real program with it at 1366×768
// — hiding personal data (in a made-up agreement) and the finished copy,
// filling in a form, rewriting text, adding text, images to PDF, tabs,
// splitting, dark mode.
// The numbers give the order in the Store. No personal data: only placeholder
// names (CLAUDE.md). Output: release/store/screenshots/.
// Usage: npm.cmd run store:screenshots (builds the app first).
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import fontkit from "@cantoo/fontkit";
import {
	PDFDocument,
	type PDFField,
	type PDFFont,
	PDFHexString,
	PDFName,
	type PDFPage,
	PDFString,
	rgb,
} from "@cantoo/pdf-lib";
import { _electron as electron, type Page } from "@playwright/test";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, "release", "store", "screenshots");
const FONTS = join(ROOT, "node_modules", "@expo-google-fonts", "noto-sans");

type Language = "cs" | "en";

interface DemoText {
	readonly file: string;
	readonly title: string;
	readonly meta: readonly string[];
	readonly intro: readonly string[];
	/** What is rewritten in the paragraph above (018). */
	readonly introChange: readonly [string, string];
	readonly items: readonly (readonly [string, string])[];
	readonly total: string;
	readonly terms: readonly string[];
	/** A form line on page 1 and the name added to it (020). */
	readonly signLine: string;
	readonly signName: string;
	/** Title and lines of the made-up receipts (images to PDF, 019). */
	readonly receiptTitle: string;
	readonly receipts: readonly (readonly string[])[];
	readonly page2Title: string;
	readonly page2: readonly string[];
	readonly page3Title: string;
	readonly page3: readonly string[];
	/** A made-up agreement full of data to hide (027). */
	readonly agreement: Agreement;
	/** A made-up order form (026). */
	readonly order: Order;
}

interface Order {
	readonly file: string;
	readonly title: string;
	readonly name: string;
	readonly email: string;
	readonly delivery: string;
	readonly deliveries: readonly [string, string];
	readonly date: string;
	readonly dates: readonly [string, string, string];
	/** Heads of the columns: item, quantity, price, total. */
	readonly columns: readonly [string, string, string, string];
	readonly items: readonly OrderItem[];
	readonly total: string;
	/** Arguments of Acrobat's AFNumber_Format: how amounts are written. */
	readonly money: string;
	readonly filled: { readonly name: string; readonly email: string };
}

interface OrderItem {
	readonly name: string;
	readonly price: string;
	readonly priceText: string;
	/** Typed into the form. */
	readonly quantity: string;
}

interface Agreement {
	readonly file: string;
	readonly title: string;
	readonly parties: readonly string[];
	readonly text: readonly string[];
	/** Added by hand in the panel; the program suggests the rest. */
	readonly name: string;
	readonly company: string;
}

const DEMO: Record<Language, DemoText> = {
	cs: {
		file: "nabidka-contoso.pdf",
		title: "Nabídka č. 2026-014",
		meta: [
			"Dodavatel: Contoso s.r.o., Vzorová 12, 110 00 Praha",
			"Odběratel: Klient A",
			"Datum: 17. 11. 2026   Platnost nabídky: 30 dní",
		],
		intro: [
			"Děkujeme za Váš zájem. Na základě našeho jednání Vám předkládáme",
			"nabídku na návrh a dodání firemních tiskovin podle níže uvedeného",
			"rozpisu. Ceny jsou uvedeny bez DPH.",
		],
		introChange: [
			"Ceny jsou uvedeny bez DPH.",
			"Ceny jsou uvedeny bez DPH, sleva 5 % je už odečtená.",
		],
		items: [
			["Grafický návrh firemní identity", "18 000 Kč"],
			["Tisk katalogů (500 ks)", "21 400 Kč"],
			["Doprava a montáž výstavních panelů", "9 000 Kč"],
		],
		total: "Celkem: 48 400 Kč",
		terms: [
			"Splatnost faktury je 14 dní ode dne vystavení. Termín dodání",
			"je do 6 týdnů od podpisu objednávky.",
		],
		signLine: "Za odběratele objednává:",
		signName: "Jana Nováková",
		receiptTitle: "ÚČTENKA",
		receipts: [
			[
				"Papír A4, 5 balení",
				"625 Kč",
				"Tonery",
				"1 890 Kč",
				"Celkem",
				"2 515 Kč",
			],
			["Oběd, 2 osoby", "378 Kč", "Káva", "110 Kč", "Celkem", "488 Kč"],
			["Jízdenka", "259 Kč", "Místenka", "35 Kč", "Celkem", "294 Kč"],
		],
		page2Title: "Harmonogram",
		page2: [
			"1. týden: úvodní schůzka a zadání",
			"2.–3. týden: návrh a připomínky",
			"4.–5. týden: tisk a kontrola kvality",
			"6. týden: dodání a montáž",
		],
		page3Title: "Obchodní podmínky",
		page3: [
			"Nabídka je nezávazná do podpisu objednávky. Změny rozsahu",
			"prací budou oceněny samostatně. Reklamace je třeba uplatnit",
			"písemně do 14 dnů od převzetí dodávky.",
		],
		agreement: {
			file: "smlouva-contoso.pdf",
			title: "Smlouva o dílo č. 2026-015",
			parties: [
				"Objednatel: Contoso s.r.o., IČO 12345679",
				"Zhotovitelka: Jana Nováková, r. č. 855101/0006",
				"Telefon: +420 777 123 456",
				"E-mail: jana.novakova@example.com",
				"Číslo účtu: 19-2000145399/0800",
			],
			text: [
				"1. Jana Nováková připraví pro Contoso s.r.o. grafický návrh",
				"katalogu do 6 týdnů od podpisu této smlouvy.",
				"2. Objednatel zaplatí Janě Novákové 18 000 Kč do 14 dnů",
				"od převzetí díla.",
				"3. Změny rozsahu prací musí Nováková předem odsouhlasit.",
			],
			name: "Jana Nováková",
			company: "Contoso s.r.o.",
		},
		order: {
			file: "objednavka-contoso.pdf",
			title: "Objednávka tiskovin",
			name: "Jméno a příjmení",
			email: "E-mail",
			delivery: "Doručení",
			deliveries: ["kurýrem", "osobní odběr"],
			date: "Termín dodání",
			dates: ["do 2 týdnů", "do 4 týdnů", "do 6 týdnů"],
			columns: ["Položka", "Kusů", "Cena za kus", "Celkem"],
			items: [
				{
					name: "Katalog A4, barevný",
					price: "35",
					priceText: "35 Kč",
					quantity: "120",
				},
				{
					name: "Vizitky, sada 100 ks",
					price: "290",
					priceText: "290 Kč",
					quantity: "3",
				},
			],
			total: "Celkem k úhradě",
			money: '0, 3, 0, 0, " K\\u010d", false',
			filled: { name: "Jana Nováková", email: "jana.novakova@example.com" },
		},
	},
	en: {
		file: "quote-contoso.pdf",
		title: "Quote No. 2026-014",
		meta: [
			"Supplier: Contoso Ltd., 12 Sample Street, London",
			"Customer: Client A",
			"Date: 17 Nov 2026   Valid for: 30 days",
		],
		intro: [
			"Thank you for your interest. Following our meeting, we are pleased",
			"to submit our quote for designing and delivering company print",
			"materials as itemised below. Prices exclude VAT.",
		],
		introChange: [
			"Prices exclude VAT.",
			"Prices exclude VAT and include 5% off.",
		],
		items: [
			["Corporate identity design", "GBP 720"],
			["Catalogue printing (500 pcs)", "GBP 860"],
			["Delivery and installation of display panels", "GBP 360"],
		],
		total: "Total: GBP 1,940",
		terms: [
			"Invoices are payable within 14 days. Delivery within 6 weeks",
			"of signing the order.",
		],
		signLine: "Ordered for the customer by:",
		signName: "Jane Smith",
		receiptTitle: "RECEIPT",
		receipts: [
			["A4 paper, 5 packs", "GBP 22", "Toner", "GBP 64", "Total", "GBP 86"],
			["Lunch for two", "GBP 31", "Coffee", "GBP 7", "Total", "GBP 38"],
			["Train ticket", "GBP 42", "Seat", "GBP 4", "Total", "GBP 46"],
		],
		page2Title: "Schedule",
		page2: [
			"Week 1: kick-off meeting and brief",
			"Weeks 2–3: design and feedback",
			"Weeks 4–5: printing and quality check",
			"Week 6: delivery and installation",
		],
		page3Title: "Terms and conditions",
		page3: [
			"This quote is not binding until the order is signed. Changes",
			"in scope will be priced separately. Complaints must be made",
			"in writing within 14 days of delivery.",
		],
		agreement: {
			file: "agreement-contoso.pdf",
			title: "Agreement No. 2026-015",
			parties: [
				"Customer: Contoso Ltd.",
				"Contractor: Jane Smith",
				"Phone: +44 20 7946 0958",
				"Email: jane.smith@example.com",
				"Account: GB82 WEST 1234 5698 7654 32",
			],
			text: [
				"1. Jane Smith will prepare a catalogue design for Contoso Ltd.",
				"within 6 weeks of signing this agreement.",
				"2. The customer will pay Jane Smith GBP 720 within 14 days",
				"of accepting the work.",
				"3. Changes in scope must be agreed with Smith in advance.",
			],
			name: "Jane Smith",
			company: "Contoso Ltd.",
		},
		order: {
			file: "order-contoso.pdf",
			title: "Print order form",
			name: "Full name",
			email: "Email",
			delivery: "Delivery",
			deliveries: ["by courier", "pick up"],
			date: "Deliver within",
			dates: ["2 weeks", "4 weeks", "6 weeks"],
			columns: ["Item", "Quantity", "Unit price", "Total"],
			items: [
				{
					name: "Catalogue A4, colour",
					price: "1.5",
					priceText: "GBP 1.50",
					quantity: "120",
				},
				{
					name: "Business cards, pack of 100",
					price: "12",
					priceText: "GBP 12.00",
					quantity: "3",
				},
			],
			total: "Total to pay",
			money: '2, 0, 0, 0, "GBP ", true',
			filled: { name: "Jane Smith", email: "jane.smith@example.com" },
		},
	},
};

interface Labels {
	readonly more: string;
	readonly editText: string;
	readonly editor: string;
	readonly addText: string;
	readonly split: string;
	readonly splitTitle: string;
	readonly dark: string;
	readonly light: string;
	readonly createPdf: string;
	readonly hide: string;
	readonly hideText: string;
	readonly company: string;
	readonly add: string;
	readonly hideSave: string;
}

const LABELS: Record<Language, Labels> = {
	cs: {
		more: "Další možnosti",
		editText: "Upravit text",
		editor: "Upravit odstavec",
		addText: "Přidat text",
		split: "Rozdělit",
		splitTitle: "Rozdělit dokument",
		dark: "Tmavý",
		light: "Světlý",
		createPdf: "Vytvořit PDF",
		hide: "Skrýt citlivé údaje…",
		hideText: "Text ke skrytí",
		company: "Firma",
		add: "Přidat",
		hideSave: "Uložit kopii…",
	},
	en: {
		more: "More options",
		editText: "Edit text",
		editor: "Edit paragraph",
		addText: "Add text",
		split: "Split",
		splitTitle: "Split document",
		dark: "Dark",
		light: "Light",
		createPdf: "Create PDF",
		hide: "Hide personal data…",
		hideText: "Text to hide",
		company: "Company",
		add: "Add",
		hideSave: "Save a copy…",
	},
};

const A4: [number, number] = [595.28, 841.89];
const ACCENT = rgb(0.12, 0.31, 0.55);

function lines(
	page: PDFPage,
	font: PDFFont,
	texts: readonly string[],
	y: number,
	size = 11,
): number {
	let top = y;
	for (const text of texts) {
		page.drawText(text, { x: 60, y: top, size, font });
		top -= size * 1.6;
	}
	return top;
}

/** An empty document with the fonts and the header of the made-up company. */
async function companyPaper() {
	const doc = await PDFDocument.create();
	doc.registerFontkit(fontkit);
	const regular = await doc.embedFont(
		await readFile(join(FONTS, "400Regular", "NotoSans_400Regular.ttf")),
		{ subset: false },
	);
	const bold = await doc.embedFont(
		await readFile(join(FONTS, "700Bold", "NotoSans_700Bold.ttf")),
		{ subset: false },
	);
	const header = (page: PDFPage, title: string) => {
		page.drawText("CONTOSO", {
			x: 60,
			y: 780,
			size: 20,
			font: bold,
			color: ACCENT,
		});
		page.drawLine({
			start: { x: 60, y: 768 },
			end: { x: 535, y: 768 },
			thickness: 1,
			color: ACCENT,
		});
		page.drawText(title, { x: 60, y: 730, size: 18, font: bold });
	};
	return { doc, regular, bold, header };
}

async function agreementDocument(language: Language): Promise<Uint8Array> {
	const { title, parties, text } = DEMO[language].agreement;
	const { doc, regular, header } = await companyPaper();
	const page = doc.addPage(A4);
	header(page, title);
	const y = lines(page, regular, parties, 695);
	lines(page, regular, text, y - 16);
	return doc.save();
}

/** Fields of the order form; the program calls them by these names. */
const ORDER_FIELDS = {
	name: "name",
	email: "email",
	delivery: "delivery",
	date: "date",
	quantity: (index: number) => `quantity${index}`,
	price: (index: number) => `price${index}`,
	itemTotal: (index: number) => `total${index}`,
	total: "total",
	courier: "courier",
	pickUp: "pickup",
} as const;

/** An empty form with totals the program calculates (026). */
async function orderDocument(language: Language): Promise<Uint8Array> {
	const text = DEMO[language].order;
	const { doc, regular, bold, header } = await companyPaper();
	const { context } = doc;
	const page = doc.addPage(A4);
	header(page, text.title);
	const form = doc.getForm();
	const write = (value: string, x: number, y: number, font = regular): void =>
		page.drawText(value, { x, y, size: 11, font });
	const place = (x: number, y: number, width: number) => ({
		x,
		y: y - 7,
		width,
		height: 22,
		font: regular,
		borderWidth: 1,
		borderColor: rgb(0.6, 0.6, 0.6),
	});
	const textField = (id: string, x: number, y: number, width: number) => {
		const field = form.createTextField(id);
		field.addToPage(page, place(x, y, width));
		field.setFontSize(11);
		return field;
	};

	write(text.name, 60, 692);
	textField(ORDER_FIELDS.name, 190, 692, 345).enableRequired();
	write(text.email, 60, 662);
	textField(ORDER_FIELDS.email, 190, 662, 345).enableRequired();
	write(text.delivery, 60, 632);
	const delivery = form.createRadioGroup(ORDER_FIELDS.delivery);
	for (const [index, state] of [
		ORDER_FIELDS.courier,
		ORDER_FIELDS.pickUp,
	].entries()) {
		const x = 192 + index * 130;
		delivery.addOptionToPage(state, page, {
			x,
			y: 629,
			width: 14,
			height: 14,
			borderWidth: 1,
			borderColor: rgb(0.4, 0.4, 0.4),
		});
		write(text.deliveries[index] ?? "", x + 22, 632);
	}
	write(text.date, 60, 602);
	const date = form.createDropdown(ORDER_FIELDS.date);
	date.addOptions([...text.dates]);
	date.addToPage(page, place(190, 602, 160));
	date.setFontSize(11);

	const columns = [60, 270, 345, 440] as const;
	for (const [index, name] of text.columns.entries()) {
		write(name, columns[index] ?? 0, 564, bold);
	}
	page.drawLine({
		start: { x: 60, y: 556 },
		end: { x: 535, y: 556 },
		thickness: 0.5,
	});
	const script = (code: string) => ({
		S: "JavaScript",
		JS: PDFHexString.fromText(code),
	});
	const calculated: PDFField[] = [];
	/** Written the way Acrobat writes it; the program reads it, never runs it. */
	const amount = (id: string, x: number, y: number, formula?: string) => {
		const field = textField(id, x, y, 95);
		field.setAlignment(2);
		field.enableReadOnly();
		field.acroField.dict.set(
			PDFName.of("AA"),
			context.obj({
				F: script(`AFNumber_Format(${text.money});`),
				K: script(`AFNumber_Keystroke(${text.money});`),
				...(formula === undefined ? {} : { C: script(formula) }),
			}),
		);
		if (formula !== undefined) {
			calculated.push(field);
		}
		return field;
	};
	const prices = text.items.map(({ name, price, priceText }, index) => {
		const y = 534 - index * 28;
		write(name, 60, y);
		textField(ORDER_FIELDS.quantity(index), 270, y, 60).setAlignment(2);
		const field = amount(ORDER_FIELDS.price(index), 338, y);
		field.setText(priceText);
		const factors = [ORDER_FIELDS.quantity(index), ORDER_FIELDS.price(index)];
		amount(
			ORDER_FIELDS.itemTotal(index),
			440,
			y,
			`AFSimple_Calculate("PRD", new Array ("${factors.join('", "')}"));`,
		);
		return { field, price };
	});
	write(text.total, 60, 476, bold);
	const totals = text.items.map((_, index) => ORDER_FIELDS.itemTotal(index));
	amount(
		ORDER_FIELDS.total,
		440,
		476,
		`AFSimple_Calculate("SUM", new Array ("${totals.join('", "')}"));`,
	);
	form.acroForm.dict.set(
		PDFName.of("CO"),
		context.obj(calculated.map(({ ref }) => ref)),
	);
	form.updateFieldAppearances(regular);
	// The value is a plain number, only its picture has the currency.
	for (const { field, price } of prices) {
		field.acroField.dict.set(PDFName.of("V"), PDFString.of(price));
	}
	return doc.save({ updateFieldAppearances: false });
}

async function demoDocument(language: Language): Promise<Uint8Array> {
	const text = DEMO[language];
	const { doc, regular, bold, header } = await companyPaper();
	const first = doc.addPage(A4);
	header(first, text.title);
	let y = lines(first, regular, text.meta, 700, 10);
	y = lines(first, regular, text.intro, y - 16);
	y -= 16;
	for (const [item, price] of text.items) {
		first.drawText(item, { x: 60, y, size: 11, font: regular });
		first.drawText(price, {
			x: 535 - regular.widthOfTextAtSize(price, 11),
			y,
			size: 11,
			font: regular,
		});
		y -= 22;
	}
	first.drawLine({
		start: { x: 60, y: y + 10 },
		end: { x: 535, y: y + 10 },
		thickness: 0.5,
	});
	first.drawText(text.total, {
		x: 535 - bold.widthOfTextAtSize(text.total, 13),
		y: y - 10,
		size: 13,
		font: bold,
	});
	const afterTerms = lines(first, regular, text.terms, y - 50);
	first.drawText(text.signLine, {
		x: 60,
		y: afterTerms - 40,
		size: 11,
		font: regular,
	});

	const second = doc.addPage(A4);
	header(second, text.page2Title);
	lines(second, regular, text.page2, 690);
	const third = doc.addPage(A4);
	header(third, text.page3Title);
	lines(third, regular, text.page3, 690);
	return doc.save();
}

async function launch(language: Language, ...files: readonly string[]) {
	const userData = await mkdtemp(join(tmpdir(), "pentimento-shots-"));
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(process.env)) {
		if (value !== undefined) {
			env[key] = value;
		}
	}
	env["PENTIMENTO_USER_DATA"] = userData;
	// Without executablePath Playwright uses require("electron"), which
	// downloads the Electron binary on first use (Electron 45 installs lazily).
	const app = await electron.launch({
		args: [".", `--lang=${language}`, ...files],
		cwd: ROOT,
		env,
	});
	const page = await app.firstWindow();
	await app.evaluate(({ BrowserWindow }) => {
		const window = BrowserWindow.getAllWindows()[0];
		window?.unmaximize();
		window?.setContentSize(1366, 768);
	});
	// A work-in-progress build marks its version; screenshots show the program,
	// not the build.
	// (The page's security policy forbids inline styles; CSSOM is allowed.)
	await page.evaluate(() => {
		const version = document.querySelector<HTMLElement>("#app-version");
		if (version !== null) {
			version.style.visibility = "hidden";
		}
	});
	await page
		.locator(".page canvas")
		.filter({ visible: true })
		.first()
		.waitFor();
	await page.waitForTimeout(1500);
	return { app, page };
}

async function shot(
	page: Page,
	language: Language,
	name: string,
): Promise<void> {
	await page.screenshot({ path: join(OUT, `${language}-${name}.png`) });
}

/** Drops made-up photos of receipts on the window (as from File Explorer). */
async function dropReceipts(page: Page, text: DemoText): Promise<void> {
	await page.evaluate(
		async ({ title, receipts }) => {
			const transfer = new DataTransfer();
			for (const [index, lines] of receipts.entries()) {
				const canvas = document.createElement("canvas");
				canvas.width = 1500;
				canvas.height = 2000;
				const g = canvas.getContext("2d");
				if (g === null) {
					throw new Error("canvas not available");
				}
				// A desk with a slightly turned paper receipt lying on it.
				g.fillStyle = ["#8a6d52", "#5d6b78", "#7a7f6a"][index % 3] ?? "#777";
				g.fillRect(0, 0, canvas.width, canvas.height);
				g.translate(750, 1000);
				g.rotate([-0.03, 0.025, -0.015][index % 3] ?? 0);
				g.shadowColor = "rgb(0 0 0 / 45%)";
				g.shadowBlur = 50;
				g.shadowOffsetY = 18;
				g.fillStyle = "#faf8f3";
				g.fillRect(-480, -800, 960, 1600);
				g.shadowColor = "transparent";
				g.fillStyle = "#222";
				g.textAlign = "center";
				g.font = "bold 92px Consolas, monospace";
				g.fillText("CONTOSO", 0, -620);
				g.font = "56px Consolas, monospace";
				g.fillText(title, 0, -520);
				for (let i = 0; i < lines.length; i += 2) {
					const y = -330 + i * 70 + (i === lines.length - 2 ? 90 : 0);
					g.font = `${i === lines.length - 2 ? "bold " : ""}52px Consolas, monospace`;
					g.textAlign = "left";
					g.fillText(lines[i] ?? "", -410, y);
					g.textAlign = "right";
					g.fillText(lines[i + 1] ?? "", 410, y);
				}
				const blob = await new Promise<Blob | null>((resolve) =>
					canvas.toBlob(resolve, "image/jpeg", 0.92),
				);
				if (blob !== null) {
					transfer.items.add(
						new File([blob], `${title.toLowerCase()}-${index + 1}.jpg`, {
							type: "image/jpeg",
						}),
					);
				}
			}
			for (const type of ["dragenter", "dragover", "drop"]) {
				document.querySelector("main")?.dispatchEvent(
					new DragEvent(type, {
						bubbles: true,
						cancelable: true,
						dataTransfer: transfer,
					}),
				);
			}
		},
		{ title: text.receiptTitle, receipts: text.receipts },
	);
}

/**
 * Hiding personal data (027): what the program suggests, a name and a company
 * added; then the saved copy with labels, opened in the program.
 */
async function hidingShots(language: Language, folder: string): Promise<void> {
	const label = LABELS[language];
	const { file, name, company } = DEMO[language].agreement;
	const path = join(folder, file);
	await writeFile(path, await agreementDocument(language));
	const { app, page } = await launch(language, path);
	await page.getByRole("button", { name: label.more }).click();
	await page.getByRole("menuitem", { name: label.hide }).click();
	const panel = page.locator("#hiding-panel");
	for (const [text, kind] of [
		[name, undefined],
		[company, label.company],
	] as const) {
		await panel.getByLabel(label.hideText).fill(text);
		if (kind !== undefined) {
			await panel.getByRole("radio", { name: kind, exact: true }).check();
		}
		await panel.getByRole("button", { name: label.add, exact: true }).click();
	}
	await page.locator("#hiding-list .hiding-item").nth(1).waitFor();
	// All the data at once: the last one added has opened itself.
	await page.locator('.hiding-open[aria-expanded="true"]').click();
	await page.waitForTimeout(800);
	await shot(page, language, "1-hide-data");
	const copy = join(folder, `${language}-copy`, file);
	await mkdir(dirname(copy), { recursive: true });
	await app.evaluate(({ dialog }, filePath) => {
		dialog.showSaveDialog = async () => ({ canceled: false, filePath });
	}, copy);
	await panel.getByRole("button", { name: label.hideSave }).click();
	await page
		.locator("#hiding-dialog")
		.getByRole("button", { name: label.hideSave })
		.click();
	await page
		.locator("#hiding-dialog")
		.waitFor({ state: "hidden", timeout: 30_000 });
	await waitForFile(copy);
	// The marked data aren't saved: end without the question about them.
	await app
		.evaluate(({ app: program }) => program.exit(0))
		.catch(() => undefined);
	const opened = await launch(language, copy);
	await shot(opened.page, language, "2-hidden-copy");
	await opened.app.close();
}

/** Filling in a form (026): the totals are calculated by the program. */
async function formShot(language: Language, folder: string): Promise<void> {
	const { file, dates, items, filled } = DEMO[language].order;
	const path = join(folder, file);
	await writeFile(path, await orderDocument(language));
	const { app, page } = await launch(language, path);
	const field = (label: string) =>
		page.locator(".form-layer").getByLabel(label, { exact: true });
	await field(ORDER_FIELDS.name).fill(filled.name);
	await field(`${ORDER_FIELDS.delivery}: ${ORDER_FIELDS.courier}`).click();
	await field(ORDER_FIELDS.date).selectOption(dates[1]);
	for (const [index, { quantity }] of items.entries()) {
		await field(ORDER_FIELDS.quantity(index)).fill(quantity);
		await page.keyboard.press("Tab");
	}
	// The last one stays being typed.
	await field(ORDER_FIELDS.email).click();
	await page.keyboard.type(filled.email);
	await page.waitForTimeout(800);
	await shot(page, language, "3-fill-form");
	// The filled-in form isn't saved: end without the question about it.
	await app
		.evaluate(({ app: program }) => program.exit(0))
		.catch(() => undefined);
}

/** More documents in tabs (015), the quote in front. */
async function tabsShot(language: Language, folder: string): Promise<void> {
	const { file, agreement, order } = DEMO[language];
	// The form was written by formShot, the agreement by hidingShots.
	const files = [file, agreement.file, order.file];
	const { app, page } = await launch(
		language,
		...files.map((name) => join(folder, name)),
	);
	const tabs = page.locator(".tab-name");
	await tabs.nth(files.length - 1).waitFor();
	await tabs.first().click();
	await page.waitForTimeout(1500);
	await shot(page, language, "7-viewing");
	await app.close();
}

/** The copy is written a moment after the dialog closes. */
async function waitForFile(path: string): Promise<void> {
	for (let attempt = 0; attempt < 100; attempt++) {
		const size = await stat(path).then(
			(info) => info.size,
			() => 0,
		);
		if (size > 0) {
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`The copy without personal data wasn't saved: ${path}`);
}

await mkdir(OUT, { recursive: true });
const documents = await mkdtemp(join(tmpdir(), "pentimento-demo-"));
for (const language of ["cs", "en"] as const) {
	const text = DEMO[language];
	const label = LABELS[language];
	const file = join(documents, text.file);
	await writeFile(file, await demoDocument(language));

	const { app, page } = await launch(language, file);
	await page.getByRole("button", { name: label.editText }).click();
	await page
		.locator('.page[data-page-number="1"] .textLayer span')
		.filter({ hasText: text.intro[1] ?? "" })
		.first()
		.dblclick();
	const field = page.getByLabel(label.editor, { exact: true });
	const before = await field.inputValue();
	await field.fill(before.replace(...text.introChange));
	await page.waitForTimeout(400);
	await shot(page, language, "4-edit-text");
	await page.keyboard.press("Escape");
	// Adding text (020): a name written next to a form line.
	await page.getByRole("button", { name: label.addText }).click();
	const signSpan = page
		.locator('.page[data-page-number="1"] .textLayer span:not(.markedContent)')
		.filter({ hasText: text.signLine })
		.first();
	// The form line is below the fold: scroll it to the middle of the window.
	await signSpan.evaluate((element) =>
		element.scrollIntoView({ block: "center" }),
	);
	await page.waitForTimeout(400);
	const signLine = await signSpan.boundingBox();
	await page.mouse.click(
		(signLine?.x ?? 0) + (signLine?.width ?? 0) + 12,
		(signLine?.y ?? 0) + 1,
	);
	await page.keyboard.type(text.signName);
	await page.waitForTimeout(400);
	await shot(page, language, "5-add-text");
	// Esc cancels the field, then Add text; the edit mode is turned off below.
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: label.editText }).click();
	await page.getByRole("button", { name: label.more }).click();
	await page.getByRole("menuitem", { name: label.split, exact: true }).click();
	await page.getByRole("dialog", { name: label.splitTitle }).waitFor();
	await page.waitForTimeout(400);
	await shot(page, language, "8-split");
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: label.more }).click();
	await page.getByRole("menuitemradio", { name: label.dark }).click();
	await page.keyboard.press("Escape");
	await page.waitForTimeout(800);
	await shot(page, language, "9-dark");
	// Images to PDF (019): the created document, whole pages, in light mode.
	await page.getByRole("button", { name: label.more }).click();
	await page.getByRole("menuitemradio", { name: label.light }).click();
	await page.keyboard.press("Escape");
	await dropReceipts(page, text);
	await page.getByRole("button", { name: label.createPdf }).click();
	await page.locator(".page").nth(2).waitFor({ state: "attached" });
	// Only once the document is laid out: opening sets its own zoom.
	await page.waitForTimeout(1500);
	await page.keyboard.press("Control+0");
	await page.waitForTimeout(1200);
	await shot(page, language, "6-images");
	// The new document isn't saved: end without the question about changes.
	await app
		.evaluate(({ app: program }) => program.exit(0))
		.catch(() => undefined);
	await hidingShots(language, documents);
	await formShot(language, documents);
	await tabsShot(language, documents);
}
console.log(`Snímky pro Microsoft Store: ${OUT}`);
