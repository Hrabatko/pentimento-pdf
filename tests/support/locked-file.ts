// A file another program holds open so that nobody else can read it, such as a
// document being written or scanned (finding Z-030). Node.js can't open a file
// like that, Windows PowerShell can.
import { spawn } from "node:child_process";
import { once } from "node:events";

/** Locks the file; the returned function unlocks it. */
export async function lockFile(path: string): Promise<() => Promise<void>> {
	const holder = spawn(
		"powershell.exe",
		[
			"-NoProfile",
			"-Command",
			"$file = [IO.File]::Open($env:LOCKED_FILE, 'Open', 'ReadWrite', 'None'); 'locked'; [void][Console]::In.ReadLine(); $file.Close()",
		],
		{
			env: { ...process.env, LOCKED_FILE: path },
			stdio: ["pipe", "pipe", "inherit"],
		},
	);
	const ended = once(holder, "exit");
	const [answer] = await Promise.race([once(holder.stdout, "data"), ended]);
	if (!String(answer).startsWith("locked")) {
		throw new Error(`Soubor ${path} se nepodařilo zamknout.`);
	}
	return async () => {
		holder.stdin.end("\n");
		await ended;
	};
}
