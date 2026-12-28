// What a filled-in field looks like (spec 026): its background, border and the
// lines of its value. The same picture is painted on the screen and written into
// the file (write-fields.ts), so that the user sees what will be saved.
// Coordinates: points, the origin in the bottom left corner, y grows up; a
// turned field is laid out as if it weren't.
import type { FontStyle } from "../text/fonts.ts";
import type { Box, Matrix } from "../text/geometry.ts";
import { type NumberFormat, writtenNumber } from "./number-format.ts";

/** Red, green, blue from 0 to 1. */
export type Rgb = readonly [number, number, number];
export type Point = readonly [number, number];

export interface FieldBorder {
	readonly color: Rgb;
	readonly width: number;
	readonly style: "solid" | "dashed" | "beveled" | "inset" | "underline";
	readonly dash: readonly number[];
}

export type FieldLayout =
	| { readonly kind: "line" }
	| { readonly kind: "multiline" }
	/** Boxes for one character each. */
	| { readonly kind: "comb"; readonly cells: number }
	| { readonly kind: "list" };

/** How the form wants the field to look. */
export interface FieldLook {
	readonly width: number;
	readonly height: number;
	readonly layout: FieldLayout;
	readonly background: Rgb | null;
	readonly border: FieldBorder | null;
	readonly style: FontStyle;
	/** 0 = as large as fits. */
	readonly size: number;
	readonly color: Rgb;
	readonly align: "left" | "center" | "right";
}

export type FieldContent =
	/** A colour of its own have negative numbers of some forms. */
	| { readonly kind: "text"; readonly text: string; readonly color?: Rgb }
	/** A list that shows all its items. */
	| {
			readonly kind: "items";
			readonly items: readonly { text: string; chosen: boolean }[];
	  }
	/** A check box or a radio button. */
	| {
			readonly kind: "mark";
			readonly mark: "tick" | "dot";
			readonly isOn: boolean;
	  };

/** Widths of characters, as multiples of the font size. */
export interface FieldFont {
	has(char: string): boolean;
	width(text: string): number;
}

export interface FieldRow {
	readonly text: string;
	/** The start of its baseline. */
	readonly x: number;
	readonly y: number;
}

export interface FieldPicture {
	readonly width: number;
	readonly height: number;
	/** Filled shapes, then lines, then (inside `clip`) bands and the text. */
	readonly areas: readonly {
		readonly color: Rgb;
		readonly points: readonly Point[];
	}[];
	readonly lines: readonly {
		readonly color: Rgb;
		readonly width: number;
		readonly dash: readonly number[];
		readonly points: readonly Point[];
		readonly closed: boolean;
	}[];
	readonly clip: Box;
	/** Behind the chosen items of a list. */
	readonly bands: readonly Box[];
	readonly rows: readonly FieldRow[];
	readonly style: FontStyle;
	readonly size: number;
	readonly color: Rgb;
}

/** Acrobat's colour of a chosen item. */
export const BAND_COLOR: Rgb = [0.6, 0.757, 0.855];

/** Distance of the baselines and the first one from the top (× font size). */
export const LINE_HEIGHT = 1.2;
/** Where a browser puts it for Noto (ascent 1.069, descent 0.293). */
const FIRST_BASELINE = 0.988;
/** Room one line needs (× font size), so that accents and tails are seen. */
const LINE_ROOM = 1.35;
const CAPITAL = 0.714;

const MIN_SIZE = 4;
/** The largest size for several lines when the form leaves it open. */
const MAX_LINES_SIZE = 12;
const SIZE_STEP = 0.5;

export function padding({ border }: FieldLook): number {
	const width = border?.width ?? 0;
	const isRaised = border?.style === "beveled" || border?.style === "inset";
	return Math.max(2, (isRaised ? 3 : 2) * width);
}

const clamp = (value: number, min: number, max: number): number =>
	Math.max(min, Math.min(value, max));

/** Breaks one paragraph into rows no wider than `room` (× font size). */
function wrapParagraph(text: string, room: number, font: FieldFont): string[] {
	const rows: string[] = [];
	let row = "";
	for (const word of text.match(/\s+|\S+/gu) ?? []) {
		// Spaces at the end of a row hang over it, as in a browser.
		if (/^\s/u.test(word) || font.width(row + word) <= room) {
			row += word;
			continue;
		}
		if (row !== "") {
			rows.push(row);
			row = "";
		}
		// A word longer than the whole row is broken anywhere.
		for (const char of word) {
			if (row !== "" && font.width(row + char) > room) {
				rows.push(row);
				row = "";
			}
			row += char;
		}
	}
	return [...rows, row];
}

const paragraphs = (text: string): string[] =>
	text.replace(/\t/gu, " ").split(/\r\n?|\n/u);

function wrap(
	text: string,
	size: number,
	width: number,
	font: FieldFont,
): string[] {
	return paragraphs(text).flatMap((paragraph) =>
		wrapParagraph(paragraph, width / size, font),
	);
}

/** The font size of the text in the field. */
export function textSize(
	look: FieldLook,
	text: string,
	font: FieldFont,
): number {
	if (look.size > 0) {
		return look.size;
	}
	const pad = padding(look);
	const [width, height] = [look.width - 2 * pad, look.height - pad];
	if (look.layout.kind === "multiline" || look.layout.kind === "list") {
		let size = MAX_LINES_SIZE;
		const rows = (): number =>
			look.layout.kind === "list"
				? 1
				: wrap(text, size, Math.max(width, 1), font).length;
		while (
			size > MIN_SIZE &&
			(rows() * LINE_HEIGHT * size > height ||
				(look.layout.kind === "list" && size * LINE_ROOM > height))
		) {
			size -= SIZE_STEP;
		}
		return size;
	}
	const cell =
		look.layout.kind === "comb" ? look.width / look.layout.cells : null;
	const widest =
		cell === null
			? font.width(text)
			: Math.max(0, ...[...text].map((char) => font.width(char)));
	const byWidth =
		widest === 0 ? Number.POSITIVE_INFINITY : (cell ?? width) / widest;
	return Math.max(MIN_SIZE, Math.min(height / LINE_ROOM, byWidth));
}

function rowsOf(
	look: FieldLook,
	text: string,
	size: number,
	font: FieldFont,
): FieldRow[] {
	const pad = padding(look);
	const { width, height, layout } = look;
	const start = (row: string): number => {
		const free = width - 2 * pad - font.width(row.trimEnd()) * size;
		return look.align === "left" || free < 0
			? pad
			: pad + (look.align === "right" ? free : free / 2);
	};
	if (layout.kind === "multiline") {
		return wrap(text, size, Math.max(width - 2 * pad, 1), font)
			.map((row, i) => ({
				text: row,
				x: start(row),
				y: height - pad - (FIRST_BASELINE + i * LINE_HEIGHT) * size,
			}))
			.filter((row) => row.text.trim() !== "" && row.y + size > 0);
	}
	const line = paragraphs(text).join(" ");
	const y = (height - CAPITAL * size) / 2;
	if (layout.kind !== "comb") {
		return line.trim() === "" ? [] : [{ text: line, x: start(line), y }];
	}
	const cell = width / layout.cells;
	const chars = [...line].slice(0, layout.cells);
	const free = layout.cells - chars.length;
	const first =
		look.align === "left"
			? 0
			: look.align === "right"
				? free
				: Math.floor(free / 2);
	return chars
		.map((char, i) => ({
			text: char,
			x: (first + i + 0.5) * cell - (font.width(char) * size) / 2,
			y,
		}))
		.filter(({ text: char }) => char.trim() !== "");
}

/** How many items a list shows at once. */
export function itemsSeen(look: FieldLook, size: number): number {
	// The letters of the last one must fit in, not the gap below them.
	const room = look.height - 2 * padding(look) - size;
	return 1 + Math.max(0, Math.floor(room / (LINE_HEIGHT * size)));
}

/** The first item a list shows: the chosen one must be seen. */
export function firstItem(
	look: FieldLook,
	size: number,
	items: readonly { chosen: boolean }[],
): number {
	const seen = itemsSeen(look, size);
	const chosen = items.findIndex((item) => item.chosen);
	return clamp(chosen - seen + 1, 0, Math.max(0, items.length - seen));
}

function listRows(
	look: FieldLook,
	items: readonly { text: string; chosen: boolean }[],
	size: number,
): { rows: FieldRow[]; bands: Box[] } {
	const pad = padding(look);
	const first = firstItem(look, size, items);
	const step = LINE_HEIGHT * size;
	const rows: FieldRow[] = [];
	const bands: Box[] = [];
	for (const [i, item] of items.slice(first).entries()) {
		const top = look.height - pad - i * step;
		if (top <= pad) {
			break;
		}
		rows.push({ text: item.text, x: pad, y: top - FIRST_BASELINE * size });
		if (item.chosen) {
			const side = look.border?.width ?? 0;
			bands.push([side, top - step, look.width - side, top]);
		}
	}
	return { rows: rows.filter(({ text }) => text.trim() !== ""), bands };
}

const rectangle = (inset: number, width: number, height: number): Point[] => [
	[inset, inset],
	[width - inset, inset],
	[width - inset, height - inset],
	[inset, height - inset],
];

/** The two shaded edges that make the field look raised or pressed in. */
function edges(look: FieldLook, border: FieldBorder): FieldPicture["areas"] {
	const { width: w, height: h } = look;
	const [a, b] = [border.width, 2 * border.width];
	const [light, dark]: [Rgb, Rgb] =
		border.style === "beveled"
			? [
					[1, 1, 1],
					[0.75, 0.75, 0.75],
				]
			: [
					[0.5, 0.5, 0.5],
					[0.75, 0.75, 0.75],
				];
	return [
		{
			color: light,
			points: [
				[a, a],
				[a, h - a],
				[w - a, h - a],
				[w - b, h - b],
				[b, h - b],
				[b, b],
			],
		},
		{
			color: dark,
			points: [
				[w - a, h - a],
				[w - a, a],
				[a, a],
				[b, b],
				[w - b, b],
				[w - b, h - b],
			],
		},
	];
}

function frame(look: FieldLook): Pick<FieldPicture, "areas" | "lines"> {
	const { width: w, height: h, background, border, layout } = look;
	const areas = [
		...(background === null
			? []
			: [{ color: background, points: rectangle(0, w, h) }]),
		...(border?.style === "beveled" || border?.style === "inset"
			? edges(look, border)
			: []),
	];
	if (border === null) {
		return { areas, lines: [] };
	}
	const half = border.width / 2;
	const line = (points: readonly Point[], closed: boolean) => ({
		color: border.color,
		width: border.width,
		dash: border.style === "dashed" ? border.dash : [],
		points,
		closed,
	});
	const cells = layout.kind === "comb" ? layout.cells : 1;
	return {
		areas,
		lines: [
			border.style === "underline"
				? line(
						[
							[0, half],
							[w, half],
						],
						false,
					)
				: line(rectangle(half, w, h), true),
			...Array.from({ length: cells - 1 }, (_, i) =>
				line(
					[
						[((i + 1) * w) / cells, 0],
						[((i + 1) * w) / cells, h],
					],
					false,
				),
			),
		],
	};
}

/**
 * A box to tick, for forms without pictures of their own: a tick in a square or
 * a dot in a circle, as in Acrobat.
 */
export function markPicture(
	look: FieldLook,
	mark: "tick" | "dot",
	isOn: boolean,
): FieldPicture {
	const { width: w, height: h, background, border, color } = look;
	const size = Math.min(w, h);
	const at = (x: number, y: number): Point => [
		w / 2 + x * size,
		h / 2 + y * size,
	];
	const circle = (radius: number): Point[] =>
		Array.from({ length: 48 }, (_, i) =>
			at(
				radius * Math.cos((i * Math.PI) / 24),
				radius * Math.sin((i * Math.PI) / 24),
			),
		);
	const solid = { dash: [], closed: false };
	const around: Pick<FieldPicture, "areas" | "lines"> =
		mark === "tick"
			? frame({ ...look, layout: { kind: "line" } })
			: {
					areas:
						background === null
							? []
							: [{ color: background, points: circle(0.5) }],
					lines:
						border === null
							? []
							: [
									{
										color: border.color,
										width: border.width,
										dash: border.style === "dashed" ? border.dash : [],
										points: circle(0.5 - border.width / 2 / size),
										closed: true,
									},
								],
				};
	const tick = [at(-0.28, -0.02), at(-0.08, -0.24), at(0.3, 0.26)];
	return {
		width: w,
		height: h,
		areas: [
			...around.areas,
			...(isOn && mark === "dot" ? [{ color, points: circle(0.25) }] : []),
		],
		lines: [
			...around.lines,
			...(isOn && mark === "tick"
				? [{ ...solid, color, width: size / 10, points: tick }]
				: []),
		],
		clip: [0, 0, w, h],
		bands: [],
		rows: [],
		style: look.style,
		size: 1,
		color,
	};
}

/** A text, or a number in the shape the form gives it. */
export const textContent = (
	text: string,
	format: NumberFormat | null,
): FieldContent => ({
	kind: "text",
	...(format === null ? { text } : writtenNumber(text, format)),
});

/** The picture of a field with the value. */
export function pictureOf(
	look: FieldLook,
	content: FieldContent,
	font: FieldFont,
): FieldPicture {
	if (content.kind === "mark") {
		return markPicture(look, content.mark, content.isOn);
	}
	const size = textSize(
		look,
		content.kind === "text" ? content.text : "",
		font,
	);
	const inset = look.border?.width ?? 0;
	return {
		width: look.width,
		height: look.height,
		...frame(look),
		clip: [inset, inset, look.width - inset, look.height - inset],
		...(content.kind === "text"
			? { rows: rowsOf(look, content.text, size, font), bands: [] }
			: listRows(look, content.items, size)),
		style: look.style,
		size,
		color: (content.kind === "text" ? content.color : undefined) ?? look.color,
	};
}

/**
 * From the picture of a turned field to the page (or to its own box, when the
 * box starts at zero): the picture is laid out as if it weren't turned.
 */
export function turnedInto(
	turn: number,
	{ width, height }: Pick<FieldPicture, "width" | "height">,
	[left, bottom]: Box,
): Matrix {
	switch (turn) {
		case 90:
			return [0, 1, -1, 0, left + height, bottom];
		case 180:
			return [-1, 0, 0, -1, left + width, bottom + height];
		case 270:
			return [0, -1, 1, 0, left, bottom + width];
		default:
			return [1, 0, 0, 1, left, bottom];
	}
}

/**
 * The style of the font by its name in the form ("Helv", "TiBo"…): only the
 * bundled fonts are written, because those of forms often lack Czech letters.
 */
export function styleByName(fontName: string): FontStyle {
	// Acrobat's short names: Helvetica, Times or Courier and Bold, Italic…
	const [, family, variant = ""] =
		/^(He|Ti|Co)(Bo|It|Ob|BI|BO|Ro|lv|ur)$/u.exec(fontName) ?? [];
	return {
		serif:
			family === "Ti" ||
			(/Times|Serif|Georgia|Garamond|Cambria|Roman/iu.test(fontName) &&
				!/Sans/iu.test(fontName)),
		bold:
			["Bo", "BI", "BO"].includes(variant) ||
			/Bold|Black|Heavy/iu.test(fontName),
		italic:
			["It", "Ob", "BI", "BO"].includes(variant) ||
			/Italic|Oblique/iu.test(fontName),
	};
}
