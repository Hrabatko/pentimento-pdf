// A double click selects just the word, on the pages as well as in the fields
// (specs 002, 006). What is wrong with the selection of the built-in browser is
// in selected-word.ts.
import { selectedWord } from "../core/selected-word.ts";

type Field = HTMLInputElement | HTMLTextAreaElement;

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

export function setupWordSelection(): void {
	/** What the double click in progress corrects when the mouse is released. */
	let correct: ((event: PointerEvent) => void) | null = null;
	window.addEventListener(
		"mousedown",
		({ button, detail, target }) => {
			correct = null;
			if (button !== 0 || detail !== 2) {
				return;
			}
			const field = fieldOf(target);
			if (field !== null) {
				correct = () => correctField(field);
				return;
			}
			const selection = window.getSelection();
			// The first click cancels the selection, except in places where nothing
			// can be selected: what is marked elsewhere stays as it is.
			if (selection?.isCollapsed === true) {
				correct = (event) => correctSelection(selection, event);
			}
		},
		true,
	);
	// Before anything else learns what is selected (hiding data, 027).
	window.addEventListener(
		"pointerup",
		(event) => {
			correct?.(event);
			correct = null;
		},
		true,
	);
}
