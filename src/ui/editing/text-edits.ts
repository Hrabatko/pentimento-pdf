// Rewriting the text of the document (006), its paragraphs (018) and the added
// texts (020). Every edit goes through the edit queue and can be undone.
import {
	type Change,
	type PageBox,
	textChange,
} from "../../core/change-place.ts";
import { editErrorMessage } from "../../core/edit-messages.ts";
import type { Message } from "../../core/i18n/index.ts";
import { fail, ok, type Result } from "../../core/result.ts";
import { addText, placementNotice } from "../../core/text/add-text.ts";
import {
	addedTextNotice,
	type EditedAddedText,
	replaceAddedText,
} from "../../core/text/added-text-edit.ts";
import {
	type ChangedText,
	fitUnderlines,
	moveAddedText,
	removeAddedText,
} from "../../core/text/added-texts.ts";
import {
	type EditedParagraph,
	type ParagraphEditError,
	paragraphErrorMessage,
	paragraphNotice,
	replaceParagraph,
} from "../../core/text/paragraph-edit.ts";
import {
	replaceNotice,
	replaceTextLine,
	type TextEditError,
	textEditErrorMessage,
} from "../../core/text/text-edit.ts";
import {
	DEFAULT_TEXT_FORMAT,
	type FormatOptions,
	formatOptions,
	type TextFormat,
} from "../../core/text/text-format.ts";
import { loadFallbackFont } from "../fallback-fonts.ts";
import type { OnRefused } from "../text-edit-mode.ts";
import type { EditingContext } from "./editing-context.ts";

/** What an edit did to the page. */
interface EditedPage {
	readonly bytes: Uint8Array;
	readonly oldBox: PageBox;
	/** null = the text was deleted. */
	readonly newBox: PageBox | null;
	/** What the user should know about the result. */
	readonly notice: Message | null;
}

/** Gives the user back a text that no font can write (Z-062). */
function reportRefused(
	error: TextEditError | ParagraphEditError | null,
	onRefused: OnRefused,
): void {
	if (error?.kind === "missing-characters") {
		onRefused(error.characters);
	}
}

/** Moving or deleting an added text: only its place may need a notice. */
const placed = (
	result: Result<ChangedText, TextEditError>,
): Result<EditedPage, TextEditError> =>
	result.ok
		? ok({
				...result.value,
				notice:
					result.value.placement === null
						? null
						: placementNotice(result.value.placement),
			})
		: result;

export class TextEdits {
	readonly #context: EditingContext;

	constructor(context: EditingContext) {
		this.#context = context;
	}

	/** Rewrites a line of text. */
	editLine(
		pageIndex: number,
		lineIndex: number,
		text: string,
		onRefused: OnRefused,
	): Promise<void> {
		return this.#edit<TextEditError>(
			pageIndex,
			async (bytes) => {
				const replaced = await replaceTextLine(
					bytes,
					pageIndex,
					lineIndex,
					text,
					loadFallbackFont,
				);
				if (!replaced.ok) {
					return replaced;
				}
				// An underline of added text (020) follows the edited line.
				const fitted = await fitUnderlines(replaced.value.bytes, pageIndex);
				return fitted.ok
					? ok({
							...replaced.value,
							bytes: fitted.value,
							notice: replaceNotice(replaced.value),
						})
					: fitted;
			},
			textEditErrorMessage,
			onRefused,
		);
	}

	/** Rewrites a paragraph of text (018). */
	editParagraph(
		pageIndex: number,
		paragraph: EditedParagraph,
		text: string,
		onRefused: OnRefused,
	): Promise<void> {
		return this.#edit<ParagraphEditError>(
			pageIndex,
			async (bytes) => {
				const replaced = await replaceParagraph(
					bytes,
					pageIndex,
					paragraph,
					text,
					loadFallbackFont,
				);
				return replaced.ok
					? ok({ ...replaced.value, notice: paragraphNotice(replaced.value) })
					: replaced;
			},
			paragraphErrorMessage,
			onRefused,
		);
	}

	/**
	 * Fonts of the page and the default format for new text at a point (020).
	 * On an error the default format (the field still opens).
	 */
	async formatOptions(
		pageIndex: number,
		at: readonly [number, number],
	): Promise<FormatOptions> {
		const bytes = this.#context.session?.current.bytes;
		const result =
			bytes === undefined ? null : await formatOptions(bytes, pageIndex, at);
		return result?.ok === true
			? result.value
			: { fonts: [], defaultFormat: DEFAULT_TEXT_FORMAT };
	}

	/** Adds new text to a page (020). */
	add(
		pageIndex: number,
		at: readonly [number, number],
		text: string,
		format: TextFormat,
		onRefused: OnRefused,
	): Promise<void> {
		return this.#edit<TextEditError>(
			pageIndex,
			async (bytes) => {
				const id = crypto.randomUUID();
				const added = await addText(
					bytes,
					{ pageIndex, at, text, format, id },
					loadFallbackFont,
				);
				if (!added.ok) {
					return added;
				}
				const { box, placement } = added.value;
				return ok({
					bytes: added.value.bytes,
					oldBox: box,
					newBox: box,
					notice: placementNotice(placement),
				});
			},
			textEditErrorMessage,
			onRefused,
		);
	}

	/** Rewrites an added text as a whole (020). */
	editAdded(
		pageIndex: number,
		edited: EditedAddedText,
		text: string,
		onRefused: OnRefused,
	): Promise<void> {
		return this.#edit<TextEditError>(
			pageIndex,
			async (bytes) => {
				const replaced = await replaceAddedText(
					bytes,
					pageIndex,
					edited,
					text,
					loadFallbackFont,
				);
				return replaced.ok
					? ok({ ...replaced.value, notice: addedTextNotice(replaced.value) })
					: replaced;
			},
			textEditErrorMessage,
			onRefused,
		);
	}

	/** Moves an added text (020). */
	moveAdded(
		pageIndex: number,
		id: string,
		dx: number,
		dy: number,
	): Promise<void> {
		return this.#edit<TextEditError>(
			pageIndex,
			async (bytes) =>
				placed(await moveAddedText(bytes, pageIndex, id, dx, dy)),
			textEditErrorMessage,
		);
	}

	/** Deletes an added text (020). */
	removeAdded(pageIndex: number, id: string): Promise<void> {
		return this.#edit<TextEditError>(
			pageIndex,
			async (bytes) => placed(await removeAddedText(bytes, pageIndex, id)),
			textEditErrorMessage,
		);
	}

	#edit<E extends TextEditError | ParagraphEditError>(
		pageIndex: number,
		edit: (bytes: Uint8Array) => Promise<Result<EditedPage, E>>,
		describe: (error: E) => Message,
		onRefused: OnRefused = () => undefined,
	): Promise<void> {
		const context = this.#context;
		return context.enqueue(async () => {
			const { session } = context;
			if (session === null) {
				return;
			}
			let change: Change | null = null;
			let notice: Message | null = null;
			let textError: E | null = null;
			const result = await session.apply(
				async (bytes) => {
					const edited = await edit(bytes);
					if (!edited.ok) {
						textError = edited.error;
						return fail("load-failed");
					}
					change = textChange(
						pageIndex,
						edited.value.oldBox,
						edited.value.newBox,
					);
					notice = edited.value.notice;
					return ok(edited.value.bytes);
				},
				() => change,
				{ samePageCount: true },
			);
			if (!result.ok) {
				context.showMessage(
					textError === null
						? editErrorMessage(result.error)
						: describe(textError),
					"error",
				);
				reportRefused(textError, onRefused);
				return;
			}
			await context.showState(pageIndex, true);
			if (notice !== null) {
				context.showMessage(notice, "info");
			}
		}, undefined);
	}
}
