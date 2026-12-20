// Files Windows started the program with (Open with → Pentimento PDF, spec
// 014; images since 019). Without Electron, for tests in Node.js.

/** A file the program opens: a PDF or a JPG/PNG image (019), by its extension. */
export function isOpenablePath(path: string): boolean {
	return /\.(pdf|png|jpe?g)$/i.test(path);
}

/**
 * PDF and image paths from the command line. Switches ("--…", Chromium adds
 * some too) and other files are skipped. `skip` = the number of leading
 * arguments that aren't files (the executable; for the program started from
 * the project folder also the folder ".").
 */
export function filePathsFromArgs(
	argv: readonly string[],
	skip: number,
): string[] {
	return argv
		.slice(skip)
		.filter((arg) => !arg.startsWith("-") && isOpenablePath(arg));
}

/**
 * Data from a second start of the program is external input (another
 * process): only a list of text paths to PDFs and images is accepted.
 */
export function parseLaunchData(value: unknown): string[] {
	if (typeof value !== "object" || value === null || !("files" in value)) {
		return [];
	}
	const files: unknown = value.files;
	return Array.isArray(files)
		? files.filter(
				(file): file is string =>
					typeof file === "string" && isOpenablePath(file),
			)
		: [];
}
