// The text the user marked on a page with the mouse (spec 027).

const IN_WORD = /^[\p{L}\p{N}\p{M}]$/u;

const isWordAt = (text: string, index: number): boolean =>
	IN_WORD.test(text.charAt(index));

/** A word marked only partly belongs there whole: the mouse isn't that exact. */
function extendToWords(range: Range): void {
	const { startContainer: start, endContainer: end } = range;
	if (start instanceof Text) {
		let from = range.startOffset;
		while (
			from > 0 &&
			isWordAt(start.data, from - 1) &&
			isWordAt(start.data, from)
		) {
			from--;
		}
		range.setStart(start, from);
	}
	if (end instanceof Text) {
		let to = range.endOffset;
		while (
			to > 0 &&
			to < end.data.length &&
			isWordAt(end.data, to - 1) &&
			isWordAt(end.data, to)
		) {
			to++;
		}
		range.setEnd(end, to);
	}
}

/** The marked text in one row, "" = nothing is marked in the document. */
export function selectedText(container: HTMLElement): string {
	const selection = window.getSelection();
	if (selection === null || selection.isCollapsed) {
		return "";
	}
	const range = selection.getRangeAt(0).cloneRange();
	const { startContainer, endContainer } = range;
	if (
		!container.contains(startContainer) ||
		!container.contains(endContainer)
	) {
		return "";
	}
	extendToWords(range);
	const fragment = range.cloneContents();
	for (const end of fragment.querySelectorAll("br")) {
		end.replaceWith(" ");
	}
	return (fragment.textContent ?? "")
		.replace(/\s+/g, " ")
		.replace(/^[\s,;:]+|[\s,;:]+$/g, "");
}
