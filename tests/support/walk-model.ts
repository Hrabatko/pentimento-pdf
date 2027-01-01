// What the document should look like during the random walk
// (tests/e2e/random-walk.spec.ts): a simple model kept by the test itself,
// independent of the app's code. After every step the app must match it.
import {
	degrees,
	PDFDocument,
	type PDFFont,
	type PDFTextField,
	StandardFonts,
} from "@cantoo/pdf-lib";

export interface ModelText {
	/** Text added in the app (020) can be moved and deleted as a whole. */
	readonly added: boolean;
	readonly lines: readonly string[];
	/**
	 * Text added on a turned page is written at an angle to the page, and such
	 * a text is rewritten in its own way (020), not as a line of the page (006).
	 */
	readonly turned?: boolean;
}

/** A signature placed in this session (012): it can be moved and deleted until saving. */
export interface ModelSignature {
	readonly id: number;
	/** A point inside it, as a part of the page as shown (from the top left). */
	readonly x: number;
	readonly y: number;
}

/** The word of a scan, with its middle as a part of the page as inserted (from the top left). */
export interface ScanWord {
	readonly word: string;
	readonly x: number;
	readonly y: number;
}

/** Size of the walk's signature as shown (5 cm wide, the image is 2 : 1), in points. */
export const SIGNATURE_SIZE = {
	width: (50 / 25.4) * 72,
	height: (25 / 25.4) * 72,
};

/** The signature point after the page is turned to the right (90) or left (270). */
export function turnedSignature(
	signature: ModelSignature,
	degrees: 90 | 270,
): ModelSignature {
	const { x, y } = signature;
	return degrees === 90
		? { ...signature, x: 1 - y, y: x }
		: { ...signature, x: y, y: 1 - x };
}

/** A form field (026); fields of one name have one value. */
export interface ModelField {
	readonly name: string;
	readonly kind: "text" | "check";
	/** In points of the page, from the bottom left corner. */
	readonly box: readonly [x: number, y: number, width: number, height: number];
}

/** Values of the fields; a ticked box has TICKED, an empty one "". */
export type ModelValues = Readonly<Record<string, string>>;
export const TICKED = "ano";

export interface ModelPage {
	/** Unrotated size; the width also identifies the page. */
	readonly width: number;
	readonly height: number;
	readonly rotation: number;
	readonly texts: readonly ModelText[];
	/** A paragraph of more rows, edited as a whole (018); its first word is unique. */
	readonly paragraph?: string;
	readonly fields?: readonly ModelField[];
	/** Pictures drawn on the page: a photo page (019), signatures (012). */
	readonly images: number;
	/** Signatures placed in the app, in the order of placing (the last one on top). */
	readonly signatures?: readonly ModelSignature[];
	/** The page is a picture of a text (a scan, 008). */
	readonly scan?: ScanWord;
	/**
	 * The page went through text recognition (008). `word` = it must be found;
	 * null = what was recognised can't be told in advance (a photo, or a scan
	 * turned to the side or signed over).
	 */
	readonly recognized?: { readonly word: string | null };
}

/** Pages the app offers for recognition: a picture without any text. */
export const isScanPage = (page: ModelPage): boolean =>
	page.images > 0 && page.texts.length === 0;

/** A scan whose word recognition must read: upright, unsigned, not done yet. */
export const isReadableScan = (page: ModelPage): boolean =>
	isScanPage(page) &&
	page.scan !== undefined &&
	page.recognized === undefined &&
	page.rotation === 0 &&
	page.images === 1;

/** The pages after text recognition: the app does all scans at once. */
export function recognizedPages(pages: ModelPages): ModelPages {
	return pages.map((page) =>
		isScanPage(page) && page.recognized === undefined
			? {
					...page,
					recognized: {
						word: isReadableScan(page) ? (page.scan?.word ?? null) : null,
					},
				}
			: page,
	);
}

export type ModelPages = readonly ModelPage[];

/** What the document says about itself (021). */
export interface ModelProperties {
	readonly title: string | null;
	/** The program it was made in is written in it. */
	readonly producer: boolean;
}

/** The documents of the walk are made by pdf-lib, which writes itself in them. */
const START_PROPERTIES: ModelProperties = { title: null, producer: true };

/** One state of the document in the Undo/Redo history. */
export interface ModelState {
	readonly pages: ModelPages;
	readonly properties: ModelProperties;
	readonly values: ModelValues;
	/** The opening password the document is saved with (005); null = none. */
	readonly password: string | null;
}

/** The app remembers this many steps back (003). */
const UNDO_STEPS = 50;

/** The document with Undo/Redo and the last saved state. */
export class DocumentModel {
	#states: ModelState[];
	#position = 0;
	#saved: ModelState;
	/** Signatures saved once are baked in: they can't be moved or deleted any more (012). */
	readonly #frozen = new Set<number>();

	constructor(
		pages: ModelPages,
		password: string | null = null,
		properties = START_PROPERTIES,
		values: ModelValues = {},
	) {
		const state = { pages, password, properties, values };
		this.#states = [state];
		this.#saved = state;
	}

	get state(): ModelState {
		const state = this.#states[this.#position];
		if (state === undefined) {
			throw new Error("Historie modelu je prázdná.");
		}
		return state;
	}

	get pages(): ModelPages {
		return this.state.pages;
	}

	get password(): string | null {
		return this.state.password;
	}

	get values(): ModelValues {
		return this.state.values;
	}

	get properties(): ModelProperties {
		return this.state.properties;
	}

	get canUndo(): boolean {
		return this.#position > 0;
	}

	get canRedo(): boolean {
		return this.#position < this.#states.length - 1;
	}

	get dirty(): boolean {
		return this.state !== this.#saved;
	}

	edit(pages: ModelPages): void {
		this.#push({ ...this.state, pages });
	}

	setPassword(password: string | null): void {
		this.#push({ ...this.state, password });
	}

	setProperties(properties: ModelProperties): void {
		this.#push({ ...this.state, properties });
	}

	fill(name: string, value: string): void {
		const values = { ...this.state.values, [name]: value };
		this.#push({ ...this.state, values });
	}

	#push(state: ModelState): void {
		this.#states = [...this.#states.slice(0, this.#position + 1), state].slice(
			-(UNDO_STEPS + 1),
		);
		this.#position = this.#states.length - 1;
	}

	/** Edits one page (0-based index). */
	editPage(index: number, change: (page: ModelPage) => ModelPage): void {
		this.edit(this.pages.map((page, i) => (i === index ? change(page) : page)));
	}

	undo(): void {
		this.#position = Math.max(0, this.#position - 1);
	}

	redo(): void {
		this.#position = Math.min(this.#states.length - 1, this.#position + 1);
	}

	save(): void {
		this.#saved = this.state;
		for (const page of this.pages) {
			for (const signature of page.signatures ?? []) {
				this.#frozen.add(signature.id);
			}
		}
	}

	/**
	 * Signatures of the page that can still be moved or deleted and that no
	 * later one covers (a click selects the top one).
	 */
	editableSignatures(index: number): ModelSignature[] {
		const page = this.pages[index];
		if (page === undefined) {
			return [];
		}
		const shown = shownSize(page);
		const width = SIGNATURE_SIZE.width / shown.width;
		const height = SIGNATURE_SIZE.height / shown.height;
		const editable = (page.signatures ?? []).filter(
			(signature) => !this.#frozen.has(signature.id),
		);
		return editable.filter((signature, i) =>
			editable
				.slice(i + 1)
				.every(
					(later) =>
						Math.abs(later.x - signature.x) >= width ||
						Math.abs(later.y - signature.y) >= height,
				),
		);
	}
}

/** Page sizes as shown (after rotation). */
export function shownSize(page: ModelPage): { width: number; height: number } {
	return page.rotation % 180 === 0
		? { width: page.width, height: page.height }
		: { width: page.height, height: page.width };
}

/** Pages of very different sizes, as in real life: A4, landscape, a photo, a receipt. */
const SIZES = [
	[595, 842],
	[842, 596],
	[1500, 1125],
	[300, 700],
	[612, 792],
	[420, 594],
] as const;

/** Words of paragraphs; none is a part of the other texts of the walk. */
const PARAGRAPH_WORDS = [
	"dodavatel",
	"zavazuje",
	"v",
	"zakazky",
	"a",
	"objednatele",
	"do",
	"dne",
	"podle",
	"smlouvy",
] as const;

/** Words for a paragraph; `n` makes every one different. */
export const paragraphWords = (count: number, n: number): string[] =>
	Array.from(
		{ length: count },
		(_, i) => PARAGRAPH_WORDS[(i * 7 + n) % PARAGRAPH_WORDS.length] ?? "",
	);

/** Where the paragraph is on a page: under the lines, above the fields. */
const PARAGRAPH = { x: 40, fromTop: 170, width: 220, size: 12, leading: 17 };

/** Divides the text into rows like a text editor. */
function paragraphRows(text: string, font: PDFFont): string[] {
	const rows: string[] = [];
	for (const word of text.split(" ")) {
		const last = rows.at(-1);
		const longer = `${last} ${word}`;
		if (
			last !== undefined &&
			font.widthOfTextAtSize(longer, PARAGRAPH.size) <= PARAGRAPH.width
		) {
			rows[rows.length - 1] = longer;
		} else {
			rows.push(word);
		}
	}
	return rows;
}

export function startPages(): ModelPages {
	return SIZES.map(([width, height], index) => ({
		width,
		height,
		rotation: index === 4 ? 90 : 0,
		texts: [
			{ added: false, lines: [`Nadpis strany ${index + 1}`] },
			{ added: false, lines: [`Castka ${index + 1}00 CZK`] },
		],
		images: 0,
		// The page 5 is turned to the side.
		...([0, 3, 4].includes(index)
			? {
					paragraph: [
						`Odstavec${index + 1}`,
						...paragraphWords(24, index),
					].join(" "),
				}
			: {}),
		fields: [
			{ name: `Pole ${index + 1}`, kind: "text", box: [40, 40, 150, 24] },
			{ name: `Volba ${index + 1}`, kind: "check", box: [210, 42, 20, 20] },
			// One field on two pages.
			...(index % 3 === 0
				? [{ name: "Spolecne", kind: "text", box: [40, 80, 150, 24] } as const]
				: []),
		],
	}));
}

/** Pages to insert from another file; `n` makes every inserted file different. */
export function insertedPages(n: number): ModelPages {
	return [0, 1].map((i) => ({
		width: 500 + n * 2 + i,
		height: 650,
		rotation: 0,
		texts: [{ added: false, lines: [`Vlozeno ${n} ${i + 1}`] }],
		images: 0,
	}));
}

/** Pixel sizes of photos for inserting (019); multiples of 4 give whole points. */
export const PHOTO_SIZES = [
	[400, 300],
	[300, 400],
	[800, 600],
	[240, 640],
] as const;

/** Pixel size of a scan; a page of 600 × 300 points, so that recognition is quick. */
export const SCAN_SIZE = [800, 400] as const;

/** Words for scans: long enough and without letters recognition mixes up. */
export const SCAN_WORDS = [
	"Contoso",
	"Smlouva",
	"Faktura",
	"Zahrada",
	"Dodavatel",
	"Souhrn",
	"Kontrakt",
	"Pozemek",
] as const;

/** A photo page as the app creates it: A4 by the photo's shape, or the photo's size at 96 DPI. */
export function photoPage(
	[width, height]: readonly [number, number],
	mode: "a4" | "image",
): ModelPage {
	const landscape = width > height;
	const size =
		mode === "image"
			? { width: (width * 72) / 96, height: (height * 72) / 96 }
			: landscape
				? { width: 842, height: 595 }
				: { width: 595, height: 842 };
	return { ...size, rotation: 0, texts: [], images: 1 };
}

/** Creates the PDF the model describes; `scan` = the picture (PNG) of its scanned pages. */
export async function pdfOf(
	pages: ModelPages,
	scan?: Uint8Array,
): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const font = await doc.embedFont(StandardFonts.Helvetica);
	const form = pages.some((page) => page.fields) ? doc.getForm() : null;
	const texts = new Map<string, PDFTextField>();
	for (const page of pages) {
		const pdfPage = doc.addPage([page.width, page.height]);
		for (const { name, kind, box } of page.fields ?? []) {
			const [x, y, width, height] = box;
			const place = { x, y, width, height };
			if (kind === "check") {
				form?.createCheckBox(name).addToPage(pdfPage, place);
				continue;
			}
			const field = texts.get(name) ?? form?.createTextField(name);
			if (field !== undefined) {
				texts.set(name, field);
				field.addToPage(pdfPage, place);
			}
		}
		page.texts
			.flatMap((text) => text.lines)
			.forEach((line, index) => {
				pdfPage.drawText(line, {
					x: 40,
					y: page.height - 60 - index * 50,
					size: 18,
					font,
				});
			});
		if (page.paragraph !== undefined) {
			const { x, fromTop, size, leading } = PARAGRAPH;
			for (const [i, row] of paragraphRows(page.paragraph, font).entries()) {
				const y = page.height - fromTop - i * leading;
				pdfPage.drawText(row, { x, y, size, font });
			}
		}
		if (page.scan !== undefined && scan !== undefined) {
			const { width, height } = page;
			pdfPage.drawImage(await doc.embedPng(scan), {
				x: 0,
				y: 0,
				width,
				height,
			});
		}
		pdfPage.setRotation(degrees(page.rotation));
	}
	return doc.save();
}
