// Elements of index.html by their id. Parts of a document have a copy in every
// tab (015), so those are looked up within the tab, not in the whole page.

/** An element with the id inside `root`; null = there is none (now). */
export function findIn(root: ParentNode, id: string): HTMLElement | null {
	return root.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
}

export function elementIn<T extends HTMLElement>(
	root: ParentNode,
	id: string,
	type: new () => T,
): T {
	const found = findIn(root, id);
	if (!(found instanceof type)) {
		throw new Error(`V index.html chybí prvek #${id} (${type.name}).`);
	}
	return found;
}

/** Of the whole window. */
export function element<T extends HTMLElement>(
	id: string,
	type: new () => T,
): T {
	return elementIn(document, id, type);
}
