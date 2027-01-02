// A double click selects just the word, on the pages as well as in the fields
// (specs 002, 006). What is wrong with the selection of the built-in browser is
// in selected-word.ts.
import { selectedWord } from "../core/selected-word.ts";

type Field = HTMLInputElement | HTMLTextAreaElement;

/** The selection isn't drawn (styles.css). */
const NOT_DRAWN = "is-choosing-word";
/** A hand moves this little even when it only clicks (pixels). */
const STILL = 4;

const fieldOf = (target: EventTarget | null): Field | null =>
	target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
		? target
		: null;

function correctField(field: Field): void {
	const { value, selectionStart: start, selectionEnd: end } = field;
	// Dots of a password have no words; numbers and colours no selection.
	if (field.type === "password" || start === null || end === null) {
		return;
	}
	// Where the letters of a field are isn't known: the word is meant most likely.
	const [from, to] = selectedWord(value, [start, end], true);
	if (from !== start || to !== end) {
		field.setSelectionRange(from, to);
	}
}

function isOnLetterBefore(
	node: Text,
	index: number,
	{ clientX: x, clientY: y }: PointerEvent,
): boolean {
	if (index === 0) {
		return false;
	}
	const letter = document.createRange();
	letter.setStart(node, index - 1);
	letter.setEnd(node, index);
	const { left, right, top, bottom } = letter.getBoundingClientRect();
	return x >= left && x <= right && y >= top && y <= bottom;
}

function correctSelection(selection: Selection, event: PointerEvent): void {
	if (selection.isCollapsed) {
		return;
	}
	const { startContainer, startOffset, endContainer, endOffset } =
		selection.getRangeAt(0);
	if (!(startContainer instanceof Text)) {
		return;
	}
	// At the end of a line the selection reaches the next element and is empty.
	const isInside = endContainer === startContainer;
	if (!isInside && selection.toString().trim() !== "") {
		return;
	}
	const end = isInside ? endOffset : startOffset;
	const [from, to] = selectedWord(
		startContainer.data,
		[startOffset, end],
		isOnLetterBefore(startContainer, startOffset, event),
	);
	if (from !== startOffset || to !== end) {
		selection.setBaseAndExtent(startContainer, from, startContainer, to);
	}
}

/**
 * The browser selects when the button is pressed, but only the selection of a
 * finished click can be corrected: changed sooner, it would no longer grow by
 * whole words when the user drags on. Until then it isn't drawn, otherwise the
 * space would flash (2027-01-02).
 */
export function setupWordSelection(): void {
	const { classList } = document.documentElement;
	/** The double click in progress: what to correct and where it began. */
	let pressed: {
		readonly x: number;
		readonly y: number;
		correct(event: PointerEvent): void;
	} | null = null;

	/** The pages draw the corrected selection a while after it has changed. */
	const drawAgain = (): void => {
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				if (pressed === null) {
					classList.remove(NOT_DRAWN);
				}
			}),
		);
	};
	const correctionFor = (
		target: EventTarget | null,
	): ((event: PointerEvent) => void) | null => {
		const field = fieldOf(target);
		if (field !== null) {
			return () => correctField(field);
		}
		const selection = window.getSelection();
		// The first click cancels the selection, except in places where nothing
		// can be selected: what is marked elsewhere stays as it is.
		return selection?.isCollapsed === true
			? (event) => correctSelection(selection, event)
			: null;
	};

	window.addEventListener(
		"mousedown",
		({ button, detail, target, clientX: x, clientY: y }) => {
			pressed = null;
			classList.remove(NOT_DRAWN);
			const correct =
				button === 0 && detail === 2 ? correctionFor(target) : null;
			if (correct !== null) {
				pressed = { x, y, correct };
				classList.add(NOT_DRAWN);
			}
		},
		true,
	);
	window.addEventListener(
		"pointermove",
		({ clientX, clientY }) => {
			// Dragging on selects by words without the space: it can be seen.
			if (
				pressed !== null &&
				Math.hypot(clientX - pressed.x, clientY - pressed.y) >= STILL
			) {
				classList.remove(NOT_DRAWN);
			}
		},
		true,
	);
	// Before anything else learns what is selected (hiding data, 027).
	window.addEventListener(
		"pointerup",
		(event) => {
			if (pressed !== null) {
				const { correct } = pressed;
				pressed = null;
				drawAgain();
				correct(event);
			}
		},
		true,
	);
	// The button may be released where the program doesn't learn about it.
	for (const end of ["pointercancel", "blur"]) {
		window.addEventListener(end, () => {
			pressed = null;
			classList.remove(NOT_DRAWN);
		});
	}
}
