// Entry point of the UI: puts the parts of the window together. What belongs to
// a document is in its tab (document-tab.ts), what there is once in the window
// in window/.
import { APP_VERSION, versionText } from "../core/app-info.ts";
import { message } from "../core/i18n/index.ts";
import { setupAboutDialog } from "./about-dialog.ts";
import { element } from "./elements.ts";
import { files } from "./files/index.ts";
import { loadHighlight, storeHighlight } from "./forms/highlight-setting.ts";
import {
	currentLanguage,
	currentLanguagePreference,
	initLanguage,
	onLanguageChange,
	setLanguagePreference,
	tr,
} from "./i18n.ts";
import { insertIcons } from "./icons.ts";
import { MoreMenu } from "./more-menu.ts";
import { SignatureMenu } from "./signature-menu.ts";
import {
	applyTheme,
	loadThemePreference,
	setThemePreference,
} from "./theme.ts";
import { setupClosing } from "./window/closing.ts";
import { Messages } from "./window/messages.ts";
import { Opening } from "./window/opening.ts";
import { Shortcuts } from "./window/shortcuts.ts";
import { Tabs } from "./window/tabs.ts";
import { setupWordSelection } from "./word-selection.ts";

// Theme right at the start, so that the app doesn't flash in another mode (010).
const theme = loadThemePreference();
applyTheme(theme);
insertIcons();
// Language before anything else, so that nothing shows in another language (011).
initLanguage();

// Errors loudly (CLAUDE.md): a failure no action reported by itself (e.g. the
// file picker dialog didn't open) is shown to the user as a message instead of
// "nothing happening".
const messages = new Messages();
function showUnexpectedError(error: unknown): void {
	console.error(error);
	const detail = error instanceof Error ? error.message : String(error);
	messages.show(message("error.unexpected", { detail }), "error");
}
window.addEventListener("unhandledrejection", (event) => {
	showUnexpectedError(event.reason);
});
window.addEventListener("error", (event) => {
	showUnexpectedError(event.error ?? event.message);
});

const tabs = new Tabs(messages);
const opening = new Opening(tabs, messages);
new Shortcuts(tabs, opening);
setupClosing(tabs);
setupWordSelection();

// --- Menus -------------------------------------------------------------------

setupAboutDialog(
	element("about-button", HTMLButtonElement),
	__PENTIMENTO_DEV_BUILD__,
);

new MoreMenu({
	button: element("more-button", HTMLButtonElement),
	menu: element("more-menu", HTMLElement),
	theme,
	onThemeChange: setThemePreference,
	language: currentLanguagePreference(),
	onLanguageChange: setLanguagePreference,
});

new SignatureMenu({
	button: element("sign-button", HTMLButtonElement),
	menu: element("signature-menu", HTMLElement),
	showMessage: (text, kind) => messages.show(text, kind),
	onChoose: (signature) => tabs.active?.signatureMode.startPlacing(signature),
});

const highlightFields = element("highlight-fields", HTMLButtonElement);
let isHighlighted = loadHighlight();
function showHighlight(): void {
	tabs.setHighlighted(isHighlighted);
	highlightFields.setAttribute("aria-checked", String(isHighlighted));
}
showHighlight();
highlightFields.addEventListener("click", () => {
	isHighlighted = !isHighlighted;
	showHighlight();
	storeHighlight(isHighlighted);
});

// --- Opening files -----------------------------------------------------------

for (const id of ["open-button", "welcome-open"]) {
	element(id, HTMLButtonElement).addEventListener(
		"click",
		() => void opening.pick(),
	);
}

const dropOverlay = element("drop-overlay", HTMLDivElement);

function isFileDrag(event: DragEvent): boolean {
	return event.dataTransfer?.types.includes("Files") ?? false;
}

window.addEventListener("dragover", (event) => {
	if (isFileDrag(event)) {
		event.preventDefault();
		dropOverlay.hidden = false;
	}
});

window.addEventListener("dragleave", (event) => {
	// relatedTarget is null when the cursor leaves the window.
	if (event.relatedTarget === null) {
		dropOverlay.hidden = true;
	}
});

window.addEventListener("drop", (event) => {
	if (!isFileDrag(event) || event.dataTransfer === null) {
		return;
	}
	event.preventDefault();
	dropOverlay.hidden = true;
	// File references must be requested right in the event handler (files/).
	void files
		.droppedFiles(event.dataTransfer)
		.then((dropped) => opening.open(dropped));
});

// A PDF opened from File Explorer (Open with → Pentimento PDF, 014).
files.onLaunchedFiles((take) => opening.openLaunched(take));

// --- Texts -------------------------------------------------------------------

// Texts composed by code are rewritten after a language change (011).
function showLanguage(): void {
	element("app-version", HTMLElement).textContent = tr("app.version", {
		version: versionText(APP_VERSION, __PENTIMENTO_DEV_BUILD__),
	});
	// The program's own dialogs speak the language chosen in the app, not Windows'
	// (code review 2026-12-21).
	files.setDialogLanguage(currentLanguage());
}
showLanguage();
onLanguageChange(showLanguage);
