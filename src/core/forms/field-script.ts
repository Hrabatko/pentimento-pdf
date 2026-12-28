// The fixed commands Acrobat writes into forms for ordinary calculations and
// number formats (spec 026). They are read as text; no script from a document
// ever runs. Anything that isn't exactly one such command is a script the app
// doesn't know.
import type { NumberFormat } from "./number-format.ts";

type Argument = string | number | boolean | readonly string[];

type Token =
	| { readonly kind: "text"; readonly text: string }
	| { readonly kind: "number"; readonly value: number }
	/** A name or a mark. */
	| { readonly kind: "sign"; readonly text: string };

interface Command {
	readonly name: string;
	readonly args: readonly Argument[];
}

const ESCAPES: Readonly<Record<string, string>> = {
	n: "\n",
	r: "\r",
	t: "\t",
};

const unescaped = (text: string): string =>
	text.replace(
		/\\(?:u([\da-f]{4})|x([\da-f]{2})|([\s\S]))/giu,
		(_, unicode?: string, byte?: string, char?: string) =>
			char === undefined
				? String.fromCharCode(Number.parseInt(unicode ?? byte ?? "", 16))
				: (ESCAPES[char] ?? char),
	);

const TOKEN =
	/\s*(?:"((?:[^"\\\r\n]|\\[\s\S])*)"|'((?:[^'\\\r\n]|\\[\s\S])*)'|([-+]?\d+(?:\.\d+)?)|(new\s+Array\s*\(|[A-Za-z_]\w*|[()[\],;]))/uy;

/** Strings, numbers and signs of the script; null = there is something else. */
function tokensOf(script: string): Token[] | null {
	const tokens: Token[] = [];
	const text = script.trim();
	TOKEN.lastIndex = 0;
	while (TOKEN.lastIndex < text.length) {
		const [, double, single, number, sign] = TOKEN.exec(text) ?? [];
		const quoted = double ?? single;
		if (quoted !== undefined) {
			tokens.push({ kind: "text", text: unescaped(quoted) });
		} else if (number !== undefined) {
			tokens.push({ kind: "number", value: Number(number) });
		} else if (sign !== undefined) {
			tokens.push({ kind: "sign", text: /^new\s/u.test(sign) ? "[" : sign });
		} else {
			return null;
		}
	}
	return tokens;
}

/** One call with ready values, e.g. `AFNumber_Format(2, 0, 0, 0, "", true);` */
export function commandIn(script: string): Command | null {
	const isSign = (token: Token | undefined, text: string): boolean =>
		token?.kind === "sign" && token.text === text;
	const [name, open, ...rest] = tokensOf(script) ?? [];
	while (isSign(rest.at(-1), ";")) {
		rest.pop();
	}
	if (name?.kind !== "sign" || !isSign(open, "(") || !isSign(rest.pop(), ")")) {
		return null;
	}
	const args: Argument[] = [];
	let list: string[] | null = null;
	let isValueNext = true;
	for (const token of rest) {
		if (list !== null && (isSign(token, "]") || isSign(token, ")"))) {
			args.push(list);
			list = null;
			isValueNext = false;
			continue;
		}
		if (isSign(token, ",") === isValueNext) {
			return null;
		}
		isValueNext = !isValueNext;
		if (!isValueNext) {
			if (list !== null) {
				if (token.kind !== "text") {
					return null;
				}
				list.push(token.text);
			} else if (token.kind !== "sign") {
				args.push(token.kind === "text" ? token.text : token.value);
			} else if (token.text === "true" || token.text === "false") {
				args.push(token.text === "true");
			} else if (token.text === "[") {
				list = [];
				isValueNext = true;
			} else {
				return null;
			}
		}
	}
	return list === null && (!isValueNext || args.length === 0)
		? { name: name.text, args }
		: null;
}

/** Marks between thousands and before decimals by Acrobat's number. */
const SEPARATORS = [
	[",", "."],
	["", "."],
	[".", ","],
	["", ","],
	["'", "."],
] as const;

const MAX_DECIMALS = 20;

/** The shape of numbers the script gives; null = it does something else. */
export function numberFormatIn(script: string): NumberFormat | null {
	const { name, args } = commandIn(script) ?? { name: "", args: [] };
	const isPercent = name === "AFPercent_Format";
	if (!isPercent && name !== "AFNumber_Format") {
		return null;
	}
	const [decimals, style, negative = 0, , currency = "", isFirst = false] =
		isPercent ? args.slice(0, 2) : args;
	const separators = SEPARATORS[Number(style)];
	if (
		typeof decimals !== "number" ||
		!Number.isInteger(decimals) ||
		decimals < 0 ||
		decimals > MAX_DECIMALS ||
		separators === undefined ||
		typeof currency !== "string"
	) {
		return null;
	}
	const [thousands, decimalMark] = separators;
	return {
		decimals,
		thousands,
		decimalMark,
		hasBrackets: negative === 2 || negative === 3,
		isRed: negative === 1 || negative === 3,
		currency,
		isCurrencyFirst: isFirst === true || isFirst === 1,
		isPercent,
	};
}

export type Operation = "SUM" | "PRD" | "AVG" | "MIN" | "MAX";

export interface Calculation {
	readonly operation: Operation;
	/** Names of fields; a name of a group means all fields in it. */
	readonly sources: readonly string[];
}

const OPERATIONS: readonly Operation[] = ["SUM", "PRD", "AVG", "MIN", "MAX"];

/** The calculation the script does; null = another one. */
export function calculationIn(script: string): Calculation | null {
	const { name, args } = commandIn(script) ?? { name: "", args: [] };
	const [wanted, fields] = args;
	const operation = OPERATIONS.find((known) => known === wanted);
	if (
		name !== "AFSimple_Calculate" ||
		operation === undefined ||
		args.length !== 2
	) {
		return null;
	}
	const sources =
		typeof fields === "string"
			? fields.split(",").map((source) => source.trim())
			: Array.isArray(fields)
				? fields.map(String)
				: [];
	return sources.length === 0 || sources.includes("")
		? null
		: { operation, sources };
}

/** Checks what is typed into a field with a number; the app does it itself. */
export const isNumberCheck = (script: string): boolean =>
	["AFNumber_Keystroke", "AFPercent_Keystroke"].includes(
		commandIn(script)?.name ?? "",
	);
