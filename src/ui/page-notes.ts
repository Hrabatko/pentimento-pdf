// The text of a note or another comment, shown while the mouse is over it
// (spec 023). Only for reading: the comment itself stays as it is in the file.
import { AnnotationType, type PDFDocumentProxy } from "pdfjs-dist";
import { type AnnotationData, annotationsOf } from "./annotation-data.ts";
import type { PdfView } from "./pdf-view.ts";

/** Their text is seen on the page, or they are not comments at all. */
const WITHOUT_BUBBLE: ReadonlySet<number> = new Set([
	AnnotationType.FREETEXT,
	AnnotationType.LINK,
	AnnotationType.POPUP,
	AnnotationType.WIDGET,
]);

type Notes = ReadonlyMap<string, AnnotationData>;

const contains = (box: DOMRect, x: number, y: number): boolean =>
	x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

export class PageNotes {
	/** Of the document the user sees; null = none. */
	private readonly view: () => PdfView | null;
	private readonly bubble: HTMLElement;
	private readonly author: HTMLElement;
	private readonly text: HTMLElement;
	/** The comment whose bubble is shown. */
	private shown: Element | null = null;
	/** Where the mouse is; reading the notes of a page takes a moment. */
	private mouse: readonly [number, number] = [0, 0];
	private notes = new Map<number, Promise<Notes>>();
	private notesFor: PDFDocumentProxy | null = null;

	constructor(view: () => PdfView | null) {
		this.view = view;
		this.bubble = document.createElement("div");
		this.bubble.className = "note-bubble";
		this.bubble.role = "tooltip";
		this.bubble.hidden = true;
		this.author = document.createElement("strong");
		this.text = document.createElement("p");
		this.bubble.append(this.author, this.text);
		document.body.append(this.bubble);
		this.listen();
	}

	private listen(): void {
		document.addEventListener("mousemove", (event) => {
			this.mouse = [event.clientX, event.clientY];
			// A drag (selecting text, moving a signature) isn't reading notes.
			if (event.buttons !== 0) {
				this.hide();
				return;
			}
			// A long note can be scrolled, so the mouse may move onto the bubble.
			if (event.target instanceof Node && this.bubble.contains(event.target)) {
				return;
			}
			void this.hover(event.target);
		});
		document.addEventListener("mouseleave", () => this.hide());
		// The container of every document, whichever is shown.
		const hideOver = ({ target }: Event): void => {
			const container = this.view()?.scrollContainer;
			if (target instanceof Node && container?.contains(target) === true) {
				this.hide();
			}
		};
		document.addEventListener("scroll", hideOver, true);
		document.addEventListener("mousedown", hideOver, true);
	}

	/** Also when another document is shown (015). */
	hide(): void {
		this.shown = null;
		this.bubble.hidden = true;
	}

	private notesOf(pdf: PDFDocumentProxy, pageIndex: number): Promise<Notes> {
		if (pdf !== this.notesFor) {
			this.notes.clear();
			this.notesFor = pdf;
		}
		const cached = this.notes.get(pageIndex);
		if (cached !== undefined) {
			return cached;
		}
		const pending = pdf
			.getPage(pageIndex + 1)
			.then(annotationsOf)
			.then(
				(annotations) =>
					new Map(
						annotations
							.filter(
								({ type, text }) =>
									!WITHOUT_BUBBLE.has(type) && text.trim() !== "",
							)
							.map((annotation) => [annotation.id, annotation]),
					),
				// The document was replaced meanwhile (an edit); the next move of the
				// mouse reads the new one.
				() => new Map<string, AnnotationData>(),
			);
		this.notes.set(pageIndex, pending);
		return pending;
	}

	private async hover(target: EventTarget | null): Promise<void> {
		const view = this.view();
		const page =
			target instanceof Element &&
			view?.scrollContainer.contains(target) === true
				? target.closest<HTMLElement>(".page")
				: null;
		const pageIndex = Number(page?.dataset["pageNumber"]) - 1;
		const pdf = view?.pdfDocument ?? null;
		if (page === null || pdf === null || !Number.isInteger(pageIndex)) {
			this.hide();
			return;
		}
		const notes = await this.notesOf(pdf, pageIndex);
		const [x, y] = this.mouse;
		// pdf.js knows where it has drawn them, also on a turned page.
		const under = [
			...page.querySelectorAll<HTMLElement>(
				".annotationLayer section[data-annotation-id]",
			),
		]
			.map((element) => ({
				element,
				note: notes.get(element.dataset["annotationId"] ?? ""),
				box: element.getBoundingClientRect(),
			}))
			.filter(({ note, box }) => note !== undefined && contains(box, x, y))
			// A small note may lie inside a large shape.
			.sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)
			.at(0);
		if (under?.note === undefined) {
			this.hide();
		} else if (under.element !== this.shown) {
			this.show(under.element, under.note, under.box);
		}
	}

	private show(element: Element, note: AnnotationData, box: DOMRect): void {
		this.shown = element;
		this.author.textContent = note.author;
		this.author.hidden = note.author === "";
		// Older programs separate lines by CR only.
		this.text.textContent = note.text.replace(/\r\n?/g, "\n");
		// Measured in the corner: at the right edge it would be squeezed.
		Object.assign(this.bubble.style, { left: "0px", top: "0px" });
		this.bubble.hidden = false;
		this.bubble.scrollTop = 0;
		// Right next to the comment (without a gap), inside the window.
		const { width, height } = this.bubble.getBoundingClientRect();
		const below = box.bottom + height <= window.innerHeight;
		Object.assign(this.bubble.style, {
			left: `${Math.max(0, Math.min(box.left, window.innerWidth - width))}px`,
			top: `${below ? box.bottom : Math.max(0, box.top - height)}px`,
		});
	}
}
