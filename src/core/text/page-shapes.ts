// Shapes drawn on a page (ISO 32000-1, 8.5), only as far as they matter for
// lines of text: the area a reader clips the text to, vertical and horizontal
// lines between pieces of text — the borders of table cells — and small filled
// shapes, the bullets of lists.
import {
	apply,
	type Box,
	boxAround,
	type Matrix,
	visiblePart,
} from "./geometry.ts";

type Point = [number, number];

interface Subpath {
	readonly points: Point[];
	/** Curves have no vertical line; the points then only give the area. */
	curved: boolean;
}

const STROKES = new Set(["S", "s", "B", "B*", "b", "b*"]);
const FILLS = new Set(["f", "F", "f*", "B", "B*", "b", "b*"]);
const CLOSES = new Set(["s", "b", "b*"]);

/** A higher shape isn't a horizontal line but a background (in points). */
const MAX_LINE_HEIGHT = 3;

/** Sizes of bullets (in points) and how much their sides may differ. */
const DOT_SIZE = [1, 8] as const;
const DOT_RATIO = 1.6;

/** Follows path operators and collects lines in page coordinates. */
export class PathReader {
	/** Drawn lines and narrow shapes that are higher than wide. */
	readonly verticals: Box[] = [];
	/** The same for those that are wider than high. */
	readonly horizontals: Box[] = [];
	/** Small filled shapes about as wide as high. */
	readonly dots: Box[] = [];
	#subpaths: Subpath[] = [];
	#clips = false;

	/**
	 * Reads one operation. Returns the area of a finished clipping path (its
	 * bounding box); null = the clip doesn't change. `clip` = the area outside
	 * which nothing is drawn now; null = everything is.
	 */
	read(
		operator: string,
		n: readonly number[],
		ctm: Matrix,
		clip: Box | null = null,
	): Box | null {
		switch (operator) {
			case "m":
				this.#subpaths.push({ points: [], curved: false });
				this.#add(n, ctm);
				return null;
			case "l":
				this.#add(n, ctm);
				return null;
			case "c":
			case "v":
			case "y":
				this.#add(n, ctm, true);
				return null;
			case "h":
				this.#close();
				return null;
			case "re":
				this.#rectangle(n, ctm);
				return null;
			case "W":
			case "W*":
				this.#clips = true;
				return null;
			case "n":
				return this.#finish(operator, clip);
			default:
				return STROKES.has(operator) || FILLS.has(operator)
					? this.#finish(operator, clip)
					: null;
		}
	}

	#add(n: readonly number[], ctm: Matrix, curved = false): void {
		const subpath = this.#subpaths.at(-1);
		if (subpath === undefined || !n.every(Number.isFinite)) {
			return;
		}
		subpath.curved ||= curved;
		for (let i = 0; i + 1 < n.length; i += 2) {
			subpath.points.push(apply(ctm, n[i] ?? 0, n[i + 1] ?? 0));
		}
	}

	#close(): void {
		const points = this.#subpaths.at(-1)?.points;
		const first = points?.[0];
		if (points !== undefined && first !== undefined) {
			points.push(first);
		}
	}

	#rectangle(n: readonly number[], ctm: Matrix): void {
		const [x = 0, y = 0, width = 0, height = 0] = n;
		this.#subpaths.push({ points: [], curved: false });
		this.#add([x, y, x + width, y, x + width, y + height, x, y + height], ctm);
		this.#close();
	}

	#finish(operator: string, area: Box | null): Box | null {
		if (CLOSES.has(operator)) {
			this.#close();
		}
		const subpaths = this.#subpaths.filter(({ points }) => points.length > 0);
		const clip =
			this.#clips && subpaths.length > 0
				? boxAround(subpaths.flatMap(({ points }) => points))
				: null;
		for (const { points, curved } of subpaths) {
			if (FILLS.has(operator)) {
				this.#addDot(points, area);
			}
			if (curved) {
				continue;
			}
			if (STROKES.has(operator)) {
				for (const [i, point] of points.slice(1).entries()) {
					this.#addLine([points[i] ?? point, point], area);
				}
			}
			if (FILLS.has(operator)) {
				this.#addLine(points, area);
			}
		}
		this.#subpaths = [];
		this.#clips = false;
		return clip;
	}

	#addDot(points: readonly Point[], area: Box | null): void {
		const box = visiblePart(boxAround(points), area);
		if (box === null) {
			return;
		}
		const [width, height] = [box[2] - box[0], box[3] - box[1]];
		const [small, big] = [Math.min(width, height), Math.max(width, height)];
		if (small >= DOT_SIZE[0] && big <= DOT_SIZE[1] && big < DOT_RATIO * small) {
			this.dots.push(box);
		}
	}

	#addLine(points: readonly Point[], area: Box | null): void {
		const box = visiblePart(boxAround(points), area);
		if (box === null) {
			return;
		}
		const [width, height] = [box[2] - box[0], box[3] - box[1]];
		if (width < height) {
			this.verticals.push(box);
		} else if (width > 0 && height <= MAX_LINE_HEIGHT) {
			this.horizontals.push(box);
		}
	}
}

/** Is there a vertical line between x0 and x1 across the heights y0–y1? */
export type LineBetween = (
	x0: number,
	x1: number,
	y0: number,
	y1: number,
) => boolean;

/** Prepares the search; a page may have thousands of lines and pieces of text. */
export function lineBetween(verticals: readonly Box[]): LineBetween {
	const sorted = [...verticals].sort((a, b) => a[0] - b[0]);
	return (x0, x1, y0, y1) => {
		let low = 0;
		let high = sorted.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if ((sorted[middle]?.[0] ?? 0) < x0) {
				low = middle + 1;
			} else {
				high = middle;
			}
		}
		for (let i = low; i < sorted.length; i++) {
			const box = sorted[i];
			if (box === undefined || box[0] > x1) {
				return false;
			}
			if (box[2] <= x1 && box[1] <= y0 && box[3] >= y1) {
				return true;
			}
		}
		return false;
	};
}
