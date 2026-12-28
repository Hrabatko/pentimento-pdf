// Filling in forms (spec 026): puts the controls of the fields over the pages
// and hands the confirmed values to the editor. Nothing has to be turned on.
//
// The controls lie in a layer of their own above the viewer, not in the pages:
// pdf.js empties a page whenever it draws it again, and the field the user is
// just typing into would lose the focus.
import type { PageViewport, PDFDocumentProxy } from "pdfjs-dist";
import { missingCharacters } from "../../core/forms/field-font.ts";
import type { FieldValue } from "../../core/forms/field-values.ts";
import {
	contentWith,
	originalValue,
	type ShownField,
} from "../../core/forms/shown-field.ts";
import { type Message, message } from "../../core/i18n/index.ts";
import type { Box } from "../../core/text/geometry.ts";
import { hasForm } from "../annotation-data.ts";
import { screenBox } from "../change-highlight.ts";
import type { PdfView } from "../pdf-view.ts";
import { type FieldControl, fieldControl } from "./field-control.ts";
import { paintField, screenFont } from "./field-paint.ts";
import { fieldsOn, fill, filledValue, paintedValue } from "./filled-fields.ts";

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
}

export interface FormDeps {
	readonly view: PdfView;
	readonly container: HTMLElement;
	/** Puts the value into the document; false = it wasn't accepted. */
	fill(field: FilledField): Promise<boolean>;
	/** The pages look different now. */
	onFilled(pages: readonly number[]): void;
	/** The shown document has fields, or not. */
	onForm(hasFields: boolean): void;
	showMessage(text: Message, kind: "error" | "info"): void;
}

interface PlacedField {
	readonly pageIndex: number;
	readonly field: ShownField;
	readonly box: HTMLElement;
	/** Null = only for reading. */
	readonly control: FieldControl | null;
	/** The value painted over the page; null = the page shows it. */
	picture: HTMLCanvasElement | null;
	/** The page still shows the old value under the new one. */
	isCovering: boolean;
}

interface PageFields {
	readonly element: HTMLElement;
	readonly placed: readonly PlacedField[];
}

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

const textIn = (value: FieldValue): string =>
	value.kind === "text"
		? value.text
		: value.kind === "choice"
			? value.values.join("")
			: "";

/** Lays the box over the field; the sizes follow the zoom by themselves. */
function placeField(
	{ box: area, turn }: ShownField,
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

	/** Another document, or another state of it, is in the viewer. */
	documentLoaded(): void {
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
		if (!this.#pages.has(pageIndex)) {
			const fields = await this.#fieldsOn(pdf, pageIndex);
			const viewport = this.#deps.view.pageViewport(pageIndex);
			if (
				fields.length === 0 ||
				viewport === null ||
				pdf !== this.#pdf ||
				this.#pages.has(pageIndex)
			) {
				return;
			}
			this.#build(pdf, pageIndex, fields, viewport);
		}
		this.#placePages([pageIndex]);
		for (const placed of this.#pages.get(pageIndex)?.placed ?? []) {
			placed.isCovering = false;
			void this.#paint(placed);
		}
	}

	async #fieldsOn(
		pdf: PDFDocumentProxy,
		pageIndex: number,
	): Promise<readonly ShownField[]> {
		try {
			return (await hasForm(pdf)) ? await fieldsOn(pdf, pageIndex) : [];
		} catch (error) {
			if (pdf !== this.#pdf) {
				// Closed meanwhile.
				return [];
			}
			throw error;
		}
	}

	#controls(): FieldControl[] {
		return [...this.#pages.values()].flatMap(({ placed }) =>
			placed
				.map(({ control }) => control)
				.filter((control) => control !== null),
		);
	}

	#leave(): void {
		this.#deps.container.focus({ preventScroll: true });
	}

	// --- Building and placing ----------------------------------------------------

	#build(
		pdf: PDFDocumentProxy,
		pageIndex: number,
		fields: readonly ShownField[],
		viewport: PageViewport,
	): void {
		const element = document.createElement("div");
		element.className = "form-page";
		const placed = fields.map((field) => this.#buildField(pageIndex, field));
		for (const { field, box, control } of placed) {
			placeField(field, box, viewport);
			element.append(box);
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
		this.#pages.set(pageIndex, { element, placed });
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
		if (control !== null) {
			box.classList.add("can-fill");
			box.classList.toggle("is-required", field.isRequired);
			control.element.classList.add("form-control");
			const input = control.element.querySelector("input") ?? control.element;
			input.setAttribute("aria-label", field.label);
			if (field.isRequired) {
				input.setAttribute("aria-required", "true");
			}
			input.title = field.hint;
			box.append(control.element);
			void screenFont(field.look.style).then((font) => control.useFont(font));
		}
		return { pageIndex, field, box, control, picture: null, isCovering: false };
	}

	#placeSoon(): void {
		if (this.#isPlacing) {
			return;
		}
		this.#isPlacing = true;
		requestAnimationFrame(() => {
			this.#isPlacing = false;
			this.#placePages([...this.#pages.keys()]);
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
	async #paint(placed: PlacedField): Promise<void> {
		const pdf = this.#pdf;
		const { pageIndex, field, box } = placed;
		if (pdf === null || paintedValue(pdf, field) === undefined) {
			return;
		}
		const font = await screenFont(field.look.style);
		const viewport = this.#deps.view.pageViewport(pageIndex);
		// The latest one: loading the font may have taken a while.
		const value = paintedValue(pdf, field);
		if (
			pdf !== this.#pdf ||
			viewport === null ||
			value === undefined ||
			contentWith(field, value) === null
		) {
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
		// Whole pixels, so that the text is as sharp as on the page.
		picture.width = Math.max(1, Math.ceil(width * ratio));
		picture.height = Math.max(1, Math.ceil(height * ratio));
		const size = (pixels: number): string =>
			`calc(var(--unit) * ${pixels / ratio / unitOf(viewport)}px)`;
		picture.style.width = size(picture.width);
		picture.style.height = size(picture.height);
		paintField(picture, viewport, ratio, field, value, font, [left, top]);
		picture.classList.toggle("covers", placed.isCovering);
		// Not in the file: other readers may show nothing there.
		picture.classList.toggle("is-bare", filledValue(pdf, field) === undefined);
	}

	/** Shows the value in all fields of the name. */
	#show(pdf: PDFDocumentProxy, name: string, value: FieldValue): void {
		const same = [...this.#pages.values()]
			.flatMap(({ placed }) => placed)
			.filter(({ field }) => field.name === name);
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
		for (const pageIndex of mustDraw) {
			this.#deps.view.redrawPage(pageIndex);
		}
		this.#deps.onFilled(pages);
	}

	async #fill(
		pageIndex: number,
		field: ShownField,
		value: FieldValue,
		again: boolean,
	): Promise<void> {
		const pdf = this.#pdf;
		if (pdf === null) {
			return;
		}
		const before = filledValue(pdf, field) ?? originalValue(field);
		if (field.kind === "text" && field.isPassword) {
			// A password doesn't belong into the file (12.7.4.3).
			this.#show(pdf, field.name, before);
			this.#deps.showMessage(message("form.password"), "info");
			return;
		}
		this.#show(pdf, field.name, value);
		const accepted = await this.#deps.fill({
			pageIndex,
			box: field.box,
			name: field.name,
			value,
			again,
			accept: async () => {
				const font = await screenFont(field.look.style);
				const missing = missingCharacters(textIn(value), font);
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
		});
		if (!accepted && pdf === this.#pdf) {
			this.#show(pdf, field.name, before);
		}
	}
}
