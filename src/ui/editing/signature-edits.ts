// Signatures on the pages (012): placing, moving and deleting them. Every edit
// goes through the edit queue and can be undone.
import {
	type Change,
	type PageBox,
	textChange,
} from "../../core/change-place.ts";
import { editErrorMessage } from "../../core/edit-messages.ts";
import type { EditError } from "../../core/pdf-editing.ts";
import { ok, type Result } from "../../core/result.ts";
import type { SavedSignature } from "../../core/signature/signature-list.ts";
import {
	listSignatures,
	moveSignature,
	type PlacedSignature,
	placeSignature,
	type Rotation,
	removeSignature,
	type SignedPage,
	UNDER_FIELD_NOTICE,
} from "../../core/signature/signature-pdf.ts";
import type { EditingContext } from "./editing-context.ts";

export class SignatureEdits {
	readonly #context: EditingContext;
	readonly #onFrozen: () => void;
	/**
	 * Signatures already saved on disk (or that were in the file when it was
	 * opened): they can no longer be moved or deleted.
	 */
	#frozen = new Set<string>();

	/** `onFrozen` = signatures became baked in: they can no longer be edited. */
	constructor(context: EditingContext, onFrozen: () => void) {
		this.#context = context;
		this.#onFrozen = onFrozen;
	}

	/** Signatures in the current state that can still be moved and deleted. */
	async editable(): Promise<PlacedSignature[]> {
		return (await this.#listed()).filter(({ id }) => !this.#frozen.has(id));
	}

	/** After saving (or when opening) the shown signatures are baked in. */
	async freezeShown(): Promise<void> {
		for (const { id } of await this.#listed()) {
			this.#frozen.add(id);
		}
		this.#onFrozen();
	}

	/** Another document: nothing of the one before it is baked in. */
	forget(): void {
		this.#frozen = new Set();
	}

	async #listed(): Promise<PlacedSignature[]> {
		const bytes = this.#context.session?.current.bytes;
		const listed = bytes === undefined ? null : await listSignatures(bytes);
		return listed?.ok === true ? listed.value : [];
	}

	/** Places a signature on a page; returns the id of the placed signature, or null. */
	async place(
		pageIndex: number,
		box: PageBox,
		rotation: Rotation,
		signature: SavedSignature,
	): Promise<string | null> {
		const id = crypto.randomUUID();
		const done = await this.#edit(
			pageIndex,
			(bytes) =>
				placeSignature(bytes, { id, pageIndex, box, rotation }, signature.png),
			textChange(pageIndex, box, box),
		);
		return done ? id : null;
	}

	move(
		id: string,
		pageIndex: number,
		from: PageBox,
		to: PageBox,
	): Promise<boolean> {
		return this.#edit(
			pageIndex,
			(bytes) => moveSignature(bytes, id, pageIndex, to),
			textChange(pageIndex, from, to),
		);
	}

	remove(id: string, pageIndex: number, box: PageBox): Promise<boolean> {
		return this.#edit(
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

	#edit(
		pageIndex: number,
		edit: (bytes: Uint8Array) => Promise<Result<SignedPage, EditError>>,
		change: Change,
	): Promise<boolean> {
		const context = this.#context;
		return context.enqueue(async () => {
			const { session } = context;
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
				context.showMessage(editErrorMessage(result.error), "error");
				return false;
			}
			await context.showState(pageIndex, true);
			if (underField) {
				context.showMessage(UNDER_FIELD_NOTICE, "info");
			}
			return true;
		}, false);
	}
}
