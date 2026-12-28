// An empty form with every kind of field (spec 026), written the way common
// programs write forms: the font of the fields is Helvetica, which lacks Czech
// letters. Boxes are [x0, y0, x1, y1] in page coordinates.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@cantoo/fontkit";
import {
	degrees,
	PageSizes,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	type PDFPage,
	type PDFRef,
	PDFString,
	StandardFonts,
} from "@cantoo/pdf-lib";

export type Box = readonly [number, number, number, number];

/** What a dictionary is made of (pdf-lib doesn't export the type). */
type Literal = NonNullable<Parameters<PDFDocument["context"]["stream"]>[1]>;

export const FILLABLE = {
	name: { label: "Jméno a příjmení", box: [200, 740, 400, 762] },
	/** Must be filled in; aligned to the right. */
	amount: { label: "Částka", box: [200, 705, 400, 727] },
	/** One box for each of ten characters. */
	number: { label: "Rodné číslo", box: [200, 670, 400, 692] },
	/** At most four characters. */
	postcode: { label: "Zkratka", box: [440, 670, 520, 692] },
	note: { label: "Poznámka", box: [200, 590, 400, 655] },
	/** The size of the text follows the field. */
	fitted: { label: "Nadpis", box: [200, 545, 400, 575] },
	city: {
		label: "Město",
		box: [200, 510, 400, 532],
		options: ["Praha", "Brno", "Ostrava"],
	},
	/** The list offers items, but anything can be typed too. */
	colour: {
		label: "Barva",
		box: [200, 475, 400, 497],
		options: ["červená", "modrá"],
	},
	days: {
		label: "Dny",
		box: [200, 400, 400, 460],
		/** What the file holds and what is shown. */
		options: [
			["po", "Pondělí"],
			["ut", "Úterý"],
			["st", "Středa"],
			["ct", "Čtvrtek"],
		],
	},
	consent: { label: "Souhlas", box: [200, 365, 216, 381] },
	/** No picture of the mark in the file. */
	plainCheck: { label: "Novinky", box: [240, 365, 256, 381] },
	transport: {
		label: "Doprava",
		boxes: { posta: [200, 335, 216, 351], osobne: [240, 335, 256, 351] },
	},
	password: { label: "Heslo k účtu", box: [200, 300, 400, 322] },
	readOnly: { label: "Číslo smlouvy", box: [200, 265, 400, 287] },
	button: { label: "Odeslat", box: [200, 220, 300, 245] },
	/** On page 1 and on the turned page 2 under one name. */
	client: {
		label: "Klient",
		box: [200, 185, 400, 207],
		turnedBox: [200, 300, 222, 500],
	},
} as const;

export const READ_ONLY_VALUE = "2026-001";

const GREY = [0.5, 0.5, 0.5];

async function build(filled: boolean): Promise<PDFDocument> {
	const doc = await PDFDocument.create();
	doc.registerFontkit(fontkit);
	const { context } = doc;
	const root = join(import.meta.dirname, "..", "..");
	const label = await doc.embedFont(
		await readFile(
			join(
				root,
				"node_modules/@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf",
			),
		),
		{ subset: true },
	);
	const helvetica = await doc.embedFont(StandardFonts.Helvetica);
	const bold = await doc.embedFont(StandardFonts.HelveticaBold);
	const first = doc.addPage(PageSizes.A4);
	const second = doc.addPage(PageSizes.A4);
	second.setRotation(degrees(90));
	const fields: PDFRef[] = [];
	const boxes = new Map<PDFPage, PDFRef[]>([
		[first, []],
		[second, []],
	]);

	const widget = (page: PDFPage, box: Box, rest: Literal): PDFRef => {
		const ref = context.register(
			context.obj({
				Type: "Annot",
				Subtype: "Widget",
				Rect: [...box],
				F: 4,
				P: page.ref,
				MK: { BC: GREY },
				BS: { W: 1, S: "S" },
				...rest,
			}),
		);
		boxes.get(page)?.push(ref);
		return ref;
	};
	const field = (
		id: string,
		{ label: text, box }: { label: string; box: Box },
		rest: Literal,
	): PDFRef => {
		const ref = widget(first, box, {
			T: PDFString.of(id),
			TU: PDFHexString.fromText(text),
			DA: PDFString.of("/Helv 12 Tf 0 g"),
			...rest,
		});
		fields.push(ref);
		first.drawText(`${text}:`, {
			// Beside another field: on the other side of the box.
			x: box[0] > 200 ? box[2] + 6 : 50,
			y: box[3] - 15,
			size: 11,
			font: label,
		});
		return ref;
	};
	const text = (value: string) => PDFHexString.fromText(value);

	field("jmeno", FILLABLE.name, { FT: "Tx" });
	field("castka", FILLABLE.amount, { FT: "Tx", Ff: 1 << 1, Q: 2 });
	field("rodneCislo", FILLABLE.number, { FT: "Tx", Ff: 1 << 24, MaxLen: 10 });
	field("zkratka", FILLABLE.postcode, { FT: "Tx", MaxLen: 4 });
	field("poznamka", FILLABLE.note, { FT: "Tx", Ff: 1 << 12 });
	field("nadpis", FILLABLE.fitted, {
		FT: "Tx",
		Q: 1,
		DA: PDFString.of("/HeBo 0 Tf 0 0 1 rg"),
		MK: { BC: GREY, BG: [1, 1, 0.8] },
	});
	field("mesto", FILLABLE.city, {
		FT: "Ch",
		Ff: 1 << 17,
		Opt: FILLABLE.city.options.map(text),
	});
	field("barva", FILLABLE.colour, {
		FT: "Ch",
		Ff: (1 << 17) | (1 << 18),
		Opt: FILLABLE.colour.options.map(text),
	});
	field("dny", FILLABLE.days, {
		FT: "Ch",
		Ff: 1 << 21,
		Opt: FILLABLE.days.options.map((option) => option.map(text)),
	});

	const mark = (box: Box, on: boolean): PDFRef => {
		const size = box[2] - box[0];
		return context.register(
			context.flateStream(
				`q 0.5 G 1 w 0.5 0.5 ${size - 1} ${size - 1} re S Q${
					on ? ` q 0 g 4 4 ${size - 8} ${size - 8} re f Q` : ""
				}`,
				{ Type: "XObject", Subtype: "Form", BBox: [0, 0, size, size] },
			),
		);
	};
	const pictures = (box: Box, state: string) => ({
		N: { [state]: mark(box, true), Off: mark(box, false) },
	});
	field("souhlas", FILLABLE.consent, {
		FT: "Btn",
		V: "Off",
		AS: "Off",
		AP: pictures(FILLABLE.consent.box, "Ano"),
	});
	field("novinky", FILLABLE.plainCheck, { FT: "Btn", V: "Off", AS: "Off" });
	const group = context.register(
		context.obj({
			FT: "Btn",
			T: PDFString.of("doprava"),
			TU: text(FILLABLE.transport.label),
			Ff: (1 << 15) | (1 << 14),
			V: "Off",
			Kids: [],
		}),
	);
	const kids = Object.entries(FILLABLE.transport.boxes).map(([state, box]) =>
		widget(first, box, {
			Parent: group,
			AS: "Off",
			AP: pictures(box, state),
		}),
	);
	context.lookup(group, PDFDict).set(PDFName.of("Kids"), context.obj(kids));
	fields.push(group);

	field("heslo", FILLABLE.password, { FT: "Tx", Ff: 1 << 13 });
	field("smlouva", FILLABLE.readOnly, {
		FT: "Tx",
		Ff: 1,
		V: text(READ_ONLY_VALUE),
		AP: {
			N: context.register(
				context.flateStream(
					`/Tx BMC BT /F 12 Tf 2 7 Td ${helvetica.encodeText(READ_ONLY_VALUE)} Tj ET EMC`,
					{
						Type: "XObject",
						Subtype: "Form",
						BBox: [0, 0, 200, 22],
						Resources: { Font: { F: helvetica.ref } },
					},
				),
			),
		},
	});
	field("odeslat", FILLABLE.button, {
		FT: "Btn",
		Ff: 1 << 16,
		MK: { BC: GREY, CA: text(FILLABLE.button.label) },
		A: { S: "JavaScript", JS: PDFString.of('app.alert("Skript formuláře")') },
	});

	const client = context.register(
		context.obj({
			FT: "Tx",
			T: PDFString.of("klient"),
			TU: text(FILLABLE.client.label),
			DA: PDFString.of("/Helv 12 Tf 0 g"),
			...(filled ? { V: text("Klient A") } : {}),
			Kids: [],
		}),
	);
	const places = [
		widget(first, FILLABLE.client.box, { Parent: client }),
		// Turned with the page, so that it reads horizontally.
		widget(second, FILLABLE.client.turnedBox, {
			Parent: client,
			MK: { BC: GREY, R: 90 },
		}),
	];
	context.lookup(client, PDFDict).set(PDFName.of("Kids"), context.obj(places));
	fields.push(client);
	first.drawText(`${FILLABLE.client.label}:`, {
		x: 50,
		y: FILLABLE.client.box[1] + 7,
		size: 11,
		font: label,
	});

	for (const [page, refs] of boxes) {
		page.node.set(PDFName.of("Annots"), context.obj(refs));
	}
	doc.catalog.set(
		PDFName.of("AcroForm"),
		context.obj({
			Fields: fields,
			DA: PDFString.of("/Helv 0 Tf 0 g"),
			DR: { Font: { Helv: helvetica.ref, HeBo: bold.ref } },
		}),
	);
	return doc;
}

/** `filled` = the client's name is there already, without a picture. */
export const fillableForm = ({ filled = false } = {}): Promise<PDFDocument> =>
	build(filled);
