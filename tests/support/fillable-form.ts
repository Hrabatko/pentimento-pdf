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
	quantity: { label: "Počet kusů", box: [200, 150, 300, 172] },
	/** A number with two decimals and a currency. */
	price: { label: "Cena za kus", box: [200, 118, 300, 140] },
	/** The quantity times the price, calculated by the form. */
	total: { label: "Celkem", box: [200, 86, 300, 108] },
	/** To sign with a certificate. */
	signature: { label: "Podpis", box: [200, 40, 400, 76] },
	/** Only with `scripts`: calculated by a script no app but Adobe's knows. */
	discount: { label: "Sleva", box: [440, 118, 520, 140] },
} as const;

export const READ_ONLY_VALUE = "2026-001";

const GREY = [0.5, 0.5, 0.5];

/** A circle around the middle of a square box, of four curves. */
function circle(middle: number, radius: number): string {
	const bend = radius * 0.5523;
	const at = (x: number, y: number): string =>
		`${(middle + x).toFixed(2)} ${(middle + y).toFixed(2)}`;
	const curve = (...points: readonly (readonly [number, number])[]): string =>
		`${points.map(([x, y]) => at(x, y)).join(" ")} c`;
	return [
		`${at(radius, 0)} m`,
		curve([radius, bend], [bend, radius], [0, radius]),
		curve([-bend, radius], [-radius, bend], [-radius, 0]),
		curve([-radius, -bend], [-bend, -radius], [0, -radius]),
		curve([bend, -radius], [radius, -bend], [radius, 0]),
	].join(" ");
}

export interface FillableOptions {
	/** The client's name is there already, without a picture. */
	readonly filled?: boolean;
	/** Also scripts the app doesn't know; each would show that it has run. */
	readonly scripts?: boolean;
	/** Also the older description of the form (XFA). */
	readonly xfa?: boolean;
	/** The total has a picture in the file: an empty white box. */
	readonly pictured?: boolean;
}

/** What a script would do if it ran. */
export const RAN = "SPUŠTĚNO";
const SCRIPT = `app.alert("${RAN}"); this.getField("jmeno").value = "${RAN}";`;

async function build({
	filled = false,
	scripts = false,
	xfa = false,
	pictured = false,
}: FillableOptions): Promise<PDFDocument> {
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
	const script = (code: string) => ({ S: "JavaScript", JS: text(code) });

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

	// The marks most forms have: a tick in a square and a dot in a circle.
	const pictures = (box: Box, state: string, kind: "check" | "radio") => {
		const size = box[2] - box[0];
		const [frame, mark] =
			kind === "check"
				? [
						`0.5 0.5 ${size - 1} ${size - 1} re S`,
						`2 w ${size * 0.25} ${size * 0.5} m ${size * 0.42} ${size * 0.28} l ${size * 0.75} ${size * 0.75} l S`,
					]
				: [
						`${circle(size / 2, size / 2 - 0.5)} S`,
						`${circle(size / 2, size / 4)} f`,
					];
		const picture = (on: boolean): PDFRef =>
			context.register(
				context.flateStream(
					`q 0.5 G 1 w ${frame} Q${on ? ` q 0 g 0 G ${mark} Q` : ""}`,
					{ Type: "XObject", Subtype: "Form", BBox: [0, 0, size, size] },
				),
			);
		return { N: { [state]: picture(true), Off: picture(false) } };
	};
	field("souhlas", FILLABLE.consent, {
		FT: "Btn",
		V: "Off",
		AS: "Off",
		AP: pictures(FILLABLE.consent.box, "Ano", "check"),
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
			AP: pictures(box, state, "radio"),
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
		A: script(SCRIPT),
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

	// Written the way Acrobat writes them.
	const money = '2, 2, 0, 0, " K\\u010d", false';
	const number = {
		FT: "Tx",
		Q: 2,
	};
	const moneyEvents = {
		F: script(`AFNumber_Format(${money});`),
		K: script(`AFNumber_Keystroke(${money});`),
	};
	field("pocet", FILLABLE.quantity, number);
	field("cena", FILLABLE.price, { ...number, AA: moneyEvents });
	const total = field("celkem", FILLABLE.total, {
		...number,
		Ff: 1,
		AA: {
			...moneyEvents,
			C: script('AFSimple_Calculate("PRD", new Array ("pocet", "cena"));'),
		},
		...(pictured
			? {
					AP: {
						N: context.register(
							context.flateStream(
								"1 g 0 0 100 22 re f 0.5 G 0.5 0.5 99 21 re S /Tx BMC EMC",
								{ Type: "XObject", Subtype: "Form", BBox: [0, 0, 100, 22] },
							),
						),
					},
				}
			: {}),
	});
	field("podpis", FILLABLE.signature, { FT: "Sig" });
	if (scripts) {
		field("sleva", FILLABLE.discount, {
			...number,
			Ff: 1,
			AA: {
				C: script(`${SCRIPT} event.value = 5;`),
				F: script(SCRIPT),
				K: script(SCRIPT),
				V: script(SCRIPT),
				Fo: script(SCRIPT),
				Bl: script(SCRIPT),
				E: script(SCRIPT),
			},
		});
		doc.catalog.set(PDFName.of("OpenAction"), context.obj(script(SCRIPT)));
		doc.catalog.set(
			PDFName.of("Names"),
			context.obj({
				JavaScript: { Names: [PDFString.of("start"), script(SCRIPT)] },
			}),
		);
		first.node.set(PDFName.of("AA"), context.obj({ O: script(SCRIPT) }));
	}

	// The fields beside each other follow one another, whatever their order is.
	first.node.set(PDFName.of("Tabs"), PDFName.of("R"));
	for (const [page, refs] of boxes) {
		page.node.set(PDFName.of("Annots"), context.obj(refs));
	}
	doc.catalog.set(
		PDFName.of("AcroForm"),
		context.obj({
			Fields: fields,
			DA: PDFString.of("/Helv 0 Tf 0 g"),
			DR: { Font: { Helv: helvetica.ref, HeBo: bold.ref } },
			CO: [total],
			...(xfa
				? { XFA: context.register(context.flateStream("<xdp:xdp/>")) }
				: {}),
		}),
	);
	return doc;
}

export const fillableForm = (
	options: FillableOptions = {},
): Promise<PDFDocument> => build(options);
