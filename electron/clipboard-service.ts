// Putting a text into the clipboard (spec 027). The page has no permissions
// (main.ts), so it asks the program; it can never read the clipboard this way.
import { clipboard } from "electron";
import { handleRequest } from "./page-requests.ts";

export function registerClipboardService(): void {
	handleRequest("clipboard:write-text", async (_event, text) => {
		if (typeof text !== "string") {
			throw new Error("Neplatný text pro schránku.");
		}
		clipboard.writeText(text);
		return null;
	});
}
