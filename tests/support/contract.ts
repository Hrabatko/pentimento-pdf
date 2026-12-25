// A made-up contract full of personal data (spec 027): for the tests of the
// copy without them and for trying it by hand (tests/data/smlouva.pdf). The
// data are also where they can't be seen on the page.
import {
	PageSizes,
	type PDFDocument,
	PDFHexString,
	PDFName,
	type PDFPage,
	PDFString,
} from "@cantoo/pdf-lib";
import { addLink, newDocument } from "./hiding.ts";

/** What must not be anywhere in the copy after hiding the two people and the company. */
export const CONTRACT_DATA = {
	person: "Jan Novák",
	otherPerson: "Eva Veselá",
	company: "Contoso Stavby, s.r.o.",
} as const;

const FIRST = [
	"SMLOUVA O DÍLO č. 2026/015",
	"",
	"Objednatel: Contoso Stavby, s.r.o., IČO 12345679,",
	"se sídlem Dlouhá 12, 110 00 Praha 1, zastoupená jednatelem Janem Novákem",
	"",
	"Zhotovitelka: Eva Veselá, r. č. 855101/0006, bytem Krátká 5, 602 00 Brno,",
	"telefon +420 777 123 456, e-mail eva.vesela@example.com,",
	"číslo účtu 19-2000145399/0800",
	"",
	"1. Zhotovitelka provede pro objednatele opravu střechy domu za cenu",
	"125 000 Kč. Cenu uhradí Contoso Stavby do 14 dnů od předání díla.",
	"2. Dílo za objednatele převezme Jan Novák, v jeho nepřítomnosti Jana",
	"Nováková. O převzetí sepíší s Evou Veselou protokol.",
	"3. Novák prohlašuje, že je oprávněn za společnost Contoso",
	"Stavby jednat samostatně.",
	"",
	"Za objednatele podepsal:",
];

const SECOND = [
	"PŘÍLOHA Č. 1 – KONTAKTNÍ OSOBY",
	"",
	"JAN NOVÁK, jan.novak@example.com",
	"J. Novák je k zastižení ve všední dny od 8 do 16 hodin.",
	"Reklamace vyřizuje paní Novákové kolegyně Veselá.",
	"",
	"Karel Novotný ve firmě Contoso už nepracuje.",
];

function write(page: PDFPage, rows: readonly string[], at = 770): void {
	for (const [i, text] of rows.entries()) {
		page.drawText(text, { x: 56, y: at - 20 * i, size: 12 });
	}
}

/** Two pages of text and one without any (like a scan). */
export async function contractDocument(): Promise<PDFDocument> {
	const { doc, font } = await newDocument();
	const { context } = doc;
	const pages = [FIRST, SECOND, []].map((rows) => {
		const page = doc.addPage(PageSizes.A4);
		page.setFont(font);
		write(page, rows);
		return page;
	});
	const [first, second, third] = pages;
	if (first === undefined || second === undefined || third === undefined) {
		throw new Error("Smlouva nemá všechny stránky.");
	}
	third.drawRectangle({ x: 56, y: 500, width: 300, height: 200 });

	const signature = doc.getForm().createTextField("podpis");
	signature.setText("Jan Novák");
	signature.addToPage(first, {
		x: 56,
		y: 408,
		width: 220,
		height: 24,
		font,
	});

	addLink(second, "mailto:jan.novak@example.com");
	const comment = context.register(
		context.obj({
			Type: "Annot",
			Subtype: "Text",
			Rect: [500, 760, 520, 780],
			T: PDFHexString.fromText("Eva Veselá"),
			Contents: PDFHexString.fromText("Zeptat se Nováka na termín."),
		}),
	);
	first.node.addAnnot(comment);

	const outlines = context.nextRef();
	const bookmark = context.register(
		context.obj({
			Title: PDFHexString.fromText("Kontakty – Jan Novák"),
			Parent: outlines,
			Dest: [second.ref, "Fit"],
		}),
	);
	context.assign(
		outlines,
		context.obj({
			Type: "Outlines",
			First: bookmark,
			Last: bookmark,
			Count: 1,
		}),
	);
	doc.catalog.set(PDFName.of("Outlines"), outlines);
	doc.catalog.set(PDFName.of("Lang"), PDFString.of("cs"));
	doc.setTitle("Smlouva Novák");
	doc.setAuthor("Eva Veselá");
	return doc;
}
