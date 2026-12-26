// Putting a text into the clipboard (spec 027). The program gives the page no
// permissions, so it does it itself; in a browser the page may.

type Write = (text: string) => Promise<unknown>;

function programWrite(): Write | null {
	const root: unknown = Reflect.get(window, "pentimento");
	if (typeof root !== "object" || root === null || !("copyText" in root)) {
		return null;
	}
	const { copyText } = root;
	return typeof copyText === "function" ? (copyText as Write) : null;
}

/** Returns whether the text is in the clipboard. */
export async function copyToClipboard(text: string): Promise<boolean> {
	try {
		await (programWrite()?.(text) ?? navigator.clipboard.writeText(text));
		return true;
	} catch (error) {
		console.error("Text se nepodařilo dát do schránky:", error);
		return false;
	}
}
