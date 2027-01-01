// The find bar (spec 002). There is one in the window; what is searched for and
// what was found belongs to the document in the tab (015).
import type { DocumentTab } from "../document-tab.ts";
import { element } from "../elements.ts";
import { onLanguageChange, tr } from "../i18n.ts";

export class FindBar {
	readonly #active: () => DocumentTab | null;
	readonly #bar = element("find-bar", HTMLElement);
	readonly #input = element("find-input", HTMLInputElement);
	readonly #result = element("find-result", HTMLElement);

	constructor(active: () => DocumentTab | null) {
		this.#active = active;
		const on = (id: string, run: () => void): void =>
			element(id, HTMLButtonElement).addEventListener("click", run);
		on("find-button", () => this.open());
		on("find-close", () => this.close());
		on("find-next", () => this.#findAgain(false));
		on("find-previous", () => this.#findAgain(true));
		this.#input.addEventListener("input", () => this.#queryChanged());
		this.#input.addEventListener("keydown", (event) => {
			if (event.key === "Enter") {
				event.preventDefault();
				this.#findAgain(event.shiftKey);
			} else if (event.key === "Escape") {
				event.preventDefault();
				this.close();
			}
		});
		onLanguageChange(() => this.showResult());
	}

	/** Ctrl+F. */
	open(): void {
		const tab = this.#active();
		if (tab === null) {
			return;
		}
		tab.find.isOpen = true;
		this.#bar.hidden = false;
		this.#input.focus();
		this.#input.select();
		if (tab.find.query !== "") {
			tab.view.find(tab.find.query, { again: false, previous: false });
		}
	}

	close(): void {
		const tab = this.#active();
		if (tab === null) {
			return;
		}
		tab.find.isOpen = false;
		tab.find.result = { state: "pending" };
		tab.view.closeFind();
		this.show();
		tab.parts.viewer.focus();
	}

	/** As it was left in the document the user sees now. */
	show(): void {
		const find = this.#active()?.find;
		this.#bar.hidden = find?.isOpen !== true;
		this.#input.value = find?.query ?? "";
		this.#write("", false);
		this.showResult();
	}

	showResult(): void {
		const find = this.#active()?.find;
		if (find === undefined || !find.isOpen || find.query === "") {
			this.#write("", false);
			return;
		}
		const { result } = find;
		if (result.state === "not-found") {
			this.#write(tr("find.notFound"), true);
		} else if (result.state === "found") {
			const { current, total } = result;
			this.#write(tr("find.count", { current, total }), false);
		}
		// While searching, the last result stays.
	}

	#write(text: string, isNotFound: boolean): void {
		this.#result.textContent = text;
		this.#result.classList.toggle("not-found", isNotFound);
	}

	#queryChanged(): void {
		const tab = this.#active();
		if (tab === null) {
			return;
		}
		tab.find.query = this.#input.value;
		if (tab.find.query === "") {
			tab.view.closeFind();
			this.showResult();
			return;
		}
		tab.view.find(tab.find.query, { again: false, previous: false });
	}

	#findAgain(previous: boolean): void {
		const tab = this.#active();
		if (tab !== null) {
			tab.view.find(tab.find.query, { again: true, previous });
		}
	}
}
