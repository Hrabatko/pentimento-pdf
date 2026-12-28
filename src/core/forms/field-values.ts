// Values the user has filled into the fields of a form (spec 026).

export type FieldValue =
	| { readonly kind: "text"; readonly text: string }
	/** Chosen items by their export values, or the user's own text. */
	| { readonly kind: "choice"; readonly values: readonly string[] }
	/**
	 * A check box or a group of radio buttons: the box that is on, as pdf.js
	 * names it ("12R"), and its state (other boxes with it may go on too);
	 * null = none.
	 */
	| {
			readonly kind: "button";
			readonly chosen: { readonly id: string; readonly state: string } | null;
	  };

/** By the full name of the field: fields of one name share their value. */
export type FieldValues = ReadonlyMap<string, FieldValue>;

export const NO_VALUES: FieldValues = new Map();

/** Field flags /Ff (ISO 32000-1, 12.7.3 and 12.7.4). */
export const FIELD_FLAGS = {
	readOnly: 1 << 0,
	required: 1 << 1,
	multiline: 1 << 12,
	password: 1 << 13,
	radio: 1 << 15,
	pushButton: 1 << 16,
	combo: 1 << 17,
	edit: 1 << 18,
	fileSelect: 1 << 20,
	multiSelect: 1 << 21,
	comb: 1 << 24,
	/** Radio buttons of the same value are on together. */
	unison: 1 << 25,
} as const;

/** Is it one row of boxes, each for one character? */
export const isComb = (flags: number, maxLength: number): boolean =>
	(flags & FIELD_FLAGS.comb) !== 0 &&
	(flags &
		(FIELD_FLAGS.multiline | FIELD_FLAGS.password | FIELD_FLAGS.fileSelect)) ===
		0 &&
	maxLength > 0;
