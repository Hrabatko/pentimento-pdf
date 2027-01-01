// Keyboard shortcuts of the window; they work with the document the user sees.
import { zoomIn, zoomOut } from "../../core/zoom.ts";
import type { DocumentTab } from "../document-tab.ts";
import { element } from "../elements.ts";
import { keyName } from "../keys.ts";
import type { Opening } from "./opening.ts";
import type { Tabs } from "./tabs.ts";

/**
 * Keys typed into a field belong to the field (Home, End, Ctrl+Z…), not to the
 * document. Also the multi-line field of added text (020) — it was missing
 * (code review 2026-12-21).
 */
function isTyping(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLInputElement ||
		target instanceof HTMLTextAreaElement ||
		target instanceof HTMLSelectElement
	);
}

const ZOOM_KEYS = ["+", "=", "-", "0"];

/**
 * Shortcuts of the app that the browser would otherwise handle its own way
 * (open a file, save the page, bookmark it, find, zoom the whole page, switch
 * and close its own tabs).
 */
const BROWSER_SHORTCUTS = ["o", "s", "f", "d", "w", "tab", ...ZOOM_KEYS];

/**
 * An open dialog waits for its answer; keys belong to it, not to the document
 * underneath (finding Z-024: Ctrl+Z ran after the dialog closed).
 */
function handleKeyInDialog(event: KeyboardEvent): void {
	if (
		(event.ctrlKey || event.metaKey) &&
		(BROWSER_SHORTCUTS.includes(event.key) ||
			BROWSER_SHORTCUTS.includes(keyName(event)))
	) {
		event.preventDefault();
	}
}

export class Shortcuts {
	readonly #tabs: Tabs;
	readonly #opening: Opening;
	readonly #panel = element("thumbnail-panel", HTMLElement);

	constructor(tabs: Tabs, opening: Opening) {
		this.#tabs = tabs;
		this.#opening = opening;
		window.addEventListener("keydown", (event) => this.#onKey(event));
		// Ctrl+wheel zooms the document, not the whole browser page.
		window.addEventListener(
			"wheel",
			(event) => {
				if (event.ctrlKey) {
					event.preventDefault();
					this.#zoomAround(event);
				}
			},
			{ passive: false },
		);
	}

	#zoomAround({ deltaY, clientX, clientY }: WheelEvent): void {
		const view = this.#tabs.active?.view;
		if (view !== undefined && deltaY !== 0) {
			const zoom = deltaY < 0 ? zoomIn(view.zoom) : zoomOut(view.zoom);
			view.setZoomAround(zoom, clientX, clientY);
		}
	}

	#isInPanel(target: EventTarget | null): boolean {
		return target instanceof Node && this.#panel.contains(target);
	}

	#onKey(event: KeyboardEvent): void {
		if (document.querySelector("dialog[open]") !== null) {
			handleKeyInDialog(event);
			return;
		}
		const tab = this.#tabs.active;
		if (event.key === "Escape") {
			this.#tabs.menus.close();
			if (tab !== null && this.#escape(tab, event.target)) {
				event.preventDefault();
				return;
			}
		}
		if (event.ctrlKey || event.metaKey) {
			if (
				this.#handleWindowKey(event) ||
				(tab !== null && this.#handleEditKey(tab, event))
			) {
				event.preventDefault();
			}
			return;
		}
		if (tab !== null && !isTyping(event.target) && this.#plain(tab, event)) {
			event.preventDefault();
		}
	}

	/** true = Esc was used. */
	#escape(tab: DocumentTab, target: EventTarget | null): boolean {
		if (tab.hidingMode.handleEscape()) {
			return true;
		}
		// Esc cancels placing a signature or its selection (012) and turns off text
		// edit mode (a line being typed is cancelled by the field itself).
		return (
			!isTyping(target) &&
			(tab.signatureMode.handleEscape() || tab.textMode.handleEscape())
		);
	}

	/**
	 * Shortcuts with Ctrl that work also while typing. Returns true when the key
	 * is one of them, also without a document: the browser would otherwise save
	 * or bookmark the page, or zoom it.
	 */
	#handleWindowKey(event: KeyboardEvent): boolean {
		const tabs = this.#tabs;
		const tab = tabs.active;
		const key = keyName(event);
		if (event.key === "Tab") {
			void tabs.showNext(event.shiftKey ? -1 : 1);
		} else if (ZOOM_KEYS.includes(event.key)) {
			this.#zoom(event.key);
		} else if (key === "o") {
			void this.#opening.pick();
		} else if (key === "f") {
			tabs.findBar.open();
		} else if (key === "d") {
			void tab?.editor.showProperties();
		} else if (key === "s") {
			void (event.shiftKey ? tab?.editor.saveAs() : tab?.editor.save());
		} else if (key === "w") {
			if (tab !== null) {
				void tabs.close(tab);
			}
		} else {
			return false;
		}
		return true;
	}

	#zoom(key: string): void {
		const view = this.#tabs.active?.view;
		if (key === "0") {
			view?.setZoomPreset("page-fit");
		} else if (view !== undefined) {
			view.setZoom(key === "-" ? zoomOut(view.zoom) : zoomIn(view.zoom));
		}
	}

	/** Undo, Redo and selecting pages; in a field they belong to the field. */
	#handleEditKey(tab: DocumentTab, event: KeyboardEvent): boolean {
		const { editor, formMode } = tab;
		const key = keyName(event);
		if (isTyping(event.target) && !formMode.isUntouched(event.target)) {
			return false;
		}
		if (key === "z") {
			void (event.shiftKey ? editor.redo() : editor.undo());
		} else if (key === "y") {
			void editor.redo();
		} else if (key === "a" && this.#isInPanel(event.target)) {
			editor.pages.selectAll();
		} else {
			return false;
		}
		return true;
	}

	/** Keys without Ctrl, outside fields. */
	#plain(tab: DocumentTab, { key, target }: KeyboardEvent): boolean {
		const { signatureMode, textMode, view } = tab;
		const isInPanel = this.#isInPanel(target);
		// Delete on a selected signature (012) or added text (020) deletes it; in the
		// thumbnail panel it deletes pages.
		if (key === "Delete" && isInPanel) {
			this.#tabs.menus.run("delete");
		} else if (key === "Delete" || key === "Backspace") {
			return (
				!isInPanel && (signatureMode.handleDelete() || textMode.handleDelete())
			);
		} else if (key === "Home") {
			view.goToPage(1);
		} else if (key === "End") {
			view.goToPage(view.pageCount);
		} else {
			return false;
		}
		return true;
	}
}
