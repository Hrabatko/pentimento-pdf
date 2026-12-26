// Pictures for hiding personal data (spec 027): drawing by pdf.js, writing JPG
// and recognising text (008).
import type { PDFDocumentLoadingTask } from "pdfjs-dist";
import type { PictureTool, Pixels } from "../../core/hiding/pictures.ts";
import type { OcrWord } from "../../core/ocr/text-layer.ts";
import { recognizePage } from "../ocr.ts";
import { loadPdf } from "../pdf-view.ts";
import { drawPage, type Surface } from "./page-drawing.ts";

/** No blurring can be seen, and the file is several times smaller. */
const JPEG_QUALITY = 0.92;

function newSurface(width: number, height: number): Surface {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (context === null) {
		throw new Error("Obrázek se nepodařilo připravit.");
	}
	return { canvas, context };
}

export class BrowserPictures implements PictureTool {
	readonly #signal: AbortSignal;
	/** The document drawn the last time: usually its next page is wanted. */
	#open: { bytes: Uint8Array; task: PDFDocumentLoadingTask } | null = null;

	/** `signal` cancels recognising text. */
	constructor(signal: AbortSignal) {
		this.#signal = signal;
	}

	async draw(
		pdf: Uint8Array,
		page: number,
		scale: number,
		onPaper: boolean,
	): Promise<Pixels | null> {
		try {
			const { promise } = await this.#load(pdf);
			return await drawPage(await promise, page, scale, onPaper, newSurface);
		} catch (error) {
			// The page becomes a picture, or no copy is made.
			console.error("Obrázek nebo stránku nejde vykreslit:", error);
			return null;
		}
	}

	async toJpeg({ width, height, data }: Pixels): Promise<Uint8Array> {
		const { canvas, context } = newSurface(width, height);
		const image = context.createImageData(width, height);
		image.data.set(data);
		for (let i = 3; i < image.data.length; i += 4) {
			image.data[i] = 255;
		}
		context.putImageData(image, 0, 0);
		const blob = await new Promise<Blob | null>((resolve) => {
			canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY);
		});
		canvas.width = 0;
		canvas.height = 0;
		if (blob === null) {
			throw new Error("Obrázek se nepodařilo zapsat.");
		}
		return new Uint8Array(await blob.arrayBuffer());
	}

	/** null = cancelled. */
	async recognise(
		pdf: Uint8Array,
		page: number,
	): Promise<readonly OcrWord[] | null> {
		try {
			const { promise } = await this.#load(pdf);
			return await recognizePage(
				await promise,
				page,
				() => undefined,
				this.#signal,
			);
		} catch (error) {
			if (this.#signal.aborted) {
				return null;
			}
			throw error;
		}
	}

	async close(): Promise<void> {
		const open = this.#open;
		this.#open = null;
		await open?.task.destroy();
	}

	async #load(bytes: Uint8Array): Promise<PDFDocumentLoadingTask> {
		if (this.#open?.bytes !== bytes) {
			await this.close();
			this.#open = { bytes, task: loadPdf(bytes) };
		}
		return this.#open.task;
	}
}
