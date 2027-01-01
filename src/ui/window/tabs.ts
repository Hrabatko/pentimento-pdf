// The open documents of the window (spec 015): adding, switching and closing
// them, always one after another. Which one comes next is decided by the core
// (core/open-tabs.ts).
import { message } from "../../core/i18n/index.ts";
import {
	MAX_TABS,
	NO_TABS,
	neighbour,
	type OpenTabs,
	withActive,
	withoutTab,
	withTab,
} from "../../core/open-tabs.ts";
import { choose, isInProgress } from "../dialogs.ts";
import { DocumentTab, type TabWindow } from "../document-tab.ts";
import type { OpenedDocument } from "../editor.ts";
import { type FileRef, files } from "../files/index.ts";
import { tr } from "../i18n.ts";
import { PageNotes } from "../page-notes.ts";
import type { LoadedPdf } from "../pdf-view.ts";
import { FindBar } from "./find-bar.ts";
import type { Messages } from "./messages.ts";
import { PageMenus } from "./page-menus.ts";
import { TabBar } from "./tab-bar.ts";
import { TabPlace } from "./tab-parts.ts";
import { Toolbar } from "./toolbar.ts";

export class Tabs {
	readonly findBar: FindBar;
	readonly menus: PageMenus;
	readonly #messages: Messages;
	readonly #toolbar: Toolbar;
	readonly #bar: TabBar;
	readonly #notes: PageNotes;
	readonly #place = new TabPlace();
	readonly #window: TabWindow;
	#open: OpenTabs<DocumentTab> = NO_TABS;
	/** The last change; the next one waits for it. */
	#last: Promise<unknown> = Promise.resolve();
	#isHighlighted = true;

	constructor(messages: Messages) {
		this.#messages = messages;
		const active = (): DocumentTab | null => this.active;
		this.findBar = new FindBar(active);
		this.menus = new PageMenus(active);
		this.#toolbar = new Toolbar(active);
		this.#notes = new PageNotes(() => this.active?.view ?? null);
		this.#bar = new TabBar({
			show: (tab) => void this.show(tab),
			close: (tab) => void this.close(tab),
		});
		const ifActive = (tab: DocumentTab, run: () => void): void => {
			if (tab === this.active) {
				run();
			}
		};
		this.#window = {
			showMessage: (tab, text, kind) => messages.show(text, kind, tab),
			hideMessage: (key) => messages.hideOne(key),
			onStateChange: (tab) => {
				this.#bar.update(tab);
				ifActive(tab, () => this.#toolbar.update());
			},
			onPageChange: (tab) => ifActive(tab, () => this.#toolbar.showPage()),
			onZoomChange: (tab) => ifActive(tab, () => this.#toolbar.showZoom()),
			onFindResult: (tab) => ifActive(tab, () => this.findBar.showResult()),
			onContextMenu: (x, y) => this.menus.openAt(x, y),
			pickTarget: (tab, suggested) => this.#pickTarget(tab, suggested),
		};
	}

	/** The document the user sees; null = none is open. */
	get active(): DocumentTab | null {
		return this.#open.active;
	}

	/** From the left. */
	get all(): readonly DocumentTab[] {
		return this.#open.tabs;
	}

	get isFull(): boolean {
		return this.all.length >= MAX_TABS;
	}

	/** Closing the window now would lose something. */
	get hasUnsavedWork(): boolean {
		return this.all.some((tab) => tab.hasUnsavedWork);
	}

	/** Fields to fill in have a light colour (026), in all documents. */
	setHighlighted(isHighlighted: boolean): void {
		this.#isHighlighted = isHighlighted;
		for (const { formMode } of this.all) {
			formMode.setHighlighted(isHighlighted);
		}
	}

	/** Runs a change of the tabs after the ones started before it. */
	change<T>(run: () => Promise<T>): Promise<T> {
		const done = this.#last.then(run);
		// An error in one change must not stop the others.
		this.#last = done.catch(() => undefined);
		// A new promise, so that an error nobody waits for is reported.
		return done.then((value) => value);
	}

	// --- Switching ---------------------------------------------------------------

	show(tab: DocumentTab): Promise<void> {
		return this.change(async () => {
			if (tab !== this.active && this.all.includes(tab)) {
				await this.leaveFor(tab);
			} else {
				tab.parts.viewer.focus();
			}
		});
	}

	/** Ctrl+Tab (1) and Ctrl+Shift+Tab (-1). */
	showNext(step: 1 | -1): Promise<void> {
		return this.change(async () => {
			const next = neighbour(this.#open, step);
			if (next !== null) {
				await this.leaveFor(next);
			}
		});
	}

	/** Shows an open tab; part of a change. false = see `canLeave`. */
	async leaveFor(tab: DocumentTab): Promise<boolean> {
		if (!(await this.canLeave())) {
			return false;
		}
		this.#use(withActive(this.#open, tab));
		return true;
	}

	/**
	 * Finishes what has been started in the document the user sees. false = it
	 * can't be left: the reason is shown.
	 */
	async canLeave(): Promise<boolean> {
		if (isInProgress()) {
			this.#messages.show(message("tabs.busy"), "info");
			return false;
		}
		return (await this.active?.finish()) ?? true;
	}

	/** The window shows the tabs as they are now. */
	#use(open: OpenTabs<DocumentTab>): void {
		const last = this.#open.active;
		const { active } = open;
		this.#open = open;
		if (last !== active) {
			last?.left();
			this.menus.close();
			this.#notes.hide();
			this.#place.show(active?.parts ?? null);
			this.#messages.switchTo(active);
			this.findBar.show();
			this.#toolbar.show();
			active?.shownAgain();
			active?.parts.viewer.focus();
		}
		this.#bar.show(open.tabs, active);
	}

	// --- Opening and closing -----------------------------------------------------

	/**
	 * Adds a document on the right and shows it; part of a change. false = the
	 * one the user sees can't be left.
	 */
	async add(opened: OpenedDocument, loaded: LoadedPdf): Promise<boolean> {
		if (!(await this.canLeave())) {
			await loaded.task.destroy();
			return false;
		}
		const tab = new DocumentTab(opened, this.#place.create(), this.#window);
		tab.formMode.setHighlighted(this.#isHighlighted);
		this.#use(withTab(this.#open, tab));
		await tab.start(loaded);
		return true;
	}

	/** The tab with the file, when it is open; `except` = another one than this. */
	async tabOf(
		file: FileRef | null,
		except: DocumentTab | null = null,
	): Promise<DocumentTab | null> {
		for (const tab of this.all) {
			const { handle } = tab;
			if (
				tab !== except &&
				file !== null &&
				handle !== null &&
				(await files.isSame(file, handle))
			) {
				return tab;
			}
		}
		return null;
	}

	/** Ctrl+W, the cross and the middle mouse button. */
	close(tab: DocumentTab): Promise<void> {
		return this.change(async () => {
			if (!this.all.includes(tab)) {
				return;
			}
			const last = this.active;
			if (tab === last && isInProgress()) {
				this.#messages.show(message("tabs.busy"), "info");
				return;
			}
			// The user is asked about the document they see.
			if (tab !== last && tab.hasUnsavedWork && !(await this.leaveFor(tab))) {
				return;
			}
			if (!(await tab.confirmClosing())) {
				return;
			}
			const open = withoutTab(this.#open, tab);
			// After a question about another document back to the one before it.
			this.#use(last === null || last === tab ? open : withActive(open, last));
			tab.close();
		});
	}

	/**
	 * Asks about the unsaved documents from the left, each one shown; true = the
	 * window may be closed. Nothing is closed until everything is answered: after
	 * Cancel the user has all the documents, also those not to be saved.
	 */
	confirmClosing(): Promise<boolean> {
		return this.change(async () => {
			// What is being typed becomes a change, or the user has to decide (Z-062).
			if (!(await this.canLeave())) {
				return false;
			}
			for (const tab of this.all) {
				if (
					tab.hasUnsavedWork &&
					!((await this.leaveFor(tab)) && (await tab.confirmClosing()))
				) {
					return false;
				}
			}
			return true;
		});
	}

	/** Never over a file open in another tab: its changes would be lost. */
	async #pickTarget(
		tab: DocumentTab,
		suggested: string,
	): Promise<FileRef | null> {
		for (;;) {
			const target = await files.pickSaveTarget(suggested);
			if (target === null || (await this.tabOf(target, tab)) === null) {
				return target;
			}
			const answer = await choose(
				tr("tabs.target.title"),
				tr("tabs.target.open", { file: target.name }),
				[
					{ value: "again", label: tr("copy.original.again"), primary: true },
					{ value: "cancel", label: tr("common.cancel") },
				],
			);
			if (answer !== "again") {
				return null;
			}
		}
	}
}
