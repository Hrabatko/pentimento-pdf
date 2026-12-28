// Ordinary calculations of a form done by the app itself (spec 026), with the
// results Acrobat gives: an empty field counts as zero.
import type { Operation } from "./field-script.ts";
import type { FieldValue, FieldValues } from "./field-values.ts";
import type { FormFacts } from "./form-facts.ts";
import { numberIn, plainNumber, readNumber } from "./number-format.ts";

const RESULTS: Readonly<
	Record<Operation, (numbers: readonly number[]) => number>
> = {
	SUM: (numbers) => numbers.reduce((sum, number) => sum + number, 0),
	PRD: (numbers) => numbers.reduce((product, number) => product * number, 1),
	AVG: (numbers) => RESULTS.SUM(numbers) / numbers.length,
	MIN: (numbers) => Math.min(...numbers),
	MAX: (numbers) => Math.max(...numbers),
};

/** The number a box stands for when it is on; most of them have none. */
export const stateNumber = (state: string): string => readNumber(state) ?? "";

function textOf(value: FieldValue): string {
	switch (value.kind) {
		case "text":
			return value.text;
		case "choice":
			return value.values[0] ?? "";
		case "button":
			return stateNumber(value.chosen?.state ?? "");
	}
}

/** Null = some of the texts isn't a number, so the result would be wrong. */
function resultOf(
	operation: Operation,
	texts: readonly string[],
): string | null {
	const numbers = texts.map((text) =>
		text.trim() === "" ? 0 : numberIn(text),
	);
	const known = numbers.filter((number) => number !== null);
	return known.length === numbers.length
		? plainNumber(RESULTS[operation](known))
		: null;
}

/** The calculated fields that get another value; `values` = filled in so far. */
export function recalculated(
	{ calculations, values: inFile }: FormFacts,
	values: FieldValues,
): FieldValues {
	const changed = new Map<string, FieldValue>();
	const current = (field: string): string => {
		const filled = changed.get(field) ?? values.get(field);
		return filled === undefined ? (inFile.get(field) ?? "") : textOf(filled);
	};
	for (const { name, operation, sources } of calculations) {
		const result = resultOf(operation, sources.map(current)) ?? "";
		const before = current(name);
		if (
			result !== before &&
			(result === "" || before === "" || Number(result) !== numberIn(before))
		) {
			changed.set(name, { kind: "text", text: result });
		}
	}
	return changed;
}

/** After the values have been written into the file. */
export const withValues = (form: FormFacts, values: FieldValues): FormFacts =>
	form.calculations.length === 0 || values.size === 0
		? form
		: {
				...form,
				values: new Map([
					...form.values,
					...[...values].map(([name, value]) => [name, textOf(value)] as const),
				]),
			};
