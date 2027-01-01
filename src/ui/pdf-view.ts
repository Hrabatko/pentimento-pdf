// A wrapper around the pdf.js viewer (PDFViewer). Holds the single open
// document and translates pdf.js events into simple callbacks for main.ts.
// The viewer runs in the browser (Chrome); this file isn't used in Node.js.
import {
	AnnotationEditorType,
	AnnotationMode,
	GlobalWorkerOptions,
	getDocument,
	type PageViewport,
	PasswordResponses,
	type PDFDocumentLoadingTask,
	type PDFDocumentProxy,
	PixelsPerInch,
} from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.mjs?url";
import {
	EventBus,
	FindState,
	PDFFindController,
	PDFLinkService,
	PDFViewer,
} from "pdfjs-dist/web/pdf_viewer.mjs";
import { pageAtScroll } from "../core/current-page.ts";
import type { FieldValues } from "../core/forms/field-values.ts";
import type { FormFacts } from "../core/forms/form-facts.ts";
import { classifyLoadError, type LoadErrorKind } from "../core/load-error.ts";
import { fail, ok, type Result } from "../core/result.ts";
import { clampZoom } from "../core/zoom.ts";
import { prepareValues } from "./annotation-data.ts";
import { setCaptions, startWith } from "./forms/filled-fields.ts";
import { NOTE_ICON_URL } from "./note-icon.ts";

GlobalWorkerOptions.workerSrc = workerUrl;

// pdf.js helper data from the app's own address (scripts/copy-pdfjs-assets.ts),
// never from the internet.
const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`;

/** A document read by pdf.js, not shown yet. */
export interface LoadedPdf {
	readonly task: PDFDocumentLoadingTask;
	readonly document: PDFDocumentProxy;
	/** The one the user typed; null = none was needed. */
	readonly password: string | null;
}

/** null = the user cancelled the password. */
export type LoadResult = Result<LoadedPdf | null, LoadErrorKind>;

/** Where the view stays after an edit of the document. */
export interface KeptView {
	readonly page: number;
	/**
	 * At exactly the same place of the page (text edit, Undo/Redo) if the page
	 * count didn't change; otherwise at the top of the page.
	 */
	readonly samePlace: boolean;
	/** Filled into the `form`, but not in the data yet (026). */
	readonly values: FieldValues;
	readonly form: FormFacts;
}

/** Asks the user for a password; `null` means cancelled. */
export type PasswordPrompt = (incorrect: boolean) => Promise<string | null>;

export type FindResult =
	| { state: "pending" }
	| { state: "not-found" }
	| { state: "found"; current: number; total: number };

export type ZoomPreset = "page-fit" | "page-width";

export interface PdfViewCallbacks {
	/**
	 * `byUser` = the page change was caused by the user (scrolling, jumping to a
	 * page), not by restoring the view after reloading the document (after an
	 * edit).
	 */
	onPageChange(pageNumber: number, pageCount: number, byUser: boolean): void;
	onZoomChange(zoom: number): void;
	onFindResult(result: FindResult): void;
	/** A page (0-based index) has just been drawn, or drawn again. */
	onPageDrawn(pageIndex: number): void;
	/** The layer pdf.js lays over the page (0-based index) is ready, or changed. */
	onLayerDrawn(pageIndex: number): void;
	/** Another document, or another state of it, has replaced the shown one. */
	onDocumentChange(): void;
}

interface FindMatchesCount {
	current: number;
	total: number;
}

/** Zoom given by a mode (recomputed with the window), not a fixed number. */
function isPreset(value: unknown): value is string {
	return (
		value === "page-width" ||
		value === "page-fit" ||
		value === "page-actual" ||
		value === "auto"
	);
}

/** Width of a pdf.js page view at zoom 1 (with its rotation); 0 when unknown. */
function unitWidth(pageView: unknown): number {
	if (typeof pageView !== "object" || pageView === null) {
		return 0;
	}
	const { viewport } = pageView as { viewport?: unknown };
	if (typeof viewport !== "object" || viewport === null) {
		return 0;
	}
	const { width, scale } = viewport as Record<string, unknown>;
	return typeof width === "number" && typeof scale === "number" && scale > 0
		? width / scale
		: 0;
}

/** The part of a pdf.js page view used to draw the page again. */
interface ResettablePage {
	reset(options: Readonly<Record<string, boolean>>): void;
}

const canBeReset = (pageView: unknown): pageView is ResettablePage =>
	typeof pageView === "object" &&
	pageView !== null &&
	"reset" in pageView &&
	typeof pageView.reset === "function";

/** A pdf.js page view it keeps drawn. */
interface DrawnPage {
	/** Number of the page. */
	readonly id: number;
	destroy(): void;
}

const isDrawnPage = (pageView: unknown): pageView is DrawnPage =>
	typeof pageView === "object" &&
	pageView !== null &&
	"id" in pageView &&
	typeof pageView.id === "number" &&
	"destroy" in pageView &&
	typeof pageView.destroy === "function";

/** View place: a page and the page point (PDF) at the top left corner of the window. */
interface ViewPlace {
	readonly pageNumber: number;
	readonly left: number;
	readonly top: number;
}

/** A place from a pdf.js event (the library's data is validated, not just cast). */
function viewPlace(location: unknown): ViewPlace | null {
	if (typeof location !== "object" || location === null) {
		return null;
	}
	const { pageNumber, left, top } = location as Record<string, unknown>;
	return typeof pageNumber === "number" &&
		typeof left === "number" &&
		typeof top === "number" &&
		Number.isFinite(left) &&
		Number.isFinite(top)
		? { pageNumber, left, top }
		: null;
}

/**
 * Gives pdf.js the values of fields without a picture in the file (023);
 * `ready` = page numbers done so far. Returns whether the page has any.
 */
async function prepareFieldValues(
	document: PDFDocumentProxy,
	pageNumber: number,
	ready: Set<number>,
): Promise<boolean> {
	if (pageNumber < 1 || pageNumber > document.numPages) {
		return false;
	}
	const found = await prepareValues(document, pageNumber - 1);
	ready.add(pageNumber);
	return found;
}

/** Loads a document the same way for showing it and for checking a copy (027). */
export function loadPdf(data: Uint8Array): PDFDocumentLoadingTask {
	return getDocument({
		// pdf.js transfers the data to the worker and thereby empties the array;
		// the app keeps the bytes (edits, Undo), hence a copy.
		data: data.slice(),
		cMapUrl: `${ASSETS}cmaps/`,
		standardFontDataUrl: `${ASSETS}standard_fonts/`,
		iccUrl: `${ASSETS}iccs/`,
		wasmUrl: `${ASSETS}wasm/`,
		enableXfa: false,
	});
}

/** Reads a document the user is opening; asks for its password. */
export async function loadWithPassword(
	data: Uint8Array,
	askPassword: PasswordPrompt,
): Promise<LoadResult> {
	const task = loadPdf(data);
	let cancelled = false;
	let used: string | null = null;
	task.onPassword = (update: (password: string) => void, reason: number) => {
		const incorrect = reason === PasswordResponses.INCORRECT_PASSWORD;
		void askPassword(incorrect).then((password) => {
			if (password === null) {
				cancelled = true;
				void task.destroy();
			} else {
				used = password;
				update(password);
			}
		});
	};
	try {
		return ok({ task, document: await task.promise, password: used });
	} catch (error) {
		await task.destroy();
		return cancelled ? ok(null) : fail(classifyLoadError(errorName(error)));
	}
}

/** Shows one document; every tab has its own view (015). */
export class PdfView {
	private readonly eventBus = new EventBus();
	private readonly linkService: PDFLinkService;
	private readonly findController: PDFFindController;
	private readonly viewer: PDFViewer;
	private loadingTask: PDFDocumentLoadingTask | null = null;
	private document: PDFDocumentProxy | null = null;
	private lastQuery = "";
	private restoreView: {
		scaleMode: string;
		scale: number;
		page: number;
		place: ViewPlace | null;
	} | null = null;
	/**
	 * A page the user went to (End, a thumbnail…) while a document was opened
	 * but pdf.js had no pages yet; shown once it has them.
	 */
	private jumpWhenReady: number | null = null;
	/** The last known view place (from the pdf.js updateviewarea event). */
	private place: ViewPlace | null = null;
	/**
	 * The page or place restored after loading — repeated once pdf.js knows the
	 * sizes of all pages (until then it guesses them from page 1, so with pages
	 * of different sizes the view would end up elsewhere).
	 */
	private pendingView: { page: number; place: ViewPlace | null } | null = null;
	/**
	 * The user moved the view (wheel, keys, scrollbar, touch) since the view was
	 * restored. The scroll position alone doesn't say it: the browser shifts it
	 * by itself when pages above change their size.
	 */
	private movedByUser = false;
	/** Resolves once the most recently opened document has all pages laid out. */
	private laidOut: Promise<void> = Promise.resolve();
	private markLaidOut: () => void = () => undefined;
	/** A reload and view restore is in progress (from open() until layout). */
	private restoring = false;
	/**
	 * The zoom setting: a mode ("page-width", "page-fit"…) or a fixed number.
	 * Kept here, because "page-width" is applied as a number (fitWidestPage).
	 */
	private scaleMode = "page-width";
	/**
	 * What pdf.js leaves free beside a page fitted to the width (px); known
	 * after the first fitting.
	 */
	private widthPadding: number | null = null;
	/** The program itself is changing the zoom (not the user). */
	private applyingScale = false;
	/** The page just jumped to, until pdf.js notices the new view place. */
	private jumpedTo: number | null = null;
	/**
	 * The current page shown to the user (see scrolledByUser); null = of a just
	 * opened document, not reported yet.
	 */
	private shownPage: number | null = null;
	/** The last known scroll position and zoom. */
	private settled = { scrollTop: 0, scale: 0 };
	/** Page numbers whose field values pdf.js already knows. */
	private valuesReady = new Set<number>();
	private readonly viewerElement: HTMLDivElement;
	private readonly callbacks: PdfViewCallbacks;

	/** `closed` = the document has been closed: its memory is released. */
	constructor(
		container: HTMLDivElement,
		viewerElement: HTMLDivElement,
		callbacks: PdfViewCallbacks,
		closed: AbortSignal,
	) {
		this.callbacks = callbacks;
		this.viewerElement = viewerElement;
		this.linkService = new PDFLinkService({ eventBus: this.eventBus });
		// Links don't open anything yet (024); see also keepLayerInert.
		this.linkService.externalLinkEnabled = false;
		this.findController = new PDFFindController({
			eventBus: this.eventBus,
			linkService: this.linkService,
		});
		this.viewer = new PDFViewer({
			container,
			viewer: viewerElement,
			eventBus: this.eventBus,
			linkService: this.linkService,
			findController: this.findController,
			// Fields and comments are drawn as pictures, never as controls (023).
			// STORAGE: also values without a picture in the file.
			annotationMode: AnnotationMode.ENABLE_STORAGE,
			// pdf.js adds a file name for each kind of note; as a fragment (#) it
			// changes nothing, so every note gets the app's own icon.
			imageResourcesPath: `${NOTE_ICON_URL}#`,
			// The app doesn't use pdf.js annotation editing (text, drawing, stamps)
			// (annotations are out of scope). Turn it off completely: otherwise
			// pdf.js listens to drags over the window right at load and fails
			// before it is ready ("this[#…] is not iterable", test
			// drag-over-document).
			annotationEditorMode: AnnotationEditorType.DISABLE,
			enableAutoLinking: false,
			// Higher resolution for a sharp view even at high zoom.
			maxCanvasPixels: 2 ** 25,
		});
		this.linkService.setViewer(this.viewer);
		this.listen();
		this.refitOnResize(container, closed);
		closed.addEventListener("abort", () => void this.release());
		for (const type of ["wheel", "keydown", "pointerdown", "touchstart"]) {
			container.addEventListener(type, () => {
				this.movedByUser = true;
			});
		}
	}

	/**
	 * The "Page width" and "Whole page" modes are recomputed immediately when the
	 * window size changes (or the thumbnail panel is hidden), as in Adobe
	 * Reader. Without this the old percentage stayed and was recomputed only
	 * after an edit (bug from the manual test 2026-11-12). A fixed percentage
	 * (e.g. 150 %) doesn't change.
	 */
	private refitOnResize(container: HTMLElement, closed: AbortSignal): void {
		let pending = false;
		/** What the view has been fitted to. */
		let fitted = "";
		const observer = new ResizeObserver(() => {
			if (pending) {
				return;
			}
			pending = true;
			requestAnimationFrame(() => {
				pending = false;
				if (container.clientWidth === 0) {
					// Another tab is shown now (015).
					return;
				}
				const size = `${container.clientWidth}×${container.clientHeight}`;
				if (size === fitted) {
					// The tab is shown again and the window has the same size: fitting
					// could choose another page than the user did (random walk 359993007).
					return;
				}
				fitted = size;
				const value = this.scaleMode;
				if (this.document !== null && isPreset(value)) {
					this.applyScale(value);
				}
				// A smaller window may no longer show the current page (random walk
				// 2026-12-20).
				if (
					!this.isWithoutPages &&
					!this.restoring &&
					!this.isPageVisible(this.currentPage)
				) {
					this.showPage(this.pageByScroll());
				}
			});
		});
		observer.observe(container);
		closed.addEventListener("abort", () => observer.disconnect());
	}

	private async release(): Promise<void> {
		const { loadingTask } = this;
		this.loadingTask = null;
		this.document = null;
		this.viewer.setDocument(null);
		this.linkService.setDocument(null);
		await loadingTask?.destroy();
	}

	/** Applies a zoom mode or a fixed number. */
	private applyScale(value: string): void {
		const jumpedTo = this.jumpedTo;
		this.applyingScale = true;
		try {
			if (value === "page-width") {
				this.fitWidestPage();
			} else {
				this.viewer.currentScaleValue = value;
			}
		} finally {
			this.applyingScale = false;
		}
		this.scaleMode = value;
		if (jumpedTo !== null) {
			// After a zoom change pdf.js returns to the place it remembers — still
			// the one before the jump (End right after opening was lost).
			this.viewer.currentPageNumber = jumpedTo;
		}
		this.settle();
	}

	/**
	 * "Page width" fits the widest page of the document, not just the current
	 * one (owner's decision 2026-12-20, spec 002): with pages of different
	 * widths (e.g. photos turned to portrait, 019) the zoom no longer jumps with
	 * the current page, wider pages don't overflow the window and narrower ones
	 * are centred. Pages are drawn again only when the zoom really changes.
	 */
	private fitWidestPage(): void {
		const { viewer } = this;
		if (this.widthPadding === null) {
			// pdf.js fits the page that is current now (the zoom change itself may
			// make another page current); this shows what it leaves free beside it.
			const fitted = unitWidth(
				viewer.getPageView(viewer.currentPageNumber - 1),
			);
			viewer.currentScaleValue = "page-width";
			if (fitted === 0) {
				return;
			}
			this.widthPadding =
				viewer.container.clientWidth -
				viewer.currentScale * fitted * PixelsPerInch.PDF_TO_CSS_UNITS;
		}
		let widest = 0;
		for (let i = 0; i < viewer.pagesCount; i++) {
			widest = Math.max(widest, unitWidth(viewer.getPageView(i)));
		}
		const width = viewer.container.clientWidth - this.widthPadding;
		if (widest > 0 && width > 0) {
			viewer.currentScale = width / (widest * PixelsPerInch.PDF_TO_CSS_UNITS);
		}
	}

	get pageCount(): number {
		return this.document?.numPages ?? 0;
	}

	get currentPage(): number {
		// Until the view is restored: the page it will return to.
		return this.shownPage ?? this.jumpWhenReady ?? this.restoreView?.page ?? 1;
	}

	/**
	 * A document is opened, but pdf.js hasn't created its pages yet (for a
	 * moment after every edit). It would fail on any jump or zoom change.
	 */
	private get isWithoutPages(): boolean {
		return this.document !== null && this.shownPage === null;
	}

	/** Remembers the current place; a different one later means scrolling. */
	private settle(): void {
		this.settled = {
			scrollTop: this.viewer.container.scrollTop,
			scale: this.viewer.currentScale,
		};
	}

	/** The view moved by scrolling, not by a jump, zoom or reload. */
	private scrolledByUser(): boolean {
		return (
			!this.restoring &&
			this.viewer.currentScale === this.settled.scale &&
			this.viewer.container.scrollTop !== this.settled.scrollTop
		);
	}

	/** The page at the current scroll position (core/current-page.ts). */
	private pageByScroll(): number {
		const { scrollTop, clientHeight, scrollHeight } = this.viewer.container;
		const pages = [
			...this.viewerElement.querySelectorAll<HTMLElement>(":scope > .page"),
		].map((page) => ({
			top: page.offsetTop,
			bottom: page.offsetTop + page.offsetHeight,
		}));
		return pageAtScroll(pages, scrollTop, clientHeight, scrollHeight);
	}

	private isPageVisible(pageNumber: number): boolean {
		const page = this.pageElement(pageNumber - 1);
		const { scrollTop, clientHeight } = this.viewer.container;
		return (
			page !== null &&
			page.offsetTop < scrollTop + clientHeight &&
			page.offsetTop + page.offsetHeight > scrollTop
		);
	}

	/**
	 * Pages narrower than the window are centred in it, a wider one sticks out
	 * to the right. When the view is moved to the right for the wide page, the
	 * narrow pages are outside the window, which may then look empty and grey
	 * (random walk 2026-12-20). The page moves into the middle sideways:
	 * - "jump": after a jump to it or a restored view, when less than half of
	 *   it is seen;
	 * - "empty": while scrolling, only when no page is seen at all – otherwise
	 *   the view would jump while the user reads the right part of a wide page
	 *   (found before 1.2.1 was sent to the Store).
	 */
	private revealHorizontally(pageNumber: number, when: "jump" | "empty"): void {
		const page = this.pageElement(pageNumber - 1);
		const container = this.viewer.container;
		const { scrollLeft, scrollTop, clientWidth, clientHeight } = container;
		const seenAcross = (element: HTMLElement): number =>
			Math.min(
				element.offsetLeft + element.offsetWidth,
				scrollLeft + clientWidth,
			) - Math.max(element.offsetLeft, scrollLeft);
		if (page === null) {
			return;
		}
		const hidden =
			when === "jump"
				? seenAcross(page) < Math.min(page.offsetWidth, clientWidth) / 2
				: [
						...this.viewerElement.querySelectorAll<HTMLElement>(
							":scope > .page",
						),
					].every(
						(other) =>
							other.offsetTop >= scrollTop + clientHeight ||
							other.offsetTop + other.offsetHeight <= scrollTop ||
							seenAcross(other) <= 0,
					);
		if (hidden) {
			container.scrollLeft =
				page.offsetLeft + page.offsetWidth / 2 - clientWidth / 2;
		}
	}

	private showPage(pageNumber: number): void {
		if (pageNumber !== this.shownPage) {
			this.shownPage = pageNumber;
			this.callbacks.onPageChange(pageNumber, this.pageCount, !this.restoring);
		}
	}

	get zoom(): number {
		return this.isWithoutPages && this.restoreView !== null
			? this.restoreView.scale
			: this.viewer.currentScale;
	}

	get pdfDocument(): PDFDocumentProxy | null {
		return this.document;
	}

	/**
	 * Waits until the most recently opened document is laid out (pages have
	 * their final size and the view place is restored). At most `timeoutMs`,
	 * so that the edit queue never gets stuck.
	 */
	whenLaidOut(timeoutMs = 1500): Promise<void> {
		return Promise.race([
			this.laidOut,
			new Promise<void>((resolve) => {
				setTimeout(resolve, timeoutMs);
			}),
		]);
	}

	get scrollContainer(): HTMLElement {
		return this.viewer.container;
	}

	/** The page element (0-based index) in the view, or null. */
	pageElement(pageIndex: number): HTMLElement | null {
		return this.viewer.container.querySelector<HTMLElement>(
			`.page[data-page-number="${pageIndex + 1}"]`,
		);
	}

	/**
	 * Converts page coordinates (0-based index) between the screen and the PDF
	 * by the current zoom and rotation; null when the page isn't ready yet.
	 */
	pageViewport(pageIndex: number): PageViewport | null {
		const pageView: unknown = this.viewer.getPageView(pageIndex);
		if (
			typeof pageView === "object" &&
			pageView !== null &&
			"viewport" in pageView &&
			typeof pageView.viewport === "object" &&
			pageView.viewport !== null &&
			"convertToPdfPoint" in pageView.viewport
		) {
			return pageView.viewport as PageViewport;
		}
		return null;
	}

	/** Shows a document just opened, from its first page. */
	show({ task, document }: LoadedPdf): Promise<void> {
		return this.use(task, document, null);
	}

	/**
	 * Shows the document after an edit, on the given page with the same zoom.
	 * The state before stays shown until the new one is read; false = it can't
	 * be and nothing changes.
	 */
	async reload(data: Uint8Array, keepView: KeptView): Promise<boolean> {
		const loaded = await loadWithPassword(data, () => Promise.resolve(null));
		if (!loaded.ok || loaded.value === null) {
			return false;
		}
		const { task, document } = loaded.value;
		startWith(document, keepView.values);
		setCaptions(document, keepView.form.captions);
		await this.use(task, document, keepView);
		return true;
	}

	private async use(
		task: PDFDocumentLoadingTask,
		document: PDFDocumentProxy,
		keepView: KeptView | null,
	): Promise<void> {
		// So that the page seen first is drawn only once.
		const valuesReady = new Set<number>();
		await prepareFieldValues(document, keepView?.page ?? 1, valuesReady);

		const previous = this.loadingTask;
		// Edits quickly one after another: the previous state may not have been
		// shown yet (and pdf.js has no zoom and place); continue from its view.
		const waiting = this.restoreView;
		const place =
			this.jumpWhenReady !== null
				? null
				: waiting === null
					? this.place
					: waiting.place;
		const samePlace =
			keepView?.samePlace === true && document.numPages === this.pageCount;
		this.restoreView =
			keepView === null
				? null
				: {
						scaleMode: this.scaleMode,
						scale: waiting?.scale ?? this.viewer.currentScale,
						page: Math.min(Math.max(keepView.page, 1), document.numPages),
						place: samePlace ? place : null,
					};
		this.pendingView = null;
		this.jumpWhenReady = null;
		this.jumpedTo = null;
		this.restoring = true;
		this.laidOut = new Promise((resolve) => {
			this.markLaidOut = () => {
				this.restoring = false;
				resolve();
			};
		});
		this.loadingTask = task;
		this.document = document;
		this.valuesReady = valuesReady;
		this.lastQuery = "";
		// pdf.js starts every loaded document on page 1 without reporting it; the
		// page is reported once the view is restored (pagesinit).
		this.shownPage = null;
		this.viewer.setDocument(document);
		this.linkService.setDocument(document);
		this.callbacks.onDocumentChange();
		await previous?.destroy();
	}

	/**
	 * Another tab is going to be shown (015): releases the pages drawn around the
	 * visible ones, as pdf.js does with the pages the user has scrolled away
	 * from. The visible ones stay, so that the document is back at once.
	 */
	left(): void {
		for (const pageView of this.viewer.getCachedPageViews()) {
			if (isDrawnPage(pageView) && !this.isPageVisible(pageView.id)) {
				pageView.destroy();
			}
		}
	}

	/** The tab is shown again (015): draws what isn't drawn. */
	shownAgain(): void {
		if (!this.isWithoutPages) {
			this.viewer.update();
		}
	}

	/** Draws a page again: a value of its field has changed (026). */
	redrawPage(pageIndex: number): void {
		const pageView: unknown = this.viewer.getPageView(pageIndex);
		if (canBeReset(pageView)) {
			// The old picture and the text stay until the new ones are ready.
			pageView.reset({
				keepAnnotationLayer: true,
				keepTextLayer: true,
				keepCanvasWrapper: true,
			});
			this.viewer.update();
		}
	}

	setZoom(zoom: number): void {
		const scale = clampZoom(zoom);
		if (this.isWithoutPages) {
			this.zoomWhenReady({ scale, scaleMode: String(scale) });
			return;
		}
		this.viewer.currentScale = scale;
	}

	/** Zoom around a point (for Ctrl+wheel), so that the place under the mouse stays put. */
	setZoomAround(zoom: number, clientX: number, clientY: number): void {
		if (this.isWithoutPages) {
			this.setZoom(zoom);
			return;
		}
		const target = clampZoom(zoom);
		this.viewer.updateScale({
			scaleFactor: target / this.viewer.currentScale,
			origin: [clientX, clientY],
		});
	}

	setZoomPreset(preset: ZoomPreset): void {
		if (this.isWithoutPages) {
			this.zoomWhenReady({ scaleMode: preset, place: null });
			return;
		}
		if (preset === "page-fit") {
			// The whole page whose number the user sees; pdf.js would fit its own
			// current page, which may be another one (random walk 2026-12-20).
			this.goToPage(this.currentPage);
		}
		this.applyScale(preset);
	}

	/** A zoom change for the moment when pdf.js has the pages. */
	private zoomWhenReady(change: {
		scale?: number;
		scaleMode: string;
		place?: null;
	}): void {
		// Right after opening a file (nothing to restore) the zoom is being chosen.
		if (this.restoreView !== null) {
			this.restoreView = { ...this.restoreView, ...change };
		}
	}

	goToPage(pageNumber: number): void {
		if (this.isWithoutPages) {
			this.jumpWhenReady = Math.min(pageNumber, this.pageCount);
			return;
		}
		if (this.pendingView !== null) {
			// The view from before the edit would be repeated once all pages are laid
			// out and take the jump back (found by a test 2026-12-22).
			this.remember(pageNumber, null);
		}
		this.jumpedTo = pageNumber;
		// pdf.js reports only a change of its own page, which may differ.
		this.settle();
		this.viewer.currentPageNumber = pageNumber;
		this.showPage(this.viewer.currentPageNumber);
		this.revealHorizontally(this.currentPage, "jump");
		this.settle();
	}

	/** Scrolls the view so that the window's top left corner is at the given page point. */
	private scrollToPlace({ pageNumber, left, top }: ViewPlace): void {
		this.viewer.scrollPageIntoView({
			pageNumber,
			// An XYZ destination with the zoom kept (null), PDF page coordinates.
			destArray: [null, { name: "XYZ" }, left, top, null],
			allowNegativeOffset: true,
		});
		this.settle();
	}

	find(query: string, options: { again: boolean; previous: boolean }): void {
		const again = options.again && query === this.lastQuery;
		this.lastQuery = query;
		this.eventBus.dispatch("find", {
			source: this,
			type: again ? "again" : "",
			query,
			caseSensitive: false,
			entireWord: false,
			highlightAll: true,
			findPrevious: options.previous,
			// Accent-sensitive: "rez" doesn't find "řež" (002).
			matchDiacritics: true,
		});
	}

	closeFind(): void {
		this.lastQuery = "";
		this.eventBus.dispatch("findbarclose", { source: this });
	}

	/** pdf.js has the pages: the zoom and the place from before the edit (003). */
	private restoreViewNow(): void {
		const restore = this.restoreView;
		this.restoreView = null;
		if (restore === null) {
			// The default zoom after opening is "Page width" (002).
			this.applyScale("page-width");
			this.showPage(1);
			return;
		}
		// After an edit stay at the same place with the same zoom (003). The
		// number, not the mode: only the size of page 1 is known so far.
		this.applyScale(String(restore.scale));
		this.scaleMode = restore.scaleMode;
		if (restore.place === null) {
			this.viewer.currentPageNumber = restore.page;
		} else {
			// Just the page number would scroll the view to the top of the page and
			// the edited line could disappear from view — restore the exact place.
			this.scrollToPlace(restore.place);
		}
		this.showPage(restore.page);
		this.remember(restore.page, restore.place);
	}

	private remember(page: number, place: ViewPlace | null): void {
		this.pendingView = { page, place };
		this.movedByUser = false;
	}

	/**
	 * The layer pdf.js makes for fields, comments and links only shows them:
	 * nothing in it can be clicked or reached by the keyboard (023).
	 */
	private keepLayerInert(pageNumber: number): void {
		const layer = this.pageElement(pageNumber - 1)?.querySelector<HTMLElement>(
			".annotationLayer",
		);
		if (layer != null) {
			layer.inert = true;
		}
	}

	/**
	 * A page is just being drawn: the pages around it are prepared, so that they
	 * are drawn right at once. A page the user jumped to may not be prepared yet;
	 * then it is drawn again, which only matters in the few forms without
	 * pictures of the values.
	 */
	private async onPageRender(pageNumber: number): Promise<void> {
		const { document, valuesReady } = this;
		if (document === null) {
			return;
		}
		const late = !valuesReady.has(pageNumber);
		for (const near of [pageNumber + 1, pageNumber + 2, pageNumber - 1]) {
			void prepareFieldValues(document, near, valuesReady);
		}
		if (
			(await prepareFieldValues(document, pageNumber, valuesReady)) &&
			late &&
			document === this.document
		) {
			// Not redrawPage: during its first drawing the page would sometimes end
			// up without its text (random walk 647809002).
			this.viewer.refresh();
		}
	}

	private listen(): void {
		this.eventBus.on("pagerender", (event: { pageNumber: number }) => {
			void this.onPageRender(event.pageNumber);
		});
		this.eventBus.on("pagerendered", (event: { pageNumber: number }) =>
			this.callbacks.onPageDrawn(event.pageNumber - 1),
		);
		this.eventBus.on(
			"annotationlayerrendered",
			(event: { pageNumber: number }) => {
				this.keepLayerInert(event.pageNumber);
				this.callbacks.onLayerDrawn(event.pageNumber - 1);
			},
		);
		this.eventBus.on("pagesinit", () => {
			const jump = this.jumpWhenReady;
			this.restoreViewNow();
			this.jumpWhenReady = null;
			if (jump !== null) {
				this.goToPage(jump);
				this.remember(jump, null);
			}
		});
		this.eventBus.on("pagesloaded", () => {
			// All pages have their final size: the document is laid out (009).
			queueMicrotask(() => this.markLaidOut());
			// pdf.js first estimates page sizes from the first page and refines them once
			// it has loaded all of them; if the user hasn't scrolled meanwhile,
			// repeat the place.
			const pending = this.pendingView;
			this.pendingView = null;
			const back = this.movedByUser ? null : pending;
			// Only now all page widths are known: fit the widest one again.
			if (this.scaleMode === "page-width") {
				this.applyScale("page-width");
			} else if (this.scaleMode === "page-fit" && pending?.place === null) {
				// The page may have another size now (rotated, another page); pdf.js
				// fits the current page.
				if (back !== null) {
					this.viewer.currentPageNumber = back.page;
				}
				this.applyScale("page-fit");
			}
			if (back?.place === null) {
				this.goToPage(back.page);
			} else if (back !== null && back.place !== null) {
				this.scrollToPlace(back.place);
			}
			// The same place of a document whose pages have changed (Undo of a
			// rotation or a move) may show other pages than before.
			if (this.isPageVisible(this.currentPage)) {
				this.revealHorizontally(this.currentPage, "jump");
			} else {
				this.showPage(this.pageByScroll());
			}
		});
		this.eventBus.on("updateviewarea", (event: { location?: unknown }) => {
			this.place = viewPlace(event.location);
			this.jumpedTo = null;
			// pdf.js keeps the current page as long as it is fully visible, so small
			// pages visible at once never got their turn and the last page might not
			// be reached at all (owner's test 2026-12-20).
			// After a zoom change the page may no longer be in the window.
			if (
				this.scrolledByUser() ||
				(!this.restoring && !this.isPageVisible(this.currentPage))
			) {
				this.showPage(this.pageByScroll());
			}
			this.revealHorizontally(this.currentPage, "empty");
			this.settle();
		});
		this.eventBus.on("pagechanging", (event: { pageNumber: number }) => {
			// While scrolling the page is chosen by the scroll position (above).
			if (!this.scrolledByUser()) {
				this.showPage(event.pageNumber);
			}
		});
		this.eventBus.on(
			"scalechanging",
			(event: { scale: number; presetValue?: string }) => {
				// A zoom by the user (+/−, Ctrl+wheel) ends the mode.
				if (!this.applyingScale) {
					this.scaleMode = event.presetValue ?? String(event.scale);
				}
				this.callbacks.onZoomChange(event.scale);
			},
		);
		this.eventBus.on(
			"updatefindmatchescount",
			(event: { matchesCount: FindMatchesCount }) => {
				// Running counts while searching; "not found" is reported only by the final state.
				if (event.matchesCount.total > 0) {
					this.reportFind(FindState.FOUND, event.matchesCount);
				}
			},
		);
		this.eventBus.on(
			"updatefindcontrolstate",
			(event: { state: number; matchesCount: FindMatchesCount }) => {
				this.reportFind(event.state, event.matchesCount);
			},
		);
	}

	private reportFind(state: number, count: FindMatchesCount): void {
		if (state === FindState.PENDING) {
			this.callbacks.onFindResult({ state: "pending" });
		} else if (state === FindState.NOT_FOUND || count.total === 0) {
			this.callbacks.onFindResult({ state: "not-found" });
		} else {
			this.callbacks.onFindResult({
				state: "found",
				current: count.current,
				total: count.total,
			});
		}
	}
}

function errorName(error: unknown): string | undefined {
	if (typeof error === "object" && error !== null && "name" in error) {
		const { name } = error;
		return typeof name === "string" ? name : undefined;
	}
	return undefined;
}
