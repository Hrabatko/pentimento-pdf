// A document with paragraphs of all kinds (018): justified, aligned to one
// side, with an indent, in columns, in a list and in a table. For the tests of
// the interface and for the owner's manual test.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@cantoo/fontkit";
import {
	PageSizes,
	PDFDocument,
	type PDFFont,
	type PDFPage,
} from "@cantoo/pdf-lib";

export const PARAGRAPHS = {
	heading: "Smlouva o poskytování služeb",
	/** Justified; the word between the stars is bold. */
	justified:
		"Poskytovatel se zavazuje poskytovat objednateli služby v rozsahu *sjednaném* v příloze této smlouvy a objednatel se zavazuje za ně platit cenu podle článku 3. Služby se poskytují každý pracovní den od 8 do 16 hodin, v Praze a v Brně i o sobotách, pokud se smluvní strany nedohodnou jinak.",
	second:
		"Celková cena služeb nepřesáhne 10 000 Kč měsíčně. Objednatel ji uhradí na základě faktury do 14 dnů od jejího doručení, a to převodem na účet poskytovatele uvedený v záhlaví.",
	left: "Odstavec zarovnaný vlevo má řádky různé délky. Příliš žluťoučký kůň úpěl ďábelské ódy, zatímco vlk šel mlhou a hledal ve křoví své boty. Text pod tímto odstavcem je hned na dalším řádku, takže při prodloužení se s ním překryje.",
	belowLeft: "Tady už je jiný text, menší a modrý.",
	item: "První položka seznamu je delší, aby se zalomila na druhý řádek a bylo vidět, že text pokračuje za odrážkou.",
	shortItem: "Druhá položka je krátká.",
	address: ["Contoso s.r.o.", "Dlouhá 12", "110 00 Praha 1"],
	centered:
		"Odstavec na střed má řádky různé délky, které mají společný střed. Hodí se třeba na motto nebo na upozornění pod nadpisem dokumentu.",
	indented: [
		"První odstavec s odsazením prvního řádku. Mezi odstavci není mezera, takže je od sebe odlišuje jen odsazení a kratší poslední řádek toho předchozího.",
		"Druhý odstavec s odsazením navazuje bez mezery. Jeho text má také několik řádků, aby se dalo poznat, že jde o samostatný celek.",
	],
	columns: [
		"Text ve dvou sloupcích vypadá jako v časopise. Řádky vedlejšího sloupce leží ve stejné výšce, ale k odstavci nepatří a nesmí se s ním spojit.",
		"Druhý sloupec má vlastní text. Když se první sloupec upraví, tenhle zůstane přesně tak, jak byl, protože jde o jiný odstavec na stejné stránce.",
	],
	table: [
		["Položka", "Množství", "Cena"],
		["Grafický návrh webu", "1 ks", "15 000 Kč"],
		["Tisk letáků A5", "200 ks", "1 500 Kč"],
		["Doprava a balení", "1 ks", "300 Kč"],
	],
} as const;

/** The text without the marks of bold words. */
export const plain = (text: string): string => text.replaceAll("*", "");

interface Fonts {
	readonly regular: PDFFont;
	readonly bold: PDFFont;
}

interface Style {
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly size?: number;
	readonly align?: "left" | "justify" | "center";
	readonly indent?: number;
	readonly bold?: boolean;
	/** An operator setting the colour. */
	readonly color?: string;
}

interface Word {
	readonly text: string;
	readonly font: PDFFont;
	readonly width: number;
}

/** Divides the words into rows no longer than the width. */
function rowsOf(
	words: readonly Word[],
	lengthOf: (row: readonly Word[]) => number,
	width: number,
	indent: number,
): Word[][] {
	const rows: Word[][] = [[]];
	for (const word of words) {
		const row = rows.at(-1) ?? [];
		const room = width - (rows.length === 1 ? indent : 0);
		if (row.length > 0 && lengthOf([...row, word]) > room) {
			rows.push([word]);
		} else {
			row.push(word);
		}
	}
	return rows;
}

/**
 * Divides the text into rows and draws each of them at once, like text editors
 * do. Returns the next baseline.
 */
function setText(
	page: PDFPage,
	fonts: Fonts,
	text: string,
	style: Style,
): number {
	const { x, y, width, size = 11, align = "left", indent = 0 } = style;
	const { bold: isBold = false, color = "0 g" } = style;
	const [regular, bold] = [fonts.regular, fonts.bold].map((font) => ({
		font,
		key: page.node.newFontDictionary(font.name, font.ref).toString(),
	}));
	const keyOf = (font: PDFFont): string =>
		(font === fonts.bold ? bold : regular)?.key ?? "";
	const words = text.split(" ").map((written): Word => {
		const font = isBold || written.startsWith("*") ? fonts.bold : fonts.regular;
		const word = plain(written);
		return { text: word, font, width: font.widthOfTextAtSize(word, size) };
	});
	const space = fonts.regular.widthOfTextAtSize(" ", size);
	const lengthOf = (row: readonly Word[]): number =>
		row.reduce((sum, word) => sum + word.width + space, -space);
	const leading = 1.4 * size;
	const rows = rowsOf(words, lengthOf, width, indent);
	const content = rows.map((row, i) => {
		const start = i === 0 ? indent : 0;
		const spare = width - start - lengthOf(row);
		const isStretched = align === "justify" && i < rows.length - 1;
		const stretch = isStretched ? spare / Math.max(1, row.length - 1) : 0;
		const left = x + start + (align === "center" ? spare / 2 : 0);
		let shown = "";
		let last: PDFFont | null = null;
		for (const [j, word] of row.entries()) {
			const isEnd = j === row.length - 1;
			if (word.font !== last) {
				shown += `${last === null ? "" : "] TJ "}${keyOf(word.font)} ${size} Tf [`;
				last = word.font;
			}
			shown += word.font.encodeText(word.text + (isEnd ? "" : " ")).toString();
			shown += isEnd ? "] TJ" : ` ${((-stretch * 1000) / size).toFixed(3)} `;
		}
		return `BT ${left.toFixed(3)} ${(y - i * leading).toFixed(3)} Td ${shown} ET`;
	});
	const { context } = page.doc;
	page.node.addContentStream(
		context.register(context.stream(`q ${color} ${content.join("\n")} Q\n`)),
	);
	return y - rows.length * leading;
}

export async function paragraphDocument(root: string): Promise<PDFDocument> {
	const doc = await PDFDocument.create();
	doc.registerFontkit(fontkit);
	doc.setTitle("Odstavce");
	const embed = async (name: string): Promise<PDFFont> =>
		doc.embedFont(
			await readFile(
				join(
					root,
					"node_modules/@expo-google-fonts/noto-sans",
					name,
					`NotoSans_${name}.ttf`,
				),
			),
			{ subset: true },
		);
	const fonts: Fonts = {
		regular: await embed("400Regular"),
		bold: await embed("700Bold"),
	};
	const [x, width] = [60, 475];

	const first = doc.addPage(PageSizes.A4);
	setText(first, fonts, PARAGRAPHS.heading, {
		x,
		y: 770,
		width,
		size: 18,
		bold: true,
	});
	let y = setText(first, fonts, PARAGRAPHS.justified, {
		x,
		y: 735,
		width,
		align: "justify",
	});
	y = setText(first, fonts, PARAGRAPHS.second, {
		x,
		y: y - 8,
		width,
		align: "justify",
	});
	y = setText(first, fonts, PARAGRAPHS.left, { x, y: y - 20, width: 300 });
	setText(first, fonts, PARAGRAPHS.belowLeft, {
		x,
		y,
		width,
		size: 9,
		color: "0 0.2 0.7 rg",
	});
	y -= 40;
	for (const item of [PARAGRAPHS.item, PARAGRAPHS.shortItem]) {
		setText(first, fonts, "•", { x: x + 6, y, width: 10 });
		y = setText(first, fonts, item, { x: x + 20, y, width: 320 });
	}
	for (const [i, line] of PARAGRAPHS.address.entries()) {
		setText(first, fonts, line, { x, y: y - 25 - 15.4 * i, width });
	}

	const second = doc.addPage(PageSizes.A4);
	y = setText(second, fonts, PARAGRAPHS.centered, {
		x: 110,
		y: 770,
		width: 375,
		align: "center",
	});
	y -= 20;
	for (const text of PARAGRAPHS.indented) {
		y = setText(second, fonts, text, { x, y, width, indent: 24 });
	}
	y -= 20;
	for (const [i, text] of PARAGRAPHS.columns.entries()) {
		setText(second, fonts, text, { x: x + i * 245, y, width: 230, size: 10 });
	}
	y -= 110;
	for (const row of PARAGRAPHS.table) {
		for (const [i, cell] of row.entries()) {
			setText(second, fonts, cell, {
				x: x + i * 160,
				y,
				width: 150,
				bold: row === PARAGRAPHS.table[0],
			});
		}
		y -= 18;
	}
	return doc;
}
