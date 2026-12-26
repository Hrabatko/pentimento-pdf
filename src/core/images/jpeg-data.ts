// Data a JPG photo carries inside itself besides the picture (specs 021 and
// 027): when and where it was taken, the camera, a thumbnail, comments. What the
// picture is decoded from stays byte by byte, so the photo looks the same.

const START = 0xd8;
const END = 0xd9;
const SCAN = 0xda;
const COMMENT = 0xfe;

const isApplication = (marker: number): boolean =>
	marker >= 0xe0 && marker <= 0xef;

/** Markers without a length: fill, restarts inside the picture. */
const isAlone = (marker: number): boolean =>
	marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

/** The only application data that change what the picture looks like. */
const NEEDED: ReadonlyMap<number, string> = new Map([
	[0xe0, "JFIF\0"],
	[0xe2, "ICC_PROFILE\0"],
	[0xee, "Adobe"],
]);

/** Some programs end the data with a new line or zeros; that tells nothing. */
const isFiller = (byte: number): boolean =>
	byte === 0 || byte === 0x0a || byte === 0x0d || byte === 0x20;

const startsWith = (bytes: Uint8Array, at: number, text: string): boolean =>
	[...text].every((letter, i) => bytes[at + i] === letter.charCodeAt(0));

/** Where the picture data that begin at `from` end: at the next marker. */
function endOfScan(bytes: Uint8Array, from: number): number {
	let at = bytes.indexOf(0xff, from);
	while (at >= 0) {
		const next = bytes[at + 1] ?? 0;
		if (next !== 0 && next !== 0xff && !isAlone(next)) {
			return at;
		}
		at = bytes.indexOf(0xff, at + 1);
	}
	return bytes.length;
}

/**
 * The photo without the data; null = there are none (or it isn't a JPG).
 * A damaged one is cleaned as far as it can be read.
 */
export function withoutPhotoData(bytes: Uint8Array): Uint8Array | null {
	if (bytes[0] !== 0xff || bytes[1] !== START) {
		return null;
	}
	const kept: Uint8Array[] = [];
	let copied = 0;
	const leaveOut = (from: number, to: number): void => {
		kept.push(bytes.subarray(copied, from));
		copied = to;
	};
	let at = 2;
	while (at + 1 < bytes.length && bytes[at] === 0xff) {
		const marker = bytes[at + 1] ?? 0;
		if (marker === 0xff) {
			at++;
			continue;
		}
		if (isAlone(marker)) {
			at += 2;
			continue;
		}
		if (marker === END) {
			// Phones put more pictures behind the end (a depth map, a video).
			if (!bytes.subarray(at + 2).every(isFiller)) {
				leaveOut(at + 2, bytes.length);
			}
			break;
		}
		const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
		const end = Math.min(at + 2 + Math.max(length, 2), bytes.length);
		const needed = NEEDED.get(marker);
		if (
			marker === COMMENT ||
			(isApplication(marker) &&
				(needed === undefined || !startsWith(bytes, at + 4, needed)))
		) {
			leaveOut(at, end);
		}
		at = marker === SCAN ? endOfScan(bytes, end) : end;
	}
	if (copied === 0) {
		return null;
	}
	kept.push(bytes.subarray(copied));
	const result = new Uint8Array(
		kept.reduce((sum, { length }) => sum + length, 0),
	);
	let to = 0;
	for (const part of kept) {
		result.set(part, to);
		to += part.length;
	}
	return result;
}
