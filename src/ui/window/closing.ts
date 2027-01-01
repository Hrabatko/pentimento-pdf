// Closing the window with unsaved changes (specs 003 and 015). The program asks
// about one document after another, like closing a tab; a browser shows its own
// warning and nothing else is possible there.
import { isInProgress } from "../dialogs.ts";
import type { Tabs } from "./tabs.ts";

/** The program's question for all the documents at once; true = close. */
type AskForAll = () => Promise<boolean>;

/** After this time without a question the program is stuck (ms). */
const STUCK_AFTER = 5000;

function programQuestion(): AskForAll | null {
	const root: unknown = Reflect.get(window, "pentimento");
	if (typeof root !== "object" || root === null || !("askToClose" in root)) {
		return null;
	}
	const { askToClose } = root;
	return typeof askToClose === "function"
		? async () => (await askToClose()) === true
		: null;
}

export function setupClosing(tabs: Tabs): void {
	const askForAll = programQuestion();
	let isAnswered = false;
	/** When the questions about the documents started; null = they haven't. */
	let askingSince: number | null = null;

	const close = (): void => {
		isAnswered = true;
		window.close();
	};

	const askAndClose = async (askAll: AskForAll): Promise<void> => {
		if (document.querySelector("dialog[open]") !== null) {
			// The user has a question in front of them already.
			return;
		}
		const now = performance.now();
		const isStuck = askingSince !== null && now - askingSince > STUCK_AFTER;
		if (isInProgress() || isStuck) {
			// The documents can't be gone through now, but the window must never be
			// impossible to close.
			if (await askAll()) {
				close();
			}
			return;
		}
		if (askingSince !== null) {
			return;
		}
		askingSince = now;
		try {
			if (await tabs.confirmClosing()) {
				close();
			}
		} finally {
			askingSince = null;
		}
	};

	window.addEventListener("beforeunload", (event) => {
		if (isAnswered || !tabs.hasUnsavedWork) {
			return;
		}
		event.preventDefault();
		if (askForAll !== null) {
			void askAndClose(askForAll);
		}
	});
}
