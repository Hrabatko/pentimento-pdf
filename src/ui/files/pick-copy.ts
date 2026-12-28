import { choose } from "../dialogs.ts";
import { tr } from "../i18n.ts";
import { type FileRef, files } from "./index.ts";

/**
 * Where to save a copy (specs 026 and 027): never over the file of the open
 * document, whose content would be lost. `reason` says what is in it.
 */
export async function pickCopyTarget(
	suggested: string,
	original: FileRef | null,
	reason: "hide.original.text" | "form.locked.original",
): Promise<FileRef | null> {
	for (;;) {
		const target = await files.pickSaveTarget(suggested);
		if (
			target === null ||
			original === null ||
			!(await files.isSame(target, original))
		) {
			return target;
		}
		const answer = await choose(
			tr("copy.original.title"),
			tr(reason, { file: original.name }),
			[
				{ value: "again", label: tr("copy.original.again"), primary: true },
				{ value: "cancel", label: tr("common.cancel") },
			],
		);
		if (answer !== "again") {
			return null;
		}
	}
}
