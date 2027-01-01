// Notifications in the bottom right corner (spec 010). A message about a
// document belongs to its tab (015): it goes away with it, and when it has to be
// read, it comes back with it.
import type { Message, MessageKey } from "../../core/i18n/index.ts";
import { element } from "../elements.ts";
import { onLanguageChange, trm } from "../i18n.ts";

/** An error and a notice stay until the user closes them. */
export type MessageKind = "error" | "info" | "notice";

interface Shown {
	readonly text: Message;
	readonly kind: MessageKind;
	/** The tab it is about; null = the window. */
	readonly about: object | null;
}

/** How soon an information notice disappears; errors stay (010). */
const INFO_MESSAGE_MS = 6000;

export class Messages {
	readonly #bar = element("message", HTMLDivElement);
	readonly #text = element("message-text", HTMLElement);
	#timer: ReturnType<typeof setTimeout> | null = null;
	/** Kept also when it is hidden; see `#isVisible`. */
	#shown: Shown | null = null;
	/** The tab the user sees. */
	#active: object | null = null;
	/** Messages of the other tabs the user hasn't closed. */
	readonly #waiting = new WeakMap<object, Shown>();

	constructor() {
		const bar = this.#bar;
		const wait = (): void => this.#stopTimer();
		const goOn = (): void => this.#hideLater();
		element("message-close", HTMLButtonElement).addEventListener("click", () =>
			this.hide(),
		);
		bar.addEventListener("mouseenter", wait);
		bar.addEventListener("focusin", wait);
		bar.addEventListener("mouseleave", goOn);
		bar.addEventListener("focusout", goOn);
		// Translated again after a language change (011).
		onLanguageChange(() => {
			if (this.#shown !== null) {
				this.#text.textContent = trm(this.#shown.text);
			}
		});
	}

	/** `about` = the tab the message is about; null = the window. */
	show(text: Message, kind: MessageKind, about: object | null = null): void {
		const shown: Shown = { text, kind, about };
		if (about === null || about === this.#active) {
			this.#show(shown);
		} else if (kind !== "info") {
			this.#waiting.set(about, shown);
		}
	}

	hide(): void {
		this.#stopTimer();
		this.#bar.hidden = true;
	}

	/** Hides the message unless it is about a document. */
	hideAboutWindow(): void {
		if (this.#shown?.about === null) {
			this.hide();
		}
	}

	/** Hides the message with the key, not another one. */
	hideOne(key: MessageKey): void {
		const text = this.#shown?.text;
		if (text !== undefined && "key" in text && text.key === key) {
			this.hide();
		}
	}

	/** The user sees another tab, or none. */
	switchTo(active: object | null): void {
		const last = this.#shown;
		if (this.#isVisible && last !== null && last.about !== null) {
			this.hide();
			if (last.kind !== "info") {
				this.#waiting.set(last.about, last);
			}
		}
		this.#active = active;
		const waiting = active === null ? undefined : this.#waiting.get(active);
		if (active !== null && waiting !== undefined && !this.#isVisible) {
			this.#waiting.delete(active);
			this.#show(waiting);
		}
	}

	get #isVisible(): boolean {
		// `hidden` can also be "until-found".
		return this.#bar.hidden === false;
	}

	#show(shown: Shown): void {
		const { text, kind } = shown;
		this.#shown = shown;
		this.#text.textContent = trm(text);
		this.#bar.classList.toggle("info", kind !== "error");
		this.#bar.classList.toggle("stays", kind === "notice");
		this.#bar.hidden = false;
		this.#hideLater();
	}

	#stopTimer(): void {
		if (this.#timer !== null) {
			clearTimeout(this.#timer);
			this.#timer = null;
		}
	}

	/** Information disappears by itself; hovering or focusing delays it. */
	#hideLater(): void {
		this.#stopTimer();
		if (this.#isVisible && this.#shown?.kind === "info") {
			this.#timer = setTimeout(() => this.hide(), INFO_MESSAGE_MS);
		}
	}
}
