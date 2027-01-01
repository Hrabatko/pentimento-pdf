// Entry point of the UI: connects the page elements (index.html) with the
// document viewer (pdf-view.ts), editing (editor.ts) and the logic in
// src/core/. Specs 002 (viewing), 003 and 004 (editing, saving, splitting).
import { APP_VERSION, versionText } from "../core/app-info.ts";
import { editErrorMessage } from "../core/edit-messages.ts";
import {
	chooseFile,
	multipleFilesMessage,
	windowTitle,
} from "../core/file-choice.ts";
import { joinMessages, type Message, message } from "../core/i18n/index.ts";
import {
	createPdfFromImages,
	pdfNameForImage,
} from "../core/images/image-pages.ts";
import { loadErrorMessage } from "../core/load-error.ts";
import {
	formatPageIndicatorTotal,
	parsePageInput,
} from "../core/page-input.ts";
import { hasPdfSignature } from "../core/pdf-signature.ts";
import { formatZoom, zoomIn, zoomOut } from "../core/zoom.ts";
import { setupAboutDialog } from "./about-dialog.ts";
import { askPassword, showProgress } from "./dialogs.ts";
import { isPageAction } from "./editing/page-edits.ts";
import { Editor } from "./editor.ts";
import { files, type OpenedFile } from "./files/index.ts";
import { FormMode } from "./forms/form-mode.ts";
import { loadHighlight, storeHighlight } from "./forms/highlight-setting.ts";
import { HidingMode } from "./hiding/hiding-mode.ts";
import {
	currentLanguage,
	currentLanguagePreference,
	initLanguage,
	onLanguageChange,
	setLanguagePreference,
	tr,
	trm,
} from "./i18n.ts";
import { insertIcons } from "./icons.ts";
import {
	askImageOptions,
	looksLikeImage,
	prepareImages,
	sortByName,
} from "./image-import.ts";
import { keyName } from "./keys.ts";
import { MoreMenu } from "./more-menu.ts";
import { PageNotes } from "./page-notes.ts";
import { type FindResult, PdfView } from "./pdf-view.ts";
import { SignatureMenu } from "./signature-menu.ts";
import { SignatureMode } from "./signature-mode.ts";
import { TextEditMode } from "./text-edit-mode.ts";
import {
	applyTheme,
	loadThemePreference,
	setThemePreference,
} from "./theme.ts";

// Theme right at the start, so that the app doesn't flash in another mode (010).
const theme = loadThemePreference();
applyTheme(theme);
insertIcons();
// Language before anything else, so that nothing shows in another language (011).
initLanguage();

function element<T extends HTMLElement>(id: string, type: new () => T): T {
	const found = document.getElementById(id);
	if (!(found instanceof type)) {
		throw new Error(`V index.html chybí prvek #${id} (${type.name}).`);
	}
	return found;
}

const ui = {
	version: element("app-version", HTMLElement),
	openButton: element("open-button", HTMLButtonElement),
	pageInput: element("page-input", HTMLInputElement),
	pageCount: element("page-count", HTMLElement),
	zoomOut: element("zoom-out", HTMLButtonElement),
	zoomIn: element("zoom-in", HTMLButtonElement),
	zoomValue: element("zoom-value", HTMLOutputElement),
	zoomPageFit: element("zoom-page-fit", HTMLButtonElement),
	zoomPageWidth: element("zoom-page-width", HTMLButtonElement),
	zoomActual: element("zoom-actual", HTMLButtonElement),
	highlightFields: element("highlight-fields", HTMLButtonElement),
	findButton: element("find-button", HTMLButtonElement),
	findBar: element("find-bar", HTMLElement),
	findInput: element("find-input", HTMLInputElement),
	findResult: element("find-result", HTMLElement),
	findPrevious: element("find-previous", HTMLButtonElement),
	findNext: element("find-next", HTMLButtonElement),
	findClose: element("find-close", HTMLButtonElement),
	message: element("message", HTMLDivElement),
	messageText: element("message-text", HTMLElement),
	messageClose: element("message-close", HTMLButtonElement),
	emptyState: element("empty-state", HTMLElement),
	documentArea: element("document-area", HTMLElement),
	viewerContainer: element("viewer-container", HTMLDivElement),
	viewer: element("viewer", HTMLDivElement),
	dropOverlay: element("drop-overlay", HTMLDivElement),
	panel: element("thumbnail-panel", HTMLElement),
	thumbnailList: element("thumbnail-list", HTMLDivElement),
	panelToggle: element("panel-toggle", HTMLButtonElement),
	undo: element("undo-button", HTMLButtonElement),
	redo: element("redo-button", HTMLButtonElement),
	save: element("save-button", HTMLButtonElement),
	saveAs: element("save-as-button", HTMLButtonElement),
	lockedCopy: element("locked-copy-button", HTMLButtonElement),
	split: element("split-button", HTMLButtonElement),
	password: element("password-button", HTMLButtonElement),
	properties: element("properties-button", HTMLButtonElement),
	hideData: element("hide-data-button", HTMLButtonElement),
	lock: element("lock-indicator", HTMLButtonElement),
	moreButton: element("more-button", HTMLButtonElement),
	moreMenu: element("more-menu", HTMLElement),
	editText: element("edit-text-button", HTMLButtonElement),
	addText: element("add-text-button", HTMLButtonElement),
	sign: element("sign-button", HTMLButtonElement),
	signatureMenu: element("signature-menu", HTMLElement),
	ocr: element("ocr-button", HTMLButtonElement),
	rotateLeft: element("rotate-left", HTMLButtonElement),
	rotateRight: element("rotate-right", HTMLButtonElement),
	deletePages: element("delete-pages", HTMLButtonElement),
	insertPages: element("insert-pages", HTMLButtonElement),
	extractPages: element("extract-pages", HTMLButtonElement),
	contextMenu: element("context-menu", HTMLDivElement),
	insertMenu: element("insert-menu", HTMLDivElement),
};

/** Zoom in the toolbar — written again after a language change (011). */
let shownZoom: number | null = null;

const view = new PdfView(ui.viewerContainer, ui.viewer, {
	onPageChange: (pageNumber, _pageCount, byUser) => {
		if (document.activeElement !== ui.pageInput) {
			ui.pageInput.value = String(pageNumber);
		}
		editor.pages.pageChanged(pageNumber, byUser);
	},
	onZoomChange: (zoom) => {
		shownZoom = zoom;
		ui.zoomValue.textContent = formatZoom(zoom, currentLanguage());
		// Frame of the selected signature according to the new zoom (012).
		requestAnimationFrame(() => {
			void signatureMode.refresh();
		});
	},
	onFindResult: showFindResult,
	onPageDrawn: (pageIndex) => {
		hidingMode.pageDrawn(pageIndex);
		void formMode.pageDrawn(pageIndex);
	},
	onLayerDrawn: (pageIndex) => formMode.layerDrawn(pageIndex),
	onDocumentChange: () => formMode.documentLoaded(),
});

setupAboutDialog(
	element("about-button", HTMLButtonElement),
	__PENTIMENTO_DEV_BUILD__,
);

new MoreMenu({
	button: ui.moreButton,
	menu: ui.moreMenu,
	theme,
	onThemeChange: setThemePreference,
	language: currentLanguagePreference(),
	onLanguageChange: setLanguagePreference,
});

const editor = new Editor({
	view,
	showMessage,
	// After saving, the signature is also deselected (012).
	onSignaturesFrozen: () => signatureMode.cancel(),
	onChangeShown: () => hidingMode.documentShown(),
	onFormKnown: (form) => formMode.formKnown(form),
	onEditable: (isEditable) => formMode.setEditable(isEditable),
	typing: {
		hasText: () => textMode.hasTypedText || formMode.hasTypedText,
		finish: () => {
			textMode.finishTyping();
			formMode.finishTyping();
		},
		isRefused: () => textMode.isRefused,
	},
	elements: {
		panel: ui.panel,
		list: ui.thumbnailList,
		documentArea: ui.documentArea,
		panelToggle: ui.panelToggle,
		pageCount: ui.pageCount,
		undo: ui.undo,
		redo: ui.redo,
		save: ui.save,
		saveAs: ui.saveAs,
		lockedCopy: ui.lockedCopy,
		split: ui.split,
		password: ui.password,
		properties: ui.properties,
		hideData: ui.hideData,
		lock: ui.lock,
		editText: ui.editText,
		sign: ui.sign,
		ocr: ui.ocr,
		pageTools: [
			ui.rotateLeft,
			ui.rotateRight,
			ui.deletePages,
			ui.insertPages,
			ui.extractPages,
		],
		contextMenu: ui.contextMenu,
		insertButton: ui.insertPages,
		insertMenu: ui.insertMenu,
	},
});

const formMode = new FormMode({
	view,
	container: ui.viewerContainer,
	form: () => editor.form,
	fill: (field) => editor.fillField(field),
	isTaken: async (event) =>
		textMode.takesPress(event) || (await signatureMode.takesClick(event)),
	onFilled: (pages) => editor.fieldsFilled(pages),
	onForm: (hasFields) => {
		ui.highlightFields.hidden = !hasFields;
		ui.lockedCopy.hidden = !hasFields;
	},
	showMessage,
});
let isHighlighted = loadHighlight();
function showHighlight(): void {
	formMode.setHighlighted(isHighlighted);
	ui.highlightFields.setAttribute("aria-checked", String(isHighlighted));
}
showHighlight();
ui.highlightFields.addEventListener("click", () => {
	isHighlighted = !isHighlighted;
	showHighlight();
	storeHighlight(isHighlighted);
});

new PageNotes({ view, container: ui.viewerContainer });

const textMode = new TextEditMode({
	view,
	container: ui.viewerContainer,
	button: ui.editText,
	addButton: ui.addText,
	addText: (...added) => editor.texts.add(...added),
	formatOptions: (pageIndex, at) => editor.texts.formatOptions(pageIndex, at),
	moveAddedText: (pageIndex, id, dx, dy) =>
		editor.texts.moveAdded(pageIndex, id, dx, dy),
	removeAddedText: (pageIndex, id) => editor.texts.removeAdded(pageIndex, id),
	currentBytes: () => editor.currentBytes(),
	ready: () => editor.ready(),
	commit: (...edited) => editor.texts.editLine(...edited),
	commitAddedText: (...edited) => editor.texts.editAdded(...edited),
	commitParagraph: (...edited) => editor.texts.editParagraph(...edited),
	endOtherModes: () => {
		signatureMode.cancel();
		hidingMode.stopMarking();
	},
	hideRefusal: () => {
		if (
			shownMessage !== null &&
			"key" in shownMessage &&
			shownMessage.key === "textEdit.missingCharacters"
		) {
			hideMessage();
		}
	},
	showMessage,
});

const signatureMode = new SignatureMode({
	view,
	container: ui.viewerContainer,
	currentBytes: () => editor.currentBytes(),
	signatures: () => editor.signatures.editable(),
	pagesStay: () => editor.pagesStay(),
	place: (pageIndex, box, rotation, signature) =>
		editor.signatures.place(pageIndex, box, rotation, signature),
	move: (id, pageIndex, from, to) =>
		editor.signatures.move(id, pageIndex, from, to),
	remove: (id, pageIndex, box) => editor.signatures.remove(id, pageIndex, box),
	isForText: (event) => textMode.takesPress(event),
	// Placing a signature and editing text not at the same time (012).
	onActivate: () => {
		textMode.setActive(false);
		hidingMode.stopMarking();
	},
});
for (const button of [ui.editText, ui.addText]) {
	button.addEventListener("click", () => {
		signatureMode.cancel();
		hidingMode.stopMarking();
	});
}

new SignatureMenu({
	button: ui.sign,
	menu: ui.signatureMenu,
	showMessage,
	onChoose: (signature) => signatureMode.startPlacing(signature),
});

const hidingMode = new HidingMode({
	view,
	container: ui.viewerContainer,
	button: ui.hideData,
	currentBytes: () => editor.currentBytes(),
	valuesWritten: () => editor.valuesWritten(),
	withDocument: (task) => editor.withDocument(task),
	stopEditing: () => {
		formMode.finishTyping();
		textMode.finishTyping();
		textMode.setActive(false);
		signatureMode.cancel();
	},
	isEditing: () => textMode.isActive || signatureMode.isPlacing,
	recognizeText: () => editor.recognition.recognize(true),
	showMessage,
});

let hasDocument = false;
let opening = false;

// --- Messages ----------------------------------------------------------------

/** How soon an information notice disappears; errors stay (010). */
const INFO_MESSAGE_MS = 6000;
let messageTimer: ReturnType<typeof setTimeout> | null = null;
/** The shown message — translated again after a language change (011). */
let shownMessage: Message | null = null;

function stopMessageTimer(): void {
	if (messageTimer !== null) {
		clearTimeout(messageTimer);
		messageTimer = null;
	}
}

/** Information disappears by itself; hovering or focusing delays it. */
function scheduleMessageHide(): void {
	stopMessageTimer();
	if (!ui.message.hidden && ui.message.matches(".info:not(.stays)")) {
		messageTimer = setTimeout(hideMessage, INFO_MESSAGE_MS);
	}
}

/** A notice stays until the user closes it: it must not be missed. */
function showMessage(text: Message, kind: "error" | "info" | "notice"): void {
	shownMessage = text;
	ui.messageText.textContent = trm(text);
	ui.message.classList.toggle("info", kind !== "error");
	ui.message.classList.toggle("stays", kind === "notice");
	ui.message.hidden = false;
	scheduleMessageHide();
}

function hideMessage(): void {
	stopMessageTimer();
	ui.message.hidden = true;
}

// Errors loudly (CLAUDE.md): a failure no action reported by itself (e.g. the
// file picker dialog didn't open) is shown to the user as a message instead of
// "nothing happening".
function showUnexpectedError(error: unknown): void {
	console.error(error);
	const detail = error instanceof Error ? error.message : String(error);
	showMessage(message("error.unexpected", { detail }), "error");
}

window.addEventListener("unhandledrejection", (event) => {
	showUnexpectedError(event.reason);
});
window.addEventListener("error", (event) => {
	showUnexpectedError(event.error ?? event.message);
});

// --- Opening a file ----------------------------------------------------------

/** Messages about files that can't be read, e.g. held by another program. */
async function unreadableFiles(
	picked: readonly OpenedFile[],
): Promise<Map<OpenedFile, Message>> {
	const errors = new Map<OpenedFile, Message>();
	for (const each of picked) {
		try {
			await each.file.slice(0, 1).arrayBuffer();
		} catch {
			errors.set(each, loadErrorMessage("read-failed", each.file.name));
		}
	}
	return errors;
}

/**
 * Opens the first of the picked files that can be read; asks about unsaved
 * changes first. When that file is an image, all picked files become one new
 * document, one image per page (019). Files that can't be read are reported
 * (finding Z-030).
 */
async function openFiles(picked: readonly OpenedFile[]): Promise<void> {
	if (picked.length === 0 || opening) {
		return;
	}
	opening = true;
	try {
		const unreadable = await unreadableFiles(picked);
		const errors = [...unreadable.values()];
		const readable = picked.filter((each) => !unreadable.has(each));
		const choice = chooseFile(readable);
		if (choice.kind === "none") {
			showMessage(joinMessages(errors), "error");
			return;
		}
		const images = await looksLikeImage(choice.file.file);
		if (
			!(await hidingMode.confirmLeaving()) ||
			!(await editor.confirmDiscard())
		) {
			return;
		}
		if (images) {
			// Several images at once in the order of their names (019, as when inserting).
			await openImages(sortByName(readable.map((f) => f.file)), errors);
			return;
		}
		if (errors.length > 0) {
			// Stays when the user cancels the password of the file being opened.
			showMessage(joinMessages(errors), "error");
		}
		if (!(await openFile(choice.file, errors))) {
			return;
		}
		if (choice.kind === "first-of-many") {
			errors.push(multipleFilesMessage(choice.count));
		}
		if (errors.length > 0) {
			showMessage(joinMessages(errors), unreadable.size > 0 ? "error" : "info");
		}
	} finally {
		opening = false;
	}
}

/** `errors` = what else to report when this file doesn't open. */
async function openFile(
	{ file, ref }: OpenedFile,
	errors: readonly Message[],
): Promise<boolean> {
	const refuse = (error: Message): false => {
		showMessage(joinMessages([...errors, error]), "error");
		return false;
	};
	let bytes: Uint8Array;
	try {
		bytes = new Uint8Array(await file.arrayBuffer());
	} catch {
		return refuse(loadErrorMessage("read-failed", file.name));
	}
	if (!hasPdfSignature(bytes)) {
		return refuse(message("load.notPdfOrImage", { file: file.name }));
	}
	return showOpenedPdf(file.name, bytes, ref, { errors });
}

/** Shows PDF bytes in the viewer and prepares them for editing. */
function showOpenedPdf(
	name: string,
	bytes: Uint8Array,
	ref: OpenedFile["ref"],
	{
		unsaved = false,
		errors = [],
	}: { readonly unsaved?: boolean; readonly errors?: readonly Message[] },
): Promise<boolean> {
	return editor.openDocument(async () => {
		const result = await view.open(bytes, (incorrect) =>
			askPassword(incorrect),
		);
		if (!result.ok) {
			if (result.reason === "error") {
				const error = loadErrorMessage(result.kind, name);
				showMessage(joinMessages([...errors, error]), "error");
			}
			return null;
		}
		hideMessage();
		textMode.reset();
		signatureMode.reset();
		hidingMode.reset();
		showDocument(result.pageCount);
		return {
			fileName: name,
			bytes,
			password: result.password,
			handle: ref,
			unsaved,
		};
	});
}

/**
 * A new unsaved document from images (019), named after the first image;
 * the images on disk don't change. Images that can't be used are reported.
 */
async function openImages(
	images: readonly File[],
	unreadable: readonly Message[],
): Promise<void> {
	const options = await askImageOptions(
		images.map((f) => f.name),
		false,
	);
	if (options === null) {
		return;
	}
	let prepared: Awaited<ReturnType<typeof prepareImages>>;
	try {
		prepared = await prepareImages(images, options, (current, total) =>
			showProgress(tr("images.progress", { current, total })),
		);
	} finally {
		showProgress(null);
	}
	const [first] = images;
	const errors = [...unreadable, ...prepared.errors];
	if (prepared.images.length > 0 && first !== undefined) {
		const created = await createPdfFromImages(prepared.images);
		if (created.ok) {
			await showOpenedPdf(pdfNameForImage(first.name), created.value, null, {
				unsaved: true,
			});
		} else {
			errors.push(editErrorMessage(created.error));
		}
	} else if (prepared.errors.length === 0) {
		errors.push(message("images.none"));
	}
	if (errors.length > 0) {
		showMessage(joinMessages(errors), "error");
	}
}

function showDocument(pageCount: number): void {
	hasDocument = true;
	ui.emptyState.hidden = true;
	for (const item of document.querySelectorAll<HTMLElement>(
		"[data-needs-document]",
	)) {
		item.hidden = false;
	}
	ui.pageCount.textContent = formatPageIndicatorTotal(pageCount);
	ui.pageInput.value = "1";
	if (!ui.findBar.hidden) {
		closeFind();
	}
	ui.viewerContainer.focus();
}

async function pickAndOpen(): Promise<void> {
	const picked = await files.pickDocuments();
	if (picked !== null) {
		await openFiles(picked);
	}
}

ui.openButton.addEventListener("click", () => void pickAndOpen());
ui.messageClose.addEventListener("click", hideMessage);
ui.message.addEventListener("mouseenter", stopMessageTimer);
ui.message.addEventListener("focusin", stopMessageTimer);
ui.message.addEventListener("mouseleave", scheduleMessageHide);
ui.message.addEventListener("focusout", scheduleMessageHide);
element("welcome-open", HTMLButtonElement).addEventListener("click", () =>
	ui.openButton.click(),
);

// --- Dragging a file from File Explorer --------------------------------------

function isFileDrag(event: DragEvent): boolean {
	return event.dataTransfer?.types.includes("Files") ?? false;
}

window.addEventListener("dragover", (event) => {
	if (isFileDrag(event)) {
		event.preventDefault();
		ui.dropOverlay.hidden = false;
	}
});

window.addEventListener("dragleave", (event) => {
	// relatedTarget is null when the cursor leaves the window.
	if (event.relatedTarget === null) {
		ui.dropOverlay.hidden = true;
	}
});

window.addEventListener("drop", (event) => {
	if (!isFileDrag(event) || event.dataTransfer === null) {
		return;
	}
	event.preventDefault();
	ui.dropOverlay.hidden = true;
	// File references must be requested right in the event handler (files/).
	void files.droppedFiles(event.dataTransfer).then(openFiles);
});

// --- Pages -------------------------------------------------------------------

function applyPageInput(): void {
	const page = parsePageInput(ui.pageInput.value, view.pageCount);
	if (page !== null) {
		view.goToPage(page);
	}
	ui.pageInput.value = String(view.currentPage);
}

ui.pageInput.addEventListener("keydown", (event) => {
	if (event.key === "Enter") {
		event.preventDefault();
		applyPageInput();
		ui.viewerContainer.focus();
	} else if (event.key === "Escape") {
		ui.pageInput.value = String(view.currentPage);
		ui.viewerContainer.focus();
	}
});

ui.pageInput.addEventListener("blur", () => {
	ui.pageInput.value = String(view.currentPage);
});

for (const [button, action] of [
	[ui.rotateLeft, "rotate-left"],
	[ui.rotateRight, "rotate-right"],
	[ui.deletePages, "delete"],
	[ui.extractPages, "extract"],
] as const) {
	button.addEventListener("click", () => {
		editor.closeContextMenu();
		void editor.pages.run(action);
	});
}

// --- Zoom --------------------------------------------------------------------

ui.zoomIn.addEventListener("click", () => view.setZoom(zoomIn(view.zoom)));
ui.zoomOut.addEventListener("click", () => view.setZoom(zoomOut(view.zoom)));
ui.zoomPageFit.addEventListener("click", () => view.setZoomPreset("page-fit"));
ui.zoomPageWidth.addEventListener("click", () =>
	view.setZoomPreset("page-width"),
);
ui.zoomActual.addEventListener("click", () => view.setZoom(1));

// Ctrl+wheel zooms the document, not the whole browser page.
window.addEventListener(
	"wheel",
	(event) => {
		if (!event.ctrlKey) {
			return;
		}
		event.preventDefault();
		if (!hasDocument || event.deltaY === 0) {
			return;
		}
		const target = event.deltaY < 0 ? zoomIn(view.zoom) : zoomOut(view.zoom);
		view.setZoomAround(target, event.clientX, event.clientY);
	},
	{ passive: false },
);

// --- Find --------------------------------------------------------------------

function openFind(): void {
	ui.findBar.hidden = false;
	ui.findInput.focus();
	ui.findInput.select();
	if (ui.findInput.value !== "") {
		view.find(ui.findInput.value, { again: false, previous: false });
	}
}

function closeFind(): void {
	ui.findBar.hidden = true;
	ui.findResult.textContent = "";
	ui.findResult.classList.remove("not-found");
	view.closeFind();
	ui.viewerContainer.focus();
}

/** The last find result — written again after a language change (011). */
let lastFindResult: FindResult = { state: "pending" };

function showFindResult(result: FindResult): void {
	lastFindResult = result;
	if (ui.findInput.value === "") {
		ui.findResult.textContent = "";
		ui.findResult.classList.remove("not-found");
		return;
	}
	switch (result.state) {
		case "pending":
			return;
		case "not-found":
			ui.findResult.textContent = tr("find.notFound");
			ui.findResult.classList.add("not-found");
			return;
		case "found":
			ui.findResult.textContent = tr("find.count", {
				current: result.current,
				total: result.total,
			});
			ui.findResult.classList.remove("not-found");
			return;
	}
}

ui.findButton.addEventListener("click", openFind);
ui.findClose.addEventListener("click", closeFind);
ui.findNext.addEventListener("click", () =>
	view.find(ui.findInput.value, { again: true, previous: false }),
);
ui.findPrevious.addEventListener("click", () =>
	view.find(ui.findInput.value, { again: true, previous: true }),
);

ui.findInput.addEventListener("input", () => {
	if (ui.findInput.value === "") {
		view.closeFind();
		showFindResult({ state: "pending" });
		return;
	}
	view.find(ui.findInput.value, { again: false, previous: false });
});

ui.findInput.addEventListener("keydown", (event) => {
	if (event.key === "Enter") {
		event.preventDefault();
		view.find(ui.findInput.value, { again: true, previous: event.shiftKey });
	} else if (event.key === "Escape") {
		event.preventDefault();
		closeFind();
	}
});

// --- Keyboard shortcuts ------------------------------------------------------

/**
 * Keys typed into a field belong to the field (Home, End, Ctrl+Z…), not to the
 * document. Also the multi-line field of added text (020) — it was missing
 * (code review 2026-12-21).
 */
function isTyping(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLInputElement ||
		target instanceof HTMLTextAreaElement ||
		target instanceof HTMLSelectElement
	);
}

function inThumbnailPanel(target: EventTarget | null): boolean {
	return target instanceof Node && ui.panel.contains(target);
}

/**
 * Shortcuts of the app that the browser would otherwise handle its own way
 * (open a file, save the page, bookmark it, find, zoom the whole page).
 */
const BROWSER_SHORTCUTS = ["o", "s", "f", "d", "+", "=", "-", "0"];

/**
 * An open dialog waits for its answer; keys belong to it, not to the document
 * underneath (finding Z-024: Ctrl+Z ran after the dialog closed).
 */
function handleKeyInDialog(event: KeyboardEvent): void {
	if (
		(event.ctrlKey || event.metaKey) &&
		(BROWSER_SHORTCUTS.includes(event.key) ||
			BROWSER_SHORTCUTS.includes(keyName(event)))
	) {
		event.preventDefault();
	}
}

/** Shortcuts with Ctrl; returns true when they handled the key. */
function handleCtrlShortcut(event: KeyboardEvent): boolean {
	const key = keyName(event);
	if (key === "o") {
		void pickAndOpen();
	} else if (key === "f") {
		if (hasDocument) {
			openFind();
		}
	} else if (key === "d") {
		// Always prevent the browser from adding the page to its bookmarks.
		if (hasDocument) {
			void editor.showProperties();
		}
	} else if (key === "s") {
		// Always prevent the browser from saving the page.
		if (hasDocument) {
			void (event.shiftKey ? editor.saveAs() : editor.save());
		}
	} else if (["+", "=", "-", "0"].includes(event.key)) {
		// Always prevent zooming the whole browser page.
		if (hasDocument) {
			if (event.key === "0") {
				view.setZoomPreset("page-fit");
			} else if (event.key === "-") {
				view.setZoom(zoomOut(view.zoom));
			} else {
				view.setZoom(zoomIn(view.zoom));
			}
		}
	} else if (isTyping(event.target) && !formMode.isUntouched(event.target)) {
		return false;
	} else if (key === "z" && hasDocument) {
		void (event.shiftKey ? editor.redo() : editor.undo());
	} else if (key === "y" && hasDocument) {
		void editor.redo();
	} else if (key === "a" && inThumbnailPanel(event.target)) {
		editor.pages.selectAll();
	} else {
		return false;
	}
	return true;
}

window.addEventListener("keydown", (event) => {
	if (document.querySelector("dialog[open]") !== null) {
		handleKeyInDialog(event);
		return;
	}
	if (event.key === "Escape") {
		editor.closeContextMenu();
		if (hidingMode.handleEscape()) {
			event.preventDefault();
			return;
		}
		// Esc cancels placing a signature or its selection (012) and turns off text
		// edit mode (a line being typed is cancelled by the field itself).
		if (
			!isTyping(event.target) &&
			(signatureMode.handleEscape() || textMode.handleEscape())
		) {
			event.preventDefault();
			return;
		}
	}
	if (event.ctrlKey || event.metaKey) {
		if (handleCtrlShortcut(event)) {
			event.preventDefault();
		}
		return;
	}
	if (!hasDocument || isTyping(event.target)) {
		return;
	}
	// Delete on a selected signature (012) or added text (020) deletes it; in the
	// thumbnail panel it deletes pages.
	if (
		(event.key === "Delete" || event.key === "Backspace") &&
		!inThumbnailPanel(event.target) &&
		(signatureMode.handleDelete() || textMode.handleDelete())
	) {
		event.preventDefault();
		return;
	}
	if (event.key === "Delete" && inThumbnailPanel(event.target)) {
		event.preventDefault();
		editor.closeContextMenu();
		void editor.pages.run("delete");
	} else if (event.key === "Home") {
		event.preventDefault();
		view.goToPage(1);
	} else if (event.key === "End") {
		event.preventDefault();
		view.goToPage(view.pageCount);
	}
});

// --- Start -------------------------------------------------------------------

document.title = windowTitle(null);
// A PDF opened from File Explorer (Open with → Pentimento PDF, 014).
files.onLaunchedFiles(openFiles);
// Texts composed by code are rewritten after a language change (011).
const showVersion = (): void => {
	ui.version.textContent = tr("app.version", {
		version: versionText(APP_VERSION, __PENTIMENTO_DEV_BUILD__),
	});
};
showVersion();
// The program's own dialogs speak the language chosen in the app, not Windows'
// (code review 2026-12-21).
files.setDialogLanguage(currentLanguage());
onLanguageChange((language) => {
	files.setDialogLanguage(language);
	showVersion();
	if (shownZoom !== null) {
		ui.zoomValue.textContent = formatZoom(shownZoom, language);
	}
	if (shownMessage !== null) {
		ui.messageText.textContent = trm(shownMessage);
	}
	if (!ui.findBar.hidden) {
		showFindResult(lastFindResult);
	}
});
// Scrollable areas must be focusable so that arrows, PageUp/PageDown, Home/End
// and Delete work (accessibility: scrollable region focusable).
ui.viewerContainer.tabIndex = 0;
ui.thumbnailList.tabIndex = 0;
// Check that the menu in index.html contains only known actions.
for (const item of ui.contextMenu.querySelectorAll<HTMLElement>(
	"[data-action]",
)) {
	if (!isPageAction(item.dataset["action"])) {
		throw new Error(`Neznámá akce v nabídce: ${item.dataset["action"]}`);
	}
}
