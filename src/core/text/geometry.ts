// Positions on a page: transformations and rectangles (ISO 32000-1, 8.3).

/** Matrix [a b c d e f]; a point (x, y) → (a·x + c·y + e, b·x + d·y + f). */
export type Matrix = readonly [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** m1 × m2 (m1 first, then m2 — as in PDF). */
export function multiply(m1: Matrix, m2: Matrix): Matrix {
	const [a1, b1, c1, d1, e1, f1] = m1;
	const [a2, b2, c2, d2, e2, f2] = m2;
	return [
		a1 * a2 + b1 * c2,
		a1 * b2 + b1 * d2,
		c1 * a2 + d1 * c2,
		c1 * b2 + d1 * d2,
		e1 * a2 + f1 * c2 + e2,
		e1 * b2 + f1 * d2 + f2,
	];
}

export function sameMatrix(a: Matrix, b: Matrix): boolean {
	return a.every((value, i) => Math.abs(value - (b[i] ?? Number.NaN)) < 1e-9);
}

export function toMatrix(n: readonly number[]): Matrix {
	return [n[0] ?? 1, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1, n[4] ?? 0, n[5] ?? 0];
}

export function apply(m: Matrix, x: number, y: number): [number, number] {
	return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** The opposite transformation; null = everything lies on one line. */
export function invert(m: Matrix): Matrix | null {
	const [a, b, c, d, e, f] = m;
	const size = a * d - b * c;
	return Math.abs(size) < 1e-12
		? null
		: [
				d / size,
				-b / size,
				-c / size,
				a / size,
				(c * f - d * e) / size,
				(b * e - a * f) / size,
			];
}

/** Rectangle [x0, y0, x1, y1]. */
export type Box = readonly [number, number, number, number];

/** The same rectangle, except for rounding (half a point at most)? */
export function sameBox(a: Box, b: Box): boolean {
	return a.every((value, i) => Math.abs(value - (b[i] ?? Number.NaN)) < 0.5);
}

/** The smallest rectangle around the points. */
export function boxAround(points: readonly (readonly [number, number])[]): Box {
	let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
	for (const [x, y] of points) {
		x0 = Math.min(x0, x);
		y0 = Math.min(y0, y);
		x1 = Math.max(x1, x);
		y1 = Math.max(y1, y);
	}
	return [x0, y0, x1, y1];
}

/** A rectangle after transformation (the smallest axis-aligned one containing it). */
export function boxOf(matrix: Matrix, [x0, y0, x1, y1]: Box): Box {
	return boxAround([
		apply(matrix, x0, y0),
		apply(matrix, x1, y0),
		apply(matrix, x0, y1),
		apply(matrix, x1, y1),
	]);
}

/** Intersection of two rectangles (null = unlimited). */
export function intersect(a: Box | null, b: Box | null): Box | null {
	if (a === null) {
		return b;
	}
	if (b === null) {
		return a;
	}
	return [
		Math.max(a[0], b[0]),
		Math.max(a[1], b[1]),
		Math.min(a[2], b[2]),
		Math.min(a[3], b[3]),
	];
}

/** The part of the rectangle inside the clip (null = everything); null = nothing. */
export function visiblePart(box: Box, clip: Box | null): Box | null {
	const part = intersect(box, clip) ?? box;
	return part[0] <= part[2] && part[1] <= part[3] ? part : null;
}

/** Sticking out by less than this can't be seen (in points). */
export const SEEN_OVERFLOW = 0.5;

/** How far the rectangle sticks out of the clip on its worst side. */
export function overflow(box: Box, clip: Box): number {
	return Math.max(
		clip[0] - box[0],
		clip[1] - box[1],
		box[2] - clip[2],
		box[3] - clip[3],
	);
}
