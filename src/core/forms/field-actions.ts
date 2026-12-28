// What a form does by itself (spec 026; ISO 32000-1, 12.6.3 and 12.7.5.3):
// scripts of the fields, as text. They are only read to find the ordinary
// calculations and number formats; no script from a document ever runs.
import {
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	PDFHexString,
	PDFName,
	type PDFObject,
	PDFRawStream,
	PDFString,
} from "@cantoo/pdf-lib";
import { latin1 } from "../text/content-stream.ts";
import { dictIn } from "../text/fonts.ts";
import { numberFormatIn } from "./field-script.ts";
import type { NumberFormat } from "./number-format.ts";

const name = (text: string): PDFName => PDFName.of(text);

/** Events of a field that change or check its value. */
export type FieldEvent = "C" | "V" | "F" | "K" | "Bl" | "D" | "U";

/** Counts as a script the app doesn't know. */
const UNREADABLE = "?";

function codeOf(script: PDFObject | undefined): string {
	if (script instanceof PDFString || script instanceof PDFHexString) {
		return script.decodeText();
	}
	if (!(script instanceof PDFRawStream)) {
		return "";
	}
	try {
		const bytes = decodePDFRawStream(script).decode();
		return bytes[0] === 0xfe && bytes[1] === 0xff
			? new TextDecoder("utf-16be").decode(bytes)
			: latin1(bytes);
	} catch {
		return UNREADABLE;
	}
}

/** Scripts the action runs, also those chained after it. */
export function scriptsOf(action: PDFObject | undefined): string[] {
	const scripts: string[] = [];
	const visited = new Set<PDFObject>();
	const pending = [action];
	while (pending.length > 0) {
		const next = pending.shift();
		if (!(next instanceof PDFDict) || visited.has(next)) {
			continue;
		}
		visited.add(next);
		if (next.lookup(name("S")) === name("JavaScript")) {
			scripts.push(codeOf(next.lookup(name("JS"))));
		}
		const following = next.lookup(name("Next"));
		pending.push(
			...(following instanceof PDFArray
				? following.asArray().map((item) => next.context.lookup(item))
				: [following]),
		);
	}
	return scripts.filter((script) => script.trim() !== "");
}

/** Scripts of the event, which a box may take over from the fields above. */
export function fieldScripts(widget: PDFDict, event: FieldEvent): string[] {
	const visited = new Set<PDFDict>();
	let current: PDFObject | undefined = widget;
	while (current instanceof PDFDict && !visited.has(current)) {
		const action = dictIn(current, "AA")?.lookup(name(event));
		if (action !== undefined) {
			return scriptsOf(action);
		}
		visited.add(current);
		current = current.lookup(name("Parent"));
	}
	return [];
}

/** The shape of numbers in the field; null = the value is shown as it is. */
export function numberFormatOf(widget: PDFDict): NumberFormat | null {
	const [script, ...others] = fieldScripts(widget, "F");
	return script === undefined || others.length > 0
		? null
		: numberFormatIn(script);
}
