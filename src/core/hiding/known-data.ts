// Data with a clear shape the program proposes by itself (spec 027): birth
// numbers, company and tax numbers, bank accounts, phones and e-mails. Here are
// their check digits and all the ways the same data may be written.
import { comparable } from "./search-text.ts";

export const KNOWN_KINDS = [
	"birth-number",
	"company-id",
	"tax-id",
	"account",
	"phone",
	"email",
] as const;
export type KnownKind = (typeof KNOWN_KINDS)[number];

const digitsOf = (text: string): string => text.replace(/\D/g, "");

/** The digits multiplied by the weights, the last digit by the last weight. */
function weighted(digits: string, weights: readonly number[]): number {
	const shift = weights.length - digits.length;
	return [...digits].reduce(
		(sum, digit, i) => sum + Number(digit) * (weights[shift + i] ?? 0),
		0,
	);
}

/** Czech and Slovak company number (IČO), eight digits. */
export function isCompanyId(digits: string): boolean {
	const sum = weighted(digits.slice(0, 7), [8, 7, 6, 5, 4, 3, 2]);
	return (
		digits.length === 8 && (11 - (sum % 11)) % 10 === Number(digits.slice(7))
	);
}

/** The last year without the fourth digit after the slash. */
const LAST_SHORT = 53;
/** Added to the month: women, and also when the numbers of a day ran out. */
const MONTH_SHIFTS = [0, 50];
const LATER_SHIFTS = [20, 70];
const FIRST_LATER = 2004;

/** Czech and Slovak birth number: a real date and the check digit. */
export function isBirthNumber(digits: string): boolean {
	const [year, month, day] = [0, 2, 4].map((at) =>
		Number(digits.slice(at, at + 2)),
	);
	if (
		!/^\d{9,10}$/.test(digits) ||
		year === undefined ||
		month === undefined ||
		day === undefined
	) {
		return false;
	}
	const isShort = digits.length === 9;
	if (isShort && year > LAST_SHORT) {
		return false;
	}
	const born = year + (isShort || year > LAST_SHORT ? 1900 : 2000);
	const shifts =
		born >= FIRST_LATER ? [...MONTH_SHIFTS, ...LATER_SHIFTS] : MONTH_SHIFTS;
	if (!shifts.some((shift) => isDate(born, month - shift, day))) {
		return false;
	}
	// The rest of ten was written as 0 in older numbers.
	return (
		isShort ||
		(Number(digits.slice(0, 9)) % 11) % 10 === Number(digits.slice(9))
	);
}

/** Months are from 1. */
export const isDate = (year: number, month: number, day: number): boolean =>
	month >= 1 &&
	month <= 12 &&
	day >= 1 &&
	day <= new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Czech or Slovak tax number (DIČ, IČ DPH) without the letters. */
export function isTaxId(country: "cz" | "sk", digits: string): boolean {
	if (country === "sk") {
		return /^[1-9]\d[2-47-9]\d{7}$/.test(digits) && Number(digits) % 11 === 0;
	}
	if (digits.length === 8) {
		return !digits.startsWith("9") && isCompanyId(digits);
	}
	return isBirthNumber(digits) || isSpecialTaxId(digits);
}

/** Given to a person without a birth number: nine digits, the first one is 6. */
function isSpecialTaxId(digits: string): boolean {
	const sum = weighted(digits.slice(1, 8), [8, 7, 6, 5, 4, 3, 2]) % 11;
	return (
		/^6\d{8}$/.test(digits) &&
		(8 - ((10 - sum) % 11) + 10) % 10 === Number(digits.slice(8))
	);
}

const ACCOUNT_WEIGHTS = [6, 3, 7, 9, 10, 5, 8, 4, 2, 1];

/** Czech or Slovak account number; both parts have a check digit. */
export const isAccount = (prefix: string, number: string): boolean =>
	/^\d{0,6}$/.test(prefix) &&
	/^\d{2,10}$/.test(number) &&
	Number(number) > 9 &&
	weighted(prefix, ACCOUNT_WEIGHTS) % 11 === 0 &&
	weighted(number, ACCOUNT_WEIGHTS) % 11 === 0;

/** The rest after dividing by 97; letters count as 10–35. */
function rest97(text: string): number {
	let rest = 0;
	for (const char of text) {
		const value = Number.parseInt(char, 36);
		rest = (rest * (value > 9 ? 100 : 10) + value) % 97;
	}
	return rest;
}

/** International account number, written without spaces. */
export const isIban = (text: string): boolean =>
	/^[A-Z]{2}\d{2}[A-Z\d]{11,30}$/i.test(text) &&
	rest97(text.slice(4) + text.slice(0, 4)) === 1;

function ibanOf(country: "cz" | "sk", account: string): string {
	const check = 98 - rest97(`${account}${country}00`);
	return `${country}${String(check).padStart(2, "0")}${account}`;
}

/** Where the national part of a Czech or Slovak IBAN is divided. */
const NATIONAL_IBAN = /^(?:cz|sk)\d{2}(\d{4})(\d{6})(\d{10})$/;
const NATIONAL = /^(?:(\d{1,6})-)?(\d{2,16})\/(\d{4})$/;

function accountNotations(text: string, compared: string): string[] {
	const written = text.replace(/\s/g, "").replace(/\p{Pd}/gu, "-");
	const international = NATIONAL_IBAN.exec(compared);
	const national = NATIONAL.exec(written);
	const [bank, prefix, number] =
		international !== null
			? international.slice(1)
			: national !== null
				? [
						national[3],
						// Without the dash the last ten digits are the number.
						national[1] ?? national[2]?.slice(0, -10),
						national[2]?.slice(-10),
					]
				: [];
	if (bank === undefined || prefix === undefined || number === undefined) {
		return [compared];
	}
	const [shortPrefix, shortNumber] = [prefix, number].map((part) =>
		part.replace(/^0+/, ""),
	);
	const padded = number.padStart(10, "0");
	const long = prefix.padStart(6, "0") + padded;
	const parts = [
		long,
		`${shortPrefix}${shortNumber}`,
		`${shortPrefix}${padded}`,
	];
	return [
		...parts.map((part) => `${part}/${bank}`),
		ibanOf("cz", bank + long),
		ibanOf("sk", bank + long),
		// The bank may be written elsewhere.
		...parts.filter(({ length }) => length >= MIN_ACCOUNT),
	];
}

/** Fewer digits without the bank may be anything. */
export const MIN_ACCOUNT = 6;

/** The nine digits of a Czech or Slovak number, also after 0 or +420. */
const NATIONAL_PHONE = /^(?:(?:\+|00)?42[01]|0)?([1-9]\d{8})$/;

function phoneNotations(compared: string): string[] {
	const dialled = compared.replace(/[^\d+]/g, "");
	const [, national] = NATIONAL_PHONE.exec(dialled) ?? [];
	if (national !== undefined) {
		return [
			national,
			`0${national}`,
			...["420", "421"].flatMap((country) =>
				["+", "00", ""].map((before) => before + country + national),
			),
		];
	}
	const number = dialled.replace(/^(?:\+|00)/, "");
	return dialled === number ? [number] : [`+${number}`, `00${number}`, number];
}

/**
 * All the ways the data may be written, as the search compares them (without
 * spaces, dashes and dots). The first one is the same for the same data.
 */
export function notationsOf(kind: KnownKind, text: string): string[] {
	const compared = comparable(text);
	const digits = digitsOf(compared);
	const byKind = (): string[] => {
		switch (kind) {
			case "birth-number":
				return [`${digits.slice(0, 6)}/${digits.slice(6)}`, digits];
			case "company-id": {
				const short = digits.replace(/^0+/, "");
				return [digits.padStart(8, "0"), ...(short.length >= 6 ? [short] : [])];
			}
			case "tax-id":
				return compared.startsWith("cz")
					? [`cz${digits}`]
					: [`sk${digits}`, digits];
			case "account":
				return accountNotations(text, compared);
			case "phone":
				return phoneNotations(compared);
			case "email":
				return [];
		}
	};
	return [...new Set([...byKind(), compared])];
}
