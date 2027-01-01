// Editing the open document: pages (003), saving and splitting (004).
// The document state is held by DocumentSession in the core; here is only the
// wiring to the UI, dialogs and files on disk.
import {
	type Change,
	deleteChange,
	insertChange,
	moveChange,
	type PageBox,
	pagesChange,
	propertiesChange,
	rotateChange,
	textChange,
} from "../core/change-place.ts";
import {
	DocumentSession,
	pagesMoved,
	stepPlace,
} from "../core/document-session.ts";
import {
	editErrorMessage,
	VIEW_ONLY_MESSAGE,
	writeErrorMessage,
} from "../core/edit-messages.ts";
import { windowTitle } from "../core/file-choice.ts";
import type { FieldValues } from "../core/forms/field-values.ts";
import type { FormFacts } from "../core/forms/form-facts.ts";
import { lockedCopy, lockedFileName } from "../core/forms/locked-copy.ts";
import { writeFields } from "../core/forms/write-fields.ts";
import {
	formatPercent,
	joinMessages,
	type Message,
	message,
	pluralMessage,
} from "../core/i18n/index.ts";
import { insertImagePages } from "../core/images/image-pages.ts";
import { loadErrorMessage } from "../core/load-error.ts";
import {
	addTextLayer,
	findScanPages,
	NO_SCAN_MESSAGE,
	type OcrError,
	type OcrPage,
	ocrDoneMessage,
	ocrErrorMessage,
} from "../core/ocr/text-layer.ts";
import { formatPageIndicatorTotal } from "../core/page-input.ts";
import {
	describePages,
	indicesAfterMove,
	insertIndex,
	isIdentityOrder,
	orderAfterMove,
	pageAfterDelete,
	pageAfterInsert,
	pageAfterMove,
} from "../core/page-order.ts";
import {
	extractFileName,
	rangeIndices,
	splitFileName,
} from "../core/page-ranges.ts";
import {
	clampSelection,
	clickSelection,
	type Selection,
	selectAll,
	singleSelection,
} from "../core/page-selection.ts";
import { bytesForSaving } from "../core/password.ts";
import {
	changeProperties,
	deletePages,
	type EditableDocument,
	type EditError,
	extractPages,
	findHiddenData,
	insertPages,
	movePages,
	prepareForEditing,
	readProperties,
	removeHiddenData,
	rotatePages,
} from "../core/pdf-editing.ts";
import { hasPdfSignature } from "../core/pdf-signature.ts";
import { isPdfA } from "../core/pdfa.ts";
import { removedMessage } from "../core/property-texts.ts";
import { fail, ok, type Result } from "../core/result.ts";
import { saveButtonState } from "../core/save-state.ts";
import type { SavedSignature } from "../core/signature/signature-list.ts";
import {
	freezeSignatures,
	listSignatures,
	moveSignature,
	type PlacedSignature,
	placeSignature,
	type Rotation,
	removeSignature,
	type SignedPage,
	UNDER_FIELD_NOTICE,
} from "../core/signature/signature-pdf.ts";
import { addText, placementNotice } from "../core/text/add-text.ts";
import {
	addedTextNotice,
	type EditedAddedText,
	type ReplacedAddedText,
	replaceAddedText,
} from "../core/text/added-text-edit.ts";
import {
	type ChangedText,
	fitUnderlines,
	moveAddedText,
	removeAddedText,
} from "../core/text/added-texts.ts";
import {
	type EditedParagraph,
	type ParagraphEditError,
	paragraphErrorMessage,
	paragraphNotice,
	replaceParagraph,
} from "../core/text/paragraph-edit.ts";
import {
	replaceNotice,
	replaceTextLine,
	type TextEditError,
	textEditErrorMessage,
} from "../core/text/text-edit.ts";
import {
	DEFAULT_TEXT_FORMAT,
	type FormatOptions,
	formatOptions,
	type TextFormat,
} from "../core/text/text-format.ts";
import { withoutUnusedObjects } from "../core/unused-objects.ts";
import { needsAdobe } from "./annotation-data.ts";
import { ChangeHighlighter } from "./change-highlight.ts";
import {
	askInsertPosition,
	askPassword,
	askPasswordChange,
	askSplitPlan,
	choose,
	showProgress,
} from "./dialogs.ts";
import { loadFallbackFont } from "./fallback-fonts.ts";
import { type FileRef, files } from "./files/index.ts";
import { pickCopyTarget } from "./files/pick-copy.ts";
import type { FilledField } from "./forms/form-mode.ts";
import { currentLanguage, onLanguageChange, tr, trm } from "./i18n.ts";
import { askImageOptions, prepareImages, sortByName } from "./image-import.ts";
import { recognizePage } from "./ocr.ts";
import type { PdfView } from "./pdf-view.ts";
import { askProperties } from "./properties-dialog.ts";
import type { OnRefused } from "./text-edit-mode.ts";
import { ThumbnailPanel } from "./thumbnails.ts";

export interface EditorDeps {
	readonly view: PdfView;
	/** A notice stays until the user closes it. */
	readonly showMessage: (
		text: Message,
		kind: "error" | "info" | "notice",
	) => void;
	/** The document is shown again after a change. */
	readonly onChangeShown: () => void;
	/** What the app has found out about the form of the opened document (026). */
	readonly onFormKnown: (form: FormFacts) => void;
	/** The shown document can be edited, or only viewed. */
	readonly onEditable: (isEditable: boolean) => void;
	/** Signatures became baked in (saving, opening): they can no longer be edited (012). */
	readonly onSignaturesFrozen: () => void;
	/** Text being typed into an open field (006, 020, 026), not in the document yet. */
	readonly typing: {
		/** There is text that closing the window would lose. */
		hasText(): boolean;
		/** Confirms the open field, like a click elsewhere. */
		finish(): void;
		/** The open field holds a text that can't be written (Z-062). */
		isRefused(): boolean;
	};
	readonly elements: {
		readonly panel: HTMLElement;
		readonly list: HTMLElement;
		readonly documentArea: HTMLElement;
		readonly panelToggle: HTMLButtonElement;
		readonly pageCount: HTMLElement;
		readonly undo: HTMLButtonElement;
		readonly redo: HTMLButtonElement;
		readonly save: HTMLButtonElement;
		readonly saveAs: HTMLButtonElement;
		/** "⋯ → Save locked copy…" (026). */
		readonly lockedCopy: HTMLButtonElement;
		readonly split: HTMLButtonElement;
		readonly password: HTMLButtonElement;
		/** "⋯ → Document properties…" (021). */
		readonly properties: HTMLButtonElement;
		/** "⋯ → Hide personal data…" (027). */
		readonly hideData: HTMLButtonElement;
		/** Lock icon in the toolbar: the document will be saved with a password (005, 010). */
		readonly lock: HTMLButtonElement;
		readonly editText: HTMLButtonElement;
		/** The Sign button (012). */
		readonly sign: HTMLButtonElement;
		readonly ocr: HTMLButtonElement;
		readonly pageTools: readonly HTMLButtonElement[];
		readonly contextMenu: HTMLElement;
		/** The Insert button and its menu: from PDF / from image (019). */
		readonly insertButton: HTMLButtonElement;
		readonly insertMenu: HTMLElement;
	};
}

/** A document just shown in the viewer, to be prepared for editing. */
export interface ShownDocument {
	readonly fileName: string;
	readonly bytes: Uint8Array;
	readonly password: string | undefined;
	/** Where to save it back; null = not known. */
	readonly handle: FileRef | null;
	/** A new document (from images, 019): it has unsaved changes right away. */
	readonly unsaved?: boolean;
}

/** The document as it is now, for an action that doesn't change it. */
export interface CurrentDocument {
	readonly bytes: Uint8Array;
	readonly fileName: string;
	/** The file it is saved in; null = a new document. */
	readonly handle: FileRef | null;
	readonly hasPassword: boolean;
}

export type PageAction =
	| "rotate-left"
	| "rotate-right"
	| "delete"
	| "insert"
	| "insert-images"
	| "extract";

/** Gives the user back a text that no font can write (Z-062). */
function reportRefused(
	error: TextEditError | ParagraphEditError | null,
	onRefused: OnRefused,
): void {
	if (error?.kind === "missing-characters") {
		onRefused(error.characters);
	}
}

/** The browser has nothing else to do now, or `timeout` ms have passed. */
function whenIdle(timeout: number): Promise<IdleDeadline> {
	return new Promise((resolve) => {
		requestIdleCallback(resolve, { timeout });
	});
}

export class Editor {
	private readonly deps: EditorDeps;
	private readonly thumbnails: ThumbnailPanel;
	private readonly highlighter: ChangeHighlighter;
	private session: DocumentSession | null = null;
	private fileName: string | null = null;
	private handle: FileRef | null = null;
	/** Size of the opened or last saved file; null = a new document (021). */
	private fileSize: number | null = null;
	private selection: Selection = singleSelection(0);
	/**
	 * Signatures already saved on disk (or that were in the file when it was
	 * opened): they can no longer be moved or deleted (012).
	 */
	private frozenSignatures = new Set<string>();
	/**
	 * Pages for text recognition (scans without text, 008); null = still being
	 * determined. Computed after every display of the document state.
	 */
	private scanPages: number[] | null = null;
	private findingScans: Promise<void> = Promise.resolve();
	private scanSearches = 0;
	/**
	 * Action queue: edits, Undo/Redo, saving and splitting run one after
	 * another. An action the user starts during another one (fast clicking,
	 * Ctrl+S during an edit) is not lost, it just waits.
	 */
	private queue: Promise<unknown> = Promise.resolve();
	/** Actions running or waiting whose result closing the window would lose. */
	private unfinished = 0;
	/** How many of them wait for the user's answer now. */
	private asking = 0;
	/** Counts the opened documents: an action belongs to the one it started on. */
	private documentNumber = 0;
	/** Counts the edits after which pages are in other places. */
	private pageOrderNumber = 0;
	/** The `pageOrderNumber` of the pages the user sees. */
	private shownPageOrder = 0;

	constructor(deps: EditorDeps) {
		this.deps = deps;
		this.thumbnails = new ThumbnailPanel(deps.elements.list, {
			onClick: (index, modifiers) => this.clickThumbnail(index, modifiers),
			onMove: (target) => {
				void this.withSelection((pages) => this.move(pages, target));
			},
			onContextMenu: (index, x, y) => this.openContextMenu(index, x, y),
		});
		this.highlighter = new ChangeHighlighter({
			view: deps.view,
			thumbnails: this.thumbnails,
			showMessage: (text, kind) => deps.showMessage(text, kind),
		});
		this.wireButtons();
		// Tooltip of the Recognise text button and the window title in the new language (011).
		onLanguageChange(() => this.updateState());
		window.addEventListener("beforeunload", (event) => {
			if (
				this.isDirty ||
				this.deps.typing.hasText() ||
				// An edit counts as a change only when it is done; recognising a long
				// scan takes minutes (finding Z-043). An action only asking the user
				// something has nothing to lose yet.
				this.unfinished > this.asking
			) {
				// Chrome then shows its own warning about unsaved changes (003).
				event.preventDefault();
			}
		});
	}

	get isDirty(): boolean {
		return this.session?.isDirty ?? false;
	}

	/**
	 * Runs the action after the ones started before it. When another document is
	 * opened meanwhile, the action doesn't run and the result is `skipped`.
	 * `harmless` = closing the window during the action loses nothing.
	 * Values filled into form fields are written into the document first, unless
	 * the action `keepsValues` as they are: it takes seconds in a long form (026).
	 * After a text that can't be written the action doesn't run either: saving
	 * without it would lose it (Z-062).
	 */
	private enqueue<T>(
		task: () => Promise<T>,
		skipped: T,
		{ harmless = false, keepsValues = false } = {},
	): Promise<T> {
		const started = this.documentNumber;
		const weight = harmless ? 0 : 1;
		this.unfinished += weight;
		const run = this.queue
			.then(async () =>
				started === this.documentNumber &&
				!this.deps.typing.isRefused() &&
				(keepsValues || (await this.writeValues()))
					? task()
					: skipped,
			)
			.finally(() => {
				this.unfinished -= weight;
			});
		// An error in one action must not stop the queue.
		this.queue = run.catch(() => undefined);
		// A new promise: the queue has handled the error of `run`, so an unexpected
		// failure of an action nobody waits for would stay silent (review 2026-12-23).
		return run.then((value) => value);
	}

	/**
	 * Waits for the user's answer to a question an action asks before it starts
	 * its work: closing the window then loses nothing.
	 */
	private async answer<T>(question: Promise<T>): Promise<T> {
		this.asking++;
		try {
			return await question;
		} finally {
			this.asking--;
		}
	}

	/** false = the values can't be written (the app reported it). */
	private async writeValues(): Promise<boolean> {
		const written = await this.session?.writeValues((bytes, values) =>
			writeFields(bytes, values, loadFallbackFont),
		);
		if (written?.ok === false) {
			this.deps.showMessage(editErrorMessage(written.error), "error");
			return false;
		}
		return true;
	}

	/** Resolves once no action is running or waiting. */
	private async idle(): Promise<void> {
		let last: Promise<unknown>;
		do {
			last = this.queue;
			await last;
		} while (last !== this.queue);
	}

	/** Resolves once the actions started so far are finished and shown. */
	async ready(): Promise<void> {
		await this.queue;
		await this.deps.view.whenLaidOut();
	}

	/**
	 * Waits until no action is running or waiting and the result is shown.
	 * false = the pages the user saw changed places meanwhile, so a place clicked
	 * before is now on another page (finding Z-026).
	 */
	async pagesStay(): Promise<boolean> {
		const seen = this.shownPageOrder;
		let last: Promise<unknown>;
		do {
			last = this.queue;
			await this.ready();
		} while (last !== this.queue);
		this.shownPageOrder = this.pageOrderNumber;
		return seen === this.pageOrderNumber;
	}

	/** The document can be edited (pdf-lib managed to load it). */
	get isEditable(): boolean {
		return this.session !== null;
	}

	// --- Opening ---------------------------------------------------------------

	/**
	 * Replaces the open document: `show` shows the new one in the viewer (null =
	 * it didn't, the current document stays). In the queue, so that a running
	 * edit can't show its result over the new document (review 2026-12-23).
	 */
	openDocument(show: () => Promise<ShownDocument | null>): Promise<boolean> {
		return this.enqueue(
			async () => {
				const shown = await show();
				if (shown === null) {
					return false;
				}
				this.documentNumber++;
				await this.prepareDocument(shown);
				return true;
			},
			false,
			{ harmless: true, keepsValues: true },
		);
	}

	/**
	 * Prepares the shown document for editing. When pdf-lib can't handle it, it
	 * stays view-only.
	 */
	private async prepareDocument(shown: ShownDocument): Promise<void> {
		const { fileName, bytes, password } = shown;
		this.fileName = fileName;
		this.handle = shown.handle;
		this.fileSize = shown.unsaved === true ? null : bytes.length;
		this.selection = singleSelection(0);
		const prepared = await prepareForEditing(bytes, password);
		this.session = prepared.ok
			? new DocumentSession(fileName, prepared.value, password ?? null, {
					unsaved: shown.unsaved ?? false,
				})
			: null;
		this.frozenSignatures = new Set();
		await this.freezeShownSignatures();
		if (prepared.ok) {
			this.deps.onFormKnown(prepared.value.form);
		}
		if (await this.needsAdobe()) {
			this.deps.showMessage(message("form.needsAdobe"), "notice");
		} else if (!prepared.ok) {
			this.deps.showMessage(VIEW_ONLY_MESSAGE, "info");
		}
		this.deps.elements.panel.hidden = false;
		this.setPanelVisible(true);
		await this.refreshThumbnails();
		this.updateState();
		this.findingScans = this.refreshScanPages();
	}

	private async needsAdobe(): Promise<boolean> {
		const pdf = this.deps.view.pdfDocument;
		try {
			return pdf !== null && (await needsAdobe(pdf));
		} catch (error) {
			if (pdf !== this.deps.view.pdfDocument) {
				// Closed meanwhile.
				return false;
			}
			throw error;
		}
	}

	/** Asks about unsaved changes; true = it may continue (open another file). */
	async confirmDiscard(): Promise<boolean> {
		this.deps.typing.finish();
		// A running edit isn't an unsaved change yet; it is once it finishes.
		await this.idle();
		if (this.deps.typing.isRefused()) {
			return false;
		}
		const session = this.session;
		if (session === null || !session.isDirty) {
			return true;
		}
		const answer = await choose(
			tr("unsaved.title"),
			tr("unsaved.text", { file: session.fileName }),
			[
				{ value: "save", label: tr("common.save"), primary: true },
				{ value: "discard", label: tr("common.dontSave") },
				{ value: "cancel", label: tr("common.cancel") },
			],
		);
		if (answer === "save") {
			return this.save();
		}
		return answer === "discard";
	}

	/**
	 * The current page changed. When the user scrolls, a single-page selection
	 * follows it (as in Adobe Reader) — page edits then apply to the page the
	 * user is looking at. Pages selected by hand (more than one) stay; after an
	 * edit (reload) the selection doesn't change.
	 */
	pageChanged(pageNumber: number, byUser: boolean): void {
		const index = pageNumber - 1;
		if (byUser && this.selection.selected.length <= 1) {
			this.selection = singleSelection(index);
			this.thumbnails.setSelection(this.selection);
		}
		this.thumbnails.setCurrentPage(index);
	}

	// --- Selection and menu ----------------------------------------------------

	private clickThumbnail(
		index: number,
		modifiers: { ctrl: boolean; shift: boolean },
	): void {
		this.selection = clickSelection(this.selection, index, modifiers);
		this.thumbnails.setSelection(this.selection);
		this.deps.view.goToPage(index + 1);
		this.deps.elements.list.focus();
	}

	selectAllPages(): void {
		this.selection = selectAll(this.deps.view.pageCount);
		this.thumbnails.setSelection(this.selection);
	}

	private openContextMenu(index: number, x: number, y: number): void {
		if (!this.selection.selected.includes(index)) {
			this.selection = singleSelection(index);
			this.thumbnails.setSelection(this.selection);
		}
		const menu = this.deps.elements.contextMenu;
		menu.style.left = `${x}px`;
		menu.style.top = `${y}px`;
		menu.hidden = false;
		menu.querySelector("button")?.focus();
	}

	closeContextMenu(): void {
		this.deps.elements.contextMenu.hidden = true;
		this.closeInsertMenu();
	}

	/** The Insert button menu (019): from PDF or from image. */
	toggleInsertMenu(): void {
		const { insertButton, insertMenu } = this.deps.elements;
		if (!insertMenu.hidden) {
			this.closeInsertMenu();
			return;
		}
		const box = insertButton.getBoundingClientRect();
		insertMenu.style.left = `${box.left}px`;
		insertMenu.style.top = `${box.bottom + 4}px`;
		insertMenu.hidden = false;
		insertButton.setAttribute("aria-expanded", "true");
		insertMenu.querySelector("button")?.focus();
	}

	private closeInsertMenu(): void {
		const { insertButton, insertMenu } = this.deps.elements;
		insertMenu.hidden = true;
		insertButton.setAttribute("aria-expanded", "false");
	}

	// --- Page edits ------------------------------------------------------------

	/**
	 * Runs an action on the pages selected right now (not when it executes).
	 * When pages change places before its turn comes (Delete pressed twice
	 * quickly), the selection would mean other pages, so the action doesn't run
	 * unless it `acceptsNewSelection` (finding Z-025).
	 */
	private withSelection(
		action: (pages: readonly number[]) => Promise<void>,
		acceptsNewSelection = false,
	): Promise<void> {
		const pages = [...this.selection.selected];
		const started = this.pageOrderNumber;
		return this.enqueue(async () => {
			if (started === this.pageOrderNumber) {
				await action(pages);
			} else if (acceptsNewSelection) {
				await action([...this.selection.selected]);
			}
		}, undefined);
	}

	runAction(action: PageAction): Promise<void> {
		this.closeContextMenu();
		// Inserting changes no page and asks where to insert first.
		const inserts = action === "insert" || action === "insert-images";
		return this.withSelection((pages) => {
			switch (action) {
				case "rotate-left":
					return this.rotate(pages, -90);
				case "rotate-right":
					return this.rotate(pages, 90);
				case "delete":
					return this.deletePages(pages);
				case "insert":
					return this.insert(pages);
				case "insert-images":
					return this.insertImages(pages);
				case "extract":
					return this.extract(pages);
			}
		}, inserts);
	}

	private currentIndex(): number {
		return this.deps.view.currentPage - 1;
	}

	private rotate(pages: readonly number[], delta: 90 | -90): Promise<void> {
		return this.applyEdit((bytes) => rotatePages(bytes, pages, delta), {
			page: this.currentIndex(),
			selection: this.selection,
			change: rotateChange(pages),
		});
	}

	private deletePages(pages: readonly number[]): Promise<void> {
		const count = this.deps.view.pageCount;
		const page = pageAfterDelete(count, pages, this.currentIndex());
		const first = pages[0] ?? 0;
		return this.applyEdit((bytes) => deletePages(bytes, pages), {
			page,
			selection: singleSelection(Math.min(first, count - pages.length - 1)),
			change: deleteChange(count, pages),
		});
	}

	private move(pages: readonly number[], target: number): Promise<void> {
		const count = this.deps.view.pageCount;
		if (isIdentityOrder(orderAfterMove(count, pages, target))) {
			return Promise.resolve();
		}
		const moved = indicesAfterMove(count, pages, target);
		return this.applyEdit((bytes) => movePages(bytes, pages, target), {
			page: pageAfterMove(count, pages, target, this.currentIndex()),
			selection: { selected: moved, anchor: moved[0] ?? 0 },
			change: moveChange(pages, moved),
		});
	}

	private async insert(selected: readonly number[]): Promise<void> {
		if (this.session === null) {
			return;
		}
		const picked = await this.answer(files.pickPdfFiles(true));
		if (picked === null || picked.length === 0) {
			return;
		}
		// Several files are inserted in alphabetical order of their names (003).
		const sorted = [...picked].sort((a, b) =>
			a.file.name.localeCompare(b.file.name, "cs"),
		);
		const position = await this.answer(
			askInsertPosition(sorted.map((f) => f.file.name)),
		);
		if (position === null) {
			return;
		}
		const sources: EditableDocument[] = [];
		for (const { file } of sorted) {
			const source = await this.loadSource(file);
			if (source === null) {
				return;
			}
			sources.push(source);
		}
		const count = this.deps.view.pageCount;
		const at = insertIndex(position, count, selected);
		const inserted = sources.reduce((sum, s) => sum + s.pageCount, 0);
		const newPages = Array.from({ length: inserted }, (_, i) => at + i);
		await this.applyEdit(
			(bytes) =>
				insertPages(
					bytes,
					sources.map((s) => s.bytes),
					at,
				),
			{
				page: pageAfterInsert(at, inserted, this.currentIndex()),
				selection: { selected: newPages, anchor: at },
				change: insertChange(count, at, inserted),
			},
		);
	}

	/** Inserts images as new pages (019). */
	private async insertImages(selected: readonly number[]): Promise<void> {
		if (this.session === null) {
			return;
		}
		const picked = await this.answer(files.pickImageFiles());
		if (picked === null || picked.length === 0) {
			return;
		}
		const sorted = sortByName(picked);
		const options = await this.answer(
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
			const count = this.deps.view.pageCount;
			const at = insertIndex(options.position, count, selected);
			const newPages = Array.from({ length: images.length }, (_, i) => at + i);
			await this.applyEdit((bytes) => insertImagePages(bytes, images, at), {
				page: pageAfterInsert(at, images.length, this.currentIndex()),
				selection: { selected: newPages, anchor: at },
				change: insertChange(count, at, images.length),
			});
		}
		if (errors.length > 0) {
			// After the edit, so that its own message doesn't hide which files were skipped.
			this.deps.showMessage(joinMessages(errors), "error");
		}
	}

	/** Loads the file being inserted; asks for a password as when opening (003). */
	private async loadSource(file: File): Promise<EditableDocument | null> {
		let bytes: Uint8Array;
		try {
			bytes = new Uint8Array(await file.arrayBuffer());
		} catch {
			this.deps.showMessage(
				loadErrorMessage("read-failed", file.name),
				"error",
			);
			return null;
		}
		if (!hasPdfSignature(bytes)) {
			this.deps.showMessage(loadErrorMessage("not-pdf", file.name), "error");
			return null;
		}
		let prepared = await prepareForEditing(bytes);
		let incorrect = false;
		while (!prepared.ok && prepared.error === "password-required") {
			const password = await this.answer(askPassword(incorrect, file.name));
			if (password === null) {
				return null;
			}
			prepared = await prepareForEditing(bytes, password);
			incorrect = true;
		}
		if (!prepared.ok) {
			this.deps.showMessage(loadErrorMessage("corrupted", file.name), "error");
			return null;
		}
		return prepared.value;
	}

	private async extract(pages: readonly number[]): Promise<void> {
		const session = this.session;
		if (session === null) {
			return;
		}
		const extracted = await extractPages(session.current.bytes, pages);
		if (!extracted.ok) {
			this.deps.showMessage(editErrorMessage(extracted.error), "error");
			return;
		}
		// A protected document produces a protected file (005).
		const bytes = await this.protect(extracted.value);
		if (bytes === null) {
			return;
		}
		const target = await this.answer(
			files.pickSaveTarget(
				extractFileName(
					session.fileName,
					describePages(pages),
					currentLanguage(),
				),
			),
		);
		if (target === null) {
			return;
		}
		const written = await files.write(target, bytes);
		this.deps.showMessage(
			written.ok
				? message(pages.length === 1 ? "extract.savedOne" : "extract.saved", {
						pages: describePages(pages),
						file: target.name,
					})
				: writeErrorMessage(written.error, target.name),
			written.ok ? "info" : "error",
		);
	}

	private async applyEdit(
		edit: (bytes: Uint8Array) => Promise<Result<Uint8Array, EditError>>,
		after: { page: number; selection: Selection; change: Change },
	): Promise<void> {
		const session = this.session;
		if (session === null) {
			return;
		}
		const before = session.current;
		const result = await session.apply(edit, () => after.change);
		if (!result.ok) {
			this.deps.showMessage(editErrorMessage(result.error), "error");
			return;
		}
		if (pagesMoved(before, result.value, after.change)) {
			this.pageOrderNumber++;
		}
		this.selection = after.selection;
		await this.showState(after.page);
	}

	// --- Undo and redo ---------------------------------------------------------

	undo(): Promise<void> {
		return this.enqueue(() => this.step("undo"), undefined, {
			keepsValues: true,
		});
	}

	redo(): Promise<void> {
		return this.enqueue(() => this.step("redo"), undefined, {
			keepsValues: true,
		});
	}

	/**
	 * Undo/Redo: shows the state at the same place and then shows where the
	 * change happened (009) — scrolls only when that place isn't visible, and
	 * highlights it.
	 */
	private async step(direction: "undo" | "redo"): Promise<void> {
		const session = this.session;
		if (session === null) {
			return;
		}
		const page = this.currentIndex();
		const before = session.current;
		const after = direction === "undo" ? session.undo() : session.redo();
		if (after === null) {
			return;
		}
		const change = direction === "undo" ? before.change : after.change;
		if (pagesMoved(before, after, change)) {
			this.pageOrderNumber++;
		}
		const place = stepPlace(direction, before, after);
		this.highlighter.clear();
		if (place?.kind === "pages") {
			this.selection = {
				selected: [...place.pages],
				anchor: place.pages[0] ?? 0,
			};
		}
		await this.showState(page, true);
		if (place !== null && this.session === session) {
			await this.deps.view.whenLaidOut();
			this.highlighter.show(place);
		}
	}

	/**
	 * Shows the current session state at page `page` (index). `samePlace` =
	 * stay at exactly the same place of the page (text edit, Undo/Redo).
	 */
	private async showState(page: number, samePlace = false): Promise<void> {
		const session = this.session;
		if (session === null) {
			return;
		}
		const { bytes, values, form, pageCount } = session.current;
		const shown = await this.deps.view.open(
			bytes,
			() => Promise.resolve(null),
			{
				page: Math.min(Math.max(page, 0), pageCount - 1) + 1,
				samePlace,
				values,
				form,
			},
		);
		this.shownPageOrder = this.pageOrderNumber;
		if (!shown.ok) {
			this.deps.showMessage(editErrorMessage("load-failed"), "error");
			return;
		}
		this.selection = clampSelection(this.selection, pageCount);
		this.deps.elements.pageCount.textContent =
			formatPageIndicatorTotal(pageCount);
		await this.refreshThumbnails();
		this.updateState();
		this.deps.onChangeShown();
		this.findingScans = this.refreshScanPages();
	}

	/**
	 * Finds out which pages are scans to recognise (008) and enables the
	 * "Recognise text" button accordingly. A result for an older state is
	 * discarded.
	 */
	private async refreshScanPages(): Promise<void> {
		const session = this.session;
		// Not by the bytes: filled-in values are written into them meanwhile (026).
		const search = ++this.scanSearches;
		this.scanPages = null;
		this.updateState();
		if (session === null) {
			return;
		}
		// Only after the document is shown and when the browser is idle: walking
		// through the pages must not delay drawing the first page (002: within 2 s).
		await this.deps.view.whenLaidOut();
		let idle = await whenIdle(1000);
		const { bytes } = session.current;
		const isCurrent = () =>
			this.session === session && this.scanSearches === search;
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
			this.scanPages = found.ok ? found.value : [];
			this.updateState();
		}
	}

	private async refreshThumbnails(): Promise<void> {
		const pdf = this.deps.view.pdfDocument;
		if (pdf === null) {
			return;
		}
		const first = await pdf.getPage(1);
		const viewport = first.getViewport({ scale: 1 });
		this.thumbnails.setDocument(pdf, viewport.height / viewport.width);
		this.thumbnails.setSelection(this.selection);
		this.thumbnails.setCurrentPage(this.currentIndex());
	}

	// --- Saving ----------------------------------------------------------------

	/** Ctrl+S. Returns true when it saved. Text being typed is saved too. */
	save(): Promise<boolean> {
		this.deps.typing.finish();
		return this.enqueue(() => this.saveNow(), false);
	}

	/** Ctrl+Shift+S. */
	saveAs(): Promise<boolean> {
		this.deps.typing.finish();
		return this.enqueue(() => this.saveAsNow(), false);
	}

	private async saveNow(): Promise<boolean> {
		const session = this.session;
		// Without changes Ctrl+S does nothing, just like the inactive button (017,
		// like Acrobat). Checked only in the queue: an earlier edit may still be
		// running. Save as saves a copy without changes.
		if (session === null || !session.isDirty) {
			return false;
		}
		if (!(await this.confirmSaveWarnings(session))) {
			return false;
		}
		if (this.handle === null) {
			return this.saveAsNow();
		}
		const bytes = await this.protect(session.current.bytes);
		if (bytes === null) {
			return false;
		}
		const written = await files.write(this.handle, bytes);
		if (written.ok) {
			session.markSaved();
			this.fileSize = bytes.length;
			await this.freezeShownSignatures();
			this.updateState();
			return true;
		}
		const answer = await this.answer(
			choose(
				tr("saveFailed.title"),
				tr("saveFailed.text", {
					error: writeErrorMessage(written.error, this.handle.name),
				}),
				[
					{ value: "save-as", label: tr("menu.saveAs"), primary: true },
					{ value: "cancel", label: tr("common.cancel") },
				],
			),
		);
		return answer === "save-as" ? this.saveAsNow() : false;
	}

	private async saveAsNow(): Promise<boolean> {
		const session = this.session;
		if (session === null) {
			return false;
		}
		if (!(await this.confirmSaveWarnings(session))) {
			return false;
		}
		const bytes = await this.protect(session.current.bytes);
		if (bytes === null) {
			return false;
		}
		const target = await this.answer(files.pickSaveTarget(session.fileName));
		if (target === null) {
			return false;
		}
		const written = await files.write(target, bytes);
		if (!written.ok) {
			this.deps.showMessage(
				writeErrorMessage(written.error, target.name),
				"error",
			);
			return false;
		}
		this.handle = target;
		this.fileName = target.name;
		this.fileSize = bytes.length;
		session.markSaved(target.name);
		await this.freezeShownSignatures();
		this.updateState();
		return true;
	}

	private async confirmSaveWarnings(
		session: DocumentSession,
	): Promise<boolean> {
		if (session.pendingSaveWarnings().includes("signature")) {
			const answer = await this.answer(
				choose(tr("signed.title"), tr("signed.text"), [
					{ value: "save", label: tr("common.save"), primary: true },
					{ value: "cancel", label: tr("common.cancel") },
				]),
			);
			if (answer !== "save") {
				return false;
			}
			session.signatureWarningAccepted = true;
		}
		return true;
	}

	/**
	 * Bytes to write to disk: encrypted with the document's password (005).
	 * null = encryption failed (the app reported it).
	 */
	private async protect(bytes: Uint8Array): Promise<Uint8Array | null> {
		const result = await this.forWriting(
			bytes,
			this.session?.current.password ?? null,
		);
		if (!result.ok) {
			this.deps.showMessage(editErrorMessage(result.error), "error");
			return null;
		}
		return result.value;
	}

	/**
	 * Bytes to write to disk: signatures baked in (012), without objects nothing
	 * refers to any more (e.g. the content with a rewritten line, 006), encrypted
	 * with the document's password (005).
	 */
	private async forWriting(
		bytes: Uint8Array,
		password: string | null,
	): Promise<Result<Uint8Array, EditError>> {
		const frozen = await freezeSignatures(bytes);
		const cleaned = frozen.ok
			? await withoutUnusedObjects(frozen.value)
			: frozen;
		return cleaned.ok ? bytesForSaving(cleaned.value, password) : cleaned;
	}

	// --- Forms (026) -------------------------------------------------------------

	/** Of the current state; null = the document can't be edited. */
	get form(): FormFacts | null {
		return this.session?.current.form ?? null;
	}

	/**
	 * A value filled into a field, already seen on the page (can be undone).
	 * Returns the values calculated from it; null = it wasn't accepted.
	 */
	fillField(field: FilledField): Promise<FieldValues | null> {
		return this.enqueue<FieldValues | null>(
			async () => {
				const { session } = this;
				if (session === null || !(await field.accept())) {
					return null;
				}
				const { name, value, pageIndex, box, again } = field;
				const change = textChange(pageIndex, box, box);
				const calculated = session.fillField(name, value, change, again);
				this.updateState();
				if (!field.isShown()) {
					await this.showState(this.currentIndex(), true);
				}
				if (
					session.current.form.hasOtherScripts &&
					!session.knowsAboutScripts
				) {
					session.knowsAboutScripts = true;
					this.deps.showMessage(message("form.scripts"), "notice");
				}
				return calculated;
			},
			null,
			{ keepsValues: true },
		);
	}

	/** A copy with the values as ordinary text; the open document stays as it is. */
	private async saveLockedCopy(): Promise<void> {
		this.deps.typing.finish();
		await this.enqueue(() => this.saveLockedCopyNow(), undefined);
	}

	private async saveLockedCopyNow(): Promise<void> {
		const session = this.session;
		if (session === null) {
			return;
		}
		// The signatures (012) first: the fields are drawn over them.
		const frozen = await freezeSignatures(session.current.bytes);
		const locked = frozen.ok
			? await lockedCopy(frozen.value, loadFallbackFont)
			: frozen;
		if (!locked.ok) {
			this.deps.showMessage(editErrorMessage(locked.error), "error");
			return;
		}
		const bytes = await this.protect(locked.value);
		if (bytes === null) {
			return;
		}
		const target = await this.answer(
			pickCopyTarget(
				lockedFileName(session.fileName, tr("form.locked.fileName")),
				this.handle,
				"form.locked.original",
			),
		);
		if (target === null) {
			return;
		}
		const written = await files.write(target, bytes);
		if (!written.ok) {
			this.deps.showMessage(
				writeErrorMessage(written.error, target.name),
				"error",
			);
			return;
		}
		const saved = message("form.locked.saved", { file: target.name });
		this.deps.showMessage(
			session.signed
				? joinMessages([saved, message("form.locked.signed")])
				: saved,
			"info",
		);
	}

	/** The fields of the pages look different now. */
	fieldsFilled(pages: readonly number[]): void {
		this.thumbnails.redrawSoon(pages);
	}

	/** For reading the document: the filled-in values get into its bytes. */
	valuesWritten(): Promise<void> {
		return this.enqueue(() => Promise.resolve(), undefined, { harmless: true });
	}

	// --- Podpis (012) ----------------------------------------------------------

	/** Signatures in the current state that can still be moved and deleted. */
	async editableSignatures(): Promise<PlacedSignature[]> {
		const bytes = this.currentBytes();
		if (bytes === null) {
			return [];
		}
		const listed = await listSignatures(bytes);
		return listed.ok
			? listed.value.filter((s) => !this.frozenSignatures.has(s.id))
			: [];
	}

	/** After saving (or when opening) the shown signatures are baked in. */
	private async freezeShownSignatures(): Promise<void> {
		const bytes = this.currentBytes();
		const listed = bytes === null ? null : await listSignatures(bytes);
		for (const signature of listed?.ok ? listed.value : []) {
			this.frozenSignatures.add(signature.id);
		}
		this.deps.onSignaturesFrozen();
	}

	/** Places a signature on a page; returns the id of the placed signature, or null. */
	placeSignature(
		pageIndex: number,
		box: PageBox,
		rotation: Rotation,
		signature: SavedSignature,
	): Promise<string | null> {
		const id = crypto.randomUUID();
		return this.signatureEdit(
			pageIndex,
			(bytes) =>
				placeSignature(bytes, { id, pageIndex, box, rotation }, signature.png),
			textChange(pageIndex, box, box),
		).then((done) => (done ? id : null));
	}

	moveSignature(
		id: string,
		pageIndex: number,
		from: PageBox,
		to: PageBox,
	): Promise<boolean> {
		return this.signatureEdit(
			pageIndex,
			(bytes) => moveSignature(bytes, id, pageIndex, to),
			textChange(pageIndex, from, to),
		);
	}

	removeSignature(
		id: string,
		pageIndex: number,
		box: PageBox,
	): Promise<boolean> {
		return this.signatureEdit(
			pageIndex,
			async (bytes) => {
				const removed = await removeSignature(bytes, id, pageIndex);
				return removed.ok
					? ok({ bytes: removed.value, underField: false })
					: removed;
			},
			textChange(pageIndex, box, box),
		);
	}

	/** A signature edit in the edit queue (can be undone, 009 shows the place). */
	private signatureEdit(
		pageIndex: number,
		edit: (bytes: Uint8Array) => Promise<Result<SignedPage, EditError>>,
		change: Change,
	): Promise<boolean> {
		return this.enqueue(async () => {
			const session = this.session;
			if (session === null) {
				return false;
			}
			let underField = false;
			const result = await session.apply(
				async (bytes) => {
					const signed = await edit(bytes);
					if (!signed.ok) {
						return signed;
					}
					underField = signed.value.underField;
					return ok(signed.value.bytes);
				},
				() => change,
				{ samePageCount: true },
			);
			if (!result.ok) {
				this.deps.showMessage(editErrorMessage(result.error), "error");
				return false;
			}
			await this.showState(pageIndex, true);
			if (underField) {
				this.deps.showMessage(UNDER_FIELD_NOTICE, "info");
			}
			return true;
		}, false);
	}

	// --- Rewriting text (006) ----------------------------------------------------

	/** Bytes for finding lines; null = the document can't be edited. */
	currentBytes(): Uint8Array | null {
		return this.session?.current.bytes ?? null;
	}

	/** Rewrites a line of text (in the edit queue, can be undone). */
	editText(
		pageIndex: number,
		lineIndex: number,
		text: string,
		onRefused: OnRefused,
	): Promise<void> {
		return this.enqueue(async () => {
			const session = this.session;
			if (session === null) {
				return;
			}
			let notice: Message | null = null;
			let change: Change | null = null;
			let textError: TextEditError | null = null;
			const result = await session.apply(
				async (bytes) => {
					const replaced = await replaceTextLine(
						bytes,
						pageIndex,
						lineIndex,
						text,
						loadFallbackFont,
					);
					if (!replaced.ok) {
						textError = replaced.error;
						return fail("load-failed");
					}
					// An underline of added text (020) follows the edited line.
					const fitted = await fitUnderlines(replaced.value.bytes, pageIndex);
					if (!fitted.ok) {
						textError = fitted.error;
						return fail("load-failed");
					}
					notice = replaceNotice(replaced.value);
					change = textChange(
						pageIndex,
						replaced.value.oldBox,
						replaced.value.newBox,
					);
					return ok(fitted.value);
				},
				() => change,
				{ samePageCount: true },
			);
			if (!result.ok) {
				this.deps.showMessage(
					textError === null
						? editErrorMessage(result.error)
						: textEditErrorMessage(textError),
					"error",
				);
				reportRefused(textError, onRefused);
				return;
			}
			await this.showState(pageIndex, true);
			if (notice !== null) {
				this.deps.showMessage(notice, "info");
			}
		}, undefined);
	}

	/** Rewrites a paragraph of text (018; in the edit queue, can be undone). */
	editParagraph(
		pageIndex: number,
		paragraph: EditedParagraph,
		text: string,
		onRefused: OnRefused,
	): Promise<void> {
		return this.enqueue(async () => {
			const session = this.session;
			if (session === null) {
				return;
			}
			let notice: Message | null = null;
			let change: Change | null = null;
			let paragraphError: ParagraphEditError | null = null;
			const result = await session.apply(
				async (bytes) => {
					const replaced = await replaceParagraph(
						bytes,
						pageIndex,
						paragraph,
						text,
						loadFallbackFont,
					);
					if (!replaced.ok) {
						paragraphError = replaced.error;
						return fail("load-failed");
					}
					notice = paragraphNotice(replaced.value);
					change = textChange(
						pageIndex,
						replaced.value.oldBox,
						replaced.value.newBox,
					);
					return ok(replaced.value.bytes);
				},
				() => change,
				{ samePageCount: true },
			);
			if (!result.ok) {
				this.deps.showMessage(
					paragraphError === null
						? editErrorMessage(result.error)
						: paragraphErrorMessage(paragraphError),
					"error",
				);
				reportRefused(paragraphError, onRefused);
				return;
			}
			await this.showState(pageIndex, true);
			if (notice !== null) {
				this.deps.showMessage(notice, "info");
			}
		}, undefined);
	}

	/**
	 * Fonts of the page and the default format for new text at a point (020).
	 * On an error the default format (the field still opens).
	 */
	async formatOptions(
		pageIndex: number,
		at: readonly [number, number],
	): Promise<FormatOptions> {
		const bytes = this.currentBytes();
		const result =
			bytes === null ? null : await formatOptions(bytes, pageIndex, at);
		return result?.ok === true
			? result.value
			: { fonts: [], defaultFormat: DEFAULT_TEXT_FORMAT };
	}

	/** Moves an added text (020; in the edit queue, can be undone). */
	moveAddedText(
		pageIndex: number,
		id: string,
		dx: number,
		dy: number,
	): Promise<void> {
		return this.changeAddedText(pageIndex, (bytes) =>
			moveAddedText(bytes, pageIndex, id, dx, dy),
		);
	}

	/** Deletes an added text (020; in the edit queue, can be undone). */
	removeAddedText(pageIndex: number, id: string): Promise<void> {
		return this.changeAddedText(pageIndex, (bytes) =>
			removeAddedText(bytes, pageIndex, id),
		);
	}

	/** Rewrites an added text as a whole (020; in the edit queue). */
	editAddedText(
		pageIndex: number,
		edited: EditedAddedText,
		text: string,
		onRefused: OnRefused,
	): Promise<void> {
		return this.changeAddedText<ReplacedAddedText>(
			pageIndex,
			(bytes) =>
				replaceAddedText(bytes, pageIndex, edited, text, loadFallbackFont),
			addedTextNotice,
			onRefused,
		);
	}

	private changeAddedText<T extends ChangedText>(
		pageIndex: number,
		change: (bytes: Uint8Array) => Promise<Result<T, TextEditError>>,
		noticeOf: (changed: T) => Message | null = ({ placement }) =>
			placement === null ? null : placementNotice(placement),
		onRefused: OnRefused = () => undefined,
	): Promise<void> {
		return this.enqueue(async () => {
			const session = this.session;
			if (session === null) {
				return;
			}
			let place: Change | null = null;
			let notice: Message | null = null;
			let textError: TextEditError | null = null;
			const result = await session.apply(
				async (bytes) => {
					const changed = await change(bytes);
					if (!changed.ok) {
						textError = changed.error;
						return fail("load-failed");
					}
					place = textChange(
						pageIndex,
						changed.value.oldBox,
						changed.value.newBox,
					);
					notice = noticeOf(changed.value);
					return ok(changed.value.bytes);
				},
				() => place,
				{ samePageCount: true },
			);
			if (!result.ok) {
				this.deps.showMessage(
					textError === null
						? editErrorMessage(result.error)
						: textEditErrorMessage(textError),
					"error",
				);
				reportRefused(textError, onRefused);
				return;
			}
			await this.showState(pageIndex, true);
			if (notice !== null) {
				this.deps.showMessage(notice, "info");
			}
		}, undefined);
	}

	/** Adds new text to a page (020; in the edit queue, can be undone). */
	addText(
		pageIndex: number,
		at: readonly [number, number],
		text: string,
		format: TextFormat,
		onRefused: OnRefused,
	): Promise<void> {
		return this.enqueue(async () => {
			const session = this.session;
			if (session === null) {
				return;
			}
			let change: Change | null = null;
			let notice: Message | null = null;
			let textError: TextEditError | null = null;
			const result = await session.apply(
				async (bytes) => {
					const added = await addText(
						bytes,
						{
							pageIndex,
							at,
							text,
							format,
							id: crypto.randomUUID(),
						},
						loadFallbackFont,
					);
					if (!added.ok) {
						textError = added.error;
						return fail("load-failed");
					}
					change = textChange(pageIndex, added.value.box, added.value.box);
					notice = placementNotice(added.value.placement);
					return ok(added.value.bytes);
				},
				() => change,
				{ samePageCount: true },
			);
			if (!result.ok) {
				this.deps.showMessage(
					textError === null
						? editErrorMessage(result.error)
						: textEditErrorMessage(textError),
					"error",
				);
				reportRefused(textError, onRefused);
				return;
			}
			await this.showState(pageIndex, true);
			if (notice !== null) {
				this.deps.showMessage(notice, "info");
			}
		}, undefined);
	}

	// --- Text recognition in scans (008) ---------------------------------------

	/**
	 * Recognises text on scanned pages and adds an invisible text layer to them
	 * (can be undone). The inactive button only explains why there is nothing
	 * to recognise. `wait` = until the scanned pages are found.
	 */
	recognizeText(wait = false): Promise<void> {
		return this.enqueue(async () => {
			if (wait) {
				await this.findingScans;
			}
			const session = this.session;
			const pdf = this.deps.view.pdfDocument;
			const pages = this.scanPages;
			if (session === null || pdf === null) {
				return;
			}
			if (pages === null || pages.length === 0) {
				this.deps.showMessage(
					pages === null ? message("ocr.checking") : NO_SCAN_MESSAGE,
					"info",
				);
				return;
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
					this.deps.showMessage(message("ocr.cancelled"), "info");
					return;
				}
				// A detail for development; the user gets an understandable message.
				console.error("Rozpoznání textu selhalo:", error);
				this.deps.showMessage(message("ocr.failed"), "error");
				return;
			} finally {
				showProgress(null);
			}
			if (abort.signal.aborted || this.session !== session) {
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
				this.deps.showMessage(
					ocrError === null
						? editErrorMessage(result.error)
						: ocrErrorMessage(ocrError),
					ocrError === "nothing-recognized" ? "info" : "error",
				);
				return;
			}
			await this.showState(this.currentIndex(), true);
			this.deps.showMessage(ocrDoneMessage(describePages(pages)), "info");
		}, undefined);
	}

	// --- Heslo k souboru (005) -------------------------------------------------

	editPassword(): Promise<void> {
		return this.enqueue(async () => {
			const session = this.session;
			if (session === null) {
				return;
			}
			if (!(await this.confirmLosingPdfA(session))) {
				return;
			}
			const change = await this.answer(
				askPasswordChange(session.current.password !== null),
			);
			if (change === null) {
				return;
			}
			session.setPassword(change.action === "set" ? change.password : null);
			this.updateState();
		}, undefined);
	}

	/** PDF/A forbids passwords: asks before the first one is set (Z-014). */
	private async confirmLosingPdfA(session: DocumentSession): Promise<boolean> {
		const { bytes, password } = session.current;
		if (password !== null || !(await isPdfA(bytes))) {
			return true;
		}
		const answer = await this.answer(
			choose(tr("pdfa.title"), tr("pdfa.text"), [
				{ value: "continue", label: tr("pdfa.continue"), primary: true },
				{ value: "cancel", label: tr("common.cancel") },
			]),
		);
		return answer === "continue";
	}

	/**
	 * Runs an action that only reads the document, after the edits started before
	 * it. Closing the window during it loses no change.
	 */
	withDocument(
		task: (document: CurrentDocument) => Promise<void>,
	): Promise<void> {
		this.deps.typing.finish();
		return this.enqueue(
			async () => {
				const { session } = this;
				if (session !== null) {
					await task({
						bytes: session.current.bytes,
						fileName: session.fileName,
						handle: this.handle,
						hasPassword: session.current.password !== null,
					});
				}
			},
			undefined,
			{ harmless: true },
		);
	}

	// --- Document properties and hidden data (021) -----------------------------

	/** Ctrl+D. Text being typed gets into the document first. */
	showProperties(): Promise<void> {
		this.deps.typing.finish();
		return this.enqueue(() => this.showPropertiesNow(), undefined);
	}

	private async showPropertiesNow(): Promise<void> {
		const session = this.session;
		if (session === null) {
			return;
		}
		const { bytes, pageCount, password } = session.current;
		const properties = await readProperties(bytes);
		if (!properties.ok) {
			this.deps.showMessage(editErrorMessage(properties.error), "error");
			return;
		}
		const answer = await this.answer(
			askProperties(
				{
					properties: properties.value,
					fileName: session.fileName,
					pageCount,
					fileSize: this.fileSize,
					hasPassword: password !== null,
				},
				async () => {
					const found = await findHiddenData(bytes);
					if (!found.ok) {
						this.deps.showMessage(editErrorMessage(found.error), "error");
						return null;
					}
					return { found: found.value, isPdfA: await isPdfA(bytes) };
				},
			),
		);
		if (answer === null) {
			return;
		}
		const result = await session.apply(
			(current) =>
				answer.action === "clean"
					? removeHiddenData(current)
					: changeProperties(current, answer.changes),
			() => propertiesChange(answer.action),
			// Without its scripts the form calculates nothing any more.
			{ samePageCount: answer.action !== "clean" },
		);
		if (!result.ok) {
			this.deps.showMessage(editErrorMessage(result.error), "error");
			return;
		}
		await this.showState(this.currentIndex(), true);
		if (answer.action === "clean") {
			this.deps.showMessage(removedMessage(answer.found), "info");
		}
	}

	// --- Splitting (004) -------------------------------------------------------

	split(): Promise<void> {
		return this.enqueue(() => this.splitNow(), undefined);
	}

	private async splitNow(): Promise<void> {
		const session = this.session;
		if (session === null) {
			return;
		}
		const ranges = await this.answer(askSplitPlan(session.current.pageCount));
		if (ranges === null) {
			return;
		}
		const directory = await this.answer(files.pickFolder());
		if (directory === null) {
			return;
		}
		const saved: string[] = [];
		const skipped: string[] = [];
		const failed: string[] = [];
		let overwriteAll = false;
		let cancelled = false;
		try {
			for (const [index, range] of ranges.entries()) {
				const name = splitFileName(session.fileName, range);
				if (!overwriteAll && (await files.fileExists(directory, name))) {
					showProgress(null);
					// Not through answer(): the rest of the files would be missing.
					const answer = await choose(
						tr("split.exists.title"),
						tr("split.exists.text", { folder: directory.name, file: name }),
						[
							{
								value: "overwrite",
								label: tr("split.exists.overwrite"),
								primary: true,
							},
							{ value: "skip", label: tr("split.exists.skip") },
							{ value: "all", label: tr("split.exists.overwriteAll") },
							{ value: "cancel", label: tr("common.cancel") },
						],
					);
					if (answer === null || answer === "cancel") {
						cancelled = true;
						break;
					}
					if (answer === "skip") {
						skipped.push(name);
						continue;
					}
					overwriteAll = answer === "all";
				}
				showProgress(
					tr("split.progress", { current: index + 1, total: ranges.length }),
				);
				const extracted = await extractPages(
					session.current.bytes,
					rangeIndices(range),
				);
				// A protected document produces protected files (005).
				const bytes = extracted.ok
					? await this.forWriting(extracted.value, session.current.password)
					: extracted;
				const written = bytes.ok
					? await files.writeIntoFolder(directory, name, bytes.value)
					: bytes;
				(written.ok ? saved : failed).push(name);
			}
		} finally {
			showProgress(null);
		}
		this.reportSplit(directory.name, saved, skipped, failed, cancelled);
	}

	private reportSplit(
		directory: string,
		saved: readonly string[],
		skipped: readonly string[],
		failed: readonly string[],
		cancelled: boolean,
	): void {
		const parts = [
			pluralMessage("split.saved", saved.length, { folder: directory }),
		];
		if (skipped.length > 0) {
			parts.push(message("split.skipped", { files: skipped.join(", ") }));
		}
		if (failed.length > 0) {
			parts.push(message("split.failed", { files: failed.join(", ") }));
		}
		if (cancelled) {
			parts.push(message("split.cancelled"));
		}
		this.deps.showMessage(
			joinMessages(parts),
			failed.length > 0 ? "error" : "info",
		);
	}

	// --- Button states and title -----------------------------------------------

	togglePanel(): void {
		// `hidden` can also be "until-found"; anything other than false = hidden.
		this.setPanelVisible(this.deps.elements.panel.hidden !== false);
	}

	private setPanelVisible(visible: boolean): void {
		const { panel, documentArea, panelToggle } = this.deps.elements;
		panel.hidden = !visible;
		documentArea.classList.toggle("with-panel", visible);
		panelToggle.setAttribute("aria-pressed", String(visible));
	}

	private updateState(): void {
		const session = this.session;
		const { undo, redo, save, saveAs, split, password, pageTools } =
			this.deps.elements;
		const editable = session !== null;
		this.deps.onEditable(editable);
		undo.disabled = !(session?.canUndo ?? false);
		redo.disabled = !(session?.canRedo ?? false);
		// Save: inactive without changes, highlighted after a change (017).
		// aria-disabled, not disabled: the tooltip "No changes to save" must be
		// able to show.
		const saveState = saveButtonState(editable, session?.isDirty ?? false);
		save.setAttribute("aria-disabled", String(!saveState.active));
		save.classList.toggle("primary", saveState.highlighted);
		save.title = tr(saveState.title);
		saveAs.disabled = !editable;
		this.deps.elements.lockedCopy.disabled = !editable;
		split.disabled = !editable;
		password.disabled = !editable;
		this.deps.elements.properties.disabled = !editable;
		this.deps.elements.hideData.disabled = !editable;
		this.deps.elements.editText.disabled = !editable;
		this.deps.elements.sign.disabled = !editable;
		this.updateOcrButton(editable);
		// The lock icon in the toolbar shows that the document will be saved with a password (005, 010).
		this.deps.elements.lock.hidden = session?.current.password == null;
		for (const button of pageTools) {
			button.disabled = !editable;
		}
		document.title = windowTitle(
			session?.fileName ?? this.fileName,
			session?.isDirty ?? false,
		);
	}

	private updateOcrButton(editable: boolean): void {
		const { ocr } = this.deps.elements;
		const pages = this.scanPages;
		const active = editable && pages !== null && pages.length > 0;
		// Only the look of an inactive button (aria-disabled), not disabled: its
		// tooltip must be able to show, and a click explains why there is nothing
		// to recognise.
		ocr.setAttribute("aria-disabled", String(!active));
		ocr.title = !editable
			? tr("ocr.title.notEditable")
			: pages === null
				? tr("ocr.title.checking")
				: pages.length === 0
					? trm(NO_SCAN_MESSAGE)
					: tr("ocr.title.ready", { pages: describePages(pages) });
	}

	private wireButtons(): void {
		const {
			undo,
			redo,
			save,
			saveAs,
			split,
			password,
			panelToggle,
			contextMenu,
		} = this.deps.elements;
		password.addEventListener("click", () => void this.editPassword());
		this.deps.elements.properties.addEventListener(
			"click",
			() => void this.showProperties(),
		);
		this.deps.elements.lock.addEventListener(
			"click",
			() => void this.editPassword(),
		);
		this.deps.elements.ocr.addEventListener(
			"click",
			() => void this.recognizeText(),
		);
		undo.addEventListener("click", () => void this.undo());
		redo.addEventListener("click", () => void this.redo());
		// Also when it looks inactive: the click may have just confirmed typed text.
		// Whether there is anything to save is decided in the queue, as for Ctrl+S.
		save.addEventListener("click", () => void this.save());
		saveAs.addEventListener("click", () => void this.saveAs());
		this.deps.elements.lockedCopy.addEventListener(
			"click",
			() => void this.saveLockedCopy(),
		);
		split.addEventListener("click", () => void this.split());
		panelToggle.addEventListener("click", () => this.togglePanel());
		const { insertButton, insertMenu } = this.deps.elements;
		for (const menu of [contextMenu, insertMenu]) {
			menu.addEventListener("click", (event) => {
				const target = event.target;
				const action =
					target instanceof HTMLElement ? target.dataset["action"] : undefined;
				if (isPageAction(action)) {
					void this.runAction(action);
				}
			});
		}
		insertButton.addEventListener("click", () => this.toggleInsertMenu());
		document.addEventListener("click", (event) => {
			const target = event.target;
			const inside = (element: HTMLElement) =>
				target instanceof Node && element.contains(target);
			if (
				!inside(contextMenu) &&
				!inside(insertMenu) &&
				!inside(insertButton)
			) {
				this.closeContextMenu();
			}
		});
	}
}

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
