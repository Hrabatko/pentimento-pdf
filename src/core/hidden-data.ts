// Removing what a document carries besides its pages (spec 021): descriptive
// data, attached files and scripts. Finding out what there is goes the same way
// and only throws the result away, so the list the user confirms can't differ
// from what is removed.
import {
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFName,
	type PDFObject,
	PDFRawStream,
	PDFRef,
	PDFStream,
} from "@cantoo/pdf-lib";
import {
	INFO_KEYS,
	infoOf,
	infoText,
	propertiesOf,
} from "./document-properties.ts";
import { withoutPhotoData } from "./images/jpeg-data.ts";
import { treeEntries } from "./number-tree.ts";
import { latin1 } from "./text/content-stream.ts";
import { dictIn, streamBytes } from "./text/fonts.ts";
import { removeUnusedObjects } from "./unused-objects.ts";
import { XMP_ITEMS, type XmpItem } from "./xmp.ts";

export interface HiddenData {
	/**
	 * "other" = items the program doesn't show, or data of a single picture, also
	 * those a photo has inside (when and where it was taken).
	 */
	readonly properties: ReadonlyArray<XmpItem | "other">;
	/** Names of the attached files. */
	readonly attachments: readonly string[];
	readonly scripts: boolean;
}

export function hasHiddenData(found: HiddenData): boolean {
	return (
		found.properties.length > 0 || found.attachments.length > 0 || found.scripts
	);
}

const name = (text: string): PDFName => PDFName.of(text);

const isNamed = (dict: PDFDict, key: string, value: string): boolean =>
	dict.lookup(name(key)) === name(value);

/** Objects directly inside the object. */
function parts(object: PDFObject): readonly PDFObject[] {
	if (object instanceof PDFDict) {
		return object.values();
	}
	if (object instanceof PDFArray) {
		return object.asArray();
	}
	return object instanceof PDFStream ? object.dict.values() : [];
}

class Cleaning {
	private readonly doc: PDFDocument;
	private readonly properties = new Set<XmpItem | "other">();
	/** Attached files: the description of each with its name. */
	private readonly attachments = new Map<PDFObject, string>();
	private scripts = false;

	constructor(doc: PDFDocument) {
		this.doc = doc;
	}

	run(): HiddenData {
		// Leftovers of older versions of the file aren't in the document any more.
		removeUnusedObjects(this.doc);
		this.removeProperties();
		this.removeAttachments();
		this.removeFromForm();
		this.removeScripts();
		for (const dict of this.dicts()) {
			this.removeOwnData(dict);
		}
		this.removeFromPhotos();
		removeUnusedObjects(this.doc);
		return {
			properties: [...XMP_ITEMS, "other" as const].filter((item) =>
				this.properties.has(item),
			),
			attachments: [...this.attachments.values()],
			scripts: this.scripts,
		};
	}

	private lookup(value: PDFObject | undefined): PDFObject | undefined {
		return this.doc.context.lookup(value);
	}

	// --- Descriptive data ------------------------------------------------------

	private removeProperties(): void {
		const { context, catalog } = this.doc;
		const { pdfVersion: _, ...properties } = propertiesOf(this.doc);
		for (const item of XMP_ITEMS) {
			const value = properties[item];
			if (value !== null && value !== "") {
				this.properties.add(item);
			}
		}
		const info = infoOf(this.doc);
		const known = new Set(Object.values(INFO_KEYS).map(name));
		const others = info?.entries().filter(([key]) => !known.has(key)) ?? [];
		if (
			others.some(([, value]) => infoText(this.lookup(value)) !== "") ||
			(this.properties.size === 0 && catalog.has(name("Metadata")))
		) {
			this.properties.add("other");
		}
		const ref = context.trailerInfo.Info;
		delete context.trailerInfo.Info;
		if (ref instanceof PDFRef) {
			context.delete(ref);
		}
		catalog.delete(name("Metadata"));
	}

	// --- Attachments -----------------------------------------------------------

	private removeAttachments(): void {
		const { catalog } = this.doc;
		const names = dictIn(catalog, "Names");
		const tree = dictIn(names, "EmbeddedFiles");
		if (tree !== undefined) {
			for (const [key, file] of treeEntries(tree, "Names")) {
				this.addAttachment(file, infoText(key));
			}
			names?.delete(name("EmbeddedFiles"));
		}
		this.removeAttachmentComments();
		for (const dict of this.dicts()) {
			// Files a part of the document belongs to (PDF 2.0, 14.13). The name may
			// also be of a font on a page, so the value has to be looked at.
			const files = dict.get(name("AF"));
			const list = this.lookup(files);
			const each = list instanceof PDFArray ? list.asArray() : [files];
			if (
				files !== undefined &&
				each.length > 0 &&
				each.every((file) => this.isFile(file))
			) {
				for (const file of each) {
					this.addAttachment(file, "");
				}
				dict.delete(name("AF"));
			}
		}
		if (this.attachments.size > 0) {
			// The way of showing a document that is only a cover for its attachments.
			catalog.delete(name("Collection"));
		}
	}

	private isFile(value: PDFObject | undefined): boolean {
		const file = this.lookup(value);
		return (
			file instanceof PDFDict &&
			(isNamed(file, "Type", "Filespec") || file.has(name("EF")))
		);
	}

	/**
	 * Adds the file to the list and deletes its content, even when something
	 * else in the document refers to it.
	 */
	private addAttachment(value: PDFObject | undefined, title: string): void {
		const file = this.lookup(value);
		if (!(file instanceof PDFDict) || this.attachments.has(file)) {
			return;
		}
		const written = ["UF", "F"]
			.map((key) => infoText(file.lookup(name(key))))
			.find((text) => text !== "");
		this.attachments.set(file, written ?? title);
		for (const content of dictIn(file, "EF")?.values() ?? []) {
			if (content instanceof PDFRef) {
				this.doc.context.delete(content);
			}
		}
		file.delete(name("EF"));
		file.delete(name("RF"));
	}

	/** Comments that are only an attached file, with their windows and replies. */
	private removeAttachmentComments(): void {
		const { context } = this.doc;
		const removed = new Set<PDFObject>();
		for (const { node } of this.doc.getPages()) {
			const annotations = node.lookup(name("Annots"));
			if (!(annotations instanceof PDFArray)) {
				continue;
			}
			const refs = annotations.asArray();
			const isRemoved = (dict: PDFDict): boolean =>
				isNamed(dict, "Subtype", "FileAttachment") ||
				["Parent", "IRT"].some((key) => {
					const other = dict.lookup(name(key));
					return other !== undefined && removed.has(other);
				});
			// A reply may stand before the comment it belongs to.
			for (let before = -1; before < removed.size; ) {
				before = removed.size;
				for (const ref of refs) {
					const dict = this.lookup(ref);
					if (dict instanceof PDFDict && isRemoved(dict)) {
						removed.add(dict);
					}
				}
			}
			const kept = refs.filter((ref) => {
				const dict = this.lookup(ref);
				return dict === undefined || !removed.has(dict);
			});
			if (kept.length === refs.length) {
				continue;
			}
			for (const ref of refs) {
				const dict = this.lookup(ref);
				if (dict instanceof PDFDict && removed.has(dict)) {
					if (isNamed(dict, "Subtype", "FileAttachment")) {
						this.addAttachment(dict.get(name("FS")), "");
					}
					if (ref instanceof PDFRef) {
						// Also the reading order of the document may refer to it.
						context.delete(ref);
					}
				}
			}
			node.set(name("Annots"), context.obj(kept));
		}
	}

	// --- Scripts ---------------------------------------------------------------

	/** Not those in the older description of a form. */
	removeScripts(): void {
		this.removeScriptNames();
		this.removeScriptActions();
	}

	private removeScriptNames(): void {
		const names = dictIn(this.doc.catalog, "Names");
		const tree = dictIn(names, "JavaScript");
		if (tree !== undefined) {
			this.scripts ||= !treeEntries(tree, "Names").next().done;
			names?.delete(name("JavaScript"));
		}
	}

	/** The older description of a form (XFA) has its scripts written in XML. */
	private removeFromForm(): void {
		const form = dictIn(this.doc.catalog, "AcroForm");
		const written = form?.get(name("XFA"));
		const xfa = this.lookup(written);
		if (form === undefined || written === undefined) {
			return;
		}
		const cleaned = (value: PDFObject): PDFObject => {
			const bytes = streamBytes(this.doc, value);
			if (bytes === undefined) {
				return value;
			}
			const text = latin1(bytes);
			const withoutScripts = withoutElements(text, "script");
			const result = withoutElements(withoutScripts, "xmpmeta");
			this.scripts ||= withoutScripts !== text;
			if (result !== withoutScripts) {
				this.properties.add("other");
			}
			if (result === text) {
				return value;
			}
			return this.doc.context.register(
				this.doc.context.flateStream(
					Uint8Array.from(result, (character) => character.charCodeAt(0)),
				),
			);
		};
		form.set(
			name("XFA"),
			xfa instanceof PDFArray
				? this.doc.context.obj(xfa.asArray().map(cleaned))
				: cleaned(written),
		);
	}

	// --- Everything else -------------------------------------------------------

	/** Every dictionary in the document, also those inside other objects. */
	private *dicts(): Generator<PDFDict> {
		for (const [, object] of this.doc.context.enumerateIndirectObjects()) {
			const pending: PDFObject[] = [object];
			for (let part = pending.pop(); part !== undefined; part = pending.pop()) {
				for (const inner of parts(part)) {
					// References are objects of their own.
					if (!(inner instanceof PDFRef)) {
						pending.push(inner);
					}
				}
				if (part instanceof PDFDict) {
					yield part;
				} else if (part instanceof PDFStream) {
					yield part.dict;
				}
			}
		}
	}

	private removeScriptActions(): void {
		for (const dict of this.dicts()) {
			if (this.isScript(dict)) {
				// Goes away whole; what follows it is found from where it is run.
				continue;
			}
			for (const [key, value] of dict.entries()) {
				const object = this.lookup(value);
				if (object instanceof PDFArray) {
					if (object.asArray().some((item) => this.isScript(item))) {
						const kept = object.asArray().flatMap((item) => this.kept(item));
						dict.set(key, this.doc.context.obj(kept));
					}
				} else if (this.isScript(object)) {
					const [first, ...rest] = this.kept(value);
					if (first === undefined) {
						dict.delete(key);
					} else {
						dict.set(key, first);
						this.addNext(first, rest);
					}
				}
			}
			if (isNamed(dict, "S", "Rendition") && dict.has(name("JS"))) {
				dict.delete(name("JS"));
				this.scripts = true;
			}
		}
	}

	/**
	 * Data about a part of the document (14.3.2), such as the author of a
	 * picture, and private notes of the program it was made in (14.5).
	 */
	private removeOwnData(dict: PDFDict): void {
		const metadata = this.lookup(dict.get(name("Metadata")));
		if (
			metadata instanceof PDFStream &&
			(isNamed(metadata.dict, "Type", "Metadata") ||
				isNamed(metadata.dict, "Subtype", "XML"))
		) {
			dict.delete(name("Metadata"));
			this.properties.add("other");
		}
		const notes = dictIn(dict, "PieceInfo");
		const isNote = (value: PDFObject): boolean => {
			const note = this.lookup(value);
			return (
				note instanceof PDFDict &&
				(note.has(name("LastModified")) || note.has(name("Private")))
			);
		};
		if (notes?.values().every(isNote)) {
			dict.delete(name("PieceInfo"));
			this.properties.add("other");
		}
	}

	private removeFromPhotos(): void {
		const { context } = this.doc;
		for (const [ref, object] of context.enumerateIndirectObjects()) {
			const photo = object instanceof PDFRawStream ? photoIn(object) : null;
			const cleaned = photo === null ? null : withoutPhotoData(photo.bytes);
			if (photo !== null && cleaned !== null) {
				context.assign(ref, PDFRawStream.of(photo.dict, cleaned));
				this.properties.add("other");
			}
		}
	}

	private isScript(value: PDFObject | undefined): boolean {
		const action = this.lookup(value);
		return (
			action instanceof PDFDict &&
			isNamed(action, "S", "JavaScript") &&
			!isNamed(action, "Type", "StructElem")
		);
	}

	/** What stays of an action: itself, or the ones that follow a script. */
	private kept(value: PDFObject): PDFObject[] {
		const result: PDFObject[] = [];
		const pending = [value];
		const visited = new Set<PDFObject>();
		for (let item = pending.pop(); item !== undefined; item = pending.pop()) {
			const action = this.lookup(item);
			if (!this.isScript(item) || !(action instanceof PDFDict)) {
				result.push(item);
			} else if (!visited.has(action)) {
				visited.add(action);
				this.scripts = true;
				const next = action.get(name("Next"));
				const list = this.lookup(next);
				if (list instanceof PDFArray) {
					pending.push(...list.asArray().toReversed());
				} else if (next !== undefined) {
					pending.push(next);
				}
			}
		}
		return result;
	}

	/** Puts the actions behind the ones that already follow `value`. */
	private addNext(value: PDFObject, actions: readonly PDFObject[]): void {
		const action = this.lookup(value);
		if (actions.length === 0 || !(action instanceof PDFDict)) {
			return;
		}
		const next = action.get(name("Next"));
		const list = this.lookup(next);
		const following =
			list instanceof PDFArray
				? list.asArray()
				: next === undefined
					? []
					: [next];
		action.set(name("Next"), this.doc.context.obj([...following, ...actions]));
	}
}

/** The JPG file in the stream and how it is described without other packing. */
function photoIn(
	stream: PDFRawStream,
): { readonly bytes: Uint8Array; readonly dict: PDFDict } | null {
	const { dict } = stream;
	const list = (key: string): readonly PDFObject[] => {
		const value = dict.lookup(name(key));
		return value instanceof PDFArray
			? value.asArray().map((item) => dict.context.lookup(item) ?? item)
			: value === undefined
				? []
				: [value];
	};
	const filters = list("Filter");
	if (filters.at(-1) !== name("DCTDecode")) {
		return null;
	}
	if (filters.length === 1) {
		return { bytes: stream.getContents(), dict };
	}
	const around = dict.clone();
	around.set(name("Filter"), dict.context.obj(filters.slice(0, -1)));
	const alone = dict.clone();
	alone.set(name("Filter"), name("DCTDecode"));
	const own = list("DecodeParms")[filters.length - 1];
	if (own instanceof PDFDict) {
		alone.set(name("DecodeParms"), own);
	} else {
		alone.delete(name("DecodeParms"));
	}
	try {
		const packed = PDFRawStream.of(around, stream.getContents());
		return { bytes: decodePDFRawStream(packed).decode(), dict: alone };
	} catch {
		// Unreadable for other programs too.
		return null;
	}
}

/** The XML without the elements of this name, whatever their prefix is. */
export function withoutElements(xml: string, element: string): string {
	const opening = new RegExp(`<((?:[\\w.-]+:)?${element})(?=[\\s/>])`, "g");
	let result = "";
	let copied = 0;
	for (
		let match = opening.exec(xml);
		match !== null;
		match = opening.exec(xml)
	) {
		const tagEnd = xml.indexOf(">", match.index);
		const closing = `</${match[1]}`;
		let end = tagEnd < 0 ? -1 : tagEnd + 1;
		if (end > 0 && xml.charAt(tagEnd - 1) !== "/") {
			const close = xml.indexOf(closing, end);
			end = close < 0 ? -1 : xml.indexOf(">", close) + 1;
		}
		result += xml.slice(copied, match.index);
		if (end <= 0) {
			// Without an end: a damaged one, nothing readable follows.
			return result;
		}
		copied = end;
		opening.lastIndex = end;
	}
	return result + xml.slice(copied);
}

/** Removes the scripts, but nothing else, from a document without XFA. */
export function removeScripts(doc: PDFDocument): void {
	new Cleaning(doc).removeScripts();
}

/** Removes the hidden data from the document; tells what there was. */
export function cleanHiddenData(doc: PDFDocument): HiddenData {
	return new Cleaning(doc).run();
}
