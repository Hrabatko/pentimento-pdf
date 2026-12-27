// Check before publishing (spec 016): nothing private may get into the public
// copy of the project. Checks a list of files:
//   - tests/data/ may contain only test-data.ts (the owner's real documents
//     must never be published; generated test PDFs are not versioned);
//   - binary files only from an allowlist (app icons, README screenshots) —
//     e.g. a photo of a signature must never get in;
//   - no private terms (name, e-mail, initials, user name) in file names or
//     texts. The terms are NOT stored in the project: they come from a private
//     file outside it (PENTIMENTO_PRIVATE_TERMS or %APPDATA%\pentimento-private-terms.txt,
//     one term per line) and from this computer (Windows user name).
// Without a folder it also checks everything a push would send besides the
// current files (finding Z-034): every version of the files in the commits that
// are not on GitHub yet — also of files deleted since — and their messages,
// authors and version tags.
// Usage: node scripts/public-check.ts [folder]   (default: files tracked by git)
import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { join, relative } from "node:path";

export interface PublicFile {
	/** Path relative to the project root, with forward slashes. */
	readonly path: string;
	readonly bytes: Uint8Array;
}

export interface Violation {
	readonly path: string;
	readonly reason: string;
}

/** The only file allowed in tests/data/ (generated PDFs aren't versioned). */
const TEST_DATA_ALLOWED = "tests/data/test-data.ts";

/** Binary files allowed in the public copy. */
const BINARY_ALLOWED: ReadonlySet<string> = new Set([
	"public/icons/icon-512.png",
	"public/icons/icon.ico",
	// Screenshots in the README: made-up documents (scripts/store-screenshots.ts).
	...["hide-data", "hidden-copy", "edit-text", "images"].flatMap((name) => [
		`docs/images/cs-${name}.png`,
		`docs/images/en-${name}.png`,
	]),
]);

/** Store package tiles rendered from the app icon (scripts/generate-icons.ts). */
const STORE_TILE = /^installer\/appx\/[A-Za-z0-9_.-]+\.png$/;

function isAllowedBinary(path: string): boolean {
	return BINARY_ALLOWED.has(path) || STORE_TILE.test(path);
}

const TEXT_EXTENSIONS =
	/\.(ts|mts|cts|js|mjs|cjs|json|jsonc|md|html|css|svg|yml|yaml|txt|cmd|ps1|gitignore|gitattributes)$/i;

/** Files without an extension that are text (e.g. LICENSE). */
const TEXT_NAMES = /(^|\/)(LICENSE|\.gitignore|\.gitattributes)$/;

function isText(path: string): boolean {
	return TEXT_EXTENSIONS.test(path) || TEXT_NAMES.test(path);
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A term as a case-insensitive pattern. Short terms (e.g. initials) match
 * only as whole words, so that they don't match inside ordinary words.
 */
export function termPattern(term: string): RegExp {
	const escaped = escapeRegExp(term);
	return term.length <= 5
		? new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu")
		: new RegExp(escaped, "iu");
}

function termPatterns(privateTerms: readonly string[]): RegExp[] {
	return privateTerms
		.map((term) => term.trim())
		.filter((term) => term.length >= 3)
		.map((term) => termPattern(term));
}

function hasPrivateTerm(
	text: string,
	privateTerms: readonly string[],
): boolean {
	return termPatterns(privateTerms).some((pattern) => pattern.test(text));
}

/** Checks the files of a public copy; an empty list = everything is fine. */
export function checkPublicFiles(
	files: readonly PublicFile[],
	privateTerms: readonly string[],
): Violation[] {
	const violations: Violation[] = [];
	const patterns = termPatterns(privateTerms);
	const decoder = new TextDecoder("utf-8", { fatal: false });
	for (const file of files) {
		const { path } = file;
		if (path.startsWith("tests/data/") && path !== TEST_DATA_ALLOWED) {
			violations.push({
				path,
				reason: "soubor v tests/data/ (smí tam být jen test-data.ts)",
			});
			continue;
		}
		if (!isText(path) && !isAllowedBinary(path)) {
			violations.push({ path, reason: "binární soubor mimo povolený seznam" });
			continue;
		}
		const content = isText(path) ? decoder.decode(file.bytes) : "";
		for (const pattern of patterns) {
			if (pattern.test(path)) {
				violations.push({ path, reason: "soukromý výraz v názvu souboru" });
			}
			if (pattern.test(content)) {
				const line = content
					.split("\n")
					.findIndex((text) => pattern.test(text));
				violations.push({
					path,
					reason: `soukromý výraz na řádku ${line + 1}`,
				});
			}
		}
	}
	return violations;
}

/** Private terms: from the private file outside the project and from this computer. */
export async function loadPrivateTerms(): Promise<string[] | null> {
	const file =
		process.env["PENTIMENTO_PRIVATE_TERMS"] ??
		join(process.env["APPDATA"] ?? homedir(), "pentimento-private-terms.txt");
	let text: string;
	try {
		text = await readFile(file, "utf8");
	} catch {
		return null;
	}
	const terms = text
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line !== "" && !line.startsWith("#"));
	return [...terms, userInfo().username];
}

async function filesInFolder(
	root: string,
	folder = root,
): Promise<PublicFile[]> {
	const result: PublicFile[] = [];
	for (const entry of await readdir(folder, { withFileTypes: true })) {
		const path = join(folder, entry.name);
		if (entry.isDirectory()) {
			if (entry.name === ".git" || entry.name === "node_modules") {
				continue;
			}
			result.push(...(await filesInFolder(root, path)));
		} else if (entry.isFile()) {
			result.push({
				path: relative(root, path).replaceAll("\\", "/"),
				bytes: new Uint8Array(await readFile(path)),
			});
		}
	}
	return result;
}

async function trackedFiles(root: string): Promise<PublicFile[]> {
	const list = execFileSync("git", ["ls-files"], {
		cwd: root,
		encoding: "utf8",
	})
		.split("\n")
		.filter(Boolean);
	return Promise.all(
		list.map(async (path) => ({
			path,
			bytes: new Uint8Array(await readFile(join(root, path))),
		})),
	);
}

/** The branch on GitHub as this computer knows it (after the last push or fetch). */
const PUBLISHED = "origin/main";

function git(root: string, args: readonly string[], input = ""): Buffer {
	return execFileSync("git", args, {
		cwd: root,
		input,
		maxBuffer: 1 << 30,
		stdio: ["pipe", "pipe", "pipe"],
	});
}

/** Contents of git objects, in the order of `ids` (output of cat-file --batch). */
function readBlobs(root: string, ids: readonly string[]): Uint8Array[] {
	const output = git(root, ["cat-file", "--batch"], `${ids.join("\n")}\n`);
	const result: Uint8Array[] = [];
	let at = 0;
	for (const id of ids) {
		const headerEnd = output.indexOf("\n", at);
		const [found, type, size] = output
			.toString("utf8", at, headerEnd)
			.split(" ");
		if (found !== id || type !== "blob") {
			throw new Error(`Git nevydal obsah souboru ${id}.`);
		}
		const start = headerEnd + 1;
		const end = start + Number(size);
		result.push(new Uint8Array(output.subarray(start, end)));
		at = end + 1;
	}
	return result;
}

/** Files added or changed in one commit (compared with all its parents). */
function changedFiles(
	root: string,
	commit: string,
): { path: string; id: string }[] {
	const parts = git(root, [
		"diff-tree",
		"-r",
		"-m",
		"--root",
		"--no-commit-id",
		"--no-renames",
		"--diff-filter=d",
		"-z",
		commit,
	])
		.toString("utf8")
		.split("\0");
	const result: { path: string; id: string }[] = [];
	// Pairs: ":old-mode new-mode old-id new-id status", path.
	for (let i = 0; i + 1 < parts.length; i += 2) {
		const id = parts[i]?.split(" ")[3];
		const path = parts[i + 1];
		if (id !== undefined && path !== undefined) {
			result.push({ path, id });
		}
	}
	return result;
}

/** Commits and tags a push would send: their files, messages and authors. */
export function checkUnpublishedCommits(
	root: string,
	privateTerms: readonly string[],
): Violation[] {
	const known = git(root, ["for-each-ref", `refs/remotes/${PUBLISHED}`]);
	const published = known.length > 0;
	const range = published ? [`${PUBLISHED}..HEAD`] : ["HEAD"];
	const commits = git(root, ["rev-list", ...range])
		.toString("utf8")
		.split("\n")
		.filter(Boolean);
	const violations: Violation[] = [];
	const checked = new Set<string>();
	const describe = (path: string, reason: string, place: string): void => {
		violations.push({ path: `${place}: ${path}`, reason });
	};
	for (const commit of commits) {
		const place = `commit ${commit.slice(0, 7)}`;
		const files = changedFiles(root, commit).filter(({ path, id }) => {
			const key = `${id} ${path}`;
			const isNew = !checked.has(key);
			checked.add(key);
			return isNew;
		});
		const contents = readBlobs(
			root,
			files.map(({ id }) => id),
		);
		const found = checkPublicFiles(
			files.map(({ path }, i) => ({
				path,
				bytes: contents[i] ?? new Uint8Array(),
			})),
			privateTerms,
		);
		for (const { path, reason } of found) {
			describe(path, reason, place);
		}
		const text = git(root, [
			"show",
			"--no-patch",
			"--format=%an%n%ae%n%cn%n%ce%n%B",
			commit,
		]);
		if (hasPrivateTerm(text.toString("utf8"), privateTerms)) {
			describe("zpráva nebo autor", "soukromý výraz", place);
		}
	}
	const tags = git(root, [
		"for-each-ref",
		"refs/tags",
		"--merged=HEAD",
		...(published ? [`--no-merged=${PUBLISHED}`] : []),
		"--format=%(refname:short)",
	])
		.toString("utf8")
		.split("\n")
		.filter(Boolean);
	for (const tag of tags) {
		const text = git(root, [
			"for-each-ref",
			`refs/tags/${tag}`,
			"--format=%(refname:short) %(taggername) %(taggeremail) %(contents)",
		]);
		if (hasPrivateTerm(text.toString("utf8"), privateTerms)) {
			describe("název, zpráva nebo autor", "soukromý výraz", `značka ${tag}`);
		}
	}
	return violations;
}

/** Runs the check on a folder (or the tracked files); returns the violations. */
export async function runPublicCheck(
	folder: string | null,
	root: string,
): Promise<Violation[]> {
	const terms = await loadPrivateTerms();
	if (terms === null) {
		throw new Error(
			"Chybí soukromý seznam výrazů (PENTIMENTO_PRIVATE_TERMS nebo %APPDATA%\\pentimento-private-terms.txt); bez něj kontrola nemůže proběhnout.",
		);
	}
	if (folder !== null) {
		return checkPublicFiles(await filesInFolder(folder), terms);
	}
	return [
		...checkPublicFiles(await trackedFiles(root), terms),
		...checkUnpublishedCommits(root, terms),
	];
}

if (import.meta.main) {
	const root = join(import.meta.dirname, "..");
	const folder = process.argv[2] ?? null;
	const violations = await runPublicCheck(folder, root);
	for (const { path, reason } of violations) {
		console.error(`✗ ${path}: ${reason}`);
	}
	if (violations.length > 0) {
		console.error(
			`Kontrola před zveřejněním NEPROŠLA (${violations.length} nálezů).`,
		);
		process.exit(1);
	}
	console.log("Kontrola před zveřejněním prošla.");
}
