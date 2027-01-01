// The bar with the open documents (spec 015): shows their names and passes on
// what the user wants to see or close. Without a document it isn't there.
import type { DocumentTab } from "../document-tab.ts";
import { element } from "../elements.ts";
import { onLanguageChange, tr } from "../i18n.ts";
import { insertIcons } from "../icons.ts";

export interface TabBarActions {
	show(tab: DocumentTab): void;
	close(tab: DocumentTab): void;
}

interface TabItem {
	readonly item: HTMLLIElement;
	readonly name: HTMLButtonElement;
	readonly close: HTMLButtonElement;
}

/** The middle button of the mouse. */
const MIDDLE = 1;

export class TabBar {
	readonly #actions: TabBarActions;
	readonly #bar = element("tab-bar", HTMLElement);
	readonly #list = element("tab-list", HTMLUListElement);
	readonly #items = new Map<DocumentTab, TabItem>();

	constructor(actions: TabBarActions) {
		this.#actions = actions;
		onLanguageChange(() => this.#update());
		// An ordinary wheel turns up and down; the bar has only left and right.
		this.#bar.addEventListener(
			"wheel",
			({ deltaY }) => {
				this.#bar.scrollLeft += deltaY;
			},
			{ passive: true },
		);
	}

	show(tabs: readonly DocumentTab[], active: DocumentTab | null): void {
		for (const [tab, { item }] of this.#items) {
			if (!tabs.includes(tab)) {
				item.remove();
				this.#items.delete(tab);
			}
		}
		for (const tab of tabs) {
			if (!this.#items.has(tab)) {
				const created = this.#create(tab);
				this.#items.set(tab, created);
				this.#list.append(created.item);
			}
		}
		for (const [tab, { item, name }] of this.#items) {
			item.classList.toggle("is-active", tab === active);
			if (tab === active) {
				name.setAttribute("aria-current", "true");
			} else {
				name.removeAttribute("aria-current");
			}
		}
		this.#bar.hidden = tabs.length === 0;
		document.body.classList.toggle("with-tabs", tabs.length > 0);
		this.#update();
		if (active !== null) {
			this.#items.get(active)?.item.scrollIntoView({
				block: "nearest",
				inline: "nearest",
			});
		}
	}

	/** The name or the changes of a document are different now. */
	update(tab: DocumentTab): void {
		const shown = this.#items.get(tab);
		if (shown === undefined) {
			return;
		}
		const { name, close } = shown;
		const { fileName } = tab;
		name.textContent = `${tab.editor.isDirty ? "*" : ""}${fileName}`;
		name.title = fileName;
		const closing = tr("tabs.close", { file: fileName });
		close.setAttribute("aria-label", closing);
		close.title = tr("tabs.close.title");
	}

	#update(): void {
		for (const tab of this.#items.keys()) {
			this.update(tab);
		}
	}

	#create(tab: DocumentTab): TabItem {
		const item = document.createElement("li");
		item.className = "tab";
		const name = document.createElement("button");
		name.type = "button";
		name.className = "tab-name";
		name.addEventListener("click", () => this.#actions.show(tab));
		const close = document.createElement("button");
		close.type = "button";
		close.className = "icon-button tab-close";
		close.dataset["icon"] = "x";
		close.addEventListener("click", () => this.#actions.close(tab));
		item.append(name, close);
		insertIcons(item);
		// The middle button would start scrolling the bar.
		item.addEventListener("mousedown", (event) => {
			if (event.button === MIDDLE) {
				event.preventDefault();
			}
		});
		item.addEventListener("auxclick", (event) => {
			if (event.button === MIDDLE) {
				event.preventDefault();
				this.#actions.close(tab);
			}
		});
		return { item, name, close };
	}
}
