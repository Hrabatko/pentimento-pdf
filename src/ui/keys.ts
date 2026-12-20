// The pressed key of a keyboard event, in lower case. Chrome also sends
// "keydown" events that aren't real key presses — e.g. when an item of a
// suggestion list (datalist, autofill) is picked — and those have no key at
// all, although the type says it is always a string.

/** Lower-case key name; "" for an event without a key. */
export function keyName(event: KeyboardEvent): string {
	const key: unknown = event.key;
	return typeof key === "string" ? key.toLowerCase() : "";
}
