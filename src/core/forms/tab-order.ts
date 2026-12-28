// The order in which the Tab key goes through the fields of a page (spec 026;
// ISO 32000-1, 12.5, entry /Tabs): by rows, by columns, by the structure of the
// document, or as the page lists them.
import {
	PDFArray,
	PDFDict,
	PDFName,
	type PDFObject,
	PDFRef,
} from "@cantoo/pdf-lib";
import type { Box } from "../text/geometry.ts";

export interface TabStop {
	readonly id: string;
	readonly ref: PDFRef;
	readonly box: Box;
}

/** The box as it is seen on the turned page: x goes right, y goes down. */
function seen([x0, y0, x1, y1]: Box, rotation: number): Box {
	switch (rotation) {
		case 90:
			return [y0, x0, y1, x1];
		case 180:
			return [-x1, y0, -x0, y1];
		case 270:
			return [-y1, -x1, -y0, -x0];
		default:
			return [x0, -y1, x1, -y0];
	}
}

/**
 * Fields beside each other form a row, even when they aren't level: the middle
 * of each lies between the edges of the first one.
 */
function byLines(
	stops: readonly TabStop[],
	rotation: number,
	along: "rows" | "columns",
): TabStop[] {
	/** The sides of the box along the lines and across them. */
	const sides = ([x0, y0, x1, y1]: Box) =>
		along === "rows"
			? { start: x0, near: y0, far: y1 }
			: { start: y0, near: x0, far: x1 };
	const placed = stops
		.map((stop) => {
			const { start, near, far } = sides(seen(stop.box, rotation));
			return { stop, start, far, middle: (near + far) / 2 };
		})
		.sort((a, b) => a.middle - b.middle);
	const lines: (typeof placed)[] = [];
	for (const item of placed) {
		const line = lines.at(-1);
		const first = line?.[0];
		if (line !== undefined && first !== undefined && item.middle < first.far) {
			line.push(item);
		} else {
			lines.push([item]);
		}
	}
	return lines.flatMap((line) =>
		line.sort((a, b) => a.start - b.start).map(({ stop }) => stop),
	);
}

/** Positions of the annotations in the structure of the document. */
export function structureOrder(catalog: PDFDict): Map<string, number> {
	const order = new Map<string, number>();
	const visited = new Set<PDFObject>();
	const pending: (PDFObject | undefined)[] = [
		catalog.get(PDFName.of("StructTreeRoot")),
	];
	while (pending.length > 0) {
		const item = catalog.context.lookup(pending.pop());
		if (item === undefined || visited.has(item)) {
			continue;
		}
		visited.add(item);
		if (item instanceof PDFDict) {
			const annotation = item.get(PDFName.of("Obj"));
			if (annotation instanceof PDFRef) {
				order.set(annotation.tag, order.size);
			}
			pending.push(item.get(PDFName.of("K")));
		} else if (item instanceof PDFArray) {
			// The first one is on top.
			pending.push(...[...item.asArray()].reverse());
		}
	}
	return order;
}

export function inTabOrder(
	stops: readonly TabStop[],
	order: PDFObject | undefined,
	rotation: number,
	structure: () => ReadonlyMap<string, number>,
): readonly TabStop[] {
	switch (order) {
		case PDFName.of("R"):
			return byLines(stops, rotation, "rows");
		case PDFName.of("C"):
			return byLines(stops, rotation, "columns");
		case PDFName.of("S"): {
			const places = structure();
			const place = ({ ref }: TabStop): number =>
				places.get(ref.tag) ?? Number.MAX_SAFE_INTEGER;
			return [...stops].sort((a, b) => place(a) - place(b));
		}
		default:
			return stops;
	}
}
