// One open document (spec 015): its view, editing and modes. Every tab has its
// own; the toolbar, the menus, the find bar and the dialogs belong to the window
// and always work with the tab the user sees. A tab that isn't seen never
// changes: it is left only when everything in it is finished.
import type { MessageKey } from "../core/i18n/index.ts";
import type { FindResult } from "./document-search.ts";
import type { ShowMessage } from "./editing/editing-context.ts";
import { Editor, type OpenedDocument } from "./editor.ts";
import type { FileRef } from "./files/index.ts";
import type { PickTarget } from "./files/pick-copy.ts";
import { FormMode } from "./forms/form-mode.ts";
import { HidingMode } from "./hiding/hiding-mode.ts";
import { type LoadedPdf, PdfView } from "./pdf-view.ts";
import { SignatureMode } from "./signature-mode.ts";
import { TextEditMode } from "./text-edit-mode.ts";
import type { TabParts } from "./window/tab-parts.ts";

/** What the window does for its tabs. */
export interface TabWindow {
	showMessage(tab: DocumentTab, ...shown: Parameters<ShowMessage>): void;
	/** Hides the message when it is the one with the key. */
	hideMessage(key: MessageKey): void;
	/** Something the toolbar or the tab bar shows has changed. */
	onStateChange(tab: DocumentTab): void;
	onPageChange(tab: DocumentTab): void;
	onZoomChange(tab: DocumentTab): void;
	onFindResult(tab: DocumentTab): void;
	/** The right mouse button on a selected thumbnail. */
	onContextMenu(x: number, y: number): void;
	/** Asks where to save; not over a document open in another tab. */
	pickTarget(
		tab: DocumentTab,
		...asked: Parameters<PickTarget>
	): ReturnType<PickTarget>;
}

/** The find bar as the user left it in the document. */
export interface FindState {
	isOpen: boolean;
	query: string;
	result: FindResult;
}

export class DocumentTab {
	readonly parts: TabParts;
	readonly view: PdfView;
	readonly editor: Editor;
	readonly textMode: TextEditMode;
	readonly signatureMode: SignatureMode;
	readonly formMode: FormMode;
	readonly hidingMode: HidingMode;
	readonly find: FindState = {
		isOpen: false,
		query: "",
		result: { state: "pending" },
	};
	/** Are the thumbnails shown? */
	isPanelVisible = true;
	/** The document has fields to fill in (026). */
	hasFields = false;
	readonly #window: TabWindow;
	readonly #closed = new AbortController();

	constructor(opened: OpenedDocument, parts: TabParts, window: TabWindow) {
		this.parts = parts;
		this.#window = window;
		const closed = this.#closed.signal;
		const showMessage: ShowMessage = (text, kind) =>
			window.showMessage(this, text, kind);
		const container = parts.viewer;
		this.view = new PdfView(
			container,
			parts.pages,
			{
				onPageChange: (pageNumber, _pageCount, byUser) => {
					this.editor.pages.pageChanged(pageNumber, byUser);
					window.onPageChange(this);
				},
				onZoomChange: () => {
					window.onZoomChange(this);
					// Frame of the selected signature according to the new zoom (012).
					requestAnimationFrame(() => void this.signatureMode.refresh());
				},
				onFindResult: (result) => {
					this.find.result = result;
					window.onFindResult(this);
				},
				onPageDrawn: (pageIndex) => {
					this.hidingMode.pageDrawn(pageIndex);
					void this.formMode.pageDrawn(pageIndex);
				},
				onLayerDrawn: (pageIndex) => this.formMode.layerDrawn(pageIndex),
				onDocumentChange: () => this.formMode.documentLoaded(),
			},
			closed,
		);
		const { view } = this;
		const editor = new Editor(opened, {
			view,
			showMessage,
			pickTarget: (suggested) => window.pickTarget(this, suggested),
			closed,
			thumbnails: parts.thumbnails,
			onStateChange: () => window.onStateChange(this),
			onChangeShown: () => this.hidingMode.documentShown(),
			onFormKnown: (form) => this.formMode.formKnown(form),
			onEditable: (isEditable) => this.formMode.setEditable(isEditable),
			// After saving, the signature is also deselected (012).
			onSignaturesFrozen: () => this.signatureMode.cancel(),
			onContextMenu: (x, y) => window.onContextMenu(x, y),
			typing: {
				finish: () => this.#finishTyping(),
				isRefused: () => this.textMode.isRefused,
			},
		});
		this.editor = editor;
		this.formMode = new FormMode({
			view,
			container,
			closed,
			form: () => editor.form,
			fill: (field) => editor.fillField(field),
			isTaken: async (event) =>
				this.textMode.takesPress(event) ||
				(await this.signatureMode.takesClick(event)),
			onFilled: (pages) => editor.fieldsFilled(pages),
			onForm: (hasFields) => {
				this.hasFields = hasFields;
				window.onStateChange(this);
			},
			showMessage,
		});
		this.textMode = new TextEditMode({
			view,
			container,
			onChange: () => window.onStateChange(this),
			addText: (...added) => editor.texts.add(...added),
			formatOptions: (pageIndex, at) =>
				editor.texts.formatOptions(pageIndex, at),
			moveAddedText: (...moved) => editor.texts.moveAdded(...moved),
			removeAddedText: (...removed) => editor.texts.removeAdded(...removed),
			currentBytes: () => editor.currentBytes(),
			ready: () => editor.ready(),
			commit: (...edited) => editor.texts.editLine(...edited),
			commitAddedText: (...edited) => editor.texts.editAdded(...edited),
			commitParagraph: (...edited) => editor.texts.editParagraph(...edited),
			endOtherModes: () => this.#endOtherModes(),
			hideRefusal: () => window.hideMessage("textEdit.missingCharacters"),
			showMessage,
		});
		this.signatureMode = new SignatureMode({
			view,
			container,
			currentBytes: () => editor.currentBytes(),
			signatures: () => editor.signatures.editable(),
			pagesStay: () => editor.pagesStay(),
			place: (...placed) => editor.signatures.place(...placed),
			move: (...moved) => editor.signatures.move(...moved),
			remove: (...removed) => editor.signatures.remove(...removed),
			isForText: (event) => this.textMode.takesPress(event),
			// Placing a signature and editing text not at the same time (012).
			onActivate: () => {
				this.textMode.setActive(false);
				this.hidingMode.stopMarking();
			},
		});
		this.hidingMode = new HidingMode({
			view,
			container,
			panel: parts.hidingPanel,
			closed,
			currentBytes: () => editor.currentBytes(),
			valuesWritten: () => editor.valuesWritten(),
			withDocument: (task) => editor.withDocument(task),
			stopEditing: () => {
				this.#finishTyping();
				this.textMode.setActive(false);
				this.signatureMode.cancel();
			},
			isEditing: () => this.textMode.isActive || this.signatureMode.isPlacing,
			recognizeText: () => editor.recognition.recognize(true),
			pickTarget: (suggested) => window.pickTarget(this, suggested),
			showMessage,
		});
	}

	/** Shows the document for the first time; the tab is already in the window. */
	start(loaded: LoadedPdf): Promise<void> {
		return this.editor.start(async () => {
			await this.view.show(loaded);
			this.#window.onStateChange(this);
		});
	}

	get fileName(): string {
		return this.editor.fileName;
	}

	/** The file it is saved in; null = a new document. */
	get handle(): FileRef | null {
		return this.editor.handle;
	}

	/** Closing it now would lose something; also what isn't written yet. */
	get hasUnsavedWork(): boolean {
		return (
			this.editor.isDirty ||
			this.editor.isWorking ||
			this.textMode.hasTypedText ||
			this.formMode.hasTypedText ||
			this.hidingMode.isUnfinished
		);
	}

	#finishTyping(): void {
		this.textMode.finishTyping();
		this.formMode.finishTyping();
	}

	#endOtherModes(): void {
		this.signatureMode.cancel();
		this.hidingMode.stopMarking();
	}

	/** The Edit text button. */
	toggleTextMode(): void {
		this.textMode.setActive(!this.textMode.isActive);
		this.#endOtherModes();
	}

	/** The Add text button (020). */
	toggleAdding(): void {
		this.textMode.setAdding(!this.textMode.isAdding);
		this.#endOtherModes();
	}

	// --- Leaving and closing -----------------------------------------------------

	/**
	 * Finishes what the user has started, so that another tab can be shown;
	 * false = a text can't be written and the user has to decide (Z-062).
	 */
	async finish(): Promise<boolean> {
		if (await this.editor.finish()) {
			return true;
		}
		this.textMode.returnToRefused();
		return false;
	}

	/** Another tab is going to be shown. */
	left(): void {
		// The signature follows the mouse, which will be over another document.
		this.signatureMode.stopPlacing();
		this.view.left();
	}

	/** The tab is in the window again. */
	shownAgain(): void {
		this.view.shownAgain();
	}

	/** Asks about everything closing would lose; true = it may be closed. */
	async confirmClosing(): Promise<boolean> {
		return (
			(await this.hidingMode.confirmLeaving()) &&
			(await this.editor.confirmDiscard())
		);
	}

	/** The tab is out of the window: releases its memory. */
	close(): void {
		this.signatureMode.reset();
		this.#closed.abort();
	}
}
