// Writes the contents of a page anew with changes (spec 027). Every content and
// every nested object gets a new stream and a list of its own, only with what
// it draws, so nothing of the original stays reachable. Nested objects that come
// out the same (a footer on every page) are written once.
import {
	type PDFDict,
	type PDFDocument,
	PDFName,
	type PDFObject,
	type PDFPage,
	type PDFRef,
} from "@cantoo/pdf-lib";
import type {
	ContentUnit,
	DrawnUnit,
	PageUnits,
} from "../text/content-units.ts";
import { applyEdits, type Edit } from "../text/content-writer.ts";
import { dictIn } from "../text/fonts.ts";

const name = (text: string): PDFName => PDFName.of(text);

/** Changes of one content. */
export interface UnitChange {
	readonly edits: readonly Edit[];
	/** What the new operations use: kind of resource → name → object. */
	readonly resources?: ReadonlyMap<string, ReadonlyMap<string, PDFObject>>;
}

/** Lists with what is drawn; layers and notes aren't among them. */
const KEPT_KINDS = ["ExtGState", "ColorSpace", "Pattern", "Shading", "Font"];

/** What a nested object needs to be drawn; everything else is left out. */
const FORM_KEYS = ["Type", "Subtype", "FormType", "BBox", "Matrix", "Group"];

interface Written {
	readonly content: Uint8Array;
	readonly resources: PDFDict;
}

type Change = (drawn: DrawnUnit) => UnitChange;
type Units = ReadonlyMap<ContentUnit, DrawnUnit>;

export class Rebuilder {
	readonly #doc: PDFDocument;
	/** New nested objects by the original one and the lists they use. */
	readonly #forms = new Map<string, Array<Written & { ref: PDFRef }>>();

	constructor(doc: PDFDocument) {
		this.#doc = doc;
	}

	/** `change` says what to change in each content the page draws. */
	writePage(page: PDFPage, { units }: PageUnits, change: Change): void {
		const [top] = units;
		if (top === undefined) {
			return;
		}
		const byUnit = new Map(units.map((drawn) => [drawn.unit, drawn]));
		const { content, resources } = this.#write(top, byUnit, change);
		const { context } = this.#doc;
		page.node.set(
			name("Contents"),
			context.register(context.flateStream(content)),
		);
		page.node.set(name("Resources"), resources);
	}

	#write(drawn: DrawnUnit, units: Units, change: Change): Written {
		const { unit } = drawn;
		const { edits, resources: added } = change(drawn);
		const { context } = this.#doc;
		const originals = dictIn(unit.resources, "XObject");
		const objects = context.obj({});
		const names = new Map<PDFObject, string>();
		const calls = unit.operations.flatMap((operation, index): Edit[] => {
			const { operator, operands, start, end } = operation;
			if (operator !== "Do") {
				return [];
			}
			const [operand] = operands;
			const inner = drawn.drawn.get(index);
			let target: PDFObject | undefined;
			if (inner === "image") {
				target =
					operand?.kind === "name"
						? originals?.get(name(operand.value))
						: undefined;
			} else if (inner !== undefined) {
				const nested = units.get(inner);
				target =
					nested === undefined
						? undefined
						: this.#writeForm(nested, units, change);
			}
			if (target === undefined) {
				// Nothing a reader would show (a layer switched off).
				return [{ start, end, text: "" }];
			}
			const known = names.get(target) ?? `X${names.size}`;
			names.set(target, known);
			objects.set(name(known), target);
			return [{ start, end, text: `/${known} Do` }];
		});
		const resources = context.obj({});
		for (const kind of KEPT_KINDS) {
			const list = context.obj({});
			for (const [key, value] of dictIn(unit.resources, kind)?.entries() ??
				[]) {
				list.set(key, value);
			}
			for (const [key, value] of added?.get(kind) ?? []) {
				list.set(name(key), value);
			}
			if (list.keys().length > 0) {
				resources.set(name(kind), list);
			}
		}
		if (names.size > 0) {
			resources.set(name("XObject"), objects);
		}
		return {
			content: applyEdits(unit.content, [...edits, ...calls]),
			resources,
		};
	}

	#writeForm(
		drawn: DrawnUnit,
		units: Units,
		change: Change,
	): PDFRef | undefined {
		const { form } = drawn.unit;
		if (form === null) {
			return undefined;
		}
		const written = this.#write(drawn, units, change);
		const { content, resources } = written;
		const key = `${form.ref} ${resources}`;
		const versions = this.#forms.get(key) ?? [];
		this.#forms.set(key, versions);
		const same = versions.find((version) =>
			sameBytes(version.content, content),
		);
		if (same !== undefined) {
			return same.ref;
		}
		const { context } = this.#doc;
		const stream = context.flateStream(content);
		for (const kept of FORM_KEYS) {
			const value = form.stream.dict.get(name(kept));
			if (value !== undefined) {
				stream.dict.set(name(kept), value);
			}
		}
		stream.dict.set(name("Resources"), resources);
		const ref = context.register(stream);
		versions.push({ ...written, ref });
		return ref;
	}
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
	a.length === b.length && a.every((byte, i) => byte === b[i]);
