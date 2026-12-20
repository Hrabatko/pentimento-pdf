// Random choices for the random walk test that can be repeated exactly: the
// same seed always gives the same numbers (mulberry32).

export class Random {
	#state: number;

	constructor(seed: number) {
		this.#state = seed >>> 0;
	}

	/** From 0 (inclusive) to 1 (exclusive). */
	next(): number {
		this.#state = (this.#state + 0x6d2b79f5) >>> 0;
		let t = this.#state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	}

	/** A whole number from `from` to `to`, both inclusive. */
	whole(from: number, to: number): number {
		return from + Math.floor(this.next() * (to - from + 1));
	}

	pick<T>(items: readonly T[]): T {
		const item = items[this.whole(0, items.length - 1)];
		if (item === undefined) {
			throw new Error("Není z čeho vybírat.");
		}
		return item;
	}

	/** An item with a probability given by its weight. */
	weighted<T extends { readonly weight: number }>(items: readonly T[]): T {
		let rest = this.next() * items.reduce((sum, item) => sum + item.weight, 0);
		for (const item of items) {
			rest -= item.weight;
			if (rest < 0) {
				return item;
			}
		}
		return this.pick(items);
	}
}
