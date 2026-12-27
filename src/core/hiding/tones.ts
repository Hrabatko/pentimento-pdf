// The colour group of hidden data (spec 028): the panel, the marks on the pages
// and the labels in the copy show the same data in the same colour.
import type { HiddenKind } from "./patterns.ts";

export type Tone = "person" | "company" | "data";

export const toneOf = (kind: HiddenKind): Tone =>
	kind === "person" || kind === "company" ? kind : "data";
