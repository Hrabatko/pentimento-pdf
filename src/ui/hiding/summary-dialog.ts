// The summary before the copy without personal data is made (spec 027).
import type { Summary } from "../../core/hiding/hiding-texts.ts";
import type { Message } from "../../core/i18n/index.ts";
import { showAndWait } from "../dialogs.ts";
import { element } from "../elements.ts";
import { tr, trm } from "../i18n.ts";

function fill(id: string, texts: readonly Message[]): void {
	element(id, HTMLUListElement).replaceChildren(
		...texts.map((text) => {
			const item = document.createElement("li");
			item.textContent = trm(text);
			return item;
		}),
	);
}

/** Shows what the copy will be like; true = the user wants it. */
export async function confirmCopy(
	{ hidden, warnings, leftOut }: Summary,
	wanted: "hide.save" | "hide.copy",
): Promise<boolean> {
	const dialog = element("hiding-dialog", HTMLDialogElement);
	element("hiding-summary", HTMLElement).textContent = hidden
		.map(trm)
		.join(" ");
	element("hiding-warnings", HTMLElement).hidden = warnings.length === 0;
	fill("hiding-warning-list", warnings);
	fill("hiding-left-out", leftOut);
	const confirm = element("hiding-confirm", HTMLButtonElement);
	confirm.textContent = tr(wanted);
	const answer = showAndWait(dialog);
	confirm.focus();
	return (await answer) === "ok";
}
