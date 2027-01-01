// Opening files (specs 002, 015 and 019): every PDF in a tab of its own, images
// together as one new document. A file that can't be opened adds no tab.
import { editErrorMessage } from "../../core/edit-messages.ts";
import { joinMessages, type Message, message } from "../../core/i18n/index.ts";
import {
	createPdfFromImages,
	pdfNameForImage,
} from "../../core/images/image-pages.ts";
import { loadErrorMessage } from "../../core/load-error.ts";
import { limitMessage } from "../../core/open-tabs.ts";
import { hasPdfSignature } from "../../core/pdf-signature.ts";
import {
	askPassword,
	isInProgress,
	progressEnded,
	showProgress,
} from "../dialogs.ts";
import { files, type OpenedFile, type TakeFiles } from "../files/index.ts";
import { tr } from "../i18n.ts";
import {
	askImageOptions,
	looksLikeImage,
	prepareImages,
	sortByName,
} from "../image-import.ts";
import { loadWithPassword } from "../pdf-view.ts";
import type { Messages } from "./messages.ts";
import type { Tabs } from "./tabs.ts";

/** What to tell the user once all the files have been tried. */
interface Report {
	/** Questions about a file have to say which one it is. */
	readonly isAboutMore: boolean;
	readonly errors: Message[];
	/** Files over the limit of open documents. */
	readonly notOpened: string[];
}

/** false = the other files aren't to be opened either. */
type GoesOn = boolean;

export class Opening {
	readonly #tabs: Tabs;
	readonly #messages: Messages;

	constructor(tabs: Tabs, messages: Messages) {
		this.#tabs = tabs;
		this.#messages = messages;
	}

	/** The Open button and Ctrl+O. */
	async pick(): Promise<void> {
		const picked = await files.pickDocuments();
		if (picked !== null) {
			await this.open(picked);
		}
	}

	open(picked: readonly OpenedFile[]): Promise<void> {
		return this.#tabs.change(() => {
			// What was wrong with the files tried before.
			this.#messages.hideAboutWindow();
			return this.#open(picked);
		});
	}

	/**
	 * Files from File Explorer. During a longer work they aren't refused like
	 * the ones opened in the window: they open when it ends.
	 */
	async openLaunched(take: TakeFiles): Promise<void> {
		const openNow = (): Promise<boolean> =>
			this.#tabs.change(async () => {
				if (isInProgress()) {
					return false;
				}
				await this.#open(await take());
				return true;
			});
		while (!(await openNow())) {
			this.#messages.show(message("tabs.opensLater"), "info");
			await progressEnded();
		}
	}

	async #open(picked: readonly OpenedFile[]): Promise<void> {
		const report: Report = {
			isAboutMore: picked.length > 1,
			errors: [],
			notOpened: [],
		};
		const readable = await this.#readable(picked, report);
		const images: File[] = [];
		const documents: OpenedFile[] = [];
		for (const each of readable) {
			if (await looksLikeImage(each.file)) {
				images.push(each.file);
			} else {
				documents.push(each);
			}
		}
		let goesOn: GoesOn = readable.length > 0 && (await this.#tabs.canLeave());
		for (const each of documents) {
			goesOn = goesOn && (await this.#openPdf(each, report));
		}
		if (goesOn && images.length > 0) {
			// In the order of their names (019, as when inserting).
			await this.#openImages(sortByName(images), report);
		}
		this.#tell(report);
	}

	#tell({ errors, notOpened }: Report): void {
		const all = [
			...errors,
			...(notOpened.length === 0 ? [] : [limitMessage(notOpened)]),
		];
		if (all.length > 0) {
			this.#messages.show(joinMessages(all), "error");
		}
	}

	/** The files that can be read; the others may be held by another program (Z-030). */
	async #readable(
		picked: readonly OpenedFile[],
		{ errors }: Report,
	): Promise<OpenedFile[]> {
		const readable: OpenedFile[] = [];
		for (const each of picked) {
			try {
				await each.file.slice(0, 1).arrayBuffer();
				readable.push(each);
			} catch {
				errors.push(loadErrorMessage("read-failed", each.file.name));
			}
		}
		return readable;
	}

	async #openPdf({ file, ref }: OpenedFile, report: Report): Promise<GoesOn> {
		const isOpen = await this.#tabs.tabOf(ref);
		if (isOpen !== null) {
			return this.#tabs.leaveFor(isOpen);
		}
		if (this.#tabs.isFull) {
			report.notOpened.push(file.name);
			return true;
		}
		let bytes: Uint8Array;
		try {
			bytes = new Uint8Array(await file.arrayBuffer());
		} catch {
			report.errors.push(loadErrorMessage("read-failed", file.name));
			return true;
		}
		if (!hasPdfSignature(bytes)) {
			report.errors.push(message("load.notPdfOrImage", { file: file.name }));
			return true;
		}
		return this.#show(file.name, bytes, ref, report, false);
	}

	/** Reads the document and only then adds its tab. */
	async #show(
		fileName: string,
		bytes: Uint8Array,
		handle: OpenedFile["ref"],
		{ errors, isAboutMore }: Report,
		unsaved: boolean,
	): Promise<GoesOn> {
		const loaded = await loadWithPassword(bytes, (incorrect) =>
			askPassword(incorrect, isAboutMore ? fileName : undefined),
		);
		if (!loaded.ok) {
			errors.push(loadErrorMessage(loaded.error, fileName));
			return true;
		}
		if (loaded.value === null) {
			// The password was cancelled.
			return true;
		}
		const { password } = loaded.value;
		return this.#tabs.add(
			{ fileName, bytes, password, handle, unsaved },
			loaded.value,
		);
	}

	/**
	 * A new unsaved document from images (019), named after the first image;
	 * the images on disk don't change. Images that can't be used are reported.
	 */
	async #openImages(images: readonly File[], report: Report): Promise<void> {
		const [first] = images;
		if (first === undefined) {
			return;
		}
		const fileName = pdfNameForImage(first.name);
		if (this.#tabs.isFull) {
			report.notOpened.push(...images.map(({ name }) => name));
			return;
		}
		const options = await askImageOptions(
			images.map(({ name }) => name),
			false,
		);
		if (options === null) {
			return;
		}
		let prepared: Awaited<ReturnType<typeof prepareImages>>;
		try {
			prepared = await prepareImages(images, options, (current, total) =>
				showProgress(tr("images.progress", { current, total })),
			);
		} finally {
			showProgress(null);
		}
		report.errors.push(...prepared.errors);
		if (prepared.images.length === 0) {
			if (prepared.errors.length === 0) {
				report.errors.push(message("images.none"));
			}
			return;
		}
		const created = await createPdfFromImages(prepared.images);
		if (!created.ok) {
			report.errors.push(editErrorMessage(created.error));
			return;
		}
		await this.#show(fileName, created.value, null, report, true);
	}
}
