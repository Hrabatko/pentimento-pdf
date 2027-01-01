// Filling in forms (spec 026): puts the controls of the fields over the pages
// and hands the confirmed values to the editor. Nothing has to be turned on.
//
// The controls lie in a layer of their own above the viewer, not in the pages:
// pdf.js empties a page whenever it draws it again, and the field the user is
// just typing into would lose the focus.
//
// Scripts of the form never run: the ordinary calculations are done by the core
// (calculations.ts), a button only says why it does nothing.
import type { PageViewport, PDFDocumentProxy } from "pdfjs-dist";
import { missingCharacters } from "../../core/forms/field-font.ts";
import type { FieldValue, FieldValues } from "../../core/forms/field-values.ts";
import type { FormFacts } from "../../core/forms/form-facts.ts";
import { readNumber } from "../../core/forms/number-format.ts";
import {
	contentWith,
	isAction,
	originalValue,
	type ShownAction,
	type ShownField,
} from "../../core/forms/shown-field.ts";
import { type Message, message } from "../../core/i18n/index.ts";
import type { Box } from "../../core/text/geometry.ts";
import { hasForm } from "../annotation-data.ts";
import { screenBox } from "../change-highlight.ts";
import type { ClickPoint } from "../page-point.ts";
import type { PdfView } from "../pdf-view.ts";
import {
	actionControl,
	type FieldControl,
	fieldControl,
} from "./field-control.ts";
import { paintedContent, paintField, screenFont } from "./field-paint.ts";
import { fill, filledValue, formOn, setCaptions } from "./filled-fields.ts";

/** A value for the document. */
export interface FilledField {
	readonly pageIndex: number;
	readonly box: Box;
	readonly name: string;
	readonly value: FieldValue;
	/** The user is still in the same field: the same step of Undo. */
	readonly again: boolean;
	/** Can the value be written? Reports the reason when it can't. */
	accept(): Promise<boolean>;
	/** false = an earlier edit has meanwhile replaced the document on the screen. */
	isShown(): boolean;
}

export interface FormDeps {
	readonly view: PdfView;
	readonly container: HTMLElement;
	/** The document has been closed. */
	readonly closed: AbortSignal;
	/** Of the document as it is now; null = it can't be edited. */
	form(): FormFacts | null;
	/**
	 * Puts the value into the document and returns the values calculated from
	 * it; null = it wasn't accepted.
	 */
	fill(field: FilledField): Promise<FieldValues | null>;
	/** Does the click belong to something placed over the form? */
	isTaken(event: ClickPoint): Promise<boolean>;
	/** The pages look different now. */
	onFilled(pages: readonly number[]): void;
	/** The shown document has fields, or not. */
	onForm(hasFields: boolean): void;
	showMessage(text: Message, kind: "error" | "info"): void;
}

interface Placed<Field extends ShownField | ShownAction> {
	readonly pageIndex: number;
	readonly field: Field;
	readonly box: HTMLElement;
	/** Null = nothing can be filled in. */
	readonly control: FieldControl | null;
	/** Where the Tab key stops; null = it doesn't. */
	readonly stop: HTMLElement | null;
	/** The value painted over the page; null = the page shows it. */
	picture: HTMLCanvasElement | null;
	/** The page still shows the old value under the new one. */
	isCovering: boolean;
}

type PlacedField = Placed<ShownField>;
type PlacedAny = Placed<ShownField | ShownAction>;

interface PageFields {
	readonly element: HTMLElement;
	readonly fields: readonly PlacedField[];
	/** Also buttons and places to sign. */
	readonly all: readonly PlacedAny[];
}

/** Boxes to tick; there is no text in them to select. */
const MARKS = '[type="checkbox"], [type="radio"]';

/** Larger pictures of fields aren't worth the memory (px). */
const MAX_PICTURE = 4096;

/** Screen pixels per point of the page. */
const unitOf = ({ transform: [a = 1, b = 0] }: PageViewport): number =>
	Math.hypot(a, b);

/** Does the page show anything in the field a new value would lie over? */
const isSeen = (field: ShownField): boolean =>
	field.kind === "text"
		? field.text !== ""
		: field.kind === "choice" && (field.isList || field.values.length > 0);

const isFilled = (
	pdf: PDFDocumentProxy,
	field: ShownField | ShownAction,
): boolean => !isAction(field) && filledValue(pdf, field) !== undefined;

/** A number the way the file holds it; null = the field takes only numbers. */
function plainValue(field: ShownField, value: FieldValue): FieldValue | null {
	if (field.kind !== "text" || field.format === null || value.kind !== "text") {
		return value;
	}
	const text =
		value.text.trim() === "" ? "" : readNumber(value.text, field.format);
	return text === null ? null : { kind: "text", text };
}

/** What must be possible to write with the font of the field. */
function textIn(field: ShownField, value: FieldValue): string {
	const content = contentWith(field, value);
	return content?.kind === "text"
		? content.text
		: value.kind === "choice"
			? value.values.join("")
			: "";
}

/** Lays the box over the field; the sizes follow the zoom by themselves. */
function placeField(
	{ box: area, turn }: ShownField | ShownAction,
	box: HTMLElement,
	viewport: PageViewport,
): void {
	const unit = unitOf(viewport);
	const scaled = (size: number): string =>
		`calc(var(--unit) * ${size / unit}px)`;
	const { left, top, width, height } = screenBox(viewport, area);
	Object.assign(box.style, {
		left: scaled(left),
		top: scaled(top),
		width: scaled(width),
		height: scaled(height),
	});
	const seenTurn = (((viewport.rotation - turn) % 360) + 360) % 360;
	const [along, across] =
		seenTurn % 180 === 0 ? [width, height] : [height, width];
	box.style.setProperty("--along", scaled(along));
	box.style.setProperty("--across", scaled(across));
	box.style.setProperty("--turn", `${seenTurn}deg`);
}

export class FormMode {
	readonly #deps: FormDeps;
	readonly #layer = document.createElement("div");
	#pdf: PDFDocumentProxy | null = null;
	readonly #pages = new Map<number, PageFields>();
	#isPlacing = false;

	constructor(deps: FormDeps) {
		this.#deps = deps;
		this.#layer.className = "form-layer";
		// The pages move with the window, the panels and the zoom.
		const observer = new ResizeObserver(() => this.#placeSoon());
		for (const element of [deps.container, ...deps.container.children]) {
			observer.observe(element);
		}
		deps.closed.addEventListener("abort", () => observer.disconnect());
		this.#layer.addEventListener("keydown", (event) => {
			const from = this.#placedAt(event.target);
			if (
				event.key === "Tab" &&
				!(event.ctrlKey || event.altKey || event.metaKey) &&
				from !== null
			) {
				event.preventDefault();
				void this.#goOn(from, event.shiftKey ? -1 : 1);
			}
		});
		this.#layer.addEventListener("focusin", (event) => {
			const from = this.#placedAt(event.target);
			if (from !== null) {
				this.#readAround(from.pageIndex);
			}
		});
		deps.container.append(this.#layer);
		this.setEditable(false);
	}

	/** Text typed into a field that isn't in the document yet. */
	get hasTypedText(): boolean {
		return this.#controls().some((control) => control.hasChange());
	}

	/** Confirms the field the user is in, like a click elsewhere. */
	finishTyping(): void {
		for (const control of this.#controls()) {
			control.confirm();
		}
	}

	/** Is it a field with nothing typed? Undo then means the document. */
	isUntouched(target: EventTarget | null): boolean {
		return (
			target instanceof Node &&
			this.#layer.contains(target) &&
			!this.hasTypedText
		);
	}

	/** Shows where to write by a light colour (only on the screen). */
	setHighlighted(isHighlighted: boolean): void {
		this.#layer.classList.toggle("is-highlighted", isHighlighted);
	}

	/** Can the shown document be edited? Only then the fields can be filled in. */
	setEditable(isEditable: boolean): void {
		this.#layer.inert = !isEditable;
		this.#layer.classList.toggle("is-editable", isEditable);
	}

	/** The texts of the buttons are known only after the page is drawn. */
	formKnown({ captions }: FormFacts): void {
		if (this.#pdf !== null) {
			setCaptions(this.#pdf, captions);
		}
		for (const { all } of this.#pages.values()) {
			for (const placed of all) {
				if (placed.field.kind === "push") {
					void this.#paint(placed);
				}
			}
		}
	}

	/** Another document, or another state of it, is in the viewer. */
	documentLoaded(): void {
		// Typed while an earlier edit was being finished (random walk 513026034).
		this.finishTyping();
		const hadFocus = this.#layer.contains(document.activeElement);
		this.#pages.clear();
		this.#layer.replaceChildren();
		this.setEditable(false);
		if (hadFocus) {
			this.#leave();
		}
		const pdf = this.#deps.view.pdfDocument;
		this.#pdf = pdf;
		if (pdf !== null) {
			void hasForm(pdf)
				.catch(() => false)
				.then((hasFields) => {
					if (pdf === this.#pdf) {
						this.#deps.onForm(hasFields);
					}
				});
		}
	}

	/** pdf.js has drawn the page, with the values it knows. */
	async pageDrawn(pageIndex: number): Promise<void> {
		const pdf = this.#pdf;
		if (pdf === null || pdf !== this.#deps.view.pdfDocument) {
			return;
		}
		const page = await this.#pageFields(pdf, pageIndex);
		const viewport = this.#deps.view.pageViewport(pageIndex);
		if (page === null || viewport === null) {
			return;
		}
		for (const placed of page.all) {
			// The size of the page may have been only guessed until now.
			placeField(placed.field, placed.box, viewport);
			placed.isCovering = false;
			void this.#paint(placed);
		}
		this.#placePages([pageIndex]);
	}

	/** pdf.js has laid its layer over the page. */
	layerDrawn(pageIndex: number): void {
		for (const placed of this.#pages.get(pageIndex)?.all ?? []) {
			if (placed.picture !== null) {
				this.#hideDrawn(placed);
			}
		}
	}

	/**
	 * A read-only field with a picture in the file (usually a calculated one) has
	 * a canvas of its own in the layer of pdf.js. It lies over what the app paints
	 * and would still show the old value.
	 */
	#hideDrawn({ pageIndex, field }: PlacedAny): void {
		this.#deps.view
			.pageElement(pageIndex)
			?.querySelector(`.annotationLayer [data-annotation-id="${field.id}"]`)
			?.classList.add("is-painted");
	}

	/** Null = none on the page, or it was closed meanwhile. */
	async #pageFields(
		pdf: PDFDocumentProxy,
		pageIndex: number,
	): Promise<PageFields | null> {
		try {
			if (!this.#pages.has(pageIndex) && (await hasForm(pdf))) {
				const { fields, actions } = await formOn(pdf, pageIndex);
				const viewport = this.#deps.view.pageViewport(pageIndex);
				if (
					fields.length + actions.length > 0 &&
					viewport !== null &&
					pdf === this.#pdf &&
					!this.#pages.has(pageIndex)
				) {
					this.#build(pdf, pageIndex, fields, actions, viewport);
				}
			}
		} catch (error) {
			if (pdf === this.#pdf) {
				throw error;
			}
		}
		return pdf === this.#pdf ? (this.#pages.get(pageIndex) ?? null) : null;
	}

	#controls(): FieldControl[] {
		return [...this.#pages.values()].flatMap(({ fields }) =>
			fields
				.map(({ control }) => control)
				.filter((control) => control !== null),
		);
	}

	#leave(): void {
		this.#deps.container.focus({ preventScroll: true });
	}

	// --- The Tab key -------------------------------------------------------------

	#placedAt(target: EventTarget | null): PlacedAny | null {
		for (const { element, all } of this.#pages.values()) {
			if (target instanceof Node && element.contains(target)) {
				return all.find(({ box }) => box.contains(target)) ?? null;
			}
		}
		return null;
	}

	/** Where the Tab key stops on the page, in the order the form gives. */
	#stops(pageIndex: number): PlacedAny[] {
		const order = this.#deps.form()?.order[pageIndex] ?? [];
		const place = new Map(order.map((id, i) => [id, i]));
		const placeOf = ({ field }: PlacedAny): number =>
			place.get(field.id) ?? order.length;
		return (this.#pages.get(pageIndex)?.all ?? [])
			.filter(({ stop }) => stop !== null)
			.sort((a, b) => placeOf(a) - placeOf(b));
	}

	/** Pages with fields from the given one on, the nearest first. */
	#pagesFrom(pageIndex: number, step: 1 | -1): number[] {
		const pages = (this.#deps.form()?.order ?? []).flatMap((ids, index) =>
			ids.length > 0 && (index - pageIndex) * step > 0 ? [index] : [],
		);
		return step === 1 ? pages : pages.reverse();
	}

	/** So that the Tab key needn't wait at the end of the page. */
	#readAround(pageIndex: number): void {
		const pdf = this.#pdf;
		for (const step of [1, -1] as const) {
			const [nearest] = this.#pagesFrom(pageIndex, step);
			if (pdf !== null && nearest !== undefined) {
				// A failure is reported when the page is needed.
				formOn(pdf, nearest).catch(() => undefined);
			}
		}
	}

	/** To the next field, also on another page; after the last one out of them. */
	async #goOn(from: PlacedAny, step: 1 | -1): Promise<void> {
		const here = this.#stops(from.pageIndex);
		let next = here[here.indexOf(from) + step];
		for (const pageIndex of this.#pagesFrom(from.pageIndex, step)) {
			const pdf = this.#pdf;
			if (next !== undefined || pdf === null) {
				break;
			}
			await this.#pageFields(pdf, pageIndex);
			if (!from.box.contains(document.activeElement)) {
				// The user has gone elsewhere meanwhile.
				return;
			}
			this.#placePages([pageIndex]);
			next = this.#stops(pageIndex).at(step === 1 ? 0 : -1);
		}
		const stop = next?.stop;
		if (stop === undefined || stop === null) {
			this.#leave();
			return;
		}
		stop.focus();
		if (stop instanceof HTMLInputElement && !stop.matches(MARKS)) {
			// What is typed replaces the old value, as in Acrobat.
			stop.select();
		}
	}

	// --- Building and placing ----------------------------------------------------

	#build(
		pdf: PDFDocumentProxy,
		pageIndex: number,
		fields: readonly ShownField[],
		actions: readonly ShownAction[],
		viewport: PageViewport,
	): void {
		const element = document.createElement("div");
		element.className = "form-page";
		const placed = fields.map((field) => this.#buildField(pageIndex, field));
		const all: PlacedAny[] = [
			...placed,
			...actions.map((action) => this.#buildAction(pageIndex, action)),
		];
		for (const { field, box } of all) {
			placeField(field, box, viewport);
			element.append(box);
		}
		for (const { field, control } of placed) {
			const value = filledValue(pdf, field);
			if (value !== undefined) {
				control?.show(value);
			}
		}
		// In the order of the pages, whatever order they are drawn in.
		const next = [...this.#pages]
			.filter(([index]) => index > pageIndex)
			.sort(([a], [b]) => a - b)
			.at(0);
		this.#layer.insertBefore(element, next?.[1].element ?? null);
		this.#pages.set(pageIndex, { element, fields: placed, all });
	}

	#buildAction(pageIndex: number, field: ShownAction): Placed<ShownAction> {
		const box = document.createElement("div");
		box.className = "form-field";
		const stop = field.isReadOnly
			? null
			: actionControl(field, (event) => void this.#explain(field, event));
		if (stop !== null) {
			stop.title = field.hint;
			box.append(stop);
		}
		return {
			pageIndex,
			field,
			box,
			control: null,
			stop,
			picture: null,
			isCovering: false,
		};
	}

	/** Why a button does nothing, or how to sign. */
	async #explain(field: ShownAction, event: MouseEvent): Promise<void> {
		// Pressed by a key, it has no place on the page.
		if (event.detail > 0 && (await this.#deps.isTaken(event))) {
			return;
		}
		this.#deps.showMessage(
			message(
				field.kind === "signature"
					? "form.signature"
					: field.hasScript
						? "form.scriptButton"
						: "form.button",
			),
			"info",
		);
	}

	#buildField(pageIndex: number, field: ShownField): PlacedField {
		const box = document.createElement("div");
		box.className = "form-field";
		const control = field.isReadOnly
			? null
			: fieldControl(field, {
					onValue: (value, again) =>
						void this.#fill(pageIndex, field, value, again),
					onLeave: () => this.#leave(),
				});
		const input =
			control?.element.querySelector("input") ?? control?.element ?? null;
		if (control !== null && input !== null) {
			box.classList.add("can-fill");
			box.classList.toggle("is-round", field.kind === "radio");
			box.classList.toggle("is-required", field.isRequired);
			control.element.classList.add("form-control");
			input.setAttribute("aria-label", field.label);
			if (field.isRequired) {
				input.setAttribute("aria-required", "true");
			}
			input.title = field.hint;
			box.append(control.element);
			void screenFont(field.look.style).then((font) => control.useFont(font));
		}
		return {
			pageIndex,
			field,
			box,
			control,
			stop: input,
			picture: null,
			isCovering: false,
		};
	}

	#placeSoon(): void {
		if (this.#isPlacing) {
			return;
		}
		this.#isPlacing = true;
		requestAnimationFrame(() => {
			this.#isPlacing = false;
			// In a tab that isn't shown (015) the pages have no place.
			if (this.#layer.isConnected) {
				this.#placePages([...this.#pages.keys()]);
			}
		});
	}

	#placePages(pages: readonly number[]): void {
		const { view } = this.#deps;
		// Everything is measured first: writing in between would lay the page out
		// again for each of them.
		const places = pages.map((pageIndex) => {
			const shown = view.pageElement(pageIndex);
			return {
				fields: this.#pages.get(pageIndex),
				viewport: view.pageViewport(pageIndex),
				left: (shown?.offsetLeft ?? 0) + (shown?.clientLeft ?? 0),
				top: (shown?.offsetTop ?? 0) + (shown?.clientTop ?? 0),
			};
		});
		for (const { fields, viewport, left, top } of places) {
			if (fields !== undefined && viewport !== null) {
				const { style } = fields.element;
				style.left = `${left}px`;
				style.top = `${top}px`;
				style.setProperty("--unit", String(unitOf(viewport)));
			}
		}
	}

	// --- Values --------------------------------------------------------------------

	/** Paints the field, if pdf.js doesn't draw it. */
	async #paint(placed: PlacedAny): Promise<void> {
		const pdf = this.#pdf;
		const { pageIndex, field, box } = placed;
		if (pdf === null || paintedContent(pdf, field) === null) {
			return;
		}
		const font = await screenFont(field.look.style);
		const viewport = this.#deps.view.pageViewport(pageIndex);
		// The latest one: loading the font may have taken a while.
		const content = paintedContent(pdf, field);
		if (pdf !== this.#pdf || viewport === null || content === null) {
			return;
		}
		const { left, top, width, height } = screenBox(viewport, field.box);
		const ratio = Math.min(
			window.devicePixelRatio || 1,
			MAX_PICTURE / Math.max(width, height, 1),
		);
		placed.picture ??= document.createElement("canvas");
		const { picture } = placed;
		if (!picture.isConnected) {
			picture.className = "form-picture";
			box.prepend(picture);
		}
		this.#hideDrawn(placed);
		// Whole pixels, so that the text is as sharp as on the page.
		picture.width = Math.max(1, Math.ceil(width * ratio));
		picture.height = Math.max(1, Math.ceil(height * ratio));
		const size = (pixels: number): string =>
			`calc(var(--unit) * ${pixels / ratio / unitOf(viewport)}px)`;
		picture.style.width = size(picture.width);
		picture.style.height = size(picture.height);
		paintField(picture, viewport, ratio, field, content, font, [left, top]);
		picture.classList.toggle("covers", placed.isCovering);
		// Not in the file: other readers may show nothing there.
		picture.classList.toggle("is-bare", !isFilled(pdf, field));
	}

	#fieldsOf(name: string): PlacedField[] {
		return [...this.#pages.values()]
			.flatMap(({ fields }) => fields)
			.filter(({ field }) => field.name === name);
	}

	/** Shows the value in all fields of the name. */
	#show(pdf: PDFDocumentProxy, name: string, value: FieldValue): void {
		const same = this.#fieldsOf(name);
		const mustDraw = new Set<number>();
		for (const placed of same) {
			const { pageIndex, field } = placed;
			if (value.kind === "button") {
				mustDraw.add(pageIndex);
			} else if (filledValue(pdf, field) === undefined && isSeen(field)) {
				placed.isCovering = true;
				mustDraw.add(pageIndex);
			}
		}
		const pages = fill(pdf, name, value);
		for (const placed of same) {
			placed.control?.show(value);
			void this.#paint(placed);
		}
		if (pdf !== this.#deps.view.pdfDocument) {
			// Being replaced; the new document isn't to be drawn again.
			return;
		}
		for (const pageIndex of mustDraw) {
			this.#deps.view.redrawPage(pageIndex);
		}
		this.#deps.onFilled(pages);
	}

	/** Only what the user has typed changes back, not the document. */
	#return(field: ShownField, value: FieldValue): void {
		for (const { control } of this.#fieldsOf(field.name)) {
			control?.show(value);
		}
	}

	async #fill(
		pageIndex: number,
		field: ShownField,
		typed: FieldValue,
		again: boolean,
	): Promise<void> {
		const pdf = this.#pdf;
		if (pdf === null) {
			return;
		}
		const before = filledValue(pdf, field) ?? originalValue(field);
		const value = plainValue(field, typed);
		if (value === null) {
			this.#return(field, before);
			this.#deps.showMessage(message("form.notNumber"), "error");
			return;
		}
		if (
			value.kind === "text" &&
			before.kind === "text" &&
			value.text === before.text
		) {
			// The same number, only written in another way.
			this.#return(field, before);
			return;
		}
		if (field.kind === "text" && field.isPassword) {
			// A password doesn't belong into the file (12.7.4.3).
			this.#show(pdf, field.name, before);
			this.#deps.showMessage(message("form.password"), "info");
			return;
		}
		this.#show(pdf, field.name, value);
		const calculated = await this.#deps.fill({
			pageIndex,
			box: field.box,
			name: field.name,
			value,
			again,
			accept: async () => {
				const font = await screenFont(field.look.style);
				const missing = missingCharacters(textIn(field, value), font);
				if (missing.length > 0) {
					this.#deps.showMessage(
						message("form.missingCharacters", {
							characters: missing.join(" "),
						}),
						"error",
					);
				}
				return missing.length === 0;
			},
			isShown: () => pdf === this.#pdf,
		});
		if (pdf !== this.#pdf) {
			return;
		}
		if (calculated === null) {
			this.#show(pdf, field.name, before);
			return;
		}
		for (const [name, result] of calculated) {
			this.#show(pdf, name, result);
		}
	}
}
