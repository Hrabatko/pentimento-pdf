// Numbers in the shape the form asks for (spec 026). The file holds a plain
// number ("1234.5") and its picture the written one ("1 234,50 Kč"), as Acrobat
// does it. Decimal digits are moved as text, so that no cent gets lost.

type Rgb = readonly [number, number, number];

export interface NumberFormat {
	readonly decimals: number;
	/** Between thousands; "" = nothing. */
	readonly thousands: "" | "," | "." | "'";
	readonly decimalMark: "." | ",";
	/** A negative number: a minus, brackets, or without a minus in red. */
	readonly hasBrackets: boolean;
	readonly isRed: boolean;
	/** Written as it is, also with its spaces. */
	readonly currency: string;
	readonly isCurrencyFirst: boolean;
	/** 0.25 is written as 25 %. */
	readonly isPercent: boolean;
}

const PLAIN = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/u;
const RED: Rgb = [1, 0, 0];

/** Moves the decimal point of a plain number without a sign to the right. */
function shift(plain: string, places: number): string {
	const [whole = "", fraction = ""] = plain.split(".");
	const digits =
		places >= 0
			? whole + fraction.padEnd(places, "0")
			: whole.padStart(1 - places, "0") + fraction;
	const point =
		places >= 0
			? whole.length + places
			: Math.max(whole.length, 1 - places) + places;
	const left = digits.slice(0, point).replace(/^0+(?=\d)/u, "") || "0";
	const right = digits.slice(point);
	return right === "" ? left : `${left}.${right}`;
}

/** Rounded half up; the point is `decimals` places from the right. */
function rounded(plain: string, decimals: number): string {
	const [whole = "0", fraction = ""] = shift(plain, decimals).split(".");
	const digits = BigInt(whole) + (/^[5-9]/u.test(fraction) ? 1n : 0n);
	return digits.toString().padStart(decimals + 1, "0");
}

/** "_" stands for the spaces and apostrophes between thousands. */
const GROUPS = /^\d{1,3}([_.,])\d{3}(?:\1\d{3})*$/u;

function plainFrom(body: string, format: NumberFormat | null): string | null {
	const last = Math.max(body.lastIndexOf(","), body.lastIndexOf("."));
	const mark = body.charAt(last);
	const isBetweenThousands =
		last < 0 ||
		body.indexOf(mark) !== last ||
		(mark === format?.thousands && /^\d{1,3}[.,]\d{3}$/u.test(body));
	const whole = isBetweenThousands ? body : body.slice(0, last);
	const fraction = isBetweenThousands ? "" : body.slice(last + 1);
	const isWhole =
		whole === "" ? fraction !== "" : /^\d+$/u.test(whole) || GROUPS.test(whole);
	if (!isWhole || !/^\d*$/u.test(fraction)) {
		return null;
	}
	const digits = whole.replace(/\D/gu, "").replace(/^0+(?=\d)/u, "") || "0";
	return fraction === "" ? digits : `${digits}.${fraction}`;
}

/**
 * The plain number in what the user has typed, whatever marks they use:
 * "1 234,50 Kč" and "1,234.50" → "1234.50". Null = it isn't a number.
 */
export function readNumber(
	text: string,
	format: NumberFormat | null = null,
): string | null {
	let body = text.replace(/[−–]/gu, "-").trim();
	const currency = format?.currency.trim() ?? "";
	if (currency !== "") {
		body = body.replace(currency, "").trim();
	}
	const isPercent = format?.isPercent === true && body.endsWith("%");
	if (isPercent) {
		body = body.slice(0, -1).trim();
	}
	const inBrackets = /^\((.*)\)$/u.exec(body)?.[1];
	const isNegative = inBrackets !== undefined || body.startsWith("-");
	const unsigned = (inBrackets ?? body.replace(/^[-+]/u, "")).trim();
	const plain = plainFrom(unsigned.replace(/[\s']/gu, "_"), format);
	if (plain === null) {
		return null;
	}
	const value = isPercent ? shift(plain, -2) : plain;
	return isNegative && /[1-9]/u.test(value) ? `-${value}` : value;
}

/**
 * The number in a text of a field without a format: "12 ks" → 12. Null = none
 * or more of them, so it isn't clear which one is meant.
 */
export function numberIn(text: string): number | null {
	const whole = readNumber(text);
	const found =
		whole === null ? text.match(/[-−]?\d(?:[\d\s.,']*\d)?/gu) : null;
	const plain =
		whole ?? (found?.length === 1 ? readNumber(found[0] ?? "") : null);
	return plain === null ? null : Number(plain);
}

/** A number as the file holds it; more than six decimals are noise. */
export function plainNumber(value: number): string {
	const text = value.toFixed(6).replace(/\.?0+$/u, "");
	return text === "-0" ? "0" : text;
}

/** The value of the field while it is being typed into. */
export const editedNumber = (plain: string, format: NumberFormat): string =>
	PLAIN.test(plain) ? plain.replace(".", format.decimalMark) : plain;

/** The value the way the form shows it; what isn't a number stays. */
export function writtenNumber(
	plain: string,
	format: NumberFormat,
): { readonly text: string; readonly color?: Rgb } {
	if (!PLAIN.test(plain)) {
		return { text: plain };
	}
	const { decimals, currency } = format;
	const digits = rounded(
		shift(plain.replace("-", ""), format.isPercent ? 2 : 0),
		decimals,
	);
	const point = digits.length - decimals;
	const whole = digits
		.slice(0, point)
		.replace(/\B(?=(?:\d{3})+$)/gu, format.thousands);
	const number =
		decimals === 0
			? whole
			: `${whole}${format.decimalMark}${digits.slice(point)}`;
	const isNegative = plain.startsWith("-") && /[1-9]/u.test(digits);
	const sign = isNegative && !format.hasBrackets && !format.isRed ? "-" : "";
	const text = format.isPercent
		? `${sign}${number}%`
		: format.isCurrencyFirst
			? `${currency}${number}`
			: `${number}${currency}`;
	const signed = format.isPercent ? text : `${sign}${text}`;
	return {
		text: isNegative && format.hasBrackets ? `(${signed})` : signed,
		...(isNegative && format.isRed ? { color: RED } : {}),
	};
}
