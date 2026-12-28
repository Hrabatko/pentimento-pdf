// Hiding personal data in a copy of the document (spec 027): connects the panel,
// the marks on the pages and the list in the core. The open document never
// changes and nothing about the data is stored anywhere.

import { writeErrorMessage } from "../../core/edit-messages.ts";
import type { HidingCopy } from "../../core/hiding/check-copy.ts";
import { createCopy } from "../../core/hiding/create-copy.ts";
import {
	readForHiding,
	type SearchedDocument,
} from "../../core/hiding/hide-data.ts";
import {
	HidingList,
	type ListedArea,
	type ListedItem,
	type ListedPlace,
} from "../../core/hiding/hiding-list.ts";
import {
	copiedText,
	copyFileName,
	hidingErrorMessage,
	LABEL_WORDS,
	pagesWithoutText,
	scannedPages,
	summaryOf,
} from "../../core/hiding/hiding-texts.ts";
import type { MarkedKind } from "../../core/hiding/patterns.ts";
import { addedTextAt } from "../../core/hiding/places.ts";
import type { HidingError } from "../../core/hiding/read-pages.ts";
import { type Tone, toneOf } from "../../core/hiding/tones.ts";
import {
	formatPercent,
	joinMessages,
	type Message,
	message,
} from "../../core/i18n/index.ts";
import { describePages } from "../../core/page-order.ts";
import type { Box } from "../../core/text/geometry.ts";
import { copyToClipboard } from "../clipboard.ts";
import { choose, showProgress } from "../dialogs.ts";
import type { CurrentDocument } from "../editor.ts";
import { loadFallbackFont } from "../fallback-fonts.ts";
import { type FileRef, files } from "../files/index.ts";
import { currentLanguage, onLanguageChange, tr } from "../i18n.ts";
import { loadPdf, type PdfView } from "../pdf-view.ts";
import { AreaTool } from "./area-tool.ts";
import { BrowserPictures } from "./browser-pictures.ts";
import { HidingPanel } from "./hiding-panel.ts";
import { readByPdfJs } from "./other-reader.ts";
import { type PageMark, PlaceMarks } from "./place-marks.ts";
import { selectedText } from "./selected-text.ts";
import { confirmCopy } from "./summary-dialog.ts";

export interface HidingDeps {
	readonly view: PdfView;
	readonly container: HTMLElement;
	/** "⋯ → Hide personal data…" */
	readonly button: HTMLButtonElement;
	currentBytes(): Uint8Array | null;
	/** Resolves once the values filled into a form are in the bytes (026). */
	valuesWritten(): Promise<void>;
	/** Runs the task after the edits started so far. */
	withDocument(
		task: (document: CurrentDocument) => Promise<void>,
	): Promise<void>;
	/** Text can't be marked while it is being edited. */
	stopEditing(): void;
	isEditing(): boolean;
	/** Recognises the text of the scans (008); the document changes. */
	recognizeText(): Promise<void>;
	showMessage(text: Message, kind: "error" | "info"): void;
}

/** A hand moves a little even when it only clicks (pixels). */
const STILL = 4;

/** The window may react after working for so long (ms). */
const WORK_AT_ONCE = 12;

const markId = ({ item, key }: ListedPlace): string => `${item} ${key}`;

const placeMark = (place: ListedPlace, tone: Tone): PageMark => ({
	id: markId(place),
	tone,
	page: place.page,
	boxes: place.boxes,
	look: !place.hidden ? "visible" : place.isSimilar ? "similar" : "hidden",
});

const areaMark = ({ id, page, box, hidden }: ListedArea): PageMark => ({
	id,
	page,
	boxes: [box],
	look: hidden ? "black" : "visible",
});

/** Lets the window react now and then. */
function breather(): () => Promise<void> {
	let last = performance.now();
	return async () => {
		if (performance.now() - last > WORK_AT_ONCE) {
			await new Promise((resolve) => {
				setTimeout(resolve);
			});
			last = performance.now();
		}
	};
}

export class HidingMode {
	readonly #deps: HidingDeps;
	readonly #panel: HidingPanel;
	readonly #marks: PlaceMarks;
	readonly #areaTool: AreaTool;
	#list: HidingList | null = null;
	/** The state of the document the list belongs to. */
	#listed: Uint8Array | null = null;
	/** The one that is being read, or was the last time. */
	#bytes: Uint8Array | null = null;
	#reading: Promise<HidingList | null> | null = null;
	/** The user has stopped the search. */
	#isCancelled = false;
	/** Counts the changes of the list; the last one a copy was made of. */
	#changes = 0;
	#copied = 0;
	/** Where the button of the mouse went down and what was marked then. */
	#pressed = { x: 0, y: 0, marked: "" };

	constructor(deps: HidingDeps) {
		this.#deps = deps;
		this.#marks = new PlaceMarks(deps.view);
		this.#areaTool = new AreaTool({
			view: deps.view,
			onArea: (page, box) => void this.#addArea(page, box),
			onChange: (isActive) => {
				if (!isActive) {
					this.#panel.showMarking(null);
				}
			},
		});
		const change =
			<Args extends unknown[]>(
				run: (list: HidingList, ...args: Args) => void,
			) =>
			(...args: Args): void => {
				if (this.#list !== null) {
					run(this.#list, ...args);
					this.#showChange();
				}
			};
		this.#panel = new HidingPanel({
			add: (kind, text) => void this.#add(kind, text),
			remove: change((list, id: string) => list.remove(id)),
			rename: (id, label) => this.#rename(id, label),
			setItemHidden: change((list, id: string, hidden: boolean) =>
				list.setItemHidden(id, hidden),
			),
			setFormHidden: change((list, id: string, form: string, hidden: boolean) =>
				list.setFormHidden(id, form, hidden),
			),
			setPlaceHidden: change(
				(list, id: string, place: string, hidden: boolean) =>
					list.setPlaceHidden(id, place, hidden),
			),
			goTo: (place) => {
				if (place === null) {
					this.#marks.leave();
				} else {
					this.#marks.goTo({ page: place.page, id: markId(place) });
				}
			},
			isSeen: (place) =>
				this.#marks.isSeen({ page: place.page, id: markId(place) }),
			markArea: (byKeyboard) => this.#markArea(byKeyboard),
			removeArea: change((list, id: string) => list.removeArea(id)),
			setAreaHidden: change((list, id: string, hidden: boolean) =>
				list.setAreaHidden(id, hidden),
			),
			goToArea: (area) => this.#marks.goTo(area),
			recognise: () => void deps.recognizeText(),
			search: () => void this.#upToDate(),
			cancelSearch: () => {
				this.#isCancelled = true;
			},
			save: () => void this.#makeCopy("hide.save"),
			copyText: () => void this.#makeCopy("hide.copy"),
			close: () => void this.#close(),
		});
		deps.button.addEventListener("click", () => void this.open());
		document.addEventListener("pointerdown", ({ clientX: x, clientY: y }) => {
			if (this.#panel.isOpen) {
				this.#pressed = { x, y, marked: selectedText(deps.container) };
			}
		});
		document.addEventListener("pointerup", (event) => this.#onPointer(event));
		window.addEventListener("beforeunload", (event) => {
			if (this.isUnfinished) {
				event.preventDefault();
			}
		});
		onLanguageChange(() => {
			if (this.#list !== null) {
				this.#list.translateLabels();
				this.#showList();
			}
			this.#panel.updateTexts();
		});
	}

	/** Closing would lose the work of the user no copy was made of yet. */
	get isUnfinished(): boolean {
		return this.#list?.hasUserWork === true && this.#changes !== this.#copied;
	}

	async open(): Promise<void> {
		this.#deps.stopEditing();
		this.#panel.setOpen(true);
		this.#panel.focus();
		await this.#readWhenWritten();
	}

	/** Another document has been opened. */
	reset(): void {
		this.#list = null;
		this.#listed = null;
		this.#bytes = null;
		this.#reading = null;
		this.#changes = 0;
		this.#copied = 0;
		this.#areaTool.cancel();
		this.#marks.clear();
		this.#panel.setOpen(false);
	}

	/** Another mode is starting: a rectangle isn't being marked any more. */
	stopMarking(): void {
		this.#areaTool.cancel();
	}

	/** Esc cancels marking a rectangle. true = the key was used. */
	handleEscape(): boolean {
		if (!this.#areaTool.isActive) {
			return false;
		}
		this.#areaTool.cancel();
		this.#panel.focusMarking();
		return true;
	}

	/** Asks before the marked data are lost; true = nothing to lose or agreed. */
	async confirmLeaving(): Promise<boolean> {
		if (!this.isUnfinished) {
			return true;
		}
		const answer = await choose(tr("hide.close.title"), tr("hide.close.text"), [
			{ value: "discard", label: tr("hide.close.discard"), primary: true },
			{ value: "cancel", label: tr("common.cancel") },
		]);
		return answer === "discard";
	}

	/** The document has changed (an edit, Undo…) and is shown again. */
	documentShown(): void {
		if (this.#panel.isOpen) {
			void this.#readWhenWritten();
		}
	}

	pageDrawn(page: number): void {
		if (this.#panel.isOpen) {
			this.#marks.drawPage(page);
			this.#areaTool.pageDrawn(page);
		}
	}

	async #close(): Promise<void> {
		if (await this.confirmLeaving()) {
			this.reset();
			this.#deps.container.focus();
		}
	}

	// --- The list ----------------------------------------------------------------

	/** Values just filled into a form have to be in the document (026). */
	async #readWhenWritten(): Promise<void> {
		await this.#deps.valuesWritten();
		await this.#upToDate();
	}

	/** The list for the document as it is now; null = there is none. */
	#upToDate(): Promise<HidingList | null> {
		const bytes = this.#deps.currentBytes();
		if (bytes === null || !this.#panel.isOpen) {
			return Promise.resolve(null);
		}
		if (this.#reading === null || bytes !== this.#bytes) {
			this.#bytes = bytes;
			this.#reading = this.#read(bytes);
		}
		return this.#reading;
	}

	async #read(bytes: Uint8Array): Promise<HidingList | null> {
		this.#isCancelled = false;
		this.#panel.setSearch("reading");
		// The places may be elsewhere now.
		this.#marks.clear();
		const breathe = breather();
		const read = await readForHiding(bytes, {
			loadFont: loadFallbackFont,
			onPage: async () => {
				await breathe();
				return bytes === this.#bytes && !this.#isCancelled;
			},
		});
		if (bytes !== this.#bytes) {
			return this.#upToDate();
		}
		if (!read.ok && read.error.kind === "cancelled") {
			// The next search starts from the beginning.
			this.#reading = null;
			this.#panel.setSearch("cancelled");
			return null;
		}
		if (!read.ok) {
			this.#showError(read.error);
			this.reset();
			return null;
		}
		this.#listed = bytes;
		this.#useDocument(read.value);
		this.#panel.setSearch("done");
		return this.#list;
	}

	#useDocument(document: SearchedDocument): void {
		if (this.#list === null) {
			this.#list = new HidingList(document, (kind) => tr(LABEL_WORDS[kind]));
		} else {
			this.#list.setDocument(document);
			// The copy is of the document before the change.
			this.#noteChange();
		}
		this.#showList();
	}

	#showChange(): void {
		this.#noteChange();
		this.#showList();
	}

	#noteChange(): void {
		this.#changes++;
		this.#panel.showResult(null);
	}

	#showList(): void {
		const list = this.#list;
		const items: readonly ListedItem[] = list?.items ?? [];
		const areas = list?.areas ?? [];
		this.#panel.show({
			items,
			areas,
			scans: list === null ? [] : scannedPages(list),
			hidesAnything: list?.hidesAnything === true,
		});
		// The places of a document changed meanwhile would be elsewhere.
		if (this.#listed === this.#deps.currentBytes()) {
			this.#marks.show([
				...areas.map(areaMark),
				...items.flatMap(({ kind, places }) =>
					places.map((place) => placeMark(place, toneOf(kind))),
				),
			]);
		}
	}

	/** The button turns marking a rectangle on and off. */
	#markArea(byKeyboard: boolean): void {
		if (this.#areaTool.isActive) {
			this.#areaTool.cancel();
			return;
		}
		this.#deps.stopEditing();
		this.#panel.showMarking(byKeyboard ? "keyboard" : "mouse");
		this.#areaTool.start(byKeyboard);
	}

	async #addArea(page: number, box: Box): Promise<void> {
		const bytes = this.#deps.currentBytes();
		const list = await this.#upToDate();
		if (list === null || bytes !== this.#listed) {
			// The pages may have moved since: it would lie somewhere else.
			return;
		}
		const id = list.addArea(page, box);
		this.#showChange();
		this.#panel.focusArea(id);
	}

	async #add(kind: MarkedKind, text: string): Promise<void> {
		const list = await this.#upToDate();
		if (list === null) {
			return;
		}
		const added = list.add(kind, text);
		if (!added.ok) {
			this.#panel.showError(
				tr(added.error === "too-short" ? "hide.tooShort" : "hide.notFound"),
			);
			return;
		}
		window.getSelection()?.empty();
		this.#panel.offer("", kind);
		this.#showChange();
		this.#panel.showAdded(added.id);
		this.#panel.focus();
	}

	#rename(id: string, label: string): string {
		const list = this.#list;
		if (list === null) {
			return label;
		}
		const renamed = list.rename(id, label);
		this.#changes++;
		// The marks don't show labels; the panel keeps its fields (the user may be
		// just clicking on something else in it).
		this.#panel.showLabels(list.items);
		return renamed;
	}

	/**
	 * Offers what the user marked on the page, or the field they clicked on. A
	 * click on a marked place opens its item in the panel (028).
	 */
	#onPointer(event: PointerEvent): void {
		const { container, view } = this.#deps;
		const { target } = event;
		if (
			!this.#panel.isOpen ||
			this.#areaTool.isActive ||
			this.#deps.isEditing() ||
			event.button !== 0 ||
			!(target instanceof Node)
		) {
			return;
		}
		const marked = selectedText(container);
		// A click beside the text leaves marked what was marked before.
		const { x: fromX, y: fromY, marked: before } = this.#pressed;
		const isClick =
			marked === before &&
			Math.hypot(event.clientX - fromX, event.clientY - fromY) < STILL;
		if (marked !== "" && !isClick) {
			this.#offer(marked);
			return;
		}
		const page =
			target instanceof Element && container.contains(target)
				? target.closest<HTMLElement>(".page")
				: null;
		const pageIndex = Number(page?.dataset["pageNumber"]) - 1;
		const viewport = page === null ? null : view.pageViewport(pageIndex);
		const flow = this.#list?.document.pages[pageIndex]?.flow;
		if (page === null || viewport === null || flow == null) {
			return;
		}
		const box = page.getBoundingClientRect();
		const [x, y] = viewport.convertToPdfPoint(
			event.clientX - box.left - page.clientLeft,
			event.clientY - box.top - page.clientTop,
		);
		if (this.#openAt(pageIndex, Number(x), Number(y))) {
			return;
		}
		const text = addedTextAt(flow, Number(x), Number(y));
		if (text !== "") {
			this.#offer(text);
		}
	}

	/** false = there is no marked place at the point. */
	#openAt(page: number, x: number, y: number): boolean {
		const mark = this.#marks.at(page, x, y);
		const list = this.#list;
		if (mark === null || list === null) {
			return false;
		}
		const place = list.items
			.flatMap(({ places }) => places)
			.find((each) => markId(each) === mark.id);
		if (place === undefined) {
			this.#marks.goTo(mark);
			this.#panel.showArea(mark.id);
		} else {
			this.#panel.showPlace(place);
		}
		return true;
	}

	#offer(text: string): void {
		this.#panel.offer(text, this.#list?.guess(text) ?? "person");
	}

	// --- The copy ----------------------------------------------------------------

	#makeCopy(wanted: "hide.save" | "hide.copy"): Promise<void> {
		return this.#deps.withDocument(async (document) => {
			const list = await this.#upToDate();
			if (list === null) {
				return;
			}
			const label = list.labelWithData;
			if (label !== null) {
				this.#showError({ kind: "label", label });
				return;
			}
			if (!(await confirmCopy(summaryOf(list, document.hasPassword), wanted))) {
				return;
			}
			const changes = this.#changes;
			const name = copyFileName(document.fileName, list, tr("hide.fileName"));
			const withoutText = pagesWithoutText(list);
			const copy = await this.#create(document.bytes, list);
			if (copy === null) {
				return;
			}
			const done =
				wanted === "hide.save"
					? await this.#save(copy, name, document)
					: await this.#copyText(copy.texts, withoutText);
			if (done) {
				this.#copied = changes;
			}
		});
	}

	async #create(bytes: Uint8Array, list: HidingList) {
		const { length } = list.document.pages;
		const breathe = breather();
		const abort = new AbortController();
		const pictures = new BrowserPictures(abort.signal);
		let step = 0;
		/** Every page is changed, read again and read by pdf.js. */
		const onPage = async (): Promise<boolean> => {
			const done = Math.min(step++ / (3 * length), 1);
			showProgress(
				tr("hide.progress", {
					percent: formatPercent(currentLanguage(), Math.round(100 * done)),
				}),
				() => abort.abort(),
			);
			await breathe();
			return !abort.signal.aborted;
		};
		try {
			const copy = await createCopy(bytes, list.hiddenItems, list.plans, {
				loadFont: loadFallbackFont,
				onPage,
				pictures,
				recognise: (pdf, page) => pictures.recognise(pdf, page),
				readElsewhere: async (written) => {
					const task = loadPdf(written);
					try {
						return await readByPdfJs(await task.promise, onPage);
					} finally {
						await task.destroy();
					}
				},
			});
			if (!copy.ok) {
				this.#showError(copy.error);
				return null;
			}
			return copy.value;
		} finally {
			await pictures.close();
			showProgress(null);
		}
	}

	async #save(
		{ bytes, pictures }: HidingCopy,
		suggested: string,
		{ handle }: CurrentDocument,
	): Promise<boolean> {
		const target = await this.#pickTarget(suggested, handle);
		if (target === null) {
			return false;
		}
		const written = await files.write(target, bytes);
		if (!written.ok) {
			this.#deps.showMessage(
				writeErrorMessage(written.error, target.name),
				"error",
			);
			return false;
		}
		const saved = message("hide.saved", { file: target.name });
		const asPictures =
			pictures.length === 0
				? null
				: message("hide.pictures", { pages: describePages(pictures) });
		this.#deps.showMessage(
			asPictures === null ? saved : joinMessages([saved, asPictures]),
			"info",
		);
		// The message disappears in a while, and the pages should be looked at.
		this.#panel.showResult(asPictures);
		return true;
	}

	/** Never the file of the open document: the real data would be lost. */
	async #pickTarget(
		suggested: string,
		original: FileRef | null,
	): Promise<FileRef | null> {
		for (;;) {
			const target = await files.pickSaveTarget(suggested);
			if (
				target === null ||
				original === null ||
				!(await files.isSame(target, original))
			) {
				return target;
			}
			const answer = await choose(
				tr("hide.original.title"),
				tr("hide.original.text", { file: original.name }),
				[
					{ value: "again", label: tr("hide.original.again"), primary: true },
					{ value: "cancel", label: tr("common.cancel") },
				],
			);
			if (answer !== "again") {
				return null;
			}
		}
	}

	async #copyText(
		texts: readonly string[],
		withoutText: readonly number[],
	): Promise<boolean> {
		const text = copiedText(
			texts,
			(page) => `--- ${tr("hide.page", { page })} ---`,
		);
		if (!(await copyToClipboard(text))) {
			this.#deps.showMessage(message("hide.error.clipboard"), "error");
			return false;
		}
		this.#deps.showMessage(
			joinMessages([
				message("hide.copied"),
				...(withoutText.length === 0
					? []
					: [
							message("hide.copied.withoutText", {
								pages: describePages(withoutText),
							}),
						]),
			]),
			"info",
		);
		return true;
	}

	#showError(error: HidingError): void {
		const text = hidingErrorMessage(error);
		if (text !== null) {
			this.#deps.showMessage(text, "error");
		}
	}
}
