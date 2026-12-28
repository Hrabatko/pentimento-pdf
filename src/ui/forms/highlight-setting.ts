// "⋯ → Highlight form fields" (spec 026): on by default, remembered.
const STORAGE_KEY = "pentimento-pdf.form-highlight";
const OFF = "off";

/** The stored choice; storage may be unavailable (then the default). */
export function loadHighlight(): boolean {
	try {
		return window.localStorage.getItem(STORAGE_KEY) !== OFF;
	} catch {
		return true;
	}
}

/** Failing to store it is fine: it holds at least until closing. */
export function storeHighlight(isOn: boolean): void {
	try {
		window.localStorage.setItem(STORAGE_KEY, isOn ? "on" : OFF);
	} catch {
		// Browser storage is unavailable.
	}
}
