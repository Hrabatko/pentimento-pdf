// The colour group of hidden data (spec 028): the panel, the marks on the pages
// and the labels in the copy show the same data in the same colour.
import type { HiddenKind } from "./patterns.ts";

export type Tone = "person" | "company" | "data";

export const toneOf = (kind: HiddenKind): Tone =>
	kind === "person" || kind === "company" ? kind : "data";

/** Red, green and blue from 0 to 255. */
export type Rgb = readonly [number, number, number];

export interface LabelColors {
	readonly field: Rgb;
	readonly letters: Rgb;
}

/** Labels in the copy: a light field with dark letters of the same colour. */
export const LABEL_COLORS: Readonly<Record<Tone, LabelColors>> = {
	person: { field: [239, 234, 253], letters: [74, 54, 168] },
	company: { field: [223, 244, 236], letters: [11, 92, 70] },
	data: { field: [228, 240, 251], letters: [12, 79, 140] },
};
