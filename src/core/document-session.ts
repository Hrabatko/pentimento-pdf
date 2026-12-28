// State of one open document while editing (specs 003 and 005): current
// bytes, password, Undo/Redo history, whether there is anything to save and
// which warnings the user has already seen. No DOM — testable in Node.js.
import {
	type Change,
	type ChangePlace,
	passwordChange,
} from "./change-place.ts";
import { recalculated, withValues } from "./forms/calculations.ts";
import {
	type FieldValue,
	type FieldValues,
	NO_VALUES,
} from "./forms/field-values.ts";
import type { FormFacts } from "./forms/form-facts.ts";
import { History, MIN_UNDO_STEPS } from "./history.ts";
import type { EditableDocument, EditError } from "./pdf-editing.ts";
import { readPages } from "./pdf-editing.ts";
import { fail, ok, type Result } from "./result.ts";

export interface DocumentState {
	/** Unencrypted bytes; encryption happens only when saving. */
	readonly bytes: Uint8Array;
	/**
	 * Values filled into form fields that aren't in `bytes` yet (026): writing
	 * each one into a long form would take seconds.
	 */
	readonly values: FieldValues;
	/** Of the pages in `bytes`. */
	readonly form: FormFacts;
	readonly pageCount: number;
	/** Opening password the document will be saved with; null = no password. */
	readonly password: string | null;
	/** Where the edit that created this state showed up (009); null = unknown. */
	readonly change: Change | null;
}

/**
 * Where to look after an Undo/Redo step (009): after Undo the place of the
 * edit that was undone (the state being left), after Redo the redone one.
 */
export function stepPlace(
	direction: "undo" | "redo",
	before: DocumentState,
	after: DocumentState,
): ChangePlace | null {
	return direction === "undo"
		? (before.change?.undo ?? null)
		: (after.change?.redo ?? null);
}

/**
 * Are pages in different places in the two states? `change` = the edit between
 * them. When they are, a selection made in one means other pages in the other.
 */
export function pagesMoved(
	from: DocumentState,
	to: DocumentState,
	change: Change | null,
): boolean {
	const places = [change?.undo, change?.redo].map((place) =>
		place?.kind === "pages" ? place.pages.join() : "",
	);
	return from.pageCount !== to.pageCount || places[0] !== places[1];
}

export class DocumentSession {
	private readonly history: History<DocumentState>;
	/** null = a new document that has never been saved (from images, 019). */
	private savedState: DocumentState | null;
	fileName: string;
	/** The document contains a digital signature that an edit invalidates. */
	readonly signed: boolean;
	signatureWarningAccepted = false;
	/** The user knows that some fields are calculated by scripts (026). */
	knowsAboutScripts = false;

	/**
	 * `password` = the password the user opened the document with (null for a
	 * document without a password). The edited document is then saved with the
	 * same password (005). `unsaved`: a new document (from images, 019) —
	 * it has unsaved changes right away.
	 */
	constructor(
		fileName: string,
		document: EditableDocument,
		password: string | null,
		options: { readonly unsaved?: boolean } = {},
	) {
		const initial: DocumentState = {
			bytes: document.bytes,
			values: NO_VALUES,
			form: document.form,
			pageCount: document.pageCount,
			password: document.wasEncrypted ? password : null,
			change: null,
		};
		this.history = new History<DocumentState>(
			initial,
			MIN_UNDO_STEPS,
			(state) => state.bytes,
		);
		this.savedState = options.unsaved === true ? null : initial;
		this.fileName = fileName;
		this.signed = document.signed;
	}

	get current(): DocumentState {
		return this.history.current;
	}

	get isDirty(): boolean {
		return this.history.current !== this.savedState;
	}

	get canUndo(): boolean {
		return this.history.canUndo;
	}

	get canRedo(): boolean {
		return this.history.canRedo;
	}

	/**
	 * Fills in a form field; the bytes change later (writeValues). `again` =
	 * the user is still changing the same field: it stays one step of Undo, as
	 * do the fields calculated from it. Returns the calculated values.
	 */
	fillField(
		name: string,
		value: FieldValue,
		change: Change,
		again: boolean,
	): FieldValues {
		const { current } = this;
		const values = new Map([...current.values, [name, value]]);
		const calculated = recalculated(current.form, values);
		const state: DocumentState = {
			...current,
			values: new Map([...values, ...calculated]),
			change,
		};
		if (again && current.values.has(name) && current !== this.savedState) {
			this.history.replace(state);
		} else {
			this.history.push(state);
		}
		return calculated;
	}

	/**
	 * Writes the filled-in values into the bytes. It isn't an edit: the document
	 * is the same, so there is no new step and it stays saved when it was.
	 */
	async writeValues(
		write: (
			bytes: Uint8Array,
			values: FieldValues,
		) => Promise<Result<Uint8Array, EditError>>,
	): Promise<Result<void, EditError>> {
		const { current } = this;
		if (current.values.size === 0) {
			return ok(undefined);
		}
		const written = await write(current.bytes, current.values);
		if (!written.ok) {
			return written;
		}
		const state = {
			...current,
			bytes: written.value,
			values: NO_VALUES,
			form: withValues(current.form, current.values),
		};
		this.history.replace(state);
		if (this.savedState === current) {
			this.savedState = state;
		}
		return ok(undefined);
	}

	/**
	 * Applies an edit to the current bytes; on error the state does not change.
	 * Filled-in values must be written before (writeValues).
	 * `change` describes the place of the edit (009); it is called only after a
	 * successful edit, because for text the new line rectangle is known only
	 * after rewriting.
	 * `samePageCount`: the edit changes neither the pages in the document nor its
	 * form (text, signature, recognition) — they are not read again, which saves
	 * one full PDF load for a large document.
	 */
	async apply(
		edit: (bytes: Uint8Array) => Promise<Result<Uint8Array, EditError>>,
		change: () => Change | null = () => null,
		options: { readonly samePageCount?: boolean } = {},
	): Promise<Result<DocumentState, EditError>> {
		const edited = await edit(this.current.bytes);
		if (!edited.ok) {
			return edited;
		}
		const { pageCount, form } = this.current;
		const pages = options.samePageCount
			? ok({ pageCount, form })
			: await readPages(edited.value);
		if (!pages.ok) {
			return fail(pages.error);
		}
		const state: DocumentState = {
			bytes: edited.value,
			values: this.current.values,
			...pages.value,
			password: this.current.password,
			change: change(),
		};
		this.history.push(state);
		return ok(state);
	}

	/** Sets, changes (password) or removes (null) the password — as an edit that can be undone. */
	setPassword(password: string | null): DocumentState {
		const state: DocumentState = {
			...this.current,
			password,
			change: passwordChange(this.current.password, password),
		};
		this.history.push(state);
		return state;
	}

	undo(): DocumentState | null {
		return this.history.undo();
	}

	redo(): DocumentState | null {
		return this.history.redo();
	}

	/** The current state is saved on disk (after Save / Save as). */
	markSaved(fileName?: string): void {
		this.savedState = this.history.current;
		if (fileName !== undefined) {
			this.fileName = fileName;
		}
	}

	/** Warnings that need to be shown before saving (and the user has not seen yet). */
	pendingSaveWarnings(): Array<"signature"> {
		return this.signed && !this.signatureWarningAccepted ? ["signature"] : [];
	}
}
