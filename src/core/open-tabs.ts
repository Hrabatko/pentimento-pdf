// The documents open in one window (spec 015): their order and which one the
// user sees. Only the rules, without the documents themselves.
import { joinMessages, type Message, message } from "./i18n/index.ts";

/** More would only fill the memory of the computer (owner's decision 2026-11-18). */
export const MAX_TABS = 10;

export interface OpenTabs<T> {
	/** From the left. */
	readonly tabs: readonly T[];
	/** The one the user sees; null = nothing is open. */
	readonly active: T | null;
}

export const NO_TABS: OpenTabs<never> = { tabs: [], active: null };

/** A new tab is the last one on the right and the user sees it. */
export function withTab<T>({ tabs }: OpenTabs<T>, tab: T): OpenTabs<T> {
	return { tabs: [...tabs, tab], active: tab };
}

export function withActive<T>(open: OpenTabs<T>, tab: T): OpenTabs<T> {
	return open.tabs.includes(tab) ? { ...open, active: tab } : open;
}

/**
 * After closing the tab the user sees the one on its left, after the first one
 * the one on its right. Closing another tab changes nothing for the user.
 */
export function withoutTab<T>(open: OpenTabs<T>, tab: T): OpenTabs<T> {
	const at = open.tabs.indexOf(tab);
	const tabs = open.tabs.filter((each) => each !== tab);
	return {
		tabs,
		active:
			open.active === tab ? (tabs[Math.max(at - 1, 0)] ?? null) : open.active,
	};
}

/** The next (1) or the previous (-1) tab, round and round; null = no other. */
export function neighbour<T>(
	{ tabs, active }: OpenTabs<T>,
	step: 1 | -1,
): T | null {
	if (active === null || tabs.length < 2) {
		return null;
	}
	const at = tabs.indexOf(active) + step;
	return tabs[(at + tabs.length) % tabs.length] ?? null;
}

/** `names` = files that weren't opened because of the limit. */
export function limitMessage(names: readonly string[]): Message {
	const limit = message("tabs.limit", { count: MAX_TABS });
	return names.length === 0
		? limit
		: joinMessages([
				limit,
				message("tabs.notOpened", { files: names.join(", ") }),
			]);
}
