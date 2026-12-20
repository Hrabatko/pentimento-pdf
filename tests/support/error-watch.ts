// Watches a running app for errors nobody expects. Every system test uses it
// (tests/e2e/test.ts, tests/program/test.ts): a test fails whenever the app
// reports an error, even when the test itself checks something else. An
// unexpected failure in the app is shown as "Akce se nepovedla…" and always
// goes to the console as well (showUnexpectedError in src/ui/main.ts).
import type {
	BrowserContext,
	ConsoleMessage,
	ElectronApplication,
	Page,
} from "@playwright/test";

/** The text of a logged error; the console alone says just "DOMException". */
async function consoleText(message: ConsoleMessage): Promise<string> {
	try {
		const parts = await Promise.all(
			message
				.args()
				.map((arg) =>
					arg.evaluate((value: unknown) =>
						value instanceof Error || value instanceof DOMException
							? `${value.name}: ${value.message}`
							: String(value),
					),
				),
		);
		return parts.length > 0 ? parts.join(" ") : message.text();
	} catch {
		// The page was closed meanwhile.
		return message.text();
	}
}

export class ErrorWatch {
	readonly #errors: Array<string | Promise<string>> = [];
	readonly #allowed: RegExp[] = [];

	watchContext(context: BrowserContext): void {
		for (const page of context.pages()) {
			this.#watchPage(page);
		}
		context.on("page", (page) => this.#watchPage(page));
	}

	/** The windows and the main process of the desktop program. */
	watchProgram(app: ElectronApplication): void {
		this.watchContext(app.context());
		app.on("console", (message) => {
			if (message.type() === "error") {
				this.#errors.push(`hlavní proces: ${message.text()}`);
			}
		});
	}

	/**
	 * An error this test causes on purpose (a file that can't be read…). Keep
	 * the pattern as narrow as possible, so that it doesn't hide anything else.
	 */
	allow(pattern: RegExp): void {
		this.#allowed.push(pattern);
	}

	/** Errors so far, without the allowed ones. */
	async unexpected(): Promise<string[]> {
		return (await Promise.all(this.#errors)).filter(
			(error) => !this.#allowed.some((pattern) => pattern.test(error)),
		);
	}

	#watchPage(page: Page): void {
		page.on("pageerror", (error) =>
			// A DOMException has an empty stack.
			this.#errors.push(
				`${error.name}: ${error.message}\n${error.stack ?? ""}`,
			),
		);
		page.on("console", (message) => {
			if (message.type() === "error") {
				this.#errors.push(consoleText(message));
			}
		});
		page.on("crash", () => this.#errors.push("stránka spadla"));
	}
}
