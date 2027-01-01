// Editing one open document: preparing it for edits, showing its states, Undo,
// Redo and the values of forms. The document state is held by DocumentSession
// in the core; the groups of edits are in editing/. Every tab has its own (015).
import { type PageBox, textChange } from "../core/change-place.ts";
import { DocumentSession, stepPlace } from "../core/document-session.ts";
import { editErrorMessage, VIEW_ONLY_MESSAGE } from "../core/edit-messages.ts";
import type { FieldValues } from "../core/forms/field-values.ts";
import type { FormFacts } from "../core/forms/form-facts.ts";
import { writeFields } from "../core/forms/write-fields.ts";
import { message } from "../core/i18n/index.ts";
import { prepareForEditing } from "../core/pdf-editing.ts";
import { needsAdobe } from "./annotation-data.ts";
import { ChangeHighlighter } from "./change-highlight.ts";
import { choose } from "./dialogs.ts";
import { ActionQueue } from "./editing/action-queue.ts";
import type {
	ActionOptions,
	CurrentDocument,
	EditingContext,
	ShowMessage,
} from "./editing/editing-context.ts";
import { FileProperties } from "./editing/file-properties.ts";
import { PageEdits } from "./editing/page-edits.ts";
import { Saving } from "./editing/saving.ts";
import { SignatureEdits } from "./editing/signature-edits.ts";
import { TextEdits } from "./editing/text-edits.ts";
import { TextRecognition } from "./editing/text-recognition.ts";
import { loadFallbackFont } from "./fallback-fonts.ts";
import type { FileRef } from "./files/index.ts";
import type { PickTarget } from "./files/pick-copy.ts";
import type { FilledField } from "./forms/form-mode.ts";
import { tr } from "./i18n.ts";
import type { PdfView } from "./pdf-view.ts";

/** How long a big document may take to be laid out before it is left (ms). */
const LAYOUT_BEFORE_LEAVING = 10_000;

export interface EditorDeps {
	readonly view: PdfView;
	readonly showMessage: ShowMessage;
	readonly pickTarget: PickTarget;
	/** The document has been closed. */
	readonly closed: AbortSignal;
	/** The list the thumbnails are shown in. */
	readonly thumbnails: HTMLElement;
	/** Something the buttons, the title or the tab shows has changed. */
	onStateChange(): void;
	/** The document is shown again after a change. */
	onChangeShown(): void;
	/** What the app has found out about the form of the opened document (026). */
	onFormKnown(form: FormFacts): void;
	/** The shown document can be edited, or only viewed. */
	onEditable(isEditable: boolean): void;
	/** Signatures became baked in (saving, opening): they can no longer be edited (012). */
	onSignaturesFrozen(): void;
	/** The right mouse button on a thumbnail; the page is selected already. */
	onContextMenu(x: number, y: number): void;
	/** Text being typed into an open field (006, 020, 026), not in the document yet. */
	readonly typing: {
		/** Confirms the open field, like a click elsewhere. */
		finish(): void;
		/** The open field holds a text that can't be written (Z-062). */
		isRefused(): boolean;
	};
}

/** A document just read by the viewer, to be prepared for editing. */
export interface OpenedDocument {
	readonly fileName: string;
	readonly bytes: Uint8Array;
	/** null = it isn't protected by any. */
	readonly password: string | null;
	/** Where to save it back; null = not known. */
	readonly handle: FileRef | null;
	/** A new document (from images, 019): it has unsaved changes right away. */
	readonly unsaved: boolean;
}

export class Editor implements EditingContext {
	readonly view: PdfView;
	readonly showMessage: ShowMessage;
	readonly pickTarget: PickTarget;
	readonly pages: PageEdits;
	readonly texts: TextEdits;
	readonly signatures: SignatureEdits;
	readonly recognition: TextRecognition;
	readonly #deps: EditorDeps;
	readonly #saving: Saving;
	readonly #properties: FileProperties;
	readonly #highlighter: ChangeHighlighter;
	readonly #queue = new ActionQueue();
	readonly #opened: OpenedDocument;
	#session: DocumentSession | null = null;

	constructor(opened: OpenedDocument, deps: EditorDeps) {
		this.#opened = opened;
		this.#deps = deps;
		this.view = deps.view;
		this.showMessage = deps.showMessage;
		this.pickTarget = deps.pickTarget;
		this.#saving = new Saving(this, () => this.signatures.freezeShown());
		this.#saving.setFile(
			opened.handle,
			opened.unsaved ? null : opened.bytes.length,
		);
		this.#properties = new FileProperties(this);
		this.texts = new TextEdits(this);
		this.signatures = new SignatureEdits(this, () => deps.onSignaturesFrozen());
		this.recognition = new TextRecognition(this);
		this.pages = new PageEdits(this, {
			list: deps.thumbnails,
			closed: deps.closed,
			onContextMenu: (x, y) => deps.onContextMenu(x, y),
			extract: (pages) => this.#saving.extract(pages),
		});
		this.#highlighter = new ChangeHighlighter({
			view: deps.view,
			thumbnails: this.pages.thumbnails,
			showMessage: deps.showMessage,
		});
	}

	get session(): DocumentSession | null {
		return this.#session;
	}

	get fileName(): string {
		return this.#session?.fileName ?? this.#opened.fileName;
	}

	/** The file it is saved in; null = a new document. */
	get handle(): FileRef | null {
		return this.#saving.handle;
	}

	get isDirty(): boolean {
		return this.#session?.isDirty ?? false;
	}

	/** An edit counts as a change only when it is done. */
	get isWorking(): boolean {
		return this.#queue.isWorking;
	}

	/** Bytes for reading the document; null = the document can't be edited. */
	currentBytes(): Uint8Array | null {
		return this.#session?.current.bytes ?? null;
	}

	/**
	 * Runs the action after the ones started before it. In a document closed
	 * meanwhile it doesn't run and the result is `skipped`. Values filled into
	 * form fields are written into the document first, unless the action keeps
	 * them as they are. After a text that can't be written the action doesn't run
	 * either: saving without it would lose it (Z-062).
	 */
	enqueue<T>(
		action: () => Promise<T>,
		skipped: T,
		{ harmless = false, keepsValues = false }: ActionOptions = {},
	): Promise<T> {
		return this.#queue.run(
			async () =>
				!this.#deps.closed.aborted &&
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

	/**
	 * Confirms what is being typed and waits until nothing is being done and the
	 * document is shown, so that the user may go to another one (015). false = a
	 * text can't be written; it waits for the user.
	 */
	async finish(): Promise<boolean> {
		this.#deps.typing.finish();
		await this.#queue.idle(() => this.view.whenLaidOut(LAYOUT_BEFORE_LEAVING));
		return !this.#deps.typing.isRefused();
	}

	// --- Opening and closing -----------------------------------------------------

	/**
	 * Prepares the document for editing, after `show` has shown it. When pdf-lib
	 * can't handle it, it stays view-only. Edits started meanwhile wait.
	 */
	start(show: () => Promise<void>): Promise<void> {
		return this.#queue.run(async () => {
			await show();
			await this.#prepare();
		}, true);
	}

	async #prepare(): Promise<void> {
		const { fileName, bytes, password, unsaved } = this.#opened;
		const prepared = await prepareForEditing(bytes, password ?? undefined);
		if (this.#deps.closed.aborted) {
			return;
		}
		if (prepared.ok) {
			this.#session = new DocumentSession(fileName, prepared.value, password, {
				unsaved,
			});
			this.#deps.onFormKnown(prepared.value.form);
		}
		await this.signatures.freezeShown();
		if (await this.#needsAdobe()) {
			this.showMessage(message("form.needsAdobe"), "notice");
		} else if (!prepared.ok) {
			this.showMessage(VIEW_ONLY_MESSAGE, "info");
		}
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

	/** Asks about unsaved changes; true = the document may be closed. */
	async confirmDiscard(): Promise<boolean> {
		if (!(await this.finish())) {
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
		if (place !== null) {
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
		const shown = await this.view.reload(bytes, {
			page: Math.min(Math.max(page, 0), pageCount - 1) + 1,
			samePlace,
			values,
			form,
		});
		this.pages.shown(pageCount);
		if (!shown) {
			this.showMessage(editErrorMessage("load-failed"), "error");
			return;
		}
		await this.pages.refreshThumbnails();
		this.updateState();
		this.#deps.onChangeShown();
		this.recognition.findScans();
	}

	updateState(): void {
		this.#deps.onEditable(this.#session !== null);
		this.#deps.onStateChange();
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

	saveLockedCopy(): Promise<void> {
		this.#deps.typing.finish();
		return this.#saving.saveLockedCopy();
	}

	split(): Promise<void> {
		this.#deps.typing.finish();
		return this.#saving.split();
	}

	editPassword(): Promise<void> {
		this.#deps.typing.finish();
		return this.#properties.editPassword();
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
}
