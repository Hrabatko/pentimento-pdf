// The copy of a document without personal data (spec 027): labels instead of
// the data on the pages and nothing else but the pages in the file. The copy is
// given out only after `checkCopy` has read it again.
import fontkit from "@cantoo/fontkit";
import type { PDFDocument } from "@cantoo/pdf-lib";
import { Layers } from "../page-layers.ts";
import { fail, type Result } from "../result.ts";
import type { Box } from "../text/geometry.ts";
import { type CopyReader, checkCopy, type HidingCopy } from "./check-copy.ts";
import { cleanDocument } from "./clean-document.ts";
import type { HiddenItem } from "./hide-data.ts";
import { type LabelStyle, LabelWriter } from "./label-writer.ts";
import { LABEL_FONT } from "./labels.ts";
import type { PageFlow } from "./page-flow.ts";
import { boxOfRange, type Found, type Place, textOf } from "./places.ts";
import {
	type HidingError,
	type HidingOptions,
	openForHiding,
	readPages,
} from "./read-pages.ts";
import { Rebuilder } from "./rebuild.ts";
import { labelWithData, TextCleaner } from "./text-cleaner.ts";

/** What to do on one page. */
export interface PagePlan {
	readonly hide: ReadonlyArray<Place<string>>;
	/** Places the user leaves visible. */
	readonly leave: readonly Found[];
}

export interface CopyOptions extends HidingOptions, CopyReader {}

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
	/** Where the texts left visible are. */
	const visible = new Map<number, readonly Box[]>();
	let copy: Uint8Array;
	try {
		const problem = await writeLabels(doc, items, plans, visible, options);
		if (problem !== null) {
			return fail(problem);
		}
		cleanDocument(doc, new TextCleaner(items));
		copy = await doc.save({
			addDefaultPage: false,
			updateFieldAppearances: false,
		});
	} catch {
		return fail({ kind: "save-failed" });
	}
	return checkCopy(copy, items, plans, visible, options);
}

async function writeLabels(
	doc: PDFDocument,
	items: readonly HiddenItem[],
	plans: ReadonlyMap<number, PagePlan>,
	visible: Map<number, readonly Box[]>,
	options: HidingOptions,
): Promise<HidingError | null> {
	const style = await labelStyle(doc, options);
	const labels = new Map(items.map(({ id, label }) => [id, label]));
	const layers = new Layers(doc);
	const rebuilder = new Rebuilder(doc);
	const inPicture: number[] = [];
	let isDifferent = false;
	const read = await readPages(doc, options, ({ index, page, units, flow }) => {
		const { hide, leave } = plans.get(index) ?? { hide: [], leave: [] };
		if ([...hide, ...leave].some((place) => !isStillThere(flow, place))) {
			isDifferent = true;
			return;
		}
		if (hide.some((place) => isInPicture(flow, place))) {
			inPicture.push(index);
			return;
		}
		visible.set(
			index,
			leave.flatMap(({ ranges }) =>
				ranges.map((range) => boxOfRange(flow, range)),
			),
		);
		const writer = new LabelWriter(flow, style);
		for (const { item, ranges, copies } of hide) {
			for (const each of [ranges, ...copies]) {
				writer.remove(each);
			}
			writer.cover(ranges, labels.get(item) ?? "");
		}
		rebuilder.writePage(page, units, (drawn) => writer.changeOf(drawn, layers));
	});
	if (!read.ok) {
		return read.error;
	}
	if (read.value.length > 0) {
		return { kind: "unreadable", pages: read.value };
	}
	if (isDifferent) {
		// The document was read differently than for the search.
		return { kind: "load-failed" };
	}
	if (inPicture.length > 0) {
		return { kind: "in-picture", pages: inPicture };
	}
	// The font becomes an ordinary object, so that unused parts can be removed.
	await doc.flush();
	return null;
}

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

/** The letters are in a picture; removing the recognised text isn't enough. */
const isInPicture = (
	{ scanned }: PageFlow,
	{ ranges, copies }: Place<string>,
): boolean =>
	[ranges, ...copies]
		.flat()
		.some(({ from, to }) => scanned.subarray(from, to).includes(1));
