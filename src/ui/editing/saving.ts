// Writing the document to disk: Save, Save as, a locked copy (026), extracted
// pages (003) and splitting (004).
import type { DocumentSession } from "../../core/document-session.ts";
import {
	editErrorMessage,
	writeErrorMessage,
} from "../../core/edit-messages.ts";
import { lockedCopy, lockedFileName } from "../../core/forms/locked-copy.ts";
import { joinMessages, message, pluralMessage } from "../../core/i18n/index.ts";
import { describePages } from "../../core/page-order.ts";
import {
	extractFileName,
	rangeIndices,
	splitFileName,
} from "../../core/page-ranges.ts";
import { bytesForSaving } from "../../core/password.ts";
import { type EditError, extractPages } from "../../core/pdf-editing.ts";
import type { Result } from "../../core/result.ts";
import { freezeSignatures } from "../../core/signature/signature-pdf.ts";
import { withoutUnusedObjects } from "../../core/unused-objects.ts";
import { askSplitPlan, choose, showProgress } from "../dialogs.ts";
import { loadFallbackFont } from "../fallback-fonts.ts";
import { type FileRef, files } from "../files/index.ts";
import { pickCopyTarget } from "../files/pick-copy.ts";
import { currentLanguage, tr } from "../i18n.ts";
import type { EditingContext } from "./editing-context.ts";

/**
 * Bytes to write to disk: signatures baked in (012), without objects nothing
 * refers to any more (e.g. the content with a rewritten line, 006), encrypted
 * with the document's password (005).
 */
async function forWriting(
	bytes: Uint8Array,
	password: string | null,
): Promise<Result<Uint8Array, EditError>> {
	const frozen = await freezeSignatures(bytes);
	const cleaned = frozen.ok ? await withoutUnusedObjects(frozen.value) : frozen;
	return cleaned.ok ? bytesForSaving(cleaned.value, password) : cleaned;
}

export class Saving {
	readonly #context: EditingContext;
	readonly #onSaved: () => Promise<void>;
	#handle: FileRef | null = null;
	#fileSize: number | null = null;

	/** `onSaved` = the document has just been written into its file. */
	constructor(context: EditingContext, onSaved: () => Promise<void>) {
		this.#context = context;
		this.#onSaved = onSaved;
	}

	/** The file the document is saved in; null = a new document. */
	get handle(): FileRef | null {
		return this.#handle;
	}

	/** Size of the opened or last saved file; null = a new document (021). */
	get fileSize(): number | null {
		return this.#fileSize;
	}

	setFile(handle: FileRef | null, fileSize: number | null): void {
		this.#handle = handle;
		this.#fileSize = fileSize;
	}

	/** Returns true when it saved. */
	save(): Promise<boolean> {
		return this.#context.enqueue(() => this.#save(), false);
	}

	saveAs(): Promise<boolean> {
		return this.#context.enqueue(() => this.#saveAs(), false);
	}

	/** A copy with the values as ordinary text; the open document stays as it is. */
	saveLockedCopy(): Promise<void> {
		return this.#context.enqueue(() => this.#saveLockedCopy(), undefined);
	}

	split(): Promise<void> {
		return this.#context.enqueue(() => this.#split(), undefined);
	}

	async #save(): Promise<boolean> {
		const { session } = this.#context;
		// Without changes Ctrl+S does nothing, just like the inactive button (017,
		// like Acrobat). Checked only in the queue: an earlier edit may still be
		// running. Save as saves a copy without changes.
		if (session === null || !session.isDirty) {
			return false;
		}
		if (!(await this.#confirmWarnings(session))) {
			return false;
		}
		if (this.#handle === null) {
			return this.#saveAs();
		}
		const bytes = await this.#protect(session.current.bytes);
		if (bytes === null) {
			return false;
		}
		const written = await files.write(this.#handle, bytes);
		if (written.ok) {
			session.markSaved();
			await this.#saved(bytes);
			return true;
		}
		const answer = await this.#context.answer(
			choose(
				tr("saveFailed.title"),
				tr("saveFailed.text", {
					error: writeErrorMessage(written.error, this.#handle.name),
				}),
				[
					{ value: "save-as", label: tr("menu.saveAs"), primary: true },
					{ value: "cancel", label: tr("common.cancel") },
				],
			),
		);
		return answer === "save-as" ? this.#saveAs() : false;
	}

	async #saveAs(): Promise<boolean> {
		const { session } = this.#context;
		if (session === null) {
			return false;
		}
		if (!(await this.#confirmWarnings(session))) {
			return false;
		}
		const bytes = await this.#protect(session.current.bytes);
		if (bytes === null) {
			return false;
		}
		const target = await this.#context.answer(
			this.#context.pickTarget(session.fileName),
		);
		if (target === null || !(await this.#write(target, bytes))) {
			return false;
		}
		this.#handle = target;
		session.markSaved(target.name);
		await this.#saved(bytes);
		return true;
	}

	async #saved(bytes: Uint8Array): Promise<void> {
		this.#fileSize = bytes.length;
		await this.#onSaved();
		this.#context.updateState();
	}

	/** false = the file can't be written (the app reported it). */
	async #write(target: FileRef, bytes: Uint8Array): Promise<boolean> {
		const written = await files.write(target, bytes);
		if (!written.ok) {
			this.#context.showMessage(
				writeErrorMessage(written.error, target.name),
				"error",
			);
		}
		return written.ok;
	}

	async #confirmWarnings(session: DocumentSession): Promise<boolean> {
		if (session.pendingSaveWarnings().includes("signature")) {
			const answer = await this.#context.answer(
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
	async #protect(bytes: Uint8Array): Promise<Uint8Array | null> {
		const { session, showMessage } = this.#context;
		const result = await forWriting(bytes, session?.current.password ?? null);
		if (!result.ok) {
			showMessage(editErrorMessage(result.error), "error");
			return null;
		}
		return result.value;
	}

	async #saveLockedCopy(): Promise<void> {
		const { session, showMessage } = this.#context;
		if (session === null) {
			return;
		}
		// The signatures (012) first: the fields are drawn over them.
		const frozen = await freezeSignatures(session.current.bytes);
		const locked = frozen.ok
			? await lockedCopy(frozen.value, loadFallbackFont)
			: frozen;
		if (!locked.ok) {
			showMessage(editErrorMessage(locked.error), "error");
			return;
		}
		const bytes = await this.#protect(locked.value);
		if (bytes === null) {
			return;
		}
		const target = await this.#context.answer(
			pickCopyTarget(
				this.#context.pickTarget,
				lockedFileName(session.fileName, tr("form.locked.fileName")),
				this.#handle,
				"form.locked.original",
			),
		);
		if (target === null || !(await this.#write(target, bytes))) {
			return;
		}
		const saved = message("form.locked.saved", { file: target.name });
		showMessage(
			session.signed
				? joinMessages([saved, message("form.locked.signed")])
				: saved,
			"info",
		);
	}

	/** Saves the pages as a new file; runs inside an action of the queue (003). */
	async extract(pages: readonly number[]): Promise<void> {
		const { session, showMessage } = this.#context;
		if (session === null) {
			return;
		}
		const extracted = await extractPages(session.current.bytes, pages);
		if (!extracted.ok) {
			showMessage(editErrorMessage(extracted.error), "error");
			return;
		}
		// A protected document produces a protected file (005).
		const bytes = await this.#protect(extracted.value);
		if (bytes === null) {
			return;
		}
		const target = await this.#context.answer(
			this.#context.pickTarget(
				extractFileName(
					session.fileName,
					describePages(pages),
					currentLanguage(),
				),
			),
		);
		if (target !== null && (await this.#write(target, bytes))) {
			showMessage(
				message(pages.length === 1 ? "extract.savedOne" : "extract.saved", {
					pages: describePages(pages),
					file: target.name,
				}),
				"info",
			);
		}
	}

	// --- Splitting (004) -------------------------------------------------------

	async #split(): Promise<void> {
		const context = this.#context;
		const { session } = context;
		if (session === null) {
			return;
		}
		const ranges = await context.answer(
			askSplitPlan(session.current.pageCount),
		);
		if (ranges === null) {
			return;
		}
		const directory = await context.answer(files.pickFolder());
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
					? await forWriting(extracted.value, session.current.password)
					: extracted;
				const written = bytes.ok
					? await files.writeIntoFolder(directory, name, bytes.value)
					: bytes;
				(written.ok ? saved : failed).push(name);
			}
		} finally {
			showProgress(null);
		}
		this.#reportSplit(directory.name, saved, skipped, failed, cancelled);
	}

	#reportSplit(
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
		this.#context.showMessage(
			joinMessages(parts),
			failed.length > 0 ? "error" : "info",
		);
	}
}
