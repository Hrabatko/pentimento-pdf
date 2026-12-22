// Encrypting texts that pdf-lib leaves readable in a password-protected file
// (finding Z-011). When saving, pdf-lib encrypts streams only. Most objects are
// packed in object streams, so their texts are encrypted with them; but some
// objects it writes on their own (PDFStreamWriter: the catalog, pages, streams'
// dictionaries, signatures, objects with a generation number other than 0).
// Their texts — a link's address, a note, the title — stayed readable without
// the password, and a reader "decrypted" them to nothing.
// ISO 32000-1, 7.6.1: every string is encrypted except those in the encryption
// dictionary, in the trailer, in object streams, and a signature's Contents.
import {
	PDFArray,
	PDFCatalog,
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	type PDFObject,
	PDFPageLeaf,
	PDFPageTree,
	type PDFRef,
	PDFStream,
	PDFString,
} from "@cantoo/pdf-lib";

type EncryptBytes = (bytes: Uint8Array) => Uint8Array;

const TYPE = PDFName.of("Type");
const CONTENTS = PDFName.of("Contents");
const BYTE_RANGE = PDFName.of("ByteRange");

/** Does pdf-lib write the object on its own, not in an object stream? */
function writtenAlone(ref: PDFRef, object: PDFObject): boolean {
	return (
		object instanceof PDFStream ||
		object instanceof PDFCatalog ||
		object instanceof PDFPageTree ||
		object instanceof PDFPageLeaf ||
		ref.generationNumber !== 0 ||
		(object instanceof PDFDict && object.lookup(TYPE) === PDFName.of("Sig"))
	);
}

const hex = (bytes: Uint8Array): string =>
	Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

function encrypted(
	text: PDFString | PDFHexString,
	encrypt: EncryptBytes,
): PDFHexString {
	return PDFHexString.of(hex(encrypt(text.asBytes())));
}

/** Replaces the texts directly in the object (not behind references). */
function encryptIn(object: PDFObject, encrypt: EncryptBytes): void {
	if (object instanceof PDFStream) {
		encryptIn(object.dict, encrypt);
	} else if (object instanceof PDFDict) {
		const isSignature = object.has(BYTE_RANGE);
		for (const [key, value] of object.entries()) {
			if (isSignature && key === CONTENTS) {
				continue;
			}
			if (value instanceof PDFString || value instanceof PDFHexString) {
				object.set(key, encrypted(value, encrypt));
			} else {
				encryptIn(value, encrypt);
			}
		}
	} else if (object instanceof PDFArray) {
		object.asArray().forEach((value, index) => {
			if (value instanceof PDFString || value instanceof PDFHexString) {
				object.set(index, encrypted(value, encrypt));
			} else {
				encryptIn(value, encrypt);
			}
		});
	}
}

/**
 * Encrypts these texts in a document that has its password set
 * (PDFDocument.encrypt). Call it once, right before saving with object streams
 * (pdf-lib's default for an AES-256 file).
 */
export function encryptLooseStrings(doc: PDFDocument): void {
	const { context } = doc;
	const { security, trailerInfo } = context;
	if (security === undefined) {
		throw new Error("The document has no password set.");
	}
	for (const [ref, object] of context.enumerateIndirectObjects()) {
		if (ref !== trailerInfo.Encrypt && writtenAlone(ref, object)) {
			encryptIn(
				object,
				security.getEncryptFn(ref.objectNumber, ref.generationNumber),
			);
		}
	}
}
