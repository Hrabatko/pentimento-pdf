// Many new random walks through the app (tests/e2e/random-walk.spec.ts), each
// 50 steps long: some after every batch of work, many before a release, or to
// repeat one that failed. Every number is walked twice, calmly and in a hurry.
//   npm run walk                    10 new numbers (20 walks)
//   npm run walk -- 50              50 new numbers (100 walks, before a release)
//   npm run walk -- opakovat 1234   repeats the walk number 1234
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const STEPS = 50;

/** Numbers of the walks by the arguments; null = the arguments make no sense. */
export function walkNumbers(
	[argument, repeated]: readonly string[],
	firstNew: number,
): number[] | null {
	if (argument === "opakovat") {
		return /^\d+$/.test(repeated ?? "") ? [Number(repeated)] : null;
	}
	const count = argument === undefined ? 10 : Number(argument);
	return Number.isInteger(count) && count > 0 && count <= 1000
		? Array.from({ length: count }, (_, i) => firstNew + i)
		: null;
}

if (import.meta.main) {
	// The walks of the fixed set are 1–6; new numbers never meet them.
	const firstNew = 1000 + Math.floor(Math.random() * 1_000_000) * 1000;
	const numbers = walkNumbers(process.argv.slice(2), firstNew);
	if (numbers === null) {
		console.error("Použití: npm run walk -- [počet 1–1000 | opakovat ČÍSLO]");
		process.exit(1);
	}
	const { status } = spawnSync(
		process.execPath,
		[
			join("node_modules", "@playwright", "test", "cli.js"),
			"test",
			"--project=ui",
			"random-walk",
		],
		{
			stdio: "inherit",
			env: {
				...process.env,
				PENTIMENTO_WALKS: numbers.join(","),
				PENTIMENTO_WALK_STEPS: String(STEPS),
			},
		},
	);
	process.exit(status ?? 1);
}
