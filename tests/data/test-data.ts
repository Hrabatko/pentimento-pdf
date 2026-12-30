// Description of the test data in one place: the generator
// (scripts/generate-test-pdfs.ts) creates the PDFs from it and the tests check
// against it what should be in them.

export const DATA_FILES = {
	czech: "cesky.pdf",
	long: "dlouhy-200-stran.pdf",
	password: "heslo.pdf",
	corrupted: "poskozeny.pdf",
	notPdf: "neni-pdf.pdf",
	signed: "podepsany.pdf",
	textEdit: "upravy-textu.pdf",
	missingGlyph: "chybejici-znak.pdf",
	scan: "sken.pdf",
	nested: "vnorene-objekty.pdf",
	zeroWidth: "nulova-sirka.pdf",
	scanText: "sken-text.pdf",
	oddlyWritten: "podivne-zapsane.pdf",
	pageLink: "odkaz-ve-strance.pdf",
	contents: "obsah-a-formular.pdf",
	lineParts: "casti-radku.pdf",
	bookmarks: "zalozky-pdfa.pdf",
	layers: "vrstvy-a-popisky.pdf",
	formAndComments: "formular-a-komentare.pdf",
	/** What is in it: tests/support/fillable-form.ts. */
	fillable: "formular-k-vyplneni.pdf",
	/** What is in it: tests/support/hidden-data.ts. */
	hiddenData: "skryte-udaje.pdf",
	/** What is in it: tests/support/contract.ts. */
	contract: "smlouva.pdf",
	/** For rectangles and scans of hiding personal data (027). */
	signatureAndScan: "podpis-a-sken.pdf",
	/** Paragraphs of all kinds (018): tests/support/paragraph-document.ts. */
	paragraphs: "odstavce.pdf",
} as const;

// An imitation of a scan with text for text recognition (008): page 1 is only
// an A4 image (150 DPI) with rendered lines (Noto Sans font), page 2 ordinary
// text, page 3 empty. Only page 1 can be recognised.
export const SCAN_TEXT = {
	dpi: 150,
	size: 40,
	lines: [
		"Faktura č. 2026-001",
		"Dodavatel: Contoso s.r.o.",
		"Celkem k úhradě: 1 250 Kč",
		"Invoice total: 1250 CZK",
	],
	/** Words that search must find after recognition. */
	searchable: ["Faktura", "Contoso", "úhradě", "Invoice", "1250"],
	normalPage: "Normal text page",
} as const;

// A document imitating a PDF from PowerPoint: a simple TrueType font (fully
// embedded) whose width table has zero for the unused character "Z", even
// though the glyph is in the font. A reader would draw "Z" over the next
// character.
export const ZERO_WIDTH = { line: "TEXT", zeroWidthChar: "Z" } as const;

// Valid pages written in ways other programs sometimes use (findings Z-002,
// Z-003, Z-008). Every page has one line of text, 14 points as shown:
// 1. a small picture written directly in the page content, with "EI" (the mark
//    of its end) in its data;
// 2. the page leaves its content at half size for whatever is added after it;
// 3. the font's table of characters contains blocks in braces.
export const ODDLY_WRITTEN = {
	picture: "Stranka s drobnym obrazkem",
	zoomed: "Stranka se zapnutym zmensenim",
	table: "Písmo s neobvyklou tabulkou znaků",
} as const;

// A document with a link written directly in the page object, not as an object
// of its own (finding Z-011), and with a title and an author (Z-001). Both must
// survive saving with a password.
export const PAGE_LINK = {
	text: "Odkaz na example.com (funguje v Adobe Readeru)",
	url: "https://example.com/faktura",
	title: "Dokument s odkazem",
	author: "Klient A",
} as const;

// A document for archiving (PDF/A) with a bookmark for each page: deleting a
// page removes its bookmark (Z-038), and a password needs consent (Z-014).
export const BOOKMARKS = {
	pages: ["Úvod", "Tajná kapitola", "Závěr"],
} as const;

// A document whose page 1 links to pages 2 and 3, with a form field filled in
// on every page (review 2026-12-23): extracting or deleting pages must not
// leave the other pages or their values in the file.
export const CONTENTS = {
	pages: ["Obsah", "Kapitola 2", "Kapitola 3"],
	values: ["Klient A", "Klient B", "Klient C"],
} as const;

// A document with its own page numbers and a layer that is switched off (check
// of the fixes 2026-12-23, findings Z-041, Z-042, Z-045 and Z-047). The fonts
// are embedded whole.
export const LAYERS = {
	labels: ["i", "ii", "A-1", "A-2"],
	/** Page 1: the note lies in the switched off layer, nobody sees it. */
	visible: "Cena pro zákazníka: 1500 Kč",
	hiddenNote: "Interní poznámka: marže 30 %",
	/** Page 2: the second part is lighter only by transparency. */
	light: ["Dodání: ", "do 14 dnů", " od objednávky"],
	/** Page 3: cells in a nested object, the line between them on the page. */
	cells: ["1500 Kč", "ks"],
	last: "Podpisy",
} as const;

// Filled-in form fields and comments (023). Boxes are [x0, y0, x1, y1] in page
// coordinates. Page 1 = fields, page 2 = comments, page 3 = turned by 90°.
export const FORM = {
	line: "Vedle pole je obyčejný text",
	/** A line under the comments that only mark text. */
	markedLine: "Zvýrazněný řádek textu",
	name: { value: "Klient A", box: [200, 700, 400, 724] },
	readOnly: { value: "Smlouva 2026-001", box: [200, 660, 400, 684] },
	/** Filled in without a ready-made look (only the value is in the file). */
	noLook: { value: "Žluťoučký kůň", box: [200, 620, 400, 638] },
	choiceNoLook: { value: "Brno", box: [200, 580, 400, 604] },
	choice: { value: "Praha", box: [200, 540, 400, 564] },
	list: { value: "Měsíčně", box: [200, 470, 400, 524] },
	checked: { box: [200, 430, 220, 450] },
	unchecked: { box: [240, 430, 260, 450] },
	radio: { chosen: [200, 390, 220, 410], other: [240, 390, 260, 410] },
	/** Its script would change the title of the window. */
	button: { value: "Odeslat", box: [200, 340, 300, 366] },
	hidden: { value: "Skryté pole", box: [200, 300, 400, 324] },
	comments: {
		highlight: [50, 756, 220, 776],
		underline: [50, 716, 220, 736],
		strikeOut: [50, 676, 220, 696],
		freeText: { value: "Text na stránce", box: [300, 700, 480, 730] },
		stamp: { value: "SCHVÁLENO", box: [300, 640, 480, 680] },
		square: [300, 560, 480, 620],
		ink: [300, 480, 480, 540],
		hidden: [50, 480, 220, 540],
	},
	note: {
		author: "Klient B",
		text: "Prosím doplnit datum.\nDěkuji.",
		box: [50, 620, 70, 640],
	},
	links: {
		page: [50, 400, 220, 420],
		web: { url: "https://example.com/", box: [50, 360, 220, 380] },
	},
	/** On the turned page. */
	turned: { value: "Klient C", box: [200, 400, 400, 424] },
} as const;

// Lines made of several parts and a table, written the way common programs
// write them (review 2026-12-23, findings Z-015 to Z-022). The fonts are
// embedded whole, so any letter can be typed without a fallback font.
export const LINE_PARTS = {
	/** Drawn twice, slightly shifted: an imitation of a bold font. */
	doubled: "Cenová nabídka",
	/** Regular, bold and regular again. */
	bold: ["Cena: ", "1250 Kč", " bez DPH"],
	/** Black, red and black again. */
	coloured: ["Stav: ", "nezaplaceno", " do konce roku"],
	/** The spaces aren't characters, only shifts (LaTeX). */
	shifts: "Mezery jsou tady jen posuny",
	/** The same shift between all letters. */
	spacedOut: "ROZPÁLENÝ",
	/** Cells next to each other; those of the second row have their own clip. */
	table: [
		["Papír", "10", "1500 Kč"],
		["Tužka", "2", "15 Kč"],
	],
	/** Font Symbol, codes "abc". */
	symbol: "αβχ",
} as const;

// A document with text in nested page objects (007), font Helvetica.
// Positions are in page coordinates (after converting via /Matrix and cm).
export const NESTED = {
	// Page 1: an object scaled to half (Matrix 0.5, offset 100, 300) with text of
	// size 20 (10 on the page); inside it a level-2 object and inside that a
	// level-3 object, each 100 points (in object coordinates) lower.
	levels: [
		{ text: "Scaled form title", x: 125, y: 600 },
		{ text: "Second level text", x: 125, y: 550 },
		{ text: "Third level text", x: 125, y: 500 },
	],
	levelFontSize: 10,
	// Page 2: its own object and a shared object (that one is also on page 3).
	unique: { text: "Unique box text", x: 50, y: 700 },
	shared: { text: "Shared footer text", x: 50, y: 50 },
	// Page 4: an object without its own resources (takes the font from the page).
	inherited: { text: "Inherited resources text", x: 50, y: 700 },
	// Page 5: the same object drawn twice (the second time 200 points lower).
	twice: { text: "Twice drawn text", x: 50, y: 700, offset: 200 },
	// Page 6: an object with damaged content; page 7: an object that draws itself.
	broken: { text: "Broken text", x: 50, y: 700 },
	cycle: { text: "Cycle text", x: 50, y: 700 },
	// Pages 8 and 9: a shared object containing an object drawn only by it
	// (an edit on page 8 must copy both).
	sharedParent: { text: "Shared parent child text", x: 50, y: 400 },
	// Page 10: an object rotated by 90° (the text is vertical on the page).
	rotated: { text: "Rotated form text" },
	// Page 11: an object with a narrow boundary (/BBox) tight around the line —
	// longer text would be clipped.
	clipped: { text: "Clipped box", x: 50, y: 700, bbox: [45, 690, 140, 715] },
} as const;

// An imitation of a scan: one A4 page with only an image (no font or text).
// The image has a margin of `margin` points around it, so that a place outside
// it can be checked too.
export const SCAN = { margin: 20 } as const;

// A document imitating a PDF from the Windows print driver: the embedded font
// subset has only the characters T, E, X, but the ToUnicode table also lists
// "S" with a code for which there is no glyph in the font. Without checking
// the font, "S" would be written but a reader wouldn't draw it.
export const MISSING_GLYPH = { line: "TEXT", unmappedChar: "S" } as const;

// Document for rewriting text (006). Page 1: standard fonts (Helvetica,
// Times), two columns at the same height. Page 2: hand-written content with
// TJ, ', colour and a transformation. Page 3: rotated by 90°. Pages 4 and 5
// imitate PDFs from PowerPoint (see below).
export const TEXT_EDIT = {
	page1: {
		title: "Invoice 2026-001",
		total: "Total: 1250 CZK",
		paid: "Paid",
		serif: "Serif line in Times",
	},
	page2: {
		kerned: "Hello world",
		first: "First",
		second: "Second line",
	},
	page3: { rotated: "Rotated page text" },
	// Page 4 as from PowerPoint: every word in its own q…BT…ET…Q.
	page4: { words: ["Slide", "title", "here"], line: "Slide title here" },
	// Page 5: text only inside a nested page object (Form XObject).
	page5: { nested: "Nested slide text" },
} as const;

// A test password, not a real one.
export const TEST_PASSWORD = "testovaci-heslo";

export const LONG_DOCUMENT_PAGES = 200;

const A4: [number, number] = [595.28, 841.89];
const A4_LANDSCAPE: [number, number] = [841.89, 595.28];
const A5: [number, number] = [419.53, 595.28];

// Three pages of different sizes and orientations with Czech text.
// The word "kůň" is in the document exactly 3× (twice on page 1, once on
// page 3), the word "řež" once; "rez" is not in the document.
export const CZECH_PAGES = [
	{
		size: A4,
		lines: [
			"Příliš žluťoučký kůň úpěl ďábelské ódy.",
			"Druhý kůň stál opodál.",
			"Ěščřžýáíéůú ĚŠČŘŽÝÁÍÉŮÚ",
		],
	},
	{
		size: A4_LANDSCAPE,
		lines: ["Stránka na šířku.", "Zde je slovo řež."],
	},
	{
		size: A5,
		lines: ["Menší stránka A5.", "Poslední KŮŇ."],
	},
] as const;

export const CZECH_WORD_COUNT = { kun: 3, rez: 1 } as const;
