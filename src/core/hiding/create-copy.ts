// The copy of a document without personal data (spec 027): labels instead of
// the data on the pages and nothing else but the pages in the file. The copy is
// given out only after `checkCopy` has read it again.
import fontkit from "@cantoo/fontkit";
import type { PDFDocument } from "@cantoo/pdf-lib";
import { Layers } from "../page-layers.ts";
import { fail, ok, type Result } from "../result.ts";
import type { Box } from "../text/geometry.ts";
import { blackOut } from "./black-out.ts";
import {
	type CheckedPage,
	type CopyReader,
	checkCopy,
	type HidingCopy,
} from "./check-copy.ts";
import { cleanDocument } from "./clean-document.ts";
import { DataSearch } from "./data-search.ts";
import { type HiddenItem, placesOfItems } from "./hide-data.ts";
import { type Label, type LabelStyle, LabelWriter } from "./label-writer.ts";
import { LABEL_FONT } from "./labels.ts";
import type { PageFlow } from "./page-flow.ts";
import {
	intoPictures,
	type Recognise,
	readAsPictures,
} from "./page-picture.ts";
import type { PictureTool } from "./pictures.ts";
import {
	assignPlaces,
	boxOfRange,
	type Found,
	type Place,
	type Range,
	textOf,
} from "./places.ts";
import {
	type HidingError,
	type HidingOptions,
	type OpenedPage,
	openForHiding,
	readPages,
} from "./read-pages.ts";
import { Rebuilder } from "./rebuild.ts";
import { labelWithData, TextCleaner } from "./text-cleaner.ts";
import { toneOf } from "./tones.ts";
import { letterBoxes, rangesUnder } from "./under-black.ts";

/** What to do on one page. */
export interface PagePlan {
	readonly hide: ReadonlyArray<Place<string>>;
	/** Places the user leaves visible. */
	readonly leave: readonly Found[];
	/** Rectangles to be black, whatever is there (on the page). */
	readonly areas: readonly Box[];
}

export interface CopyOptions extends HidingOptions, CopyReader {
	readonly pictures: PictureTool;
	readonly recognise: Recognise;
}

/** The copy before it is checked, page by page. */
interface Draft {
	readonly pages: readonly CheckedPage[];
	/** Pages that must become pictures. */
	readonly intoPictures: readonly number[];
	/** Pages that already are ones: nothing else could be read in them. */
	readonly readAsPictures: readonly number[];
}

/** Makes the copy, checks it and reads its text. */
export async function createCopy(
	bytes: Uint8Array,
	items: readonly HiddenItem[],
	plans: ReadonlyMap<number, PagePlan>,
	options: CopyOptions,
): Promise<Result<HidingCopy, HidingError>> {
	const label = labelWithData(items);
	if (label !== null) {
		return fail({ kind: "label", label });
	}
	const opened = await openForHiding(bytes, options);
	if (!opened.ok) {
		return opened;
	}
	const doc = opened.value;
	let copy: Uint8Array;
	let draft: Draft;
	try {
		const written = await new CopyWriter(doc, items, plans, options).run();
		if (!written.ok) {
			return written;
		}
		draft = written.value;
		cleanDocument(
			doc,
			new TextCleaner(items),
			(page) => plans.get(page)?.areas ?? [],
		);
		copy = await doc.save({
			addDefaultPage: false,
			updateFieldAppearances: false,
		});
		if (draft.intoPictures.length > 0) {
			const drawn = await intoPictures(copy, draft.intoPictures, options);
			if (!drawn.ok) {
				return drawn;
			}
			copy = drawn.value;
		}
	} catch {
		return fail({ kind: "save-failed" });
	}
	const pictures = [...draft.intoPictures, ...draft.readAsPictures];
	return checkCopy(
		copy,
		items,
		draft.pages,
		pictures.toSorted((a, b) => a - b),
		options,
	);
}

/** Writes the pages of the copy. */
class CopyWriter {
	readonly #doc: PDFDocument;
	readonly #items: readonly HiddenItem[];
	readonly #plans: ReadonlyMap<number, PagePlan>;
	readonly #options: CopyOptions;
	readonly #labels: ReadonlyMap<string, Label>;
	readonly #layers: Layers;
	readonly #rebuilder: Rebuilder;
	readonly #pages: CheckedPage[] = [];
	readonly #intoPictures: number[] = [];
	/** The document was read differently than for the search. */
	#isDifferent = false;

	constructor(
		doc: PDFDocument,
		items: readonly HiddenItem[],
		plans: ReadonlyMap<number, PagePlan>,
		options: CopyOptions,
	) {
		this.#doc = doc;
		this.#items = items;
		this.#plans = plans;
		this.#options = options;
		this.#labels = new Map(
			items.map(({ id, kind, label }) => [
				id,
				{ text: label, tone: toneOf(kind) },
			]),
		);
		this.#layers = new Layers(doc);
		this.#rebuilder = new Rebuilder(doc);
	}

	async run(): Promise<Result<Draft, HidingError>> {
		const doc = this.#doc;
		const style = await labelStyle(doc, this.#options);
		const read = await readPages(doc, this.#options, async (page) => {
			const plan = this.#plans.get(page.index) ?? NOTHING;
			if (
				[...plan.hide, ...plan.leave].some(
					(place) => !isStillThere(page.flow, place),
				)
			) {
				this.#isDifferent = true;
			} else {
				await this.#write(page, plan, style);
			}
		});
		if (!read.ok) {
			return read;
		}
		if (this.#isDifferent) {
			return fail({ kind: "load-failed" });
		}
		const unreadable = read.value;
		if (unreadable.length > 0) {
			const error = await this.#writeUnreadable(unreadable);
			if (error !== null) {
				return fail(error);
			}
		}
		// The font becomes an ordinary object, so that unused parts can be removed.
		await doc.flush();
		return ok({
			pages: this.#pages,
			intoPictures: this.#intoPictures,
			readAsPictures: unreadable,
		});
	}

	/**
	 * Pages nothing could be searched in become pictures with recognised text;
	 * the data are looked up in it only now.
	 */
	async #writeUnreadable(
		pages: readonly number[],
	): Promise<HidingError | null> {
		const error = await readAsPictures(this.#doc, pages, this.#options);
		if (error !== null) {
			return error;
		}
		// The first font of the labels is finished now and can't get more letters.
		const style = await labelStyle(this.#doc, this.#options);
		const search = new DataSearch(this.#items);
		const read = await readPages(
			this.#doc,
			this.#options,
			(page) =>
				this.#write(
					page,
					{
						hide: assignPlaces(
							page.flow,
							placesOfItems(page.flow, search, this.#items),
						),
						leave: [],
						areas: this.#plans.get(page.index)?.areas ?? [],
					},
					style,
				),
			pages,
		);
		if (!read.ok) {
			return read.error;
		}
		return read.value.length > 0
			? { kind: "unreadable", pages: read.value }
			: null;
	}

	async #write(
		{ index, page, units, flow }: OpenedPage,
		{ hide, leave, areas }: PagePlan,
		style: LabelStyle,
	): Promise<void> {
		const writer = new LabelWriter(flow, style);
		const under = rangesUnder(flow, areas);
		writer.remove(under);
		const inPicture: Range[] = [];
		for (const { item, ranges, copies } of hide) {
			const all = [ranges, ...copies].flat();
			writer.remove(all);
			const scanned = all.filter((range) => isScanned(flow, range));
			inPicture.push(...scanned);
			writer.cover(
				ranges,
				this.#labels.get(item) ?? NO_LABEL,
				scanned.length > 0,
			);
		}
		const letters = letterBoxes(flow, inPicture);
		const black = [...letters, ...areas];
		const { pictures } = this.#options;
		const blackedOut = await blackOut(
			this.#doc,
			units,
			black,
			this.#layers,
			pictures,
		);
		if (blackedOut === null) {
			this.#intoPictures.push(index);
		}
		this.#rebuilder.writePage(
			page,
			units,
			(drawn) => writer.changeOf(drawn, this.#layers, blackedOut?.get(drawn)),
			writer.overlay(letters, areas),
		);
		const left = leave.filter(({ ranges }) => !areUnder(ranges, under));
		this.#pages[index] = {
			hide,
			leave: left,
			visible: left.flatMap(({ ranges }) =>
				ranges.map((range) => boxOfRange(flow, range)),
			),
			areas,
			black: blackedOut === null ? areas : black,
		};
	}
}

const NOTHING: PagePlan = { hide: [], leave: [], areas: [] };
const NO_LABEL: Label = { text: "", tone: "data" };

/** Is nothing left of the text? */
const areUnder = (ranges: readonly Range[], under: readonly Range[]): boolean =>
	ranges.every(({ from, to }) =>
		under.some((other) => other.from <= from && other.to >= to),
	);

async function labelStyle(
	doc: PDFDocument,
	{ loadFont }: HidingOptions,
): Promise<LabelStyle> {
	doc.registerFontkit(fontkit);
	return {
		font: await doc.embedFont(await loadFont(LABEL_FONT), { subset: true }),
		opaque: doc.context.register(
			doc.context.obj({
				Type: "ExtGState",
				ca: 1,
				CA: 1,
				BM: "Normal",
				SMask: "None",
			}),
		),
	};
}

const isStillThere = (flow: PageFlow, { ranges, text }: Found): boolean =>
	textOf(flow, ranges) === text;

/** A person sees the letters in a picture or a drawing. */
const isScanned = ({ scanned }: PageFlow, { from, to }: Range): boolean =>
	scanned.subarray(from, to).includes(1);
