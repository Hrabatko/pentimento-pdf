// Strict check of what is written on the pages of a file (027, manual test
// 2026-12-25): the app and pdf.js skip a command they don't know, Adobe Reader
// says "An error exists on this page". Everything a strict reader minds in the
// commands is a problem here, so that no saved file contains it.
import assert from "node:assert/strict";
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFRawStream,
	PDFRef,
	PDFStream,
} from "@cantoo/pdf-lib";
import {
	formatOperand,
	isKnownOperation,
	type Operation,
	parseContentStream,
} from "../../src/core/text/content-stream.ts";
import { streamBytes } from "../../src/core/text/fonts.ts";

const words = (text: string): ReadonlySet<string> => new Set(text.split(" "));
const SHOWS_TEXT = words("Tj TJ ' \"");
const MOVES_TEXT = words("Td TD Tm T*");
/** What must not stand between BT and ET (ISO 32000-1, figure 9). */
const NOT_IN_TEXT = words(
	"q Q cm Do sh BI m l c v y h re S s f F f* B B* b b* n W W*",
);
const RESOURCES: ReadonlyMap<string, string> = new Map([
	["Tf", "Font"],
	["gs", "ExtGState"],
	["Do", "XObject"],
]);

interface Content {
	readonly place: string;
	readonly bytes: Uint8Array;
	/** Undefined when the content uses those of the page it is drawn on. */
	readonly resources: PDFDict | undefined;
}

/** Contents of the pages and of all nested objects and appearances. */
function contentsOf(doc: PDFDocument): Content[] {
	const pages = doc.getPages().map(({ node }, i): Content => {
		const contents = node.Contents();
		const streams =
			contents instanceof PDFArray
				? contents.asArray().map((item) => doc.context.lookup(item))
				: [contents];
		return {
			place: `strana ${i + 1}`,
			bytes: Buffer.concat(
				streams.flatMap((stream) =>
					stream instanceof PDFStream
						? [Buffer.from(streamBytes(doc, stream) ?? ""), Buffer.from("\n")]
						: [],
				),
			),
			resources: node.Resources(),
		};
	});
	const forms = doc.context
		.enumerateIndirectObjects()
		.flatMap(([ref, object]): Content[] =>
			object instanceof PDFRawStream &&
			object.dict.get(PDFName.of("Subtype")) === PDFName.of("Form")
				? [
						{
							place: `objekt ${ref}`,
							bytes: streamBytes(doc, object) ?? new Uint8Array(),
							resources: object.dict.lookupMaybe(
								PDFName.of("Resources"),
								PDFDict,
							),
						},
					]
				: [],
		);
	return [...pages, ...forms];
}

/** What a strict reader minds in one content. */
function problemsIn({ bytes, resources }: Content): string[] {
	const problems: string[] = [];
	/** Is a font set, for every state left open by "q" and the current one. */
	const fonts = [false];
	/** Open text objects (BT) and marks (BDC, BMC); they must be nested. */
	const open: string[] = [];
	const close = (what: string, operator: string): void => {
		if (open.at(-1) === what) {
			open.pop();
		} else {
			problems.push(`${operator} nic neuzavírá`);
			const at = open.lastIndexOf(what);
			if (at >= 0) {
				open.splice(at, 1);
			}
		}
	};
	const check = (operation: Operation): void => {
		const { operator, operands } = operation;
		const inText = open.includes("BT");
		if (!isKnownOperation(operation)) {
			problems.push(`neznámý příkaz ${operator} (${operands.length})`);
		}
		if (inText && NOT_IN_TEXT.has(operator)) {
			problems.push(`${operator} mezi BT a ET`);
		}
		if (!inText && (SHOWS_TEXT.has(operator) || MOVES_TEXT.has(operator))) {
			problems.push(`${operator} mimo BT a ET`);
		}
		if (SHOWS_TEXT.has(operator) && fonts.at(-1) !== true) {
			problems.push(`${operator} bez písma`);
		}
		const kind = RESOURCES.get(operator);
		const [name] = operands;
		if (
			kind !== undefined &&
			resources !== undefined &&
			name?.kind === "name" &&
			resources
				.lookupMaybe(PDFName.of(kind), PDFDict)
				?.lookup(PDFName.of(name.value)) === undefined
		) {
			problems.push(`${operator}: chybí ${kind} /${name.value}`);
		}
		switch (operator) {
			case "q":
				fonts.push(fonts.at(-1) ?? false);
				break;
			case "Q":
				if (fonts.length > 1) {
					fonts.pop();
				} else {
					problems.push("Q nic neuzavírá");
				}
				break;
			case "Tf":
				fonts[fonts.length - 1] = true;
				break;
			case "BT":
				if (inText) {
					problems.push("BT mezi BT a ET");
				}
				open.push("BT");
				break;
			case "ET":
				close("BT", operator);
				break;
			case "BMC":
			case "BDC":
				open.push("mark");
				break;
			case "EMC":
				close("mark", operator);
				break;
		}
	};
	let operations: readonly Operation[];
	try {
		operations = parseContentStream(bytes);
	} catch (error) {
		return [`nečitelný obsah (${error instanceof Error ? error.message : ""})`];
	}
	for (const operation of operations) {
		check(operation);
	}
	return [
		...problems,
		...open.map((what) => `neuzavřené ${what}`),
		...fonts.slice(1).map(() => "neuzavřené q"),
	];
}

/** Problems of all contents in the file: "strana 1: Q nic neuzavírá". */
export async function contentProblems(
	bytes: Uint8Array,
	password: string | null = null,
): Promise<string[]> {
	const doc = await PDFDocument.load(bytes, {
		updateMetadata: false,
		...(password === null ? {} : { password }),
	});
	return contentsOf(doc).flatMap((content) =>
		problemsIn(content).map((problem) => `${content.place}: ${problem}`),
	);
}

/** Saving adds no problem the document didn't have before. */
export async function assertSoundContent(
	before: Uint8Array,
	after: Uint8Array,
): Promise<void> {
	const known = (await contentProblems(before)).map(withoutPlace);
	const added = (await contentProblems(after)).filter((problem) => {
		const at = known.indexOf(withoutPlace(problem));
		known.splice(at, at < 0 ? 0 : 1);
		return at < 0;
	});
	assert.deepEqual(added, [], "příkazy, které by přísná čtečka odmítla");
}

const withoutPlace = (problem: string): string =>
	problem.replace(/^[^:]*: /, "");

const isRegular = (char: string | undefined): boolean =>
	char !== undefined && !/[\0\t\n\f\r ()<>[\]{}/%]/.test(char);

/** Joined with a space only where two words would become one. */
function joinTightly(parts: readonly string[]): string {
	return parts.reduce((text, part) =>
		isRegular(text.at(-1)) && isRegular(part[0])
			? `${text} ${part}`
			: text + part,
	);
}

/**
 * The same document with all commands written tightly one after another
 * (T*[(a)]TJ/F1 12 Tf), the way some programs (e.g. Ghostscript) write them.
 */
export async function writtenTightly(bytes: Uint8Array): Promise<Uint8Array> {
	const doc = await PDFDocument.load(bytes, { updateMetadata: false });
	const tight = (content: Uint8Array): Uint8Array =>
		Buffer.from(
			joinTightly(
				parseContentStream(content).flatMap(({ operator, operands }) => [
					...operands.map(formatOperand),
					operator,
				]),
			),
			"latin1",
		);
	const { context } = doc;
	const pages = contentsOf(doc).slice(0, doc.getPageCount());
	for (const [i, page] of doc.getPages().entries()) {
		const old = page.node.get(PDFName.of("Contents"));
		for (const ref of old instanceof PDFArray ? old.asArray() : [old]) {
			// Otherwise it would stay in the file unused.
			if (ref instanceof PDFRef) {
				context.delete(ref);
			}
		}
		page.node.set(
			PDFName.of("Contents"),
			context.register(
				context.flateStream(tight(pages[i]?.bytes ?? new Uint8Array())),
			),
		);
	}
	return doc.save();
}
