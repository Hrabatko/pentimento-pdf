// Page edits (spec 003): the buttons above the thumbnails, the menu of a
// thumbnail (the right mouse button) and of the Insert button (019). They work
// with the document the user sees.
import type { DocumentTab } from "../document-tab.ts";
import { isPageAction, type PageAction } from "../editing/page-edits.ts";
import { element } from "../elements.ts";

/** The Insert button opens a menu instead. */
const BUTTONS: ReadonlyArray<readonly [id: string, action: PageAction]> = [
	["rotate-left", "rotate-left"],
	["rotate-right", "rotate-right"],
	["delete-pages", "delete"],
	["extract-pages", "extract"],
];

export class PageMenus {
	readonly #active: () => DocumentTab | null;
	readonly #contextMenu = element("context-menu", HTMLDivElement);
	readonly #insertButton = element("insert-pages", HTMLButtonElement);
	readonly #insertMenu = element("insert-menu", HTMLDivElement);

	constructor(active: () => DocumentTab | null) {
		this.#active = active;
		for (const [id, action] of BUTTONS) {
			element(id, HTMLButtonElement).addEventListener("click", () =>
				this.run(action),
			);
		}
		this.#insertButton.addEventListener("click", () =>
			this.#toggleInsertMenu(),
		);
		for (const menu of [this.#contextMenu, this.#insertMenu]) {
			this.#checkActions(menu);
			menu.addEventListener("click", (event) => {
				const { target } = event;
				const action =
					target instanceof HTMLElement ? target.dataset["action"] : undefined;
				if (isPageAction(action)) {
					this.run(action);
				}
			});
		}
		document.addEventListener("click", ({ target }) => {
			const isInside = [
				this.#contextMenu,
				this.#insertMenu,
				this.#insertButton,
			].some((each) => target instanceof Node && each.contains(target));
			if (!isInside) {
				this.close();
			}
		});
	}

	/** Check that the menus in index.html contain only known actions. */
	#checkActions(menu: HTMLElement): void {
		for (const item of menu.querySelectorAll<HTMLElement>("[data-action]")) {
			if (!isPageAction(item.dataset["action"])) {
				throw new Error(`Neznámá akce v nabídce: ${item.dataset["action"]}`);
			}
		}
	}

	/** Runs the action with the selected pages of the document. */
	run(action: PageAction): void {
		this.close();
		void this.#active()?.editor.pages.run(action);
	}

	openAt(x: number, y: number): void {
		const menu = this.#contextMenu;
		menu.style.left = `${x}px`;
		menu.style.top = `${y}px`;
		menu.hidden = false;
		menu.querySelector("button")?.focus();
	}

	close(): void {
		this.#contextMenu.hidden = true;
		this.#insertMenu.hidden = true;
		this.#insertButton.setAttribute("aria-expanded", "false");
	}

	/** The Insert button menu (019): from PDF or from image. */
	#toggleInsertMenu(): void {
		const menu = this.#insertMenu;
		// `hidden` can also be "until-found".
		if (menu.hidden === false) {
			this.close();
			return;
		}
		const box = this.#insertButton.getBoundingClientRect();
		menu.style.left = `${box.left}px`;
		menu.style.top = `${box.bottom + 4}px`;
		menu.hidden = false;
		this.#insertButton.setAttribute("aria-expanded", "true");
		menu.querySelector("button")?.focus();
	}
}
