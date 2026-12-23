// Writing a document to disk so that the original can't be damaged (spec 014).
import { randomUUID } from "node:crypto";
import { type FileHandle, open, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

export type WriteResult = "ok" | "write-failed";

/** Some disks (e.g. network ones) can't confirm that the data is written. */
const SYNC_NOT_SUPPORTED: ReadonlySet<unknown> = new Set([
	"EINVAL",
	"EISDIR", // Windows "incorrect function" as Node.js names it.
	"ENOSYS",
	"ENOTSUP",
]);

async function sync(file: FileHandle): Promise<void> {
	try {
		await file.sync();
	} catch (error) {
		const code = error instanceof Error && "code" in error ? error.code : null;
		if (!SYNC_NOT_SUPPORTED.has(code)) {
			throw error;
		}
	}
}

/**
 * Writing through a temporary file and a rename: when writing fails (full
 * disk, the file open in another program), the original file stays intact.
 * The rename comes only after Windows has the data really on the disk;
 * otherwise a power failure could leave an empty file instead of the document
 * (finding Z-034).
 */
export async function writeSafely(
	path: string,
	bytes: Uint8Array,
): Promise<WriteResult> {
	// Not derived from the document's name: together with a long one it would
	// exceed the 255 characters Windows allows (finding Z-029).
	const temporary = join(dirname(path), `.pentimento-${randomUUID()}.tmp`);
	try {
		const file = await open(temporary, "wx");
		try {
			await file.writeFile(bytes);
			await sync(file);
		} finally {
			await file.close();
		}
		await rename(temporary, path);
		return "ok";
	} catch (error) {
		console.error("Soubor se nepodařilo zapsat:", error);
		await rm(temporary, { force: true }).catch(() => undefined);
		return "write-failed";
	}
}
