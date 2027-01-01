// The window title.
import { APP_NAME } from "./app-info.ts";

/**
 * "contract.pdf – Pentimento PDF", without a document just the app name.
 * Unsaved changes are marked with a leading asterisk, as in Acrobat (003).
 */
export function windowTitle(fileName: string | null, dirty = false): string {
	if (fileName === null) {
		return APP_NAME;
	}
	return `${dirty ? "*" : ""}${fileName} – ${APP_NAME}`;
}
