// Undo/Redo: whole document states in sequence. Simple and reliable —
// undoing just switches to an earlier state (spec 003).

export const MIN_UNDO_STEPS = 50;

/**
 * Every step keeps the whole file: 50 steps with a 100 MB scan took 5 GB
 * (finding Z-004). Above this size the oldest steps are forgotten, but never
 * below MIN_LARGE_UNDO_STEPS. Files up to 20 MB keep all MIN_UNDO_STEPS.
 */
export const MAX_UNDO_BYTES = 1024 ** 3;
export const MIN_LARGE_UNDO_STEPS = 10;

export class History<T> {
	private readonly states: T[];
	private position = 0;
	private readonly limit: number;
	private readonly bytesOf: ((state: T) => Uint8Array) | null;

	/**
	 * `limit` = how many steps back to remember (at least MIN_UNDO_STEPS).
	 * `bytesOf` = the file a state keeps in memory; without it states count as
	 * small.
	 */
	constructor(
		initial: T,
		limit: number = MIN_UNDO_STEPS,
		bytesOf: ((state: T) => Uint8Array) | null = null,
	) {
		this.states = [initial];
		this.limit = Math.max(limit, MIN_UNDO_STEPS);
		this.bytesOf = bytesOf;
	}

	get current(): T {
		const state = this.states[this.position];
		if (state === undefined) {
			throw new Error("Historie je prázdná.");
		}
		return state;
	}

	get canUndo(): boolean {
		return this.position > 0;
	}

	get canRedo(): boolean {
		return this.position < this.states.length - 1;
	}

	/** A new state after an edit; discards everything that could be redone. */
	push(state: T): void {
		this.states.splice(this.position + 1);
		this.states.push(state);
		while (this.isTooLong()) {
			this.states.shift();
		}
		this.position = this.states.length - 1;
	}

	/** The same state written in another way: no new step, Redo stays. */
	replace(state: T): void {
		this.states[this.position] = state;
	}

	private isTooLong(): boolean {
		const steps = this.states.length - 1;
		return (
			steps > this.limit ||
			(steps > MIN_LARGE_UNDO_STEPS && this.size() > MAX_UNDO_BYTES)
		);
	}

	private size(): number {
		const { bytesOf } = this;
		if (bytesOf === null) {
			return 0;
		}
		// Setting a password changes no bytes: such states share one file.
		const files = new Set(this.states.map(bytesOf));
		return [...files].reduce((sum, file) => sum + file.byteLength, 0);
	}

	undo(): T | null {
		if (!this.canUndo) {
			return null;
		}
		this.position--;
		return this.current;
	}

	redo(): T | null {
		if (!this.canRedo) {
			return null;
		}
		this.position++;
		return this.current;
	}
}
