// A small reader of XML for the document's metadata (XMP, spec 021). It keeps
// where each part lies in the text, so that a part can be replaced and the rest
// stays exactly as it was. No library and no DOM: src/core runs in Node.js too.
// Only what metadata need: elements, attributes, texts and namespaces.

export interface XmlAttribute {
	/** Namespace and local name joined together; without a prefix just the name. */
	readonly name: string;
	readonly value: string;
	/** Its place in the text, with the white space before it. */
	readonly start: number;
	readonly end: number;
}

export interface XmlElement {
	readonly name: string;
	readonly attributes: readonly XmlAttribute[];
	readonly children: XmlElement[];
	/** Its own text, without the text of the elements in it. */
	text: string;
	/** The place of the whole element in the text. */
	readonly start: number;
	end: number;
	/** Where the closing tag starts; null = written without one (<a/>). */
	closing: number | null;
}

/** Prefixes known at some place; the ones of the element around are under it. */
interface Namespaces {
	readonly known: ReadonlyMap<string, string>;
	readonly around: Namespaces | null;
}

const ENTITIES: Readonly<Record<string, string>> = {
	lt: "<",
	gt: ">",
	amp: "&",
	quot: '"',
	apos: "'",
};

function decodeEntities(text: string): string {
	return text.replace(/&(#x?)?(\w+);/g, (whole, number, value: string) => {
		if (number === undefined) {
			return ENTITIES[value] ?? whole;
		}
		const code = Number.parseInt(value, number === "#" ? 10 : 16);
		return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
	});
}

export function encodeEntities(text: string): string {
	return (
		text
			// Characters XML can't hold at all, not even written as a number.
			// biome-ignore lint/suspicious/noControlCharactersInRegex: exactly those are looked for
			.replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "")
			.replaceAll("&", "&amp;")
			.replaceAll("<", "&lt;")
			.replaceAll(">", "&gt;")
			.replaceAll('"', "&quot;")
	);
}

function resolve(
	written: string,
	namespaces: Namespaces | null,
	isAttribute: boolean,
): string {
	const colon = written.indexOf(":");
	const prefix = colon < 0 ? "" : written.slice(0, colon);
	if (prefix === "" && isAttribute) {
		return written;
	}
	for (let place = namespaces; place !== null; place = place.around) {
		const uri = place.known.get(prefix);
		if (uri !== undefined) {
			return uri + written.slice(colon + 1);
		}
	}
	return written;
}

const isSpace = (character: string): boolean =>
	character === " " ||
	character === "\n" ||
	character === "\r" ||
	character === "\t";

/** What a tag says, before its names are resolved. */
interface Tag {
	readonly name: string;
	readonly attributes: readonly XmlAttribute[];
	/** Behind the ">". */
	readonly end: number;
	readonly empty: boolean;
}

/** Reads the tag that starts at `start` with "<"; null = damaged. */
function readTag(text: string, start: number): Tag | null {
	const skipSpace = (from: number): number => {
		let at = from;
		while (isSpace(text.charAt(at))) {
			at++;
		}
		return at;
	};
	const readName = (from: number): number => {
		let at = from;
		while (
			at < text.length &&
			!isSpace(text.charAt(at)) &&
			!"=/><\"'".includes(text.charAt(at))
		) {
			at++;
		}
		return at;
	};
	let at = readName(start + 1);
	const tagName = text.slice(start + 1, at);
	if (tagName === "") {
		return null;
	}
	const attributes: XmlAttribute[] = [];
	for (;;) {
		const before = at;
		at = skipSpace(at);
		if (text.charAt(at) === ">") {
			return { name: tagName, attributes, end: at + 1, empty: false };
		}
		if (text.startsWith("/>", at)) {
			return { name: tagName, attributes, end: at + 2, empty: true };
		}
		const nameEnd = readName(at);
		const equals = skipSpace(nameEnd);
		const open = skipSpace(equals + 1);
		const quote = text.charAt(open);
		if (
			nameEnd === at ||
			text.charAt(equals) !== "=" ||
			(quote !== '"' && quote !== "'")
		) {
			return null;
		}
		const close = text.indexOf(quote, open + 1);
		if (close < 0) {
			return null;
		}
		attributes.push({
			name: text.slice(at, nameEnd),
			value: decodeEntities(text.slice(open + 1, close)),
			start: before,
			end: close + 1,
		});
		at = close + 1;
	}
}

/** Namespaces the tag brings; without any the ones around it apply. */
function namespacesOf(tag: Tag, around: Namespaces | null): Namespaces | null {
	const known = new Map<string, string>();
	for (const { name, value } of tag.attributes) {
		if (name === "xmlns") {
			known.set("", value);
		} else if (name.startsWith("xmlns:")) {
			known.set(name.slice("xmlns:".length), value);
		}
	}
	return known.size === 0 ? around : { known, around };
}

/** Metadata have a few levels; more are written only to confuse a reader. */
const MAX_DEPTH = 100;

/** Parts that hold no elements: [start, end]. */
const SKIPPED = [
	["<!--", "-->"],
	["<?", "?>"],
	["<![CDATA[", "]]>"],
] as const;

/**
 * Reads the text; returns an element without a name with everything in it, or
 * null when the text is damaged (then nothing in it can be relied on).
 */
export function parseXml(text: string): XmlElement | null {
	const root: XmlElement = {
		name: "",
		attributes: [],
		children: [],
		text: "",
		start: 0,
		end: text.length,
		closing: null,
	};
	interface Open {
		readonly element: XmlElement;
		readonly written: string;
		readonly namespaces: Namespaces | null;
	}
	const open: Open[] = [{ element: root, written: "", namespaces: null }];
	let at = 0;
	for (;;) {
		const current = open.at(-1);
		if (current === undefined) {
			return null;
		}
		const next = text.indexOf("<", at);
		current.element.text += decodeEntities(
			text.slice(at, next < 0 ? text.length : next),
		);
		if (next < 0) {
			return open.length === 1 ? root : null;
		}
		const skipped = SKIPPED.find(([start]) => text.startsWith(start, next));
		if (skipped !== undefined) {
			const [start, end] = skipped;
			const close = text.indexOf(end, next + start.length);
			if (close < 0) {
				return null;
			}
			if (start === "<![CDATA[") {
				current.element.text += text.slice(next + start.length, close);
			}
			at = close + end.length;
		} else if (text.startsWith("</", next)) {
			const close = text.indexOf(">", next);
			if (
				close < 0 ||
				open.length === 1 ||
				text.slice(next + 2, close).trim() !== current.written
			) {
				return null;
			}
			current.element.closing = next;
			current.element.end = close + 1;
			open.pop();
			at = close + 1;
		} else {
			// Also a document type (<!DOCTYPE), which metadata never have.
			const tag = text.startsWith("<!", next) ? null : readTag(text, next);
			if (tag === null || open.length > MAX_DEPTH) {
				return null;
			}
			const namespaces = namespacesOf(tag, current.namespaces);
			const element: XmlElement = {
				name: resolve(tag.name, namespaces, false),
				attributes: tag.attributes.map((attribute) => ({
					...attribute,
					name: resolve(attribute.name, namespaces, true),
				})),
				children: [],
				text: "",
				start: next,
				end: tag.end,
				closing: null,
			};
			current.element.children.push(element);
			if (!tag.empty) {
				open.push({ element, written: tag.name, namespaces });
			}
			at = tag.end;
		}
	}
}
