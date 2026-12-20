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

export interface ModelPage {
	/** Unrotated size; the width also identifies the page. */
	readonly width: number;
	readonly height: number;
	readonly rotation: number;
	readonly texts: readonly ModelText[];
}

export type ModelPages = readonly ModelPage[];

/** The app remembers this many steps back (003). */
const UNDO_STEPS = 50;

/** The document with Undo/Redo and the last saved state. */
export class DocumentModel {
	#states: ModelPages[];
	#position = 0;
	#saved: ModelPages;

	constructor(pages: ModelPages) {
		this.#states = [pages];
		this.#saved = pages;
	}

	get pages(): ModelPages {
		return this.#states[this.#position] ?? [];
	}

	get canUndo(): boolean {
		return this.#position > 0;
	}

	get canRedo(): boolean {
		return this.#position < this.#states.length - 1;
	}

	get dirty(): boolean {
		return this.pages !== this.#saved;
	}

	edit(pages: ModelPages): void {
		this.#states = [...this.#states.slice(0, this.#position + 1), pages].slice(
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
		this.#saved = this.pages;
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
	}));
}

/** Pages to insert from another file; `n` makes every inserted file different. */
export function insertedPages(n: number): ModelPages {
	return [0, 1].map((i) => ({
		width: 500 + n * 2 + i,
		height: 650,
		rotation: 0,
		texts: [{ added: false, lines: [`Vlozeno ${n} ${i + 1}`] }],
	}));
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
