// Actions with the open document run one after another: edits, Undo/Redo,
// saving and splitting. An action the user starts during another one (fast
// clicking, Ctrl+S during an edit) is not lost, it just waits.

export class ActionQueue {
	#last: Promise<unknown> = Promise.resolve();
	/** Actions running or waiting whose result closing the window would lose. */
	#unfinished = 0;
	/** How many of them wait for the user's answer now. */
	#asking = 0;

	/**
	 * Would closing the window lose something not done yet? Recognising a long
	 * scan takes minutes (finding Z-043). An action only asking the user
	 * something has nothing to lose yet.
	 */
	get isWorking(): boolean {
		return this.#unfinished > this.#asking;
	}

	/**
	 * Runs the action after the ones started before it. `harmless` = closing the
	 * window during the action loses nothing.
	 */
	run<T>(action: () => Promise<T>, harmless: boolean): Promise<T> {
		const weight = harmless ? 0 : 1;
		this.#unfinished += weight;
		const run = this.#last.then(action).finally(() => {
			this.#unfinished -= weight;
		});
		// An error in one action must not stop the queue.
		this.#last = run.catch(() => undefined);
		// A new promise: the queue has handled the error of `run`, so an unexpected
		// failure of an action nobody waits for would stay silent (review 2026-12-23).
		return run.then((value) => value);
	}

	/**
	 * Waits for the user's answer to a question an action asks before it starts
	 * its work: closing the window then loses nothing.
	 */
	async answer<T>(question: Promise<T>): Promise<T> {
		this.#asking++;
		try {
			return await question;
		} finally {
			this.#asking--;
		}
	}

	/** Resolves once the actions started so far are finished. */
	async finished(): Promise<void> {
		await this.#last;
	}

	/**
	 * Resolves once no action is running or waiting; `andThen` = what else has to
	 * be finished every time.
	 */
	async idle(andThen?: () => Promise<void>): Promise<void> {
		let last: Promise<unknown>;
		do {
			last = this.#last;
			await last;
			await andThen?.();
		} while (last !== this.#last);
	}
}
