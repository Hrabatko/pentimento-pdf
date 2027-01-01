// Text recognition in scans (008): which pages can be recognised and adding
// the invisible text layer to them.
import { pagesChange } from "../../core/change-place.ts";
import { editErrorMessage } from "../../core/edit-messages.ts";
import { formatPercent, message } from "../../core/i18n/index.ts";
import {
	addTextLayer,
	findScanPages,
	NO_SCAN_MESSAGE,
	type OcrError,
	type OcrPage,
	ocrDoneMessage,
	ocrErrorMessage,
} from "../../core/ocr/text-layer.ts";
import { describePages } from "../../core/page-order.ts";
import { fail, ok } from "../../core/result.ts";
import { showProgress } from "../dialogs.ts";
import { loadFallbackFont } from "../fallback-fonts.ts";
import { currentLanguage, tr } from "../i18n.ts";
import { recognizePage } from "../ocr.ts";
import type { EditingContext } from "./editing-context.ts";

/** The browser has nothing else to do now, or `timeout` ms have passed. */
function whenIdle(timeout: number): Promise<IdleDeadline> {
	return new Promise((resolve) => {
		requestIdleCallback(resolve, { timeout });
	});
}

export class TextRecognition {
	readonly #context: EditingContext;
	#pages: readonly number[] | null = null;
	#finding: Promise<void> = Promise.resolve();
	#searches = 0;

	constructor(context: EditingContext) {
		this.#context = context;
	}

	/** Scans without text; null = still being determined. */
	get pages(): readonly number[] | null {
		return this.#pages;
	}

	/** After every display of the document state. */
	findScans(): void {
		this.#finding = this.#findScans();
	}

	/**
	 * Finds out which pages are scans to recognise and enables the "Recognise
	 * text" button accordingly. A result for an older state is discarded.
	 */
	async #findScans(): Promise<void> {
		const context = this.#context;
		const { session } = context;
		// Not by the bytes: filled-in values are written into them meanwhile (026).
		const search = ++this.#searches;
		this.#pages = null;
		context.updateState();
		if (session === null) {
			return;
		}
		// Only after the document is shown and when the browser is idle: walking
		// through the pages must not delay drawing the first page (002: within 2 s).
		await context.view.whenLaidOut();
		let idle = await whenIdle(1000);
		const { bytes } = session.current;
		const isCurrent = () =>
			context.session === session && this.#searches === search;
		if (!isCurrent()) {
			return;
		}
		const found = await findScanPages(bytes, async () => {
			if (idle.timeRemaining() <= 0) {
				idle = await whenIdle(100);
			}
			return isCurrent();
		});
		if (isCurrent()) {
			this.#pages = found.ok ? found.value : [];
			context.updateState();
		}
	}

	/**
	 * Recognises text on scanned pages and adds an invisible text layer to them
	 * (can be undone). The inactive button only explains why there is nothing
	 * to recognise. `wait` = until the scanned pages are found.
	 */
	recognize(wait = false): Promise<void> {
		return this.#context.enqueue(async () => {
			if (wait) {
				await this.#finding;
			}
			await this.#recognize();
		}, undefined);
	}

	async #recognize(): Promise<void> {
		const context = this.#context;
		const { session, view } = context;
		const pages = this.#pages;
		if (session === null || view.pdfDocument === null) {
			return;
		}
		if (pages === null || pages.length === 0) {
			context.showMessage(
				pages === null ? message("ocr.checking") : NO_SCAN_MESSAGE,
				"info",
			);
			return;
		}
		const recognized = await this.#read(pages);
		if (recognized === null || context.session !== session) {
			return;
		}
		const font = await loadFallbackFont({
			serif: false,
			bold: false,
			italic: false,
		});
		let ocrError: OcrError | null = null;
		const result = await session.apply(
			async (bytes) => {
				const layered = await addTextLayer(bytes, recognized, font);
				if (!layered.ok) {
					ocrError = layered.error;
					return fail("load-failed");
				}
				return ok(layered.value);
			},
			() => pagesChange(pages),
			{ samePageCount: true },
		);
		if (!result.ok) {
			context.showMessage(
				ocrError === null
					? editErrorMessage(result.error)
					: ocrErrorMessage(ocrError),
				ocrError === "nothing-recognized" ? "info" : "error",
			);
			return;
		}
		await context.showState(view.currentPage - 1, true);
		context.showMessage(ocrDoneMessage(describePages(pages)), "info");
	}

	/** null = cancelled or failed (the app reported it). */
	async #read(pages: readonly number[]): Promise<OcrPage[] | null> {
		const { view, showMessage } = this.#context;
		const pdf = view.pdfDocument;
		if (pdf === null) {
			return null;
		}
		const recognized: OcrPage[] = [];
		const abort = new AbortController();
		const cancel = (): void => abort.abort();
		try {
			for (const [i, pageIndex] of pages.entries()) {
				const label = tr("ocr.progress", {
					current: i + 1,
					total: pages.length,
				});
				showProgress(label, cancel);
				const words = await recognizePage(
					pdf,
					pageIndex,
					(fraction) =>
						showProgress(
							tr("ocr.progressDetail", {
								label,
								percent: formatPercent(
									currentLanguage(),
									Math.round(fraction * 100),
								),
							}),
							cancel,
						),
					abort.signal,
				);
				recognized.push({ pageIndex, words });
			}
		} catch (error) {
			if (abort.signal.aborted) {
				showMessage(message("ocr.cancelled"), "info");
				return null;
			}
			// A detail for development; the user gets an understandable message.
			console.error("Rozpoznání textu selhalo:", error);
			showMessage(message("ocr.failed"), "error");
			return null;
		} finally {
			showProgress(null);
		}
		return abort.signal.aborted ? null : recognized;
	}
}
