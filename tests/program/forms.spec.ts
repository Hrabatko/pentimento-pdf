// Spec 026 in the desktop program: filling in a form in a real file. The
// security rules of the program must allow the fonts of the fields.
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expectOpened } from "../e2e/helpers.ts";
import { FILLABLE, fillableForm } from "../support/fillable-form.ts";
import { filePages } from "../support/walk-files.ts";
import { expectSameInWindows } from "../support/windows-reader.ts";
import {
	endProgram,
	launchProgram,
	type Program,
	tempFolder,
} from "./helpers.ts";
import { expect, test } from "./test.ts";

const NAME = "Přihláška.pdf";

let program: Program | null = null;
let folder: string;

test.beforeEach(async () => {
	folder = await tempFolder("formular");
});

test.afterEach(async () => {
	await endProgram(program);
	for (const path of [folder, program?.userData]) {
		if (path !== undefined) {
			await rm(path, { recursive: true, force: true });
		}
	}
	program = null;
});

test("vyplněný formulář se uloží do původního souboru a vypadá stejně (026)", async () => {
	const path = join(folder, NAME);
	const form = await fillableForm();
	await writeFile(path, await form.save({ updateFieldAppearances: false }));
	program = await launchProgram([path]);
	const { window } = program;
	await expectOpened(window, NAME, 2);
	const field = ({ label }: { label: string }) =>
		window.locator(".form-layer").getByLabel(label, { exact: true });
	await field(FILLABLE.name).click();
	await window.keyboard.type("Žluťoučký kůň");
	await window.keyboard.press("Enter");
	await field(FILLABLE.city).selectOption("Brno");
	await field(FILLABLE.consent).click();
	await window.keyboard.press("Control+S");
	await expect(window).toHaveTitle(`${NAME} – Pentimento PDF`);
	const saved = new Uint8Array(await readFile(path));
	const [first] = await filePages(saved);
	expect(first?.values).toMatchObject({
		jmeno: "Žluťoučký kůň",
		mesto: "Brno",
	});
	await expectSameInWindows(window, saved);
});
