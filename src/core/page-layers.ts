// Layers of a document (optional content, ISO 32000-1, 8.11). A layer can be
// switched off — an internal note, another language, a watermark for print. The
// list of layers and what is switched off is kept by the document, not by its
// pages, so a page copied without it would show everything (finding Z-041).
import {
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	type PDFObject,
	type PDFPage,
	PDFRef,
	PDFStream,
	PDFString,
} from "@cantoo/pdf-lib";
import { dictIn, pageResources } from "./text/fonts.ts";

const name = (text: string): PDFName => PDFName.of(text);

/** Nested conditions deeper than this are written only to confuse a reader. */
const MAX_DEPTH = 20;

const arrayIn = (dict: PDFDict | undefined, key: string): PDFArray | null => {
	const value = dict?.lookup(name(key));
	return value instanceof PDFArray ? value : null;
};

const refsIn = (array: PDFArray | null): PDFRef[] =>
	array?.asArray().filter((item) => item instanceof PDFRef) ?? [];

const nameIn = (dict: PDFDict | undefined, key: string): string | null => {
	const value = dict?.lookup(name(key));
	return value instanceof PDFName ? value.decodeText() : null;
};

/** The document's layers; true = switched on when the document is opened. */
function layerStates(doc: PDFDocument): Map<PDFRef, boolean> {
	const properties = dictIn(doc.catalog, "OCProperties");
	const settings = dictIn(properties, "D");
	const byDefault = nameIn(settings, "BaseState") !== "OFF";
	const states = new Map(
		refsIn(arrayIn(properties, "OCGs")).map((ref) => [ref, byDefault]),
	);
	for (const [key, on] of [
		["ON", true],
		["OFF", false],
	] as const) {
		for (const ref of refsIn(arrayIn(settings, key))) {
			if (states.has(ref)) {
				states.set(ref, on);
			}
		}
	}
	return states;
}

/** Tells what a reader doesn't show because its layer is switched off. */
export class Layers {
	private readonly doc: PDFDocument;
	/** Read only when a page has layers. */
	private visible: Map<PDFRef, boolean> | null = null;

	constructor(doc: PDFDocument) {
		this.doc = doc;
	}

	/**
	 * Is the content with this mark hidden? A mark is a layer, or a condition
	 * made of more of them. What can't be understood counts as visible, as in
	 * the viewer (pdf.js).
	 */
	isHidden(mark: PDFObject | undefined): boolean {
		const dict = this.doc.context.lookup(mark);
		if (!(dict instanceof PDFDict)) {
			return false;
		}
		const type = nameIn(dict, "Type");
		if (type === "OCG") {
			return !this.shows(mark);
		}
		if (type !== "OCMD") {
			return false;
		}
		const expression = arrayIn(dict, "VE");
		return !(expression === null
			? this.allows(dict)
			: this.evaluate(expression, 0));
	}

	private shows(layer: PDFObject | undefined): boolean {
		this.visible ??= this.readVisible();
		return layer instanceof PDFRef ? (this.visible.get(layer) ?? true) : true;
	}

	private readVisible(): Map<PDFRef, boolean> {
		const visible = layerStates(this.doc);
		for (const [ref, on] of visible) {
			const layer = this.doc.context.lookup(ref);
			const view =
				layer instanceof PDFDict
					? dictIn(dictIn(layer, "Usage"), "View")
					: undefined;
			visible.set(ref, on && nameIn(view, "ViewState") !== "OFF");
		}
		return visible;
	}

	/** A condition "any of the layers is on", "all are off"… */
	private allows(condition: PDFDict): boolean {
		const given = condition.get(name("OCGs"));
		const list = this.doc.context.lookup(given);
		const layers = list instanceof PDFArray ? refsIn(list) : [given];
		if (given === undefined || layers.length === 0) {
			return true;
		}
		const shown = layers.map((layer) => this.shows(layer));
		switch (nameIn(condition, "P")) {
			case "AllOn":
				return shown.every((on) => on);
			case "AnyOff":
				return shown.some((on) => !on);
			case "AllOff":
				return shown.every((on) => !on);
			default:
				return shown.some((on) => on);
		}
	}

	/** An expression [/And …], [/Or …] or [/Not …], also nested. */
	private evaluate(expression: PDFArray, depth: number): boolean {
		const [operator, ...rest] = expression.asArray();
		const values = rest.map((item) => {
			const inner = this.doc.context.lookup(item);
			return inner instanceof PDFArray
				? depth >= MAX_DEPTH || this.evaluate(inner, depth + 1)
				: this.shows(item);
		});
		if (!(operator instanceof PDFName) || values.length === 0) {
			return true;
		}
		switch (operator.decodeText()) {
			case "And":
				return values.every((on) => on);
			case "Or":
				return values.some((on) => on);
			case "Not":
				return values[0] === false;
			default:
				return true;
		}
	}
}

/** Layers the content of the pages belongs to, also inside nested objects. */
export function layersOn(
	doc: PDFDocument,
	pages: readonly PDFPage[],
): Set<PDFRef> {
	const layers = layerStates(doc);
	const found = new Set<PDFRef>();
	if (layers.size === 0) {
		return found;
	}
	const reached = new Set<PDFObject>();
	const pending: PDFObject[] = [];
	const addDict = (dict: PDFDict): void => {
		for (const [key, value] of dict.entries()) {
			// Not up to the group of pages and through it to all of them.
			if (key !== name("Parent") && key !== name("P")) {
				pending.push(value);
			}
		}
	};
	for (const page of pages) {
		reached.add(page.node);
		addDict(page.node);
		const resources = pageResources(page);
		if (resources !== undefined) {
			pending.push(resources);
		}
	}
	for (let item = pending.pop(); item !== undefined; item = pending.pop()) {
		if (item instanceof PDFRef && layers.has(item)) {
			found.add(item);
		}
		const object = doc.context.lookup(item);
		if (object === undefined || reached.has(object)) {
			continue;
		}
		reached.add(object);
		if (object instanceof PDFArray) {
			for (const part of object.asArray()) {
				pending.push(part);
			}
		} else if (object instanceof PDFStream) {
			addDict(object.dict);
		} else if (object instanceof PDFDict && !isPage(object)) {
			addDict(object);
		}
	}
	return found;
}

/** A link may lead to another page; its content isn't on this one. */
const isPage = (dict: PDFDict): boolean => nameIn(dict, "Type") === "Page";

/** Removes the layers from the document's list, with their settings. */
export function removeLayers(
	doc: PDFDocument,
	layers: ReadonlySet<PDFRef>,
): void {
	const properties = dictIn(doc.catalog, "OCProperties");
	if (properties === undefined || layers.size === 0) {
		return;
	}
	const { context } = doc;
	// A damaged list may go round in a circle.
	const visited = new Set<PDFDict>();
	const clean = (holder: PDFDict, depth: number): void => {
		if (visited.has(holder) || depth > MAX_DEPTH) {
			return;
		}
		visited.add(holder);
		for (const [key, value] of holder.entries()) {
			const inner = context.lookup(value);
			if (inner instanceof PDFArray) {
				holder.set(key, withoutLayers(inner, depth + 1));
			} else if (inner instanceof PDFDict) {
				clean(inner, depth + 1);
			}
		}
	};
	const withoutLayers = (list: PDFArray, depth: number): PDFArray => {
		const kept: PDFObject[] = [];
		for (const item of list.asArray()) {
			if (item instanceof PDFRef && layers.has(item)) {
				continue;
			}
			const inner = context.lookup(item);
			if (inner instanceof PDFArray && depth < MAX_DEPTH) {
				kept.push(withoutLayers(inner, depth + 1));
			} else {
				if (inner instanceof PDFDict) {
					clean(inner, depth + 1);
				}
				kept.push(item);
			}
		}
		return context.obj(kept);
	};
	clean(properties, 0);
	for (const layer of layers) {
		context.delete(layer);
	}
}

/**
 * Carries the settings of copied layers over to the document with the copied
 * pages, so that what was switched off stays switched off there. `copies` =
 * the copied objects and their references in `target`.
 */
export function carryLayers(
	source: PDFDocument,
	target: PDFDocument,
	copies: ReadonlyMap<PDFRef, PDFRef>,
): void {
	const states = [...layerStates(source)].flatMap(([ref, on]) => {
		const copy = copies.get(ref);
		return copy === undefined ? [] : [{ ref: copy, on }];
	});
	if (states.length === 0) {
		return;
	}
	const { context } = target;
	const subDict = (dict: PDFDict, key: string): PDFDict => {
		const existing = dictIn(dict, key);
		if (existing !== undefined) {
			return existing;
		}
		const created = context.obj({});
		dict.set(name(key), created);
		return created;
	};
	const add = (dict: PDFDict, key: string, items: PDFObject[]): void => {
		if (items.length > 0) {
			const list = arrayIn(dict, key)?.asArray() ?? [];
			dict.set(name(key), context.obj([...list, ...items]));
		}
	};
	/** The list with only the copied layers; null = none of them is in it. */
	const copyList = (list: PDFArray | null, depth = 0): PDFArray | null => {
		const items: PDFObject[] = [];
		let found = false;
		for (const item of list?.asArray() ?? []) {
			const copy = item instanceof PDFRef ? copies.get(item) : undefined;
			const value = source.context.lookup(item);
			if (copy !== undefined) {
				items.push(copy);
				found = true;
			} else if (value instanceof PDFArray && depth < MAX_DEPTH) {
				const inner = copyList(value, depth + 1);
				if (inner !== null) {
					items.push(inner);
					found = true;
				}
			} else if (value instanceof PDFString || value instanceof PDFHexString) {
				// A heading in the list of layers.
				items.push(value.clone());
			}
		}
		return found ? context.obj(items) : null;
	};

	const properties = subDict(target.catalog, "OCProperties");
	const settings = subDict(properties, "D");
	const original = dictIn(dictIn(source.catalog, "OCProperties"), "D");
	const refs = (on: boolean): PDFRef[] =>
		states.filter((state) => state.on === on).map(({ ref }) => ref);
	add(
		properties,
		"OCGs",
		states.map(({ ref }) => ref),
	);
	add(settings, "OFF", refs(false));
	if (nameIn(settings, "BaseState") === "OFF") {
		add(settings, "ON", refs(true));
	}
	for (const key of ["Order", "RBGroups", "Locked"]) {
		add(settings, key, copyList(arrayIn(original, key))?.asArray() ?? []);
	}
	// What is switched by itself on screen, in print or in export.
	for (const item of arrayIn(original, "AS")?.asArray() ?? []) {
		const rule = source.context.lookup(item);
		const layers =
			rule instanceof PDFDict ? copyList(arrayIn(rule, "OCGs")) : null;
		if (rule instanceof PDFDict && layers !== null) {
			const categories = arrayIn(rule, "Category")?.asArray() ?? [];
			add(settings, "AS", [
				context.obj({
					Event: nameIn(rule, "Event") ?? "View",
					OCGs: layers,
					Category: categories.filter((item) => item instanceof PDFName),
				}),
			]);
		}
	}
}
