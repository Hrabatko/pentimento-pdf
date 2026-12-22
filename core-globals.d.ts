// The only thing src/core uses besides the language itself; browsers and
// Node.js both have it. Included only by tsconfig.core.json — elsewhere the
// full types of the browser or Node.js apply.
declare class TextDecoder {
	constructor(label?: string);
	decode(input?: Uint8Array): string;
}
