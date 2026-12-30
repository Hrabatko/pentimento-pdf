// Checks of files saved during the random walk (walk.ts) against the model
// (walk-model.ts): pages, their order, rotation, texts and pictures, also in
// files with a password; nothing unused (e.g. an old text) stays hidden in them.
import { expect } from "@playwright/test";
import {
	AnnotationMode,
	getDocument,
	OPS,
} from "pdfjs-dist/legacy/build/pdf.mjs";
import { contentProblems } from "./sound-content.ts";
import { unusedInFile } from "./unused-in-file.ts";
import {
	type ModelPage,
	type ModelPages,
	type ModelProperties,
	type ModelValues,
	TICKED,
} from "./walk-model.ts";

/** What a page of a file has (read by pdf.js, with the password if given). */
interface FilePage {
	readonly width: number;
	readonly height: number;
	readonly rotation: number;
	readonly text: string;
	readonly images: number;
	/** Fields of the form with their values. */
	readonly values: ModelValues;
}

/** The fields the page of the model has in a file, with their values. */
const valuesOn = (page: ModelPage, values: ModelValues): ModelValues =>
	Object.fromEntries(
		(page.fields ?? []).map(({ name }) => [name, values[name] ?? ""]),
	);

const PICTURES = new Set<number>([
	OPS.paintImageXObject,
	OPS.paintInlineImageXObject,
	OPS.paintImageXObjectRepeat,
]);

/** The pages of a file; an error when it doesn't open with the password. */
export async function filePages(
	bytes: Uint8Array,
	password: string | null = null,
): Promise<FilePage[]> {
	const data = new Uint8Array(bytes);
	const task = getDocument(password === null ? { data } : { data, password });
	try {
		const pdf = await task.promise;
		const pages: FilePage[] = [];
		for (let number = 1; number <= pdf.numPages; number++) {
			const page = await pdf.getPage(number);
			const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
			const content = await page.getTextContent();
			const operators = await page.getOperatorList({
				// Without the looks of fields.
				annotationMode: AnnotationMode.DISABLE,
			});
			const fields = (await page.getAnnotations()).filter(
				(item) => item.subtype === "Widget",
			);
			pages.push({
				width: Math.round(x1 - x0),
				height: Math.round(y1 - y0),
				rotation: page.rotate,
				text: content.items
					.map((item) => ("str" in item ? item.str : ""))
					.join(" "),
				images: operators.fnArray.filter((op) => PICTURES.has(op)).length,
				values: Object.fromEntries(
					fields.map((item) => [
						item.fieldName,
						item.checkBox === true
							? item.fieldValue === item.exportValue
								? TICKED
								: ""
							: [item.fieldValue ?? ""].flat().join(", "),
					]),
				),
			});
		}
		return pages;
	} finally {
		await task.destroy();
	}
}

/** What the file says about itself (021). */
async function fileProperties(
	bytes: Uint8Array,
	password: string | null,
): Promise<ModelProperties> {
	const data = new Uint8Array(bytes);
	const task = getDocument(password === null ? { data } : { data, password });
	try {
		const { info } = await (await task.promise).getMetadata();
		const items = info as Readonly<Record<string, unknown>>;
		return {
			title: typeof items["Title"] === "string" ? items["Title"] : null,
			producer: items["Producer"] !== undefined,
		};
	} finally {
		await task.destroy();
	}
}

const sortedLetters = (text: string): string =>
	[...text.replace(/\s/g, "")].sort().join("");

/**
 * The saved file has exactly the pages, texts and pictures of the model, and
 * opens only with its password. It says about itself only what it should (021).
 */
export async function expectFile(
	bytes: Uint8Array,
	pages: ModelPages,
	password: string | null,
	properties: ModelProperties,
	formValues: ModelValues,
): Promise<void> {
	if (password !== null) {
		await expect(filePages(bytes), "soubor bez hesla").rejects.toThrow();
	}
	const found = await filePages(bytes, password);
	expect(
		await contentProblems(bytes, password),
		"příkazy, které by přísná čtečka odmítla",
	).toEqual([]);
	expect(await fileProperties(bytes, password), "vlastnosti souboru").toEqual(
		properties,
	);
	// Not in files with a password: pdf-lib loads them without the /Info and
	// /Encrypt references in the trailer, so those would look unused. Unused
	// objects are removed before encrypting, the same way as without a password.
	if (password === null) {
		expect(await unusedInFile(bytes), "nepoužité objekty v souboru").toEqual(
			[],
		);
	}
	expect(
		found.map(({ width, height, rotation, images, values }) => ({
			width,
			height,
			rotation,
			images,
			values,
		})),
		"stránky v souboru",
	).toEqual(
		pages.map((page) => ({
			width: Math.round(page.width),
			height: Math.round(page.height),
			rotation: page.rotation,
			images: page.images,
			values: valuesOn(page, formValues),
		})),
	);
	pages.forEach((page, index) => {
		const lines = [
			...page.texts.flatMap((text) => text.lines),
			...(page.paragraph === undefined ? [] : [page.paragraph]),
		];
		const text = found[index]?.text ?? "";
		// Recognition (008) also adds words the model doesn't know.
		if (page.recognized === undefined) {
			expect(
				sortedLetters(text),
				`text strany ${index + 1} v souboru: „${text}“`,
			).toEqual(sortedLetters(lines.join("")));
		}
		for (const line of [...lines, page.recognized?.word ?? ""]) {
			expect(text.replace(/\s/g, "")).toContain(line.replace(/\s/g, ""));
		}
	});
}
