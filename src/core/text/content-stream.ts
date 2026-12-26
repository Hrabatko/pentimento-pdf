// Reading PDF page content (content stream) into operations with operands.
// Every operation remembers its exact byte position, so that rewriting text
// (006) can change only the affected operations and leave the rest of the page
// byte for byte the same. Per ISO 32000-1, sections 7.2 (syntax) and 8–9
// (content).

export type Operand =
	| { kind: "number"; value: number }
	| { kind: "name"; value: string }
	| { kind: "string"; bytes: Uint8Array }
	| { kind: "array"; items: Operand[] }
	| { kind: "dict"; entries: Map<string, Operand> }
	| { kind: "boolean"; value: boolean }
	| { kind: "null" };

export interface Operation {
	readonly operator: string;
	readonly operands: readonly Operand[];
	/** Byte position: from the first operand to the end of the operator. */
	readonly start: number;
	readonly end: number;
}

export class ContentSyntaxError extends Error {
	override name = "ContentSyntaxError";
}

const WHITESPACE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIMITERS = new Set([
	0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25,
]); // ( ) < > [ ] { } / %

/** Arrays and dictionaries nested deeper are refused; real files use a few levels. */
const MAX_NESTING = 100;

/** Operators of page content and their number of operands (ISO 32000-1, Annex A). */
const OPERAND_COUNTS: ReadonlyMap<string, number> = new Map(
	[
		"b B b* B* BI BT BX EMC ET EX f F f* h n q Q s S T* W W*",
		"BMC cs CS Do g G gs i j J M MP ri sh Tc Tj TJ TL Tr Ts Tw Tz w '",
		"BDC d d0 DP l m Td TD Tf",
		'rg RG "',
		"k K re v y",
		"",
		"c cm d1 Tm",
	].flatMap((operators, count) =>
		operators.split(" ").map((operator): [string, number] => [operator, count]),
	),
);
/** Colour operators take as many operands as the colour space has components. */
const COLOR_OPERATORS = new Set(["sc", "SC", "scn", "SCN"]);

/** How far past a possible end of an inline image the content is checked. */
const LOOKAHEAD_BYTES = 256;
const LOOKAHEAD_OPERATIONS = 3;

const isWhitespace = (byte: number | undefined): boolean =>
	byte !== undefined && WHITESPACE.has(byte);
/** A character of a word: two words next to each other need a space between. */
export const isRegular = (byte: number | undefined): boolean =>
	byte !== undefined &&
	!Number.isNaN(byte) &&
	!WHITESPACE.has(byte) &&
	!DELIMITERS.has(byte);

/** A known operator with as many operands as it takes. */
export const isKnownOperation = ({ operator, operands }: Operation): boolean =>
	COLOR_OPERATORS.has(operator)
		? operands.length > 0
		: OPERAND_COUNTS.get(operator) === operands.length;

/** Is it an operator a reader knows? Others are left out by readers. */
export const isKnownOperator = (operator: string): boolean =>
	COLOR_OPERATORS.has(operator) || OPERAND_COUNTS.has(operator);

export interface ParseOptions {
	/**
	 * Skip PostScript procedures {…}. They are allowed in a font's character
	 * table (CMap), never in page content.
	 */
	readonly skipProcedures?: boolean;
}

/**
 * Splits page content into operations. Unknown constructs throw
 * ContentSyntaxError — the caller then doesn't edit the page (better refuse
 * than damage the document).
 */
export function parseContentStream(
	bytes: Uint8Array,
	options: ParseOptions = {},
): Operation[] {
	return new Parser(bytes, options).parse();
}

class Parser {
	private position = 0;
	private nesting = 0;
	private readonly bytes: Uint8Array;
	private readonly options: ParseOptions;

	constructor(bytes: Uint8Array, options: ParseOptions = {}) {
		this.bytes = bytes;
		this.options = options;
	}

	parse(): Operation[] {
		const operations: Operation[] = [];
		for (;;) {
			const operation = this.readOperation();
			if (operation === null) {
				return operations;
			}
			if (operation.operator === "BI") {
				// Inline image: dictionary up to ID, then binary data up to EI.
				this.skipInlineImage();
				operations.push({ ...operation, end: this.position });
			} else {
				operations.push(operation);
			}
		}
	}

	/** The next operation with its operands; null at the end of the content. */
	private readOperation(): Operation | null {
		const operands: Operand[] = [];
		let start = -1;
		for (;;) {
			this.skipWhitespaceAndComments();
			if (this.position >= this.bytes.length) {
				if (operands.length > 0) {
					throw new ContentSyntaxError(
						"Obsah stránky končí operandem bez operátoru.",
					);
				}
				return null;
			}
			const tokenStart = this.position;
			const operand = this.readOperand();
			if (operand !== null) {
				if (start < 0) {
					start = tokenStart;
				}
				operands.push(operand);
				continue;
			}
			const operator = this.readKeyword();
			if (operator === "") {
				throw new ContentSyntaxError(
					`Nečekaný znak na pozici ${this.position}.`,
				);
			}
			return {
				operator,
				operands,
				start: start < 0 ? tokenStart : start,
				end: this.position,
			};
		}
	}

	private peek(offset = 0): number | undefined {
		return this.bytes[this.position + offset];
	}

	private skipWhitespaceAndComments(): void {
		for (;;) {
			this.skipToToken();
			if (!this.atProcedure()) {
				return;
			}
			this.skipProcedure();
		}
	}

	/** Whitespace and comments only; a procedure {…} stays to be read. */
	private skipToToken(): void {
		for (;;) {
			const byte = this.peek();
			if (isWhitespace(byte)) {
				this.position++;
			} else if (byte === 0x25) {
				this.skipComment();
			} else {
				return;
			}
		}
	}

	private atProcedure(): boolean {
		return this.peek() === 0x7b && this.options.skipProcedures === true;
	}

	/** % comment to the end of the line. */
	private skipComment(): void {
		while (
			this.position < this.bytes.length &&
			this.peek() !== 0x0a &&
			this.peek() !== 0x0d
		) {
			this.position++;
		}
	}

	/** {…} including nested ones; braces in strings and comments don't count. */
	private skipProcedure(): void {
		let depth = 0;
		do {
			const byte = this.peek();
			if (byte === undefined) {
				throw new ContentSyntaxError("Neukončený blok {…}.");
			}
			if (byte === 0x28) {
				this.readLiteralString();
			} else if (byte === 0x25) {
				this.skipComment();
			} else {
				depth += byte === 0x7b ? 1 : byte === 0x7d ? -1 : 0;
				this.position++;
			}
		} while (depth > 0);
	}

	/** An operand, or null when there is an operator at the position. */
	private readOperand(): Operand | null {
		const byte = this.peek();
		if (byte === undefined) {
			return null;
		}
		if (byte === 0x2f) {
			return { kind: "name", value: this.readName() };
		}
		if (byte === 0x28) {
			return { kind: "string", bytes: this.readLiteralString() };
		}
		if (byte === 0x3c) {
			if (this.peek(1) === 0x3c) {
				return this.nested(() => this.readDictionary());
			}
			return { kind: "string", bytes: this.readHexString() };
		}
		if (byte === 0x5b) {
			return this.nested(() => this.readArray());
		}
		if (
			byte === 0x2b ||
			byte === 0x2d ||
			byte === 0x2e ||
			(byte >= 0x30 && byte <= 0x39)
		) {
			return { kind: "number", value: this.readNumber() };
		}
		const start = this.position;
		const keyword = this.readKeyword();
		if (keyword === "true" || keyword === "false") {
			return { kind: "boolean", value: keyword === "true" };
		}
		if (keyword === "null") {
			return { kind: "null" };
		}
		this.position = start;
		return null;
	}

	/**
	 * Damaged content can nest arrays without end; the reading must refuse it,
	 * not run out of stack.
	 */
	private nested(read: () => Operand): Operand {
		if (this.nesting >= MAX_NESTING) {
			throw new ContentSyntaxError("Příliš mnoho úrovní zanoření.");
		}
		this.nesting++;
		const operand = read();
		this.nesting--;
		return operand;
	}

	private readKeyword(): string {
		const start = this.position;
		while (isRegular(this.peek())) {
			this.position++;
		}
		return latin1(this.bytes.subarray(start, this.position));
	}

	private readNumber(): number {
		const start = this.position;
		this.position++;
		while (isRegular(this.peek())) {
			this.position++;
		}
		const text = latin1(this.bytes.subarray(start, this.position));
		const value = Number(text);
		if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text) || !Number.isFinite(value)) {
			throw new ContentSyntaxError(`„${text}“ není číslo.`);
		}
		return value;
	}

	private readName(): string {
		this.position++; // /
		const start = this.position;
		while (isRegular(this.peek())) {
			this.position++;
		}
		const raw = latin1(this.bytes.subarray(start, this.position));
		return raw.replace(/#([0-9a-fA-F]{2})/g, (_, hex: string) =>
			String.fromCharCode(Number.parseInt(hex, 16)),
		);
	}

	private readLiteralString(): Uint8Array {
		this.position++; // (
		const out: number[] = [];
		let depth = 1;
		for (;;) {
			const byte = this.peek();
			if (byte === undefined) {
				throw new ContentSyntaxError("Neukončený řetězec.");
			}
			this.position++;
			if (byte === 0x5c) {
				this.readEscape(out);
			} else if (byte === 0x28) {
				depth++;
				out.push(byte);
			} else if (byte === 0x29) {
				depth--;
				if (depth === 0) {
					return Uint8Array.from(out);
				}
				out.push(byte);
			} else {
				out.push(byte);
			}
		}
	}

	private readEscape(out: number[]): void {
		const next = this.peek();
		if (next === undefined) {
			throw new ContentSyntaxError("Neukončený řetězec.");
		}
		this.position++;
		const simple: Record<number, number> = {
			110: 0x0a, // n
			114: 0x0d, // r
			116: 0x09, // t
			98: 0x08, // b
			102: 0x0c, // f
			40: 0x28,
			41: 0x29,
			92: 0x5c,
		};
		const mapped = simple[next];
		if (mapped !== undefined) {
			out.push(mapped);
		} else if (next >= 0x30 && next <= 0x37) {
			let value = next - 0x30;
			for (let i = 0; i < 2; i++) {
				const digit = this.peek();
				if (digit === undefined || digit < 0x30 || digit > 0x37) {
					break;
				}
				value = value * 8 + (digit - 0x30);
				this.position++;
			}
			out.push(value & 0xff);
		} else if (next === 0x0d) {
			// A line break after \ is ignored.
			if (this.peek() === 0x0a) {
				this.position++;
			}
		} else if (next !== 0x0a) {
			out.push(next);
		}
	}

	private readHexString(): Uint8Array {
		this.position++; // <
		const digits: number[] = [];
		for (;;) {
			const byte = this.peek();
			if (byte === undefined) {
				throw new ContentSyntaxError("Neukončený šestnáctkový řetězec.");
			}
			this.position++;
			if (byte === 0x3e) {
				break;
			}
			if (isWhitespace(byte)) {
				continue;
			}
			const value = Number.parseInt(String.fromCharCode(byte), 16);
			if (Number.isNaN(value)) {
				throw new ContentSyntaxError("Neplatný znak v šestnáctkovém řetězci.");
			}
			digits.push(value);
		}
		if (digits.length % 2 === 1) {
			digits.push(0);
		}
		const out = new Uint8Array(digits.length / 2);
		for (let i = 0; i < out.length; i++) {
			out[i] = ((digits[2 * i] ?? 0) << 4) | (digits[2 * i + 1] ?? 0);
		}
		return out;
	}

	private readArray(): Operand {
		this.position++; // [
		const items: Operand[] = [];
		for (;;) {
			this.skipWhitespaceAndComments();
			if (this.peek() === 0x5d) {
				this.position++;
				return { kind: "array", items };
			}
			const item = this.readOperand();
			if (item === null) {
				throw new ContentSyntaxError("Neplatná položka pole.");
			}
			items.push(item);
		}
	}

	private readDictionary(): Operand {
		this.position += 2; // <<
		const entries = new Map<string, Operand>();
		for (;;) {
			this.skipWhitespaceAndComments();
			if (this.peek() === 0x3e && this.peek(1) === 0x3e) {
				this.position += 2;
				return { kind: "dict", entries };
			}
			const key = this.readOperand();
			const value = this.readDictionaryValue();
			if (key?.kind !== "name" || value === null) {
				throw new ContentSyntaxError("Neplatný slovník.");
			}
			entries.set(key.value, value);
		}
	}

	/** A procedure {…} counts as a value, or the next key would be taken for it. */
	private readDictionaryValue(): Operand | null {
		this.skipToToken();
		if (this.atProcedure()) {
			this.skipProcedure();
			return { kind: "null" };
		}
		return this.readOperand();
	}

	/** After BI: skips the dictionary, ID and the image's binary data past EI. */
	private skipInlineImage(): void {
		const entries: Operand[] = [];
		for (;;) {
			this.skipWhitespaceAndComments();
			if (this.position >= this.bytes.length) {
				throw new ContentSyntaxError("Neukončený vložený obrázek.");
			}
			const start = this.position;
			const operand = this.readOperand();
			if (operand !== null) {
				entries.push(operand);
				continue;
			}
			this.position = start;
			const keyword = this.readKeyword();
			if (keyword === "ID") {
				break;
			}
			if (keyword === "") {
				throw new ContentSyntaxError("Neplatný vložený obrázek.");
			}
		}
		// One whitespace character separates ID from the data.
		this.position++;
		const end = this.imageEndByLength(entries) ?? this.findImageEnd();
		if (end === null) {
			throw new ContentSyntaxError("Vložený obrázek bez EI.");
		}
		this.position = end;
	}

	/** End of the image data by its stated length (/L, PDF 2.0), if it's right. */
	private imageEndByLength(entries: readonly Operand[]): number | null {
		const key = entries.findIndex(
			(entry, i) =>
				i % 2 === 0 &&
				entry.kind === "name" &&
				(entry.value === "L" || entry.value === "Length"),
		);
		const length = key < 0 ? undefined : entries[key + 1];
		if (length?.kind !== "number" || !(length.value >= 0)) {
			return null;
		}
		const end = this.position + length.value;
		// Some programs separate ID from the data by a two-character line break;
		// the standard allows one character, so that is tried first (the second
		// one can already belong to the data).
		const afterLineBreak =
			this.peek(-1) === 0x0d && this.peek() === 0x0a ? end + 1 : null;
		return (
			this.imageEndNear(end) ??
			(afterLineBreak === null ? null : this.imageEndNear(afterLineBreak))
		);
	}

	/** EI right at the position, or after a line break (up to two characters). */
	private imageEndNear(dataEnd: number): number | null {
		let position = dataEnd;
		for (let i = 0; i < 2 && isWhitespace(this.bytes[position]); i++) {
			position++;
		}
		return this.isImageEnd(position) ? position + 2 : null;
	}

	/** The first "EI" that really ends the image data (they can contain "EI" too). */
	private findImageEnd(): number | null {
		for (let i = this.position; i < this.bytes.length; i++) {
			if (this.isImageEnd(i)) {
				return i + 2;
			}
		}
		return null;
	}

	/**
	 * Is there an "EI" at the position, followed by valid page content? Readers
	 * (pdf.js) tell it from the same letters in the image data this way too.
	 */
	private isImageEnd(position: number): boolean {
		if (
			this.bytes[position] !== 0x45 ||
			this.bytes[position + 1] !== 0x49 ||
			isRegular(this.bytes[position + 2])
		) {
			return false;
		}
		const from = position + 2;
		const following = this.bytes.subarray(from, from + LOOKAHEAD_BYTES);
		const whole = from + LOOKAHEAD_BYTES >= this.bytes.length;
		return new Parser(following).looksLikeContent(whole);
	}

	/**
	 * Do the first few operations make sense? `whole` = the bytes reach the end
	 * of the content; otherwise the last operation may be cut off, and then the
	 * ones before it decide.
	 */
	private looksLikeContent(whole: boolean): boolean {
		for (let checked = 0; checked < LOOKAHEAD_OPERATIONS; checked++) {
			let operation: Operation | null;
			try {
				operation = this.readOperation();
			} catch (error) {
				if (error instanceof ContentSyntaxError) {
					return !whole && checked > 0 && this.position >= this.bytes.length;
				}
				throw error;
			}
			if (operation === null) {
				return whole || checked > 0;
			}
			if (!whole && this.position >= this.bytes.length) {
				return checked > 0;
			}
			if (!isKnownOperation(operation)) {
				return false;
			}
			if (operation.operator === "BI" || operation.operator === "BX") {
				// Another image, or a section where unknown operators are allowed.
				return true;
			}
		}
		return true;
	}
}

export function latin1(bytes: Uint8Array): string {
	let text = "";
	for (const byte of bytes) {
		text += String.fromCharCode(byte);
	}
	return text;
}

// --- Writing operations ------------------------------------------------------

/** A number in PDF notation: no exponent, at most `decimals` decimal places. */
function decimal(value: number, decimals: number): string {
	if (!Number.isFinite(value)) {
		return "0";
	}
	const text = value.toFixed(decimals).replace(/\.?0+$/, "");
	return text === "-0" ? "0" : text;
}

/** A number in PDF notation, at most 4 decimal places. */
export function formatNumber(value: number): string {
	return decimal(value, 4);
}

/** The same with 8 decimal places: for a place where other text continues. */
export function formatExact(value: number): string {
	return decimal(value, 8);
}

export function hexString(bytes: Uint8Array): string {
	let hex = "<";
	for (const byte of bytes) {
		hex += byte.toString(16).padStart(2, "0");
	}
	return `${hex}>`;
}

export function formatOperand(operand: Operand): string {
	switch (operand.kind) {
		case "number":
			return formatNumber(operand.value);
		case "name":
			return `/${escapeName(operand.value)}`;
		case "string":
			return hexString(operand.bytes);
		case "array":
			return `[${operand.items.map(formatOperand).join(" ")}]`;
		case "dict":
			return `<<${[...operand.entries]
				.map(([key, value]) => `/${escapeName(key)} ${formatOperand(value)}`)
				.join(" ")}>>`;
		case "boolean":
			return operand.value ? "true" : "false";
		case "null":
			return "null";
	}
}

function escapeName(name: string): string {
	let out = "";
	for (const char of name) {
		const code = char.charCodeAt(0);
		out +=
			code < 0x21 || code > 0x7e || DELIMITERS.has(code) || code === 0x23
				? `#${code.toString(16).padStart(2, "0")}`
				: char;
	}
	return out;
}

export function formatOperation(
	operator: string,
	operands: readonly Operand[],
): string {
	return [...operands.map(formatOperand), operator].join(" ");
}
