// What belongs to the file as a whole: its password (005), its properties and
// hidden data (021).
import { propertiesChange } from "../../core/change-place.ts";
import type { DocumentSession } from "../../core/document-session.ts";
import { editErrorMessage } from "../../core/edit-messages.ts";
import {
	changeProperties,
	findHiddenData,
	readProperties,
	removeHiddenData,
} from "../../core/pdf-editing.ts";
import { isPdfA } from "../../core/pdfa.ts";
import { removedMessage } from "../../core/property-texts.ts";
import { askPasswordChange, choose } from "../dialogs.ts";
import { tr } from "../i18n.ts";
import { askProperties } from "../properties-dialog.ts";
import type { EditingContext } from "./editing-context.ts";

export class FileProperties {
	readonly #context: EditingContext;

	constructor(context: EditingContext) {
		this.#context = context;
	}

	editPassword(): Promise<void> {
		const context = this.#context;
		return context.enqueue(async () => {
			const { session } = context;
			if (session === null || !(await this.#confirmLosingPdfA(session))) {
				return;
			}
			const change = await context.answer(
				askPasswordChange(session.current.password !== null),
			);
			if (change === null) {
				return;
			}
			session.setPassword(change.action === "set" ? change.password : null);
			context.updateState();
		}, undefined);
	}

	/** PDF/A forbids passwords: asks before the first one is set (Z-014). */
	async #confirmLosingPdfA(session: DocumentSession): Promise<boolean> {
		const { bytes, password } = session.current;
		if (password !== null || !(await isPdfA(bytes))) {
			return true;
		}
		const answer = await this.#context.answer(
			choose(tr("pdfa.title"), tr("pdfa.text"), [
				{ value: "continue", label: tr("pdfa.continue"), primary: true },
				{ value: "cancel", label: tr("common.cancel") },
			]),
		);
		return answer === "continue";
	}

	/** `fileSize` = of the file on disk; null = a new document. */
	show(fileSize: () => number | null): Promise<void> {
		return this.#context.enqueue(() => this.#show(fileSize()), undefined);
	}

	async #show(fileSize: number | null): Promise<void> {
		const { session, showMessage, view } = this.#context;
		if (session === null) {
			return;
		}
		const { bytes, pageCount, password } = session.current;
		const properties = await readProperties(bytes);
		if (!properties.ok) {
			showMessage(editErrorMessage(properties.error), "error");
			return;
		}
		const answer = await this.#context.answer(
			askProperties(
				{
					properties: properties.value,
					fileName: session.fileName,
					pageCount,
					fileSize,
					hasPassword: password !== null,
				},
				async () => {
					const found = await findHiddenData(bytes);
					if (!found.ok) {
						showMessage(editErrorMessage(found.error), "error");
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
			showMessage(editErrorMessage(result.error), "error");
			return;
		}
		await this.#context.showState(view.currentPage - 1, true);
		if (answer.action === "clean") {
			showMessage(removedMessage(answer.found), "info");
		}
	}
}
