// The toolbar, the "⋯" menu items and the panel with thumbnails: show the state
// of the document the user sees and pass on what the user wants with it. They
// belong to the window, the document to its tab (spec 015).

import { NO_SCAN_MESSAGE } from "../../core/ocr/text-layer.ts";
import {
	formatPageIndicatorTotal,
	parsePageInput,
} from "../../core/page-input.ts";
import { describePages } from "../../core/page-order.ts";
import { saveButtonState } from "../../core/save-state.ts";
import { windowTitle } from "../../core/window-title.ts";
import { formatZoom, zoomIn, zoomOut } from "../../core/zoom.ts";
import type { DocumentTab } from "../document-tab.ts";
import { element } from "../elements.ts";
import { currentLanguage, onLanguageChange, tr, trm } from "../i18n.ts";

const button = (id: string): HTMLButtonElement =>
	element(id, HTMLButtonElement);

export class Toolbar {
	readonly #active: () => DocumentTab | null;
	readonly #pageInput = element("page-input", HTMLInputElement);
	readonly #pageCount = element("page-count", HTMLElement);
	readonly #zoomValue = element("zoom-value", HTMLOutputElement);
	readonly #undo = button("undo-button");
	readonly #redo = button("redo-button");
	readonly #save = button("save-button");
	/** Lock icon: the document will be saved with a password (005, 010). */
	readonly #lock = button("lock-indicator");
	readonly #ocr = button("ocr-button");
	readonly #editText = button("edit-text-button");
	readonly #addText = button("add-text-button");
	readonly #panel = element("thumbnail-panel", HTMLElement);
	readonly #panelToggle = button("panel-toggle");
	readonly #documentArea = element("document-area", HTMLElement);
	readonly #emptyState = element("empty-state", HTMLElement);
	/** Only for a document with fields to fill in (026). */
	readonly #forForms = [
		button("highlight-fields"),
		button("locked-copy-button"),
	];
	/** Only for a document that can be edited. */
	readonly #forEditing = [
		"save-as-button",
		"locked-copy-button",
		"split-button",
		"password-button",
		"properties-button",
		"hide-data-button",
		"edit-text-button",
		"sign-button",
		"rotate-left",
		"rotate-right",
		"delete-pages",
		"insert-pages",
		"extract-pages",
	].map(button);
	readonly #forDocument = document.querySelectorAll<HTMLElement>(
		"[data-needs-document]",
	);

	constructor(active: () => DocumentTab | null) {
		this.#active = active;
		this.#listen();
		this.#listenToPageInput();
		onLanguageChange(() => this.show());
	}

	/** Another document, or none, is shown. */
	show(): void {
		const isEmpty = this.#active() === null;
		this.#emptyState.hidden = !isEmpty;
		for (const item of this.#forDocument) {
			item.hidden = isEmpty;
		}
		this.showPage();
		this.showZoom();
		this.update();
	}

	showPage(): void {
		const view = this.#active()?.view;
		// The user is just typing another number.
		if (view !== undefined && document.activeElement !== this.#pageInput) {
			this.#pageInput.value = String(view.currentPage);
		}
	}

	showZoom(): void {
		const view = this.#active()?.view;
		if (view !== undefined && view.pageCount > 0) {
			this.#zoomValue.textContent = formatZoom(view.zoom, currentLanguage());
		}
	}

	/** Which buttons can be used and what the document is like. */
	update(): void {
		const tab = this.#active();
		const session = tab?.editor.session ?? null;
		const isEditable = session !== null;
		const isDirty = session?.isDirty ?? false;
		this.#undo.disabled = !(session?.canUndo ?? false);
		this.#redo.disabled = !(session?.canRedo ?? false);
		// Save: inactive without changes, highlighted after a change (017).
		// aria-disabled, not disabled: the tooltip "No changes to save" must be
		// able to show.
		const save = saveButtonState(isEditable, isDirty);
		this.#save.setAttribute("aria-disabled", String(!save.active));
		this.#save.classList.toggle("primary", save.highlighted);
		this.#save.title = tr(save.title);
		for (const each of this.#forEditing) {
			each.disabled = !isEditable;
		}
		for (const each of this.#forForms) {
			each.hidden = tab?.hasFields !== true;
		}
		this.#lock.hidden = session?.current.password == null;
		this.#updateOcr(tab, isEditable);
		this.#updateTextMode(tab);
		this.#updatePanel(tab);
		const pageCount = tab?.view.pageCount ?? 0;
		if (pageCount > 0) {
			this.#pageCount.textContent = formatPageIndicatorTotal(pageCount);
		}
		document.title = windowTitle(tab?.fileName ?? null, isDirty);
	}

	#updateOcr(tab: DocumentTab | null, isEditable: boolean): void {
		const pages = tab?.editor.recognition.pages ?? null;
		const isActive = isEditable && pages !== null && pages.length > 0;
		// Only the look of an inactive button (aria-disabled), not disabled: its
		// tooltip must be able to show, and a click explains why there is nothing
		// to recognise.
		this.#ocr.setAttribute("aria-disabled", String(!isActive));
		this.#ocr.title = !isEditable
			? tr("ocr.title.notEditable")
			: pages === null
				? tr("ocr.title.checking")
				: pages.length === 0
					? trm(NO_SCAN_MESSAGE)
					: tr("ocr.title.ready", { pages: describePages(pages) });
	}

	#updateTextMode(tab: DocumentTab | null): void {
		const isActive = tab?.textMode.isActive === true;
		this.#editText.setAttribute("aria-pressed", String(isActive));
		// The Add text button is shown only in the mode (020).
		this.#addText.hidden = !isActive;
		this.#addText.setAttribute(
			"aria-pressed",
			String(tab?.textMode.isAdding === true),
		);
	}

	#updatePanel(tab: DocumentTab | null): void {
		const isVisible = tab?.isPanelVisible === true;
		this.#panel.hidden = !isVisible;
		this.#documentArea.classList.toggle("with-panel", isVisible);
		this.#panelToggle.setAttribute("aria-pressed", String(isVisible));
	}

	#listen(): void {
		const on = (
			each: HTMLButtonElement,
			run: (tab: DocumentTab) => unknown,
		): void =>
			each.addEventListener("click", () => {
				const tab = this.#active();
				if (tab !== null) {
					run(tab);
				}
			});
		on(this.#undo, ({ editor }) => editor.undo());
		on(this.#redo, ({ editor }) => editor.redo());
		// Also when it looks inactive: the click may have just confirmed typed text.
		// Whether there is anything to save is decided in the queue, as for Ctrl+S.
		on(this.#save, ({ editor }) => editor.save());
		on(button("save-as-button"), ({ editor }) => editor.saveAs());
		on(button("locked-copy-button"), ({ editor }) => editor.saveLockedCopy());
		on(button("split-button"), ({ editor }) => editor.split());
		on(button("password-button"), ({ editor }) => editor.editPassword());
		on(this.#lock, ({ editor }) => editor.editPassword());
		on(button("properties-button"), ({ editor }) => editor.showProperties());
		on(button("hide-data-button"), ({ hidingMode }) => hidingMode.open());
		on(this.#ocr, ({ editor }) => editor.recognition.recognize());
		on(this.#editText, (tab) => tab.toggleTextMode());
		on(this.#addText, (tab) => tab.toggleAdding());
		on(this.#panelToggle, (tab) => {
			tab.isPanelVisible = !tab.isPanelVisible;
			this.#updatePanel(tab);
		});
		on(button("zoom-in"), ({ view }) => view.setZoom(zoomIn(view.zoom)));
		on(button("zoom-out"), ({ view }) => view.setZoom(zoomOut(view.zoom)));
		on(button("zoom-page-fit"), ({ view }) => view.setZoomPreset("page-fit"));
		on(button("zoom-page-width"), ({ view }) =>
			view.setZoomPreset("page-width"),
		);
		on(button("zoom-actual"), ({ view }) => view.setZoom(1));
	}

	#listenToPageInput(): void {
		const input = this.#pageInput;
		const leave = (): void => {
			this.#active()?.parts.viewer.focus();
		};
		const reset = (): void => {
			input.value = String(this.#active()?.view.currentPage ?? 1);
		};
		input.addEventListener("keydown", (event) => {
			const view = this.#active()?.view;
			if (event.key === "Enter" && view !== undefined) {
				event.preventDefault();
				const page = parsePageInput(input.value, view.pageCount);
				if (page !== null) {
					view.goToPage(page);
				}
				reset();
				leave();
			} else if (event.key === "Escape") {
				reset();
				leave();
			}
		});
		input.addEventListener("blur", reset);
	}
}
