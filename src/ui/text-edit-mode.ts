// "Edit text" mode (specs 006 and 018): outlining the paragraph or line under
// the mouse, double click → a text field right where the text is (with Alt
// always only for the line), a click outside confirms, Esc cancels. The
// rewriting itself is done by the core
// (src/core/text/). In the mode, "Add text" (020) places new text where the
// user clicks; added text can be dragged to another place or selected with a
// click and deleted with Delete.
import type { Message } from "../core/i18n/index.ts";
import {
	type AddedTextBlock,
	areaOf,
	onlyRow,
	rowAt,
	widthOf,
	withRow,
} from "../core/text/added-text-block.ts";
import type { EditedAddedText } from "../core/text/added-text-edit.ts";
import {
	type AddedTextInfo,
	listAddedTexts,
} from "../core/text/added-texts.ts";
import {
	type EditedParagraph,
	paragraphErrorMessage,
} from "../core/text/paragraph-edit.ts";
import type { ParagraphInfo } from "../core/text/paragraph-info.ts";
import {
	areaAt,
	type LineInfo,
	lineAt,
	listTextLines,
	NO_LINES,
	noLineReason,
	type PageLines,
	paragraphAt,
	textAbovePage,
	textEditErrorMessage,
} from "../core/text/text-edit.ts";
import type { FormatOptions, TextFormat } from "../core/text/text-format.ts";
import { openAddTextField, type TypingField } from "./add-text-field.ts";
import { screenBox } from "./change-highlight.ts";
import { tr } from "./i18n.ts";
import {
	type ClickPoint,
	isInForm,
	isInSignature,
	isInTextField,
	type PagePoint,
	pageCorner,
	pagePoint,
} from "./page-point.ts";
import {
	openAddedTextField,
	openParagraphField,
	type ParagraphField,
} from "./paragraph-field.ts";
import type { PdfView } from "./pdf-view.ts";

export interface TextEditModeDeps {
	readonly view: PdfView;
	readonly container: HTMLElement;
	/** The mode or "Add text" (020) was turned on or off. */
	onChange(): void;
	/** Current document bytes (null = the document can't be edited). */
	currentBytes(): Uint8Array | null;
	/** Resolves once edits already started are finished and shown. */
	ready(): Promise<void>;
	/** Performs the rewrite (through the Editor's edit queue). */
	commit(
		pageIndex: number,
		lineIndex: number,
		text: string,
		onRefused: OnRefused,
	): Promise<void>;
	/** The same for a whole paragraph (018). */
	commitParagraph(
		pageIndex: number,
		paragraph: EditedParagraph,
		text: string,
		onRefused: OnRefused,
	): Promise<void>;
	/** The same for an added text as a whole (020). */
	commitAddedText(
		pageIndex: number,
		edited: EditedAddedText,
		text: string,
		onRefused: OnRefused,
	): Promise<void>;
	/** Adds new text whose first line starts at `at` (page coordinates, 020). */
	addText(
		pageIndex: number,
		at: readonly [number, number],
		text: string,
		format: TextFormat,
		onRefused: OnRefused,
	): Promise<void>;
	/** Moves an added text by (dx, dy) in page coordinates (020). */
	moveAddedText(
		pageIndex: number,
		id: string,
		dx: number,
		dy: number,
	): Promise<void>;
	/** Deletes an added text (020). */
	removeAddedText(pageIndex: number, id: string): Promise<void>;
	/** Fonts of the page and the default format at the clicked point (020). */
	formatOptions(
		pageIndex: number,
		at: readonly [number, number],
	): Promise<FormatOptions>;
	/** Ends what can't go on beside the open field (a signature, marking). */
	endOtherModes(): void;
	/** The user has corrected the refused text or given it up (Z-062). */
	hideRefusal(): void;
	showMessage(text: Message, kind: "error" | "info"): void;
}

/**
 * Called when no font has some of the typed characters, so the text can't be
 * written (finding Z-062). It is called before the actions started after this
 * one, so that they don't run without the text.
 */
export type OnRefused = (characters: readonly string[]) => void;

type Box = readonly [number, number, number, number];

/** A text edited in a field with more rows. */
interface EditedText {
	/** As it is in the document. */
	readonly text: string;
	open(
		target: PagePoint,
		onFinish: (text: string | null) => void,
	): ParagraphField;
	commit(text: string, onRefused: OnRefused): Promise<void>;
}

/** Dragging an added text in progress. */
interface Drag {
	/** Stops following the mouse. */
	stop(): void;
}

/**
 * Windows selects the space after a word too, so a word typed over it would
 * join the next one.
 */
function selectWordOnly(field: EventTarget | null): void {
	if (
		!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
	) {
		return;
	}
	const { value, selectionStart, selectionEnd } = field;
	if (selectionStart === null || selectionEnd === null) {
		return;
	}
	const word = value.slice(selectionStart, selectionEnd).trimEnd();
	if (word !== "") {
		field.setSelectionRange(selectionStart, selectionStart + word.length);
	}
}

/** Where the user clicked: an event, or the same place looked up later. */
export class TextEditMode {
	private readonly deps: TextEditModeDeps;
	private active = false;
	/** "Add text" is on: a click on the page places new text (020). */
	private adding = false;
	private readonly outline: HTMLDivElement;
	private input: HTMLInputElement | HTMLTextAreaElement | null = null;
	/** The open field: a line being rewritten or new text. */
	private current: TypingField | null = null;
	/** The field opened again with a text that can't be written (Z-062). */
	private refused: TypingField | null = null;
	/** Confirmed texts still being written into the document. */
	private writing = 0;
	private lines = new Map<number, Promise<PageLines>>();
	private linesFor: Uint8Array | null = null;
	/** Added texts per page (020); `addedReady` holds the already known ones. */
	private added = new Map<number, Promise<AddedTextInfo[]>>();
	private addedReady = new Map<number, AddedTextInfo[]>();
	/** Frame of the selected or dragged added text. */
	private readonly frame: HTMLDivElement;
	private selected: { pageIndex: number; id: string } | null = null;
	private drag: Drag | null = null;

	constructor(deps: TextEditModeDeps) {
		this.deps = deps;
		this.outline = document.createElement("div");
		this.outline.className = "text-line-outline";
		this.outline.hidden = true;
		this.frame = document.createElement("div");
		this.frame.className = "added-text-frame";
		this.frame.hidden = true;
		this.listen();
	}

	get isActive(): boolean {
		return this.active;
	}

	get isAdding(): boolean {
		return this.adding;
	}

	setActive(active: boolean): void {
		if (
			(active && this.deps.currentBytes() === null) ||
			this.returnToRefused()
		) {
			return;
		}
		this.cancelEditing();
		this.cancelDrag();
		this.deselect();
		this.active = active;
		this.outline.hidden = true;
		this.deps.container.classList.toggle("text-edit-mode", active);
		this.setAdding(false);
	}

	/** Typed text that isn't in the document yet (closing would lose it). */
	get hasTypedText(): boolean {
		return this.writing > 0 || (this.current?.hasText() ?? false);
	}

	/**
	 * The open field holds a text that can't be written and waits for the user
	 * to correct it or to cancel it with Esc. Until then nothing else is done.
	 */
	get isRefused(): boolean {
		return this.refused !== null && this.refused === this.current;
	}

	/** Such a text isn't thrown away by a click on a button. */
	returnToRefused(): boolean {
		if (this.isRefused) {
			this.input?.focus();
		}
		return this.isRefused;
	}

	/** Confirms the open field, like a click elsewhere (saving, another file). */
	finishTyping(): void {
		this.current?.confirm();
	}

	private write(done: Promise<void>): void {
		this.writing++;
		void done.finally(() => {
			this.writing--;
		});
	}

	/** Turns "Add text" on or off (only in the edit mode). */
	setAdding(adding: boolean): void {
		const on = adding && this.active;
		if (on !== this.adding) {
			if (this.returnToRefused()) {
				return;
			}
			this.cancelEditing();
		}
		this.adding = on;
		if (on) {
			this.outline.hidden = true;
		}
		this.deps.container.classList.toggle("add-text-mode", on);
		this.deps.onChange();
	}

	/** Esc: first cancels an edit in progress, then Add text, then the mode. */
	handleEscape(): boolean {
		if (this.input !== null) {
			this.cancelEditing();
			return true;
		}
		if (this.drag !== null) {
			this.cancelDrag();
			return true;
		}
		if (this.selected !== null) {
			this.deselect();
			return true;
		}
		if (this.adding) {
			this.setAdding(false);
			return true;
		}
		if (this.active) {
			this.setActive(false);
			return true;
		}
		return false;
	}

	/** Delete / Backspace: deletes the selected added text (020). */
	handleDelete(): boolean {
		const selected = this.selected;
		if (!this.active || this.input !== null || selected === null) {
			return false;
		}
		this.deselect();
		void this.deps.removeAddedText(selected.pageIndex, selected.id);
		return true;
	}

	/** Added texts of the page (cached for the current document bytes). */
	private addedOf(pageIndex: number): Promise<AddedTextInfo[]> {
		const bytes = this.deps.currentBytes();
		if (bytes === null) {
			return Promise.resolve([]);
		}
		this.forget(bytes);
		const cached = this.added.get(pageIndex);
		if (cached !== undefined) {
			return cached;
		}
		const pending = listAddedTexts(bytes, pageIndex).then((result) => {
			const texts = result.ok ? result.value : [];
			if (this.linesFor === bytes) {
				this.addedReady.set(pageIndex, texts);
			}
			return texts;
		});
		this.added.set(pageIndex, pending);
		return pending;
	}

	/** After an edit (new bytes) everything read from the page is forgotten. */
	private forget(bytes: Uint8Array): void {
		if (bytes !== this.linesFor) {
			this.lines.clear();
			this.added.clear();
			this.addedReady.clear();
			this.linesFor = bytes;
			this.deselect();
		}
	}

	/** Does a press there place a new text, select an added one or move it? */
	takesPress(event: ClickPoint): boolean {
		const target = pagePoint(this.deps.view, event);
		return (
			this.active &&
			this.input === null &&
			target !== null &&
			(this.adding || this.addedAt(target) !== null)
		);
	}

	private addedAt(target: PagePoint): AddedTextInfo | null {
		const texts = this.addedReady.get(target.pageIndex) ?? [];
		return (
			texts.find(({ box }) => areaAt([box], target.pdfX, target.pdfY)) ?? null
		);
	}

	private showFrame(
		target: Pick<PagePoint, "pageElement" | "viewport">,
		box: Box,
		offset: readonly [number, number] = [0, 0],
	): void {
		const screen = screenBox(target.viewport, box);
		target.pageElement.append(this.frame);
		Object.assign(this.frame.style, {
			left: `${screen.left + offset[0]}px`,
			top: `${screen.top + offset[1]}px`,
			width: `${screen.width}px`,
			height: `${screen.height}px`,
		});
		this.frame.hidden = false;
	}

	private deselect(): void {
		this.selected = null;
		if (this.drag === null) {
			this.frame.hidden = true;
		}
	}

	/** Esc during dragging: the text stays where it was. */
	private cancelDrag(): void {
		const drag = this.drag;
		this.drag = null;
		if (drag !== null) {
			drag.stop();
			this.frame.hidden = this.selected === null;
		}
	}

	/** A press on an added text: a click selects it, a drag moves it. */
	private startDrag(
		event: MouseEvent,
		target: PagePoint,
		text: AddedTextInfo,
	): void {
		const start: [number, number] = [event.clientX, event.clientY];
		const moved = (e: MouseEvent): [number, number] => [
			e.clientX - start[0],
			e.clientY - start[1],
		];
		const onMove = (e: MouseEvent): void => {
			this.outline.hidden = true;
			this.showFrame(target, text.box, moved(e));
		};
		const onUp = (e: MouseEvent): void => {
			const drag = this.drag;
			this.drag = null;
			drag?.stop();
			const [mx, my] = moved(e);
			if (Math.hypot(mx, my) < 3) {
				this.selected = { pageIndex: target.pageIndex, id: text.id };
				this.showFrame(target, text.box);
				return;
			}
			this.frame.hidden = true;
			this.deselect();
			const corner = pageCorner(target.pageElement);
			const pdf = (x: number, y: number) =>
				target.viewport.convertToPdfPoint(x - corner.x, y - corner.y) as [
					number,
					number,
				];
			const [x0, y0] = pdf(start[0], start[1]);
			const [x1, y1] = pdf(e.clientX, e.clientY);
			void this.deps.moveAddedText(target.pageIndex, text.id, x1 - x0, y1 - y0);
		};
		window.addEventListener("mousemove", onMove);
		window.addEventListener("mouseup", onUp);
		this.drag = {
			stop: () => {
				window.removeEventListener("mousemove", onMove);
				window.removeEventListener("mouseup", onUp);
			},
		};
		this.selected = null;
		this.showFrame(target, text.box);
	}

	private linesOf(pageIndex: number): Promise<PageLines> {
		const bytes = this.deps.currentBytes();
		if (bytes === null) {
			return Promise.resolve(NO_LINES);
		}
		this.forget(bytes);
		const cached = this.lines.get(pageIndex);
		if (cached !== undefined) {
			return cached;
		}
		const pending = listTextLines(bytes, pageIndex).then((result) => {
			if (!result.ok) {
				this.deps.showMessage(textEditErrorMessage(result.error), "error");
				return NO_LINES;
			}
			return result.value;
		});
		this.lines.set(pageIndex, pending);
		return pending;
	}

	/**
	 * The clicked place once the previous edit is finished and shown. Clicking
	 * on another line right after an edit would otherwise open a field on a page
	 * that is just being replaced, and the field would disappear (2026-12-20).
	 */
	private async targetWhenReady(event: ClickPoint): Promise<PagePoint | null> {
		const { clientX, clientY } = event;
		await this.deps.ready();
		const target = document.elementFromPoint(clientX, clientY);
		return pagePoint(this.deps.view, { clientX, clientY, target });
	}

	private listen(): void {
		const { container } = this.deps;
		container.addEventListener("mousemove", (event) => {
			if (
				this.active &&
				!this.adding &&
				this.input === null &&
				this.drag === null
			) {
				void this.hover(event);
			}
		});
		// Added text (020): press = select or start moving it; a press elsewhere
		// deselects. Only the first press of a double click (that one edits).
		container.addEventListener(
			"mousedown",
			(event) => {
				if (
					!this.active ||
					this.adding ||
					this.input !== null ||
					event.button !== 0 ||
					event.detail > 1
				) {
					return;
				}
				const target = pagePoint(this.deps.view, event);
				// A selected signature (012) lying over the text is moved then.
				const text =
					target === null || isInSignature(event.target)
						? null
						: this.addedAt(target);
				if (target === null || text === null) {
					this.deselect();
					return;
				}
				event.preventDefault();
				this.startDrag(event, target, text);
			},
			true,
		);
		// Adding text (020): a click on the page opens a field there. The mouse
		// press must not start selecting text or take the focus away.
		container.addEventListener(
			"mousedown",
			(event) => {
				if (this.adding && this.input === null && event.button === 0) {
					event.preventDefault();
				}
			},
			true,
		);
		container.addEventListener(
			"click",
			(event) => {
				if (!this.adding || this.input !== null || event.button !== 0) {
					return;
				}
				const target = pagePoint(this.deps.view, event);
				if (target === null) {
					return;
				}
				event.preventDefault();
				event.stopPropagation();
				void this.openNewText(event);
			},
			true,
		);
		container.addEventListener("mouseleave", () => {
			this.outline.hidden = true;
		});
		// A double click in edit mode shouldn't select a word but edit the line.
		// In the field opened by it, it selects a word like in any other field.
		container.addEventListener(
			"mousedown",
			(event) => {
				if (
					this.active &&
					event.detail > 1 &&
					!isInTextField(event.target) &&
					!this.isForForm(event)
				) {
					event.preventDefault();
				}
			},
			true,
		);
		container.addEventListener(
			"dblclick",
			(event) => {
				if (isInTextField(event.target)) {
					selectWordOnly(event.target);
					return;
				}
				if (!this.active || this.adding || this.input !== null) {
					return;
				}
				if (isInForm(event.target)) {
					void this.editTextOverField(event);
					return;
				}
				event.preventDefault();
				event.stopPropagation();
				void this.startEditing(event);
			},
			true,
		);
	}

	/** Fields can be filled in here too (026), but not under an added text. */
	private isForForm(event: MouseEvent): boolean {
		if (!isInForm(event.target)) {
			return false;
		}
		const target = pagePoint(this.deps.view, event);
		return target === null || this.addedAt(target) === null;
	}

	private async editTextOverField(event: MouseEvent): Promise<void> {
		const target = pagePoint(this.deps.view, event);
		if (target !== null) {
			await this.addedOf(target.pageIndex);
			if (this.addedAt(target) !== null) {
				await this.startEditing(event);
			}
		}
	}

	private async hover(event: MouseEvent): Promise<void> {
		const target = pagePoint(this.deps.view, event);
		if (target === null) {
			this.outline.hidden = true;
			return;
		}
		const [page] = await Promise.all([
			this.linesOf(target.pageIndex),
			this.addedOf(target.pageIndex),
		]);
		const line = lineAt(page.lines, target.pdfX, target.pdfY);
		if (this.input !== null || this.drag !== null) {
			this.outline.hidden = true;
			return;
		}
		const added = this.addedAt(target);
		this.deps.container.classList.toggle("over-added-text", added !== null);
		if (added !== null) {
			this.showAddedOutline(target, added, event.altKey);
			return;
		}
		const above = textAbovePage(page, target.pdfX, target.pdfY);
		if (isInForm(event.target)) {
			this.outline.hidden = true;
			return;
		}
		if (above !== null) {
			this.showOutline(
				target,
				above.box,
				tr(
					above.kind === "field"
						? "textEdit.hintField"
						: "textEdit.hintComment",
				),
				true,
			);
			return;
		}
		const paragraph = event.altKey
			? null
			: paragraphAt(page, target.pdfX, target.pdfY);
		if (paragraph !== null) {
			const reason = paragraph.notEditable;
			this.showOutline(
				target,
				paragraph.box,
				reason === null
					? tr("textEdit.hintParagraph")
					: tr("textEdit.hintParagraphNotEditable", { reason }),
				reason !== null,
			);
			return;
		}
		if (line !== null) {
			this.showOutline(
				target,
				line.bbox,
				line.notEditable === null
					? tr("textEdit.hint")
					: tr("textEdit.hintNotEditable", { reason: line.notEditable }),
				line.notEditable !== null,
			);
			return;
		}
		// A nested object with text the app can't read (007): outline the whole
		// object as not editable.
		const area = page.nestedAreas.find((box) =>
			areaAt([box], target.pdfX, target.pdfY),
		);
		if (area !== undefined) {
			this.showOutline(target, area, tr("textEdit.hintNested"), true);
			return;
		}
		this.outline.hidden = true;
	}

	/** Outlines what a double click edits: the added text or its line (Alt). */
	private showAddedOutline(
		target: PagePoint,
		{ box, whole }: AddedTextInfo,
		alt: boolean,
	): void {
		if (whole === null || whole.rows.length === 1) {
			this.showOutline(target, box, tr("addText.hintAdded"), false);
		} else if (alt) {
			const row = onlyRow(whole, rowAt(whole, target.pdfX, target.pdfY));
			const area = areaOf(row, widthOf(row), 1);
			this.showOutline(target, area, tr("textEdit.hint"), false);
		} else {
			this.showOutline(target, box, tr("addText.hintAddedLines"), false);
		}
	}

	private showOutline(
		target: PagePoint,
		bbox: readonly [number, number, number, number],
		title: string,
		notEditable: boolean,
	): void {
		const box = screenBox(target.viewport, bbox);
		target.pageElement.append(this.outline);
		Object.assign(this.outline.style, {
			left: `${box.left}px`,
			top: `${box.top}px`,
			width: `${box.width}px`,
			height: `${box.height}px`,
		});
		this.outline.classList.toggle("not-editable", notEditable);
		this.outline.title = title;
		this.outline.hidden = false;
	}

	private async startEditing(event: MouseEvent): Promise<void> {
		this.deselect();
		const target = await this.targetWhenReady(event);
		if (target === null) {
			return;
		}
		const [page] = await Promise.all([
			this.linesOf(target.pageIndex),
			this.addedOf(target.pageIndex),
		]);
		if (!this.active || this.adding || this.input !== null) {
			// Meanwhile the user did something else (Esc, another double click).
			return;
		}
		// A form field or a comment lies above the line; an added text (020) can be
		// edited even there, otherwise it could only be moved away.
		const added = this.addedAt(target);
		if (added !== null && added.whole !== null) {
			this.startAddedText(target, added.id, added.whole, event.altKey);
			return;
		}
		const above =
			added === null ? textAbovePage(page, target.pdfX, target.pdfY) : null;
		const paragraph =
			above === null && added === null && !event.altKey
				? paragraphAt(page, target.pdfX, target.pdfY)
				: null;
		if (paragraph !== null) {
			this.startParagraph(target, paragraph);
			return;
		}
		// The added text may lie over a text of the document: that one isn't meant.
		const lines =
			added === null
				? page.lines
				: page.lines.filter(({ index }) => added.lines.includes(index));
		const line =
			above === null ? lineAt(lines, target.pdfX, target.pdfY) : null;
		if (line === null) {
			this.deps.showMessage(
				textEditErrorMessage(noLineReason(page, target.pdfX, target.pdfY)),
				"error",
			);
			return;
		}
		if (line.notEditable !== null) {
			this.deps.showMessage(
				textEditErrorMessage({
					kind: "not-editable",
					reason: line.notEditable,
				}),
				"error",
			);
			return;
		}
		this.outline.hidden = true;
		this.openInput(target, line, event);
	}

	/** Opens the field for a paragraph (018), or says why it can't be edited. */
	private startParagraph(target: PagePoint, paragraph: ParagraphInfo): void {
		const { notEditable, index, text } = paragraph;
		if (notEditable !== null) {
			this.deps.showMessage(
				paragraphErrorMessage({
					kind: "paragraph-not-editable",
					reason: notEditable,
				}),
				"error",
			);
			return;
		}
		this.openField(target, {
			text,
			open: (place, onFinish) =>
				openParagraphField({ target: place, paragraph, onFinish }),
			commit: (typed, onRefused) =>
				this.deps.commitParagraph(
					target.pageIndex,
					{ index, text },
					typed,
					onRefused,
				),
		});
	}

	/** Opens the field for all lines of an added text (020), or for one (Alt). */
	private startAddedText(
		target: PagePoint,
		id: string,
		whole: AddedTextBlock,
		onlyLine: boolean,
	): void {
		const { text } = whole;
		const row = onlyLine ? rowAt(whole, target.pdfX, target.pdfY) : null;
		const block = row === null ? whole : onlyRow(whole, row);
		this.openField(target, {
			text: block.text,
			open: (place, onFinish) =>
				openAddedTextField({ target: place, block, onlyLine, onFinish }),
			commit: (typed, onRefused) =>
				this.deps.commitAddedText(
					target.pageIndex,
					{ id, text },
					row === null ? typed : withRow(whole, row, typed),
					onRefused,
				),
		});
	}

	/** A field with more rows; a changed text is written into the document. */
	private openField(target: PagePoint, edited: EditedText): void {
		this.outline.hidden = true;
		const field = edited.open(target, (text) => {
			this.fieldClosed(field, field.input);
			if (text !== null && text !== edited.text) {
				const onRefused = this.openAgain(target, text, (place) =>
					this.openField(place, edited),
				);
				this.write(edited.commit(text, onRefused));
			}
		});
		this.input = field.input;
		this.current = field;
	}

	/**
	 * Opens the field again when its text can't be written: typing a long text
	 * once more because of one character would be a punishment. The first of the
	 * characters is selected.
	 */
	private openAgain(
		{ pageIndex, pdfX, pdfY }: PagePoint,
		text: string,
		open: (target: PagePoint) => void,
	): OnRefused {
		return ([first = ""]) => {
			const viewport = this.deps.view.pageViewport(pageIndex);
			const pageElement = this.deps.container.querySelector<HTMLElement>(
				`.page[data-page-number="${pageIndex + 1}"]`,
			);
			if (viewport === null || pageElement === null) {
				return;
			}
			// The click out of the field may have started something else.
			this.deps.endOtherModes();
			this.setActive(true);
			open({ pageIndex, pageElement, viewport, pdfX, pdfY });
			this.refused = this.current;
			const { input } = this;
			if (input === null) {
				return;
			}
			if (input.value !== text) {
				input.value = text;
				input.dispatchEvent(new Event("input"));
			}
			const at = Math.max(0, text.indexOf(first));
			input.setSelectionRange(at, at + first.length);
			input.scrollIntoView({ block: "nearest", inline: "nearest" });
		};
	}

	/** `event` = the double click the caret goes to. */
	private openInput(
		target: PagePoint,
		line: LineInfo,
		event: MouseEvent | null,
	): void {
		const { viewport, pageElement } = target;
		const rotation = ((viewport.rotation % 360) + 360) % 360;
		const box = screenBox(viewport, line.bbox);
		const sideways = rotation === 90 || rotation === 270;
		const length = sideways ? box.height : box.width;
		const thickness = sideways ? box.width : box.height;
		// Start of the line (left edge, vertical middle) on screen.
		const [x0, y0, , y1] = line.bbox;
		const [startX, startY] = viewport.convertToViewportPoint(
			x0,
			(y0 + y1) / 2,
		) as [number, number];
		const input = document.createElement("input");
		input.type = "text";
		input.className = "text-line-editor";
		input.value = line.text;
		input.setAttribute("aria-label", tr("textEdit.input"));
		input.spellcheck = false;
		const fontSize = thickness / 1.1;
		Object.assign(input.style, {
			left: `${startX}px`,
			top: `${startY - thickness / 2}px`,
			height: `${thickness}px`,
			minWidth: `${length + fontSize}px`,
			fontSize: `${fontSize}px`,
			fontFamily: line.style.serif
				? '"Noto Serif", "Times New Roman", serif'
				: 'Arial, "Noto Sans", sans-serif',
			fontWeight: line.style.bold ? "700" : "400",
			fontStyle: line.style.italic ? "italic" : "normal",
			transform: rotation === 0 ? "" : `rotate(${rotation}deg)`,
		});
		const grow = (): void => {
			input.style.width = `${Math.max(length + fontSize, input.value.length * fontSize * 0.62)}px`;
		};
		grow();
		pageElement.append(input);
		this.input = input;

		let finished = false;
		const finish = (save: boolean): void => {
			if (finished) {
				return;
			}
			finished = true;
			const text = input.value;
			input.remove();
			this.fieldClosed(field, input);
			if (save && text !== line.text) {
				const onRefused = this.openAgain(target, text, (place) =>
					this.openInput(place, line, null),
				);
				this.write(
					this.deps.commit(target.pageIndex, line.index, text, onRefused),
				);
			}
		};
		const field: TypingField = {
			cancel: () => finish(false),
			confirm: () => finish(true),
			hasText: () => !finished && input.value !== line.text,
		};
		input.addEventListener("input", grow);
		input.addEventListener("keydown", (keyEvent) => {
			if (keyEvent.key === "Enter") {
				keyEvent.preventDefault();
				finish(true);
			} else if (keyEvent.key === "Escape") {
				keyEvent.preventDefault();
				keyEvent.stopPropagation();
				finish(false);
			}
		});
		// A click outside the field confirms the edit (as Acrobat does).
		// Not right away: the field also loses focus when pdf.js removes it while
		// redrawing the page (zoom, window size), and it must not find it gone.
		input.addEventListener("blur", () => queueMicrotask(() => finish(true)));
		this.current = field;

		input.focus();
		if (event === null) {
			return;
		}
		// The caret where the user clicked (by the ratio along the line length).
		const along = sideways
			? Math.abs(event.clientY - input.getBoundingClientRect().top)
			: event.clientX - input.getBoundingClientRect().left;
		const caret = Math.round(
			Math.min(Math.max(along / Math.max(length, 1), 0), 1) * line.text.length,
		);
		input.setSelectionRange(caret, caret);
	}

	/**
	 * A field for new text at the clicked point, with the format bar (020).
	 * The default format comes from the nearest text on the page.
	 */
	private async openNewText(event: ClickPoint): Promise<void> {
		// Taken right away, so that a second click doesn't open another field.
		const place = document.createElement("textarea");
		this.input = place;
		try {
			const target = await this.targetWhenReady(event);
			if (target !== null) {
				const at = [target.pdfX, target.pdfY] as const;
				const options = await this.deps.formatOptions(target.pageIndex, at);
				if (this.adding) {
					this.openTextField(target, options, "");
				}
			}
		} finally {
			// No field opened, also after an unexpected error (reported elsewhere):
			// the next click must be able to open one (finding Z-035).
			if (this.input === place) {
				this.input = null;
			}
		}
	}

	private openTextField(
		target: PagePoint,
		options: FormatOptions,
		typed: string,
	): void {
		const { pageIndex, pageElement, viewport, pdfX, pdfY } = target;
		let input: HTMLTextAreaElement | null = null;
		const field = openAddTextField({
			pageElement,
			viewport,
			at: [pdfX, pdfY],
			options,
			text: typed,
			onFinish: (text, format) => {
				this.fieldClosed(field, input);
				if (text !== null && text.trim() !== "") {
					// After adding, the button turns off (more text = the button again).
					this.setAdding(false);
					const onRefused = this.openAgain(target, text, (place) =>
						this.openTextField(
							place,
							{ ...options, defaultFormat: format },
							text,
						),
					);
					this.write(
						this.deps.addText(pageIndex, [pdfX, pdfY], text, format, onRefused),
					);
				}
			},
		});
		input = pageElement.querySelector<HTMLTextAreaElement>(
			".text-add-box:last-of-type .text-add-editor",
		);
		this.current = field;
		this.input = input;
	}

	private fieldClosed(
		field: TypingField,
		input: HTMLInputElement | HTMLTextAreaElement | null,
	): void {
		if (this.input === input) {
			this.input = null;
		}
		if (this.current === field) {
			this.forgetCurrent();
		}
	}

	private forgetCurrent(): void {
		if (this.isRefused) {
			this.deps.hideRefusal();
		}
		this.current = null;
	}

	private cancelEditing(): void {
		const field = this.current;
		this.forgetCurrent();
		field?.cancel();
	}
}
