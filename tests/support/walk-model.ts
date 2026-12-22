// What the document should look like during the random walk
// (tests/e2e/random-walk.spec.ts): a simple model kept by the test itself,
// independent of the app's code. After every step the app must match it.
import { degrees, PDFDocument, StandardFonts } from "@cantoo/pdf-lib";

export interface ModelText {
	/** Text added in the app (020) can be moved and deleted as a whole. */
	readonly added: boolean;
	readonly lines: readonly string[];
	/**
	 * Text added on a turned page is written at an angle to the page, and such
	 * a line can't be rewritten (006) – only moved and deleted.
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

export interface ModelPage {
	/** Unrotated size; the width also identifies the page. */
	readonly width: number;
	readonly height: number;
	readonly rotation: number;
	readonly texts: readonly ModelText[];
	/** Pictures drawn on the page: a photo page (019), signatures (012). */
	readonly images: number;
	/** Signatures placed in the app, in the order of placing (the last one on top). */
	readonly signatures?: readonly ModelSignature[];
}

export type ModelPages = readonly ModelPage[];

/** One state of the document in the Undo/Redo history. */
export interface ModelState {
	readonly pages: ModelPages;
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

	constructor(pages: ModelPages, password: string | null = null) {
		const state = { pages, password };
		this.#states = [state];
		this.#saved = state;
	}

	get state(): ModelState {
		return this.#states[this.#position] ?? { pages: [], password: null };
	}

	get pages(): ModelPages {
		return this.state.pages;
	}

	get password(): string | null {
		return this.state.password;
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
		this.#push({ pages, password: this.password });
	}

	setPassword(password: string | null): void {
		this.#push({ pages: this.pages, password });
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

/** Creates the PDF the model describes. */
export async function pdfOf(pages: ModelPages): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const font = await doc.embedFont(StandardFonts.Helvetica);
	for (const page of pages) {
		const pdfPage = doc.addPage([page.width, page.height]);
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
		pdfPage.setRotation(degrees(page.rotation));
	}
	return doc.save();
}
