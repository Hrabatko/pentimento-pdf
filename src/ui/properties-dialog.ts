// "⋯ → Document properties…" (spec 021): what the document says about itself,
// a change of the title, author, subject and keywords, and the way to removing
// everything the document carries besides its pages.
import {
	changedItems,
	type DocumentProperties,
} from "../core/document-properties.ts";
import { type HiddenData, hasHiddenData } from "../core/hidden-data.ts";
import {
	describeHiddenData,
	formatDate,
	formatFileSize,
} from "../core/property-texts.ts";
import type { EditableItem, XmpChanges } from "../core/xmp.ts";
import { showAndWait } from "./dialogs.ts";
import { element } from "./elements.ts";
import { currentLanguage, tr, trm } from "./i18n.ts";

export interface ShownProperties {
	readonly properties: DocumentProperties;
	readonly fileName: string;
	readonly pageCount: number;
	/** null = a new document that isn't in any file yet. */
	readonly fileSize: number | null;
	readonly hasPassword: boolean;
}

export type PropertiesAnswer =
	| { readonly action: "change"; readonly changes: XmpChanges }
	| { readonly action: "clean"; readonly found: HiddenData };

const input = (item: EditableItem): HTMLInputElement =>
	element(`properties-${item}`, HTMLInputElement);

/** As the fields show them: a field has one line, a document may have more. */
function readFields(): Record<EditableItem, string> {
	return {
		title: input("title").value,
		author: input("author").value,
		subject: input("subject").value,
		keywords: input("keywords").value,
	};
}

function fill(shown: ShownProperties): void {
	const { properties } = shown;
	input("title").value = properties.title;
	input("author").value = properties.author;
	input("subject").value = properties.subject;
	input("keywords").value = properties.keywords;
	const language = currentLanguage();
	const { created, modified } = properties;
	const texts = {
		file: shown.fileName,
		creator: properties.creator,
		producer: properties.producer,
		created: created === null ? "" : formatDate(created, language),
		modified: modified === null ? "" : formatDate(modified, language),
		pages: String(shown.pageCount),
		size:
			shown.fileSize === null ? "" : formatFileSize(shown.fileSize, language),
		version: properties.pdfVersion,
		password: tr(shown.hasPassword ? "properties.yes" : "properties.no"),
	};
	for (const [key, text] of Object.entries(texts)) {
		element(`properties-${key}`, HTMLElement).textContent =
			text === "" ? tr("properties.missing") : text;
	}
}

/**
 * Lists what would be removed and asks; true = remove it. When there is
 * nothing, says so and only closes.
 */
async function confirmRemoval(
	found: HiddenData,
	isPdfA: boolean,
): Promise<boolean> {
	const dialog = element("hidden-dialog", HTMLDialogElement);
	const some = hasHiddenData(found);
	element("hidden-text", HTMLElement).textContent = tr(
		some ? "hidden.text" : "hidden.none",
	);
	const list = element("hidden-list", HTMLUListElement);
	list.replaceChildren(
		...describeHiddenData(found).map((text) => {
			const item = document.createElement("li");
			item.textContent = trm(text);
			return item;
		}),
	);
	list.hidden = !some;
	element("hidden-note", HTMLElement).hidden = !some;
	element("hidden-pdfa", HTMLElement).hidden = !(some && isPdfA);
	element("hidden-ok", HTMLButtonElement).hidden = !some;
	const cancel = element("hidden-cancel", HTMLButtonElement);
	cancel.textContent = tr(some ? "common.cancel" : "common.close");
	const result = showAndWait(dialog);
	if (!some) {
		cancel.focus();
	}
	return (await result) === "ok" && some;
}

/**
 * Shows the properties; null = cancelled or nothing changed. `findHidden` is
 * called only when the user asks for removing hidden data (null = it failed,
 * the app reported it).
 */
export async function askProperties(
	shown: ShownProperties,
	findHidden: () => Promise<{ found: HiddenData; isPdfA: boolean } | null>,
): Promise<PropertiesAnswer | null> {
	const dialog = element("properties-dialog", HTMLDialogElement);
	const clean = element("properties-clean", HTMLButtonElement);
	fill(shown);
	const before = readFields();
	let removed: HiddenData | null = null;
	let asking = false;
	const onClean = async (): Promise<void> => {
		// A second click before the answer would open the question twice. The
		// button isn't disabled: it gets the focus back when the question closes.
		if (asking) {
			return;
		}
		asking = true;
		try {
			const hidden = await findHidden();
			if (hidden === null) {
				dialog.close("cancel");
			} else if (await confirmRemoval(hidden.found, hidden.isPdfA)) {
				removed = hidden.found;
				dialog.close("clean");
			}
		} finally {
			asking = false;
		}
	};
	const listener = (): void => void onClean();
	clean.addEventListener("click", listener);
	const value = await showAndWait(dialog);
	clean.removeEventListener("click", listener);
	if (value === "clean" && removed !== null) {
		return { action: "clean", found: removed };
	}
	const changes = changedItems(before, readFields());
	return value === "ok" && Object.keys(changes).length > 0
		? { action: "change", changes }
		: null;
}
