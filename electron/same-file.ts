// Do two paths lead to the same file (spec 027)? A copy without personal data
// must never replace the original, whatever way it was reached: other letter
// case, a short name, a mapped drive or a link.
import { stat } from "node:fs/promises";
import { resolve } from "node:path";

export async function isSameFile(a: string, b: string): Promise<boolean> {
	if (resolve(a).toLowerCase() === resolve(b).toLowerCase()) {
		return true;
	}
	try {
		const [first, second] = await Promise.all(
			[a, b].map((path) => stat(path, { bigint: true })),
		);
		return (
			first !== undefined &&
			second !== undefined &&
			first.ino !== 0n &&
			first.ino === second.ino &&
			first.dev === second.dev
		);
	} catch {
		// One of them doesn't exist yet: a new file.
		return false;
	}
}
