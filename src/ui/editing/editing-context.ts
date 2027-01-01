// What every group of edits (pages, text, signatures, saving…) needs of the
// open document; implemented by the Editor.
import type { DocumentSession } from "../../core/document-session.ts";
import type { Message } from "../../core/i18n/index.ts";
import type { FileRef } from "../files/index.ts";
import type { PickTarget } from "../files/pick-copy.ts";
import type { PdfView } from "../pdf-view.ts";

/** A notice stays until the user closes it. */
export type ShowMessage = (
	text: Message,
	kind: "error" | "info" | "notice",
) => void;

/** The document as it is now, for an action that doesn't change it. */
export interface CurrentDocument {
	readonly bytes: Uint8Array;
	readonly fileName: string;
	/** The file it is saved in; null = a new document. */
	readonly handle: FileRef | null;
	readonly hasPassword: boolean;
}

export interface ActionOptions {
	/** Closing the window during the action loses nothing. */
	readonly harmless?: boolean;
	/**
	 * Values filled into form fields aren't written into the document first: it
	 * takes seconds in a long form (026).
	 */
	readonly keepsValues?: boolean;
}

export interface EditingContext {
	readonly view: PdfView;
	/** null = the document can only be viewed. */
	readonly session: DocumentSession | null;
	readonly showMessage: ShowMessage;
	/** Asks where to save a file; not over a document open in another tab. */
	readonly pickTarget: PickTarget;
	/**
	 * Runs the action after the ones started before it; `skipped` is the result
	 * when it can't run at all.
	 */
	enqueue<T>(
		action: () => Promise<T>,
		skipped: T,
		options?: ActionOptions,
	): Promise<T>;
	/** Waits for the user's answer before the action starts its work. */
	answer<T>(question: Promise<T>): Promise<T>;
	/**
	 * Shows the current state at page `page` (index). `samePlace` = stay at
	 * exactly the same place of the page (text edit, Undo/Redo).
	 */
	showState(page: number, samePlace?: boolean): Promise<void>;
	/** Something the buttons or the title show has changed. */
	updateState(): void;
}
