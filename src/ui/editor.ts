// Editing the open document: opening it for edits, showing its states, Undo,
// Redo and the values of forms. The document state is held by DocumentSession
// in the core; the groups of edits are in editing/.
import { type PageBox, textChange } from "../core/change-place.ts";
import { DocumentSession, stepPlace } from "../core/document-session.ts";
import { editErrorMessage, VIEW_ONLY_MESSAGE } from "../core/edit-messages.ts";
import { windowTitle } from "../core/file-choice.ts";
import type { FieldValues } from "../core/forms/field-values.ts";
import type { FormFacts } from "../core/forms/form-facts.ts";
import { writeFields } from "../core/forms/write-fields.ts";
import { message } from "../core/i18n/index.ts";
import { NO_SCAN_MESSAGE } from "../core/ocr/text-layer.ts";
import { formatPageIndicatorTotal } from "../core/page-input.ts";
import { describePages } from "../core/page-order.ts";
import { prepareForEditing } from "../core/pdf-editing.ts";
import { saveButtonState } from "../core/save-state.ts";
import { needsAdobe } from "./annotation-data.ts";
import { ChangeHighlighter } from "./change-highlight.ts";
import { choose } from "./dialogs.ts";
import { ActionQueue } from "./editing/action-queue.ts";
import type {
	ActionOptions,
	EditingContext,
	ShowMessage,
} from "./editing/editing-context.ts";
import { FileProperties } from "./editing/file-properties.ts";
import { isPageAction, PageEdits } from "./editing/page-edits.ts";
import { Saving } from "./editing/saving.ts";
import { SignatureEdits } from "./editing/signature-edits.ts";
import { TextEdits } from "./editing/text-edits.ts";
import { TextRecognition } from "./editing/text-recognition.ts";
import { loadFallbackFont } from "./fallback-fonts.ts";
import type { FileRef } from "./files/index.ts";
import type { FilledField } from "./forms/form-mode.ts";
import { onLanguageChange, tr, trm } from "./i18n.ts";
import type { PdfView } from "./pdf-view.ts";

export interface EditorDeps {
	readonly view: PdfView;
	readonly showMessage: ShowMessage;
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

export class Editor implements EditingContext {
	readonly view: PdfView;
	readonly showMessage: ShowMessage;
	readonly pages: PageEdits;
	readonly texts: TextEdits;
	readonly signatures: SignatureEdits;
	readonly recognition: TextRecognition;
	readonly #deps: EditorDeps;
	readonly #saving: Saving;
	readonly #properties: FileProperties;
	readonly #highlighter: ChangeHighlighter;
	readonly #queue = new ActionQueue();
	#session: DocumentSession | null = null;
	#fileName: string | null = null;
	/** Counts the opened documents: an action belongs to the one it started on. */
	#documentNumber = 0;

	constructor(deps: EditorDeps) {
		this.#deps = deps;
		this.view = deps.view;
		this.showMessage = deps.showMessage;
		this.#saving = new Saving(this, () => this.signatures.freezeShown());
		this.#properties = new FileProperties(this);
		this.texts = new TextEdits(this);
		this.signatures = new SignatureEdits(this, deps.onSignaturesFrozen);
		this.recognition = new TextRecognition(this);
		this.pages = new PageEdits(this, {
			list: deps.elements.list,
			onContextMenu: (x, y) => this.#openContextMenu(x, y),
			extract: (pages) => this.#saving.extract(pages),
		});
		this.#highlighter = new ChangeHighlighter({
			view: deps.view,
			thumbnails: this.pages.thumbnails,
			showMessage: deps.showMessage,
		});
		this.#wireButtons();
		// Tooltip of the Recognise text button and the window title in the new language (011).
		onLanguageChange(() => this.updateState());
		window.addEventListener("beforeunload", (event) => {
			if (
				this.isDirty ||
				deps.typing.hasText() ||
				// An edit counts as a change only when it is done.
				this.#queue.isWorking
			) {
				// Chrome then shows its own warning about unsaved changes (003).
				event.preventDefault();
			}
		});
	}

	get session(): DocumentSession | null {
		return this.#session;
	}

	get isDirty(): boolean {
		return this.#session?.isDirty ?? false;
	}

	/** The document can be edited (pdf-lib managed to load it). */
	get isEditable(): boolean {
		return this.#session !== null;
	}

	/** Bytes for reading the document; null = the document can't be edited. */
	currentBytes(): Uint8Array | null {
		return this.#session?.current.bytes ?? null;
	}

	/**
	 * Runs the action after the ones started before it. When another document is
	 * opened meanwhile, the action doesn't run and the result is `skipped`.
	 * Values filled into form fields are written into the document first, unless
	 * the action keeps them as they are. After a text that can't be written the
	 * action doesn't run either: saving without it would lose it (Z-062).
	 */
	enqueue<T>(
		action: () => Promise<T>,
		skipped: T,
		{ harmless = false, keepsValues = false }: ActionOptions = {},
	): Promise<T> {
		const started = this.#documentNumber;
		return this.#queue.run(
			async () =>
				started === this.#documentNumber &&
				!this.#deps.typing.isRefused() &&
				(keepsValues || (await this.#writeValues()))
					? action()
					: skipped,
			harmless,
		);
	}

	answer<T>(question: Promise<T>): Promise<T> {
		return this.#queue.answer(question);
	}

	/** false = the values can't be written (the app reported it). */
	async #writeValues(): Promise<boolean> {
		const written = await this.#session?.writeValues((bytes, values) =>
			writeFields(bytes, values, loadFallbackFont),
		);
		if (written?.ok === false) {
			this.showMessage(editErrorMessage(written.error), "error");
			return false;
		}
		return true;
	}

	/** Resolves once the actions started so far are finished and shown. */
	async ready(): Promise<void> {
		await this.#queue.finished();
		await this.view.whenLaidOut();
	}

	/**
	 * Waits until no action is running or waiting and the result is shown.
	 * false = the pages the user saw changed places meanwhile (finding Z-026).
	 */
	pagesStay(): Promise<boolean> {
		return this.pages.stay(() =>
			this.#queue.idle(() => this.view.whenLaidOut()),
		);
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
				this.#documentNumber++;
				await this.#prepareDocument(shown);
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
	async #prepareDocument(shown: ShownDocument): Promise<void> {
		const { fileName, bytes, password, handle, unsaved = false } = shown;
		this.#fileName = fileName;
		this.#saving.setFile(handle, unsaved ? null : bytes.length);
		this.pages.reset();
		const prepared = await prepareForEditing(bytes, password);
		this.#session = prepared.ok
			? new DocumentSession(fileName, prepared.value, password ?? null, {
					unsaved,
				})
			: null;
		this.signatures.forget();
		await this.signatures.freezeShown();
		if (prepared.ok) {
			this.#deps.onFormKnown(prepared.value.form);
		}
		if (await this.#needsAdobe()) {
			this.showMessage(message("form.needsAdobe"), "notice");
		} else if (!prepared.ok) {
			this.showMessage(VIEW_ONLY_MESSAGE, "info");
		}
		this.#deps.elements.panel.hidden = false;
		this.#setPanelVisible(true);
		await this.pages.refreshThumbnails();
		this.updateState();
		this.recognition.findScans();
	}

	async #needsAdobe(): Promise<boolean> {
		const pdf = this.view.pdfDocument;
		try {
			return pdf !== null && (await needsAdobe(pdf));
		} catch (error) {
			if (pdf !== this.view.pdfDocument) {
				// Closed meanwhile.
				return false;
			}
			throw error;
		}
	}

	/** Asks about unsaved changes; true = it may continue (open another file). */
	async confirmDiscard(): Promise<boolean> {
		this.#deps.typing.finish();
		// A running edit isn't an unsaved change yet; it is once it finishes.
		await this.#queue.idle();
		if (this.#deps.typing.isRefused()) {
			return false;
		}
		const session = this.#session;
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

	// --- Menus -------------------------------------------------------------------

	#openContextMenu(x: number, y: number): void {
		const menu = this.#deps.elements.contextMenu;
		menu.style.left = `${x}px`;
		menu.style.top = `${y}px`;
		menu.hidden = false;
		menu.querySelector("button")?.focus();
	}

	closeContextMenu(): void {
		this.#deps.elements.contextMenu.hidden = true;
		this.#closeInsertMenu();
	}

	/** The Insert button menu (019): from PDF or from image. */
	#toggleInsertMenu(): void {
		const { insertButton, insertMenu } = this.#deps.elements;
		if (!insertMenu.hidden) {
			this.#closeInsertMenu();
			return;
		}
		const box = insertButton.getBoundingClientRect();
		insertMenu.style.left = `${box.left}px`;
		insertMenu.style.top = `${box.bottom + 4}px`;
		insertMenu.hidden = false;
		insertButton.setAttribute("aria-expanded", "true");
		insertMenu.querySelector("button")?.focus();
	}

	#closeInsertMenu(): void {
		const { insertButton, insertMenu } = this.#deps.elements;
		insertMenu.hidden = true;
		insertButton.setAttribute("aria-expanded", "false");
	}

	// --- Undo and redo ---------------------------------------------------------

	undo(): Promise<void> {
		return this.enqueue(() => this.#step("undo"), undefined, {
			keepsValues: true,
		});
	}

	redo(): Promise<void> {
		return this.enqueue(() => this.#step("redo"), undefined, {
			keepsValues: true,
		});
	}

	/**
	 * Undo/Redo: shows the state at the same place and then shows where the
	 * change happened (009) — scrolls only when that place isn't visible, and
	 * highlights it.
	 */
	async #step(direction: "undo" | "redo"): Promise<void> {
		const session = this.#session;
		if (session === null) {
			return;
		}
		const page = this.#currentIndex();
		const before = session.current;
		const after = direction === "undo" ? session.undo() : session.redo();
		if (after === null) {
			return;
		}
		const change = direction === "undo" ? before.change : after.change;
		const place = stepPlace(direction, before, after);
		this.#highlighter.clear();
		this.pages.stepped(
			before,
			after,
			change,
			place?.kind === "pages" ? place.pages : null,
		);
		await this.showState(page, true);
		if (place !== null && this.#session === session) {
			await this.view.whenLaidOut();
			this.#highlighter.show(place);
		}
	}

	#currentIndex(): number {
		return this.view.currentPage - 1;
	}

	async showState(page: number, samePlace = false): Promise<void> {
		const session = this.#session;
		if (session === null) {
			return;
		}
		const { bytes, values, form, pageCount } = session.current;
		const shown = await this.view.open(bytes, () => Promise.resolve(null), {
			page: Math.min(Math.max(page, 0), pageCount - 1) + 1,
			samePlace,
			values,
			form,
		});
		this.pages.shown(pageCount);
		if (!shown.ok) {
			this.showMessage(editErrorMessage("load-failed"), "error");
			return;
		}
		this.#deps.elements.pageCount.textContent =
			formatPageIndicatorTotal(pageCount);
		await this.pages.refreshThumbnails();
		this.updateState();
		this.#deps.onChangeShown();
		this.recognition.findScans();
	}

	// --- Actions that need the text being typed in the document --------------------

	/** Ctrl+S. Returns true when it saved. */
	save(): Promise<boolean> {
		this.#deps.typing.finish();
		return this.#saving.save();
	}

	/** Ctrl+Shift+S. */
	saveAs(): Promise<boolean> {
		this.#deps.typing.finish();
		return this.#saving.saveAs();
	}

	#saveLockedCopy(): Promise<void> {
		this.#deps.typing.finish();
		return this.#saving.saveLockedCopy();
	}

	/** Ctrl+D. */
	showProperties(): Promise<void> {
		this.#deps.typing.finish();
		return this.#properties.show(() => this.#saving.fileSize);
	}

	/**
	 * Runs an action that only reads the document, after the edits started before
	 * it. Closing the window during it loses no change.
	 */
	withDocument(
		task: (document: CurrentDocument) => Promise<void>,
	): Promise<void> {
		this.#deps.typing.finish();
		return this.enqueue(
			async () => {
				const session = this.#session;
				if (session !== null) {
					await task({
						bytes: session.current.bytes,
						fileName: session.fileName,
						handle: this.#saving.handle,
						hasPassword: session.current.password !== null,
					});
				}
			},
			undefined,
			{ harmless: true },
		);
	}

	// --- Forms (026) -------------------------------------------------------------

	/** Of the current state; null = the document can't be edited. */
	get form(): FormFacts | null {
		return this.#session?.current.form ?? null;
	}

	/**
	 * A value filled into a field, already seen on the page (can be undone).
	 * Returns the values calculated from it; null = it wasn't accepted.
	 */
	fillField(field: FilledField): Promise<FieldValues | null> {
		return this.enqueue<FieldValues | null>(
			async () => {
				const session = this.#session;
				if (session === null || !(await field.accept())) {
					return null;
				}
				const { name, value, pageIndex, again } = field;
				const box: PageBox = field.box;
				const change = textChange(pageIndex, box, box);
				const calculated = session.fillField(name, value, change, again);
				this.updateState();
				if (!field.isShown()) {
					await this.showState(this.#currentIndex(), true);
				}
				if (
					session.current.form.hasOtherScripts &&
					!session.knowsAboutScripts
				) {
					session.knowsAboutScripts = true;
					this.showMessage(message("form.scripts"), "notice");
				}
				return calculated;
			},
			null,
			{ keepsValues: true },
		);
	}

	/** The fields of the pages look different now. */
	fieldsFilled(pages: readonly number[]): void {
		this.pages.thumbnails.redrawSoon(pages);
	}

	/** For reading the document: the filled-in values get into its bytes. */
	valuesWritten(): Promise<void> {
		return this.enqueue(() => Promise.resolve(), undefined, { harmless: true });
	}

	// --- Button states and title -----------------------------------------------

	#togglePanel(): void {
		// `hidden` can also be "until-found"; anything other than false = hidden.
		this.#setPanelVisible(this.#deps.elements.panel.hidden !== false);
	}

	#setPanelVisible(visible: boolean): void {
		const { panel, documentArea, panelToggle } = this.#deps.elements;
		panel.hidden = !visible;
		documentArea.classList.toggle("with-panel", visible);
		panelToggle.setAttribute("aria-pressed", String(visible));
	}

	updateState(): void {
		const session = this.#session;
		const { elements } = this.#deps;
		const { undo, redo, save } = elements;
		const editable = session !== null;
		this.#deps.onEditable(editable);
		undo.disabled = !(session?.canUndo ?? false);
		redo.disabled = !(session?.canRedo ?? false);
		// Save: inactive without changes, highlighted after a change (017).
		// aria-disabled, not disabled: the tooltip "No changes to save" must be
		// able to show.
		const saveState = saveButtonState(editable, session?.isDirty ?? false);
		save.setAttribute("aria-disabled", String(!saveState.active));
		save.classList.toggle("primary", saveState.highlighted);
		save.title = tr(saveState.title);
		for (const button of [
			elements.saveAs,
			elements.lockedCopy,
			elements.split,
			elements.password,
			elements.properties,
			elements.hideData,
			elements.editText,
			elements.sign,
			...elements.pageTools,
		]) {
			button.disabled = !editable;
		}
		this.#updateOcrButton(editable);
		// The lock icon in the toolbar shows that the document will be saved with a password (005, 010).
		elements.lock.hidden = session?.current.password == null;
		document.title = windowTitle(
			session?.fileName ?? this.#fileName,
			session?.isDirty ?? false,
		);
	}

	#updateOcrButton(editable: boolean): void {
		const { ocr } = this.#deps.elements;
		const { pages } = this.recognition;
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

	#wireButtons(): void {
		const { elements } = this.#deps;
		const on = (button: HTMLButtonElement, action: () => unknown): void =>
			button.addEventListener("click", () => void action());
		on(elements.password, () => this.#properties.editPassword());
		on(elements.lock, () => this.#properties.editPassword());
		on(elements.properties, () => this.showProperties());
		on(elements.ocr, () => this.recognition.recognize());
		on(elements.undo, () => this.undo());
		on(elements.redo, () => this.redo());
		// Also when it looks inactive: the click may have just confirmed typed text.
		// Whether there is anything to save is decided in the queue, as for Ctrl+S.
		on(elements.save, () => this.save());
		on(elements.saveAs, () => this.saveAs());
		on(elements.lockedCopy, () => this.#saveLockedCopy());
		on(elements.split, () => this.#saving.split());
		on(elements.panelToggle, () => this.#togglePanel());
		on(elements.insertButton, () => this.#toggleInsertMenu());
		const { contextMenu, insertButton, insertMenu } = elements;
		for (const menu of [contextMenu, insertMenu]) {
			menu.addEventListener("click", (event) => {
				const target = event.target;
				const action =
					target instanceof HTMLElement ? target.dataset["action"] : undefined;
				if (isPageAction(action)) {
					this.closeContextMenu();
					void this.pages.run(action);
				}
			});
		}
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
