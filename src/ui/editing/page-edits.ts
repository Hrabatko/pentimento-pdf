// Work with whole pages (003): the thumbnails with the selection and the edits
// of the selected pages. Every edit goes through the edit queue and can be
// undone.
import {
	type Change,
	deleteChange,
	insertChange,
	moveChange,
	rotateChange,
} from "../../core/change-place.ts";
import { type DocumentState, pagesMoved } from "../../core/document-session.ts";
import { editErrorMessage } from "../../core/edit-messages.ts";
import { joinMessages } from "../../core/i18n/index.ts";
import { insertImagePages } from "../../core/images/image-pages.ts";
import { loadErrorMessage } from "../../core/load-error.ts";
import {
	indicesAfterMove,
	insertIndex,
	isIdentityOrder,
	orderAfterMove,
	pageAfterDelete,
	pageAfterInsert,
	pageAfterMove,
} from "../../core/page-order.ts";
import {
	clampSelection,
	clickSelection,
	type Selection,
	selectAll,
	singleSelection,
} from "../../core/page-selection.ts";
import {
	deletePages,
	type EditableDocument,
	type EditError,
	insertPages,
	movePages,
	prepareForEditing,
	rotatePages,
} from "../../core/pdf-editing.ts";
import { hasPdfSignature } from "../../core/pdf-signature.ts";
import type { Result } from "../../core/result.ts";
import { askInsertPosition, askPassword, showProgress } from "../dialogs.ts";
import { files } from "../files/index.ts";
import { tr } from "../i18n.ts";
import { askImageOptions, prepareImages, sortByName } from "../image-import.ts";
import { ThumbnailPanel } from "../thumbnails.ts";
import type { EditingContext } from "./editing-context.ts";

export type PageAction =
	| "rotate-left"
	| "rotate-right"
	| "delete"
	| "insert"
	| "insert-images"
	| "extract";

export function isPageAction(value: unknown): value is PageAction {
	return (
		value === "rotate-left" ||
		value === "rotate-right" ||
		value === "delete" ||
		value === "insert" ||
		value === "insert-images" ||
		value === "extract"
	);
}

export interface PageEditsDeps {
	/** The list the thumbnails are shown in. */
	readonly list: HTMLElement;
	/** The right mouse button on a thumbnail; the page is selected already. */
	onContextMenu(x: number, y: number): void;
	/** Saves the pages as a new file (inside an action of the queue). */
	extract(pages: readonly number[]): Promise<void>;
}

export class PageEdits {
	readonly thumbnails: ThumbnailPanel;
	readonly #context: EditingContext;
	readonly #deps: PageEditsDeps;
	#selection: Selection = singleSelection(0);
	/** Counts the edits after which pages are in other places. */
	#order = 0;
	/** The `#order` of the pages the user sees. */
	#shownOrder = 0;

	constructor(context: EditingContext, deps: PageEditsDeps) {
		this.#context = context;
		this.#deps = deps;
		this.thumbnails = new ThumbnailPanel(deps.list, {
			onClick: (index, modifiers) => this.#click(index, modifiers),
			onMove: (target) => {
				void this.#withSelection((pages) => this.#move(pages, target));
			},
			onContextMenu: (index, x, y) => this.#openMenu(index, x, y),
		});
	}

	// --- The selection -----------------------------------------------------------

	/** Another document: its first page is selected. */
	reset(): void {
		this.#selection = singleSelection(0);
	}

	#select(selection: Selection): void {
		this.#selection = selection;
		this.thumbnails.setSelection(selection);
	}

	/**
	 * The current page changed. When the user scrolls, a single-page selection
	 * follows it (as in Adobe Reader) — page edits then apply to the page the
	 * user is looking at. Pages selected by hand (more than one) stay; after an
	 * edit (reload) the selection doesn't change.
	 */
	pageChanged(pageNumber: number, byUser: boolean): void {
		const index = pageNumber - 1;
		if (byUser && this.#selection.selected.length <= 1) {
			this.#select(singleSelection(index));
		}
		this.thumbnails.setCurrentPage(index);
	}

	selectAll(): void {
		this.#select(selectAll(this.#context.view.pageCount));
	}

	#click(index: number, modifiers: { ctrl: boolean; shift: boolean }): void {
		this.#select(clickSelection(this.#selection, index, modifiers));
		this.#context.view.goToPage(index + 1);
		this.#deps.list.focus();
	}

	#openMenu(index: number, x: number, y: number): void {
		if (!this.#selection.selected.includes(index)) {
			this.#select(singleSelection(index));
		}
		this.#deps.onContextMenu(x, y);
	}

	// --- What the other edits tell -----------------------------------------------

	/**
	 * Undo or Redo: the pages it changed become selected (`changed`, null = it
	 * didn't change pages).
	 */
	stepped(
		before: DocumentState,
		after: DocumentState,
		change: Change | null,
		changed: readonly number[] | null,
	): void {
		this.#noteMoved(before, after, change);
		if (changed !== null) {
			this.#selection = { selected: [...changed], anchor: changed[0] ?? 0 };
		}
	}

	#noteMoved(
		before: DocumentState,
		after: DocumentState,
		change: Change | null,
	): void {
		if (pagesMoved(before, after, change)) {
			this.#order++;
		}
	}

	/** The user sees the pages as they are in the document now. */
	shown(pageCount: number): void {
		this.#shownOrder = this.#order;
		this.#selection = clampSelection(this.#selection, pageCount);
	}

	/**
	 * Waits until everything is finished and shown. false = the pages the user
	 * saw changed places meanwhile, so a place clicked before is now on another
	 * page (finding Z-026).
	 */
	async stay(everythingShown: () => Promise<void>): Promise<boolean> {
		const seen = this.#shownOrder;
		await everythingShown();
		this.#shownOrder = this.#order;
		return seen === this.#order;
	}

	async refreshThumbnails(): Promise<void> {
		const { view } = this.#context;
		const pdf = view.pdfDocument;
		if (pdf === null) {
			return;
		}
		const first = await pdf.getPage(1);
		const viewport = first.getViewport({ scale: 1 });
		this.thumbnails.setDocument(pdf, viewport.height / viewport.width);
		this.thumbnails.setSelection(this.#selection);
		this.thumbnails.setCurrentPage(this.#currentIndex());
	}

	// --- The edits ---------------------------------------------------------------

	/**
	 * Runs an action on the pages selected right now (not when it executes).
	 * When pages change places before its turn comes (Delete pressed twice
	 * quickly), the selection would mean other pages, so the action doesn't run
	 * unless it `acceptsNewSelection` (finding Z-025).
	 */
	#withSelection(
		action: (pages: readonly number[]) => Promise<void>,
		acceptsNewSelection = false,
	): Promise<void> {
		const pages = [...this.#selection.selected];
		const started = this.#order;
		return this.#context.enqueue(async () => {
			if (started === this.#order) {
				await action(pages);
			} else if (acceptsNewSelection) {
				await action([...this.#selection.selected]);
			}
		}, undefined);
	}

	run(action: PageAction): Promise<void> {
		// Inserting changes no page and asks where to insert first.
		const inserts = action === "insert" || action === "insert-images";
		return this.#withSelection((pages) => {
			switch (action) {
				case "rotate-left":
					return this.#rotate(pages, -90);
				case "rotate-right":
					return this.#rotate(pages, 90);
				case "delete":
					return this.#delete(pages);
				case "insert":
					return this.#insert(pages);
				case "insert-images":
					return this.#insertImages(pages);
				case "extract":
					return this.#deps.extract(pages);
			}
		}, inserts);
	}

	#currentIndex(): number {
		return this.#context.view.currentPage - 1;
	}

	#rotate(pages: readonly number[], delta: 90 | -90): Promise<void> {
		return this.#apply((bytes) => rotatePages(bytes, pages, delta), {
			page: this.#currentIndex(),
			selection: this.#selection,
			change: rotateChange(pages),
		});
	}

	#delete(pages: readonly number[]): Promise<void> {
		const count = this.#context.view.pageCount;
		const page = pageAfterDelete(count, pages, this.#currentIndex());
		const first = pages[0] ?? 0;
		return this.#apply((bytes) => deletePages(bytes, pages), {
			page,
			selection: singleSelection(Math.min(first, count - pages.length - 1)),
			change: deleteChange(count, pages),
		});
	}

	#move(pages: readonly number[], target: number): Promise<void> {
		const count = this.#context.view.pageCount;
		if (isIdentityOrder(orderAfterMove(count, pages, target))) {
			return Promise.resolve();
		}
		const moved = indicesAfterMove(count, pages, target);
		return this.#apply((bytes) => movePages(bytes, pages, target), {
			page: pageAfterMove(count, pages, target, this.#currentIndex()),
			selection: { selected: moved, anchor: moved[0] ?? 0 },
			change: moveChange(pages, moved),
		});
	}

	/** New pages from `at` on; they become selected. */
	#insertAt(
		at: number,
		inserted: number,
		edit: (bytes: Uint8Array) => Promise<Result<Uint8Array, EditError>>,
	): Promise<void> {
		const count = this.#context.view.pageCount;
		const newPages = Array.from({ length: inserted }, (_, i) => at + i);
		return this.#apply(edit, {
			page: pageAfterInsert(at, inserted, this.#currentIndex()),
			selection: { selected: newPages, anchor: at },
			change: insertChange(count, at, inserted),
		});
	}

	async #insert(selected: readonly number[]): Promise<void> {
		const context = this.#context;
		if (context.session === null) {
			return;
		}
		const picked = await context.answer(files.pickPdfFiles(true));
		if (picked === null || picked.length === 0) {
			return;
		}
		// Several files are inserted in alphabetical order of their names (003).
		const sorted = [...picked].sort((a, b) =>
			a.file.name.localeCompare(b.file.name, "cs"),
		);
		const position = await context.answer(
			askInsertPosition(sorted.map((f) => f.file.name)),
		);
		if (position === null) {
			return;
		}
		const sources: EditableDocument[] = [];
		for (const { file } of sorted) {
			const source = await this.#loadSource(file);
			if (source === null) {
				return;
			}
			sources.push(source);
		}
		const at = insertIndex(position, context.view.pageCount, selected);
		const inserted = sources.reduce((sum, s) => sum + s.pageCount, 0);
		await this.#insertAt(at, inserted, (bytes) =>
			insertPages(
				bytes,
				sources.map((s) => s.bytes),
				at,
			),
		);
	}

	/** Inserts images as new pages (019). */
	async #insertImages(selected: readonly number[]): Promise<void> {
		const context = this.#context;
		if (context.session === null) {
			return;
		}
		const picked = await context.answer(files.pickImageFiles());
		if (picked === null || picked.length === 0) {
			return;
		}
		const sorted = sortByName(picked);
		const options = await context.answer(
			askImageOptions(
				sorted.map((f) => f.name),
				true,
			),
		);
		if (options === null) {
			return;
		}
		let prepared: Awaited<ReturnType<typeof prepareImages>>;
		try {
			prepared = await prepareImages(sorted, options, (current, total) =>
				showProgress(tr("images.progress", { current, total })),
			);
		} finally {
			showProgress(null);
		}
		const { images, errors } = prepared;
		if (images.length > 0) {
			const count = context.view.pageCount;
			const at = insertIndex(options.position, count, selected);
			await this.#insertAt(at, images.length, (bytes) =>
				insertImagePages(bytes, images, at),
			);
		}
		if (errors.length > 0) {
			// After the edit, so that its own message doesn't hide which files were skipped.
			context.showMessage(joinMessages(errors), "error");
		}
	}

	/** Loads the file being inserted; asks for a password as when opening (003). */
	async #loadSource(file: File): Promise<EditableDocument | null> {
		const context = this.#context;
		const { showMessage } = context;
		let bytes: Uint8Array;
		try {
			bytes = new Uint8Array(await file.arrayBuffer());
		} catch {
			showMessage(loadErrorMessage("read-failed", file.name), "error");
			return null;
		}
		if (!hasPdfSignature(bytes)) {
			showMessage(loadErrorMessage("not-pdf", file.name), "error");
			return null;
		}
		let prepared = await prepareForEditing(bytes);
		let incorrect = false;
		while (!prepared.ok && prepared.error === "password-required") {
			const password = await context.answer(askPassword(incorrect, file.name));
			if (password === null) {
				return null;
			}
			prepared = await prepareForEditing(bytes, password);
			incorrect = true;
		}
		if (!prepared.ok) {
			showMessage(loadErrorMessage("corrupted", file.name), "error");
			return null;
		}
		return prepared.value;
	}

	async #apply(
		edit: (bytes: Uint8Array) => Promise<Result<Uint8Array, EditError>>,
		after: { page: number; selection: Selection; change: Change },
	): Promise<void> {
		const context = this.#context;
		const { session } = context;
		if (session === null) {
			return;
		}
		const before = session.current;
		const result = await session.apply(edit, () => after.change);
		if (!result.ok) {
			context.showMessage(editErrorMessage(result.error), "error");
			return;
		}
		this.#noteMoved(before, result.value, after.change);
		this.#selection = after.selection;
		await context.showState(after.page);
	}
}
