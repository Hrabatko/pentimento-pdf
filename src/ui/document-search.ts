// Searching in one document (spec 002). pdf.js does the searching, but every
// edit gives it a new document and it forgets everything. So the search is
// repeated after an edit (finding Z-059): the highlights and the count are right
// again, the view stays where it is and Next goes on from where the user was.
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
	type EventBus,
	FindState,
	PDFFindController,
	type PDFLinkService,
} from "pdfjs-dist/web/pdf_viewer.mjs";

export type FindResult =
	| { state: "pending" }
	| { state: "not-found" }
	| { state: "found"; current: number; total: number };

/** The view of the searched document. */
export interface SearchedView {
	readonly eventBus: EventBus;
	pageCount(): number;
	currentPage(): number;
	/** Goes to the page with the found text. */
	showPage(pageNumber: number): void;
	onResult(result: FindResult): void;
}

export interface FindOptions {
	/** The next one (or the previous one) of the same text. */
	readonly again: boolean;
	readonly previous: boolean;
}

interface MatchesCount {
	readonly current: number;
	readonly total: number;
}

/** The found place the user was at before the edit (0-based). */
interface Reached {
	readonly page: number;
	readonly match: number;
	/** How many were found on the page. */
	readonly onPage: number;
	readonly pageCount: number;
	readonly isAhead: boolean;
}

/** All that pdf.js reads and sets when it searches. */
class SearchLinks {
	readonly #view: SearchedView;
	readonly #search: DocumentSearch;

	constructor(view: SearchedView, search: DocumentSearch) {
		this.#view = view;
		this.#search = search;
	}

	get pagesCount(): number {
		return this.#view.pageCount();
	}

	/** Where the search starts. */
	get page(): number {
		return this.#search.startPage;
	}

	/** pdf.js has found the text on the page and is going to scroll to it. */
	set page(pageNumber: number) {
		this.#search.found(pageNumber);
	}
}

export class DocumentSearch extends PDFFindController {
	readonly #view: SearchedView;
	#query = "";
	/** What the user asked for and hasn't got an answer to yet. */
	#asked: FindOptions | null = null;
	/** pdf.js has the document and can search in it. */
	#isReady = false;
	/** Searching again after an edit: nothing may move. */
	#isRepeating = false;
	#reached: Reached | null = null;
	/**
	 * After an edit the found place marked as the current one may be one the user
	 * hasn't got to yet (the previous one has just been corrected). Next then goes
	 * to it, not past it.
	 */
	#isAhead = false;

	constructor(view: SearchedView) {
		const { eventBus } = view;
		super({ eventBus, linkService: {} as PDFLinkService });
		this.#view = view;
		const links: Pick<PDFLinkService, "page" | "pagesCount"> = new SearchLinks(
			view,
			this,
		);
		this._linkService = links as PDFLinkService;
		eventBus.on(
			"updatefindmatchescount",
			(event: { matchesCount: MatchesCount }) => {
				// Running counts while searching; "not found" is reported only by the final state.
				if (event.matchesCount.total > 0) {
					this.#report(FindState.FOUND, event.matchesCount);
				}
			},
		);
		eventBus.on(
			"updatefindcontrolstate",
			(event: { state: number; matchesCount: MatchesCount }) => {
				this.#report(event.state, event.matchesCount);
				if (event.state === FindState.NOT_FOUND) {
					this.#isRepeating = false;
				}
				if (event.state !== FindState.PENDING && !this.#isRepeating) {
					this.#asked = null;
				}
			},
		);
	}

	find(query: string, options: FindOptions): void {
		const again = options.again && query === this.#query;
		if (!again) {
			this.#isRepeating = false;
			this.#reached = null;
		}
		this.#query = query;
		this.#asked = { again, previous: options.previous };
		// Otherwise the answer comes once the document can be searched.
		if (this.#isReady && !this.#isRepeating) {
			this.#ask(this.#asked);
		}
	}

	close(): void {
		this.#query = "";
		this.#asked = null;
		this.#isRepeating = false;
		this.#reached = null;
		if (this.#isReady) {
			this._eventBus.dispatch("findbarclose", { source: this });
		}
	}

	/** Called by pdf.js: null before another document replaces the searched one. */
	override setDocument(document: PDFDocumentProxy | null): void {
		if (document === null) {
			if (this.#isReady && !this.#isRepeating) {
				this.#reached = this.#currentPlace();
			}
			this.#isReady = false;
			this.#isRepeating = false;
		}
		super.setDocument(document as PDFDocumentProxy);
		if (document !== null) {
			this.#isReady = true;
			this.#continue();
		}
	}

	/** For pdf.js only. */
	get startPage(): number {
		return this.#isRepeating && this.#reached !== null
			? this.#reached.page + 1
			: this.#view.currentPage();
	}

	/** For pdf.js only: it has chosen the current one of the found places. */
	found(pageNumber: number): void {
		if (!this.#isRepeating && this.#query !== "") {
			this.#view.showPage(pageNumber);
			return;
		}
		this._scrollMatches = false;
		if (this.#query === "") {
			return;
		}
		this.#isAhead = this.#returnTo(this.#reached, pageNumber - 1);
		this.#reached = null;
		this.#isRepeating = false;
		if (this.#asked !== null) {
			this.#ask(this.#asked);
		}
	}

	/** The document has been edited (or opened): goes on with the search. */
	#continue(): void {
		if (this.#query === "") {
			return;
		}
		if (this.#asked !== null && !this.#asked.again) {
			this.#ask(this.#asked);
			return;
		}
		// With other pages than before the number of the page says nothing.
		if (this.#reached?.pageCount !== this.#view.pageCount()) {
			this.#reached = null;
		}
		this.#isRepeating = true;
		// Unlike a new search, "again" doesn't wait for more typing.
		this.#dispatch({ again: true, previous: false });
	}

	#currentPlace(): Reached | null {
		const selected = this.selected;
		if (selected === undefined || selected.pageIdx < 0) {
			return null;
		}
		return {
			page: selected.pageIdx,
			match: selected.matchIdx,
			onPage: this.#countOn(selected.pageIdx),
			pageCount: this.#view.pageCount(),
			isAhead: this.#isAhead,
		};
	}

	/**
	 * pdf.js has chosen the first place on the page; chooses the one the user was
	 * at. Returns whether it is one the user hasn't got to yet.
	 */
	#returnTo(reached: Reached | null, page: number): boolean {
		const selected = this.selected;
		const offset = this._offset as { matchIdx: number | null } | undefined;
		if (
			reached === null ||
			reached.page !== page ||
			selected === undefined ||
			offset === undefined
		) {
			return true;
		}
		const onPage = this.#countOn(page);
		const match = Math.min(reached.match, onPage - 1);
		selected.matchIdx = match;
		offset.matchIdx = match;
		// One fewer on the page: the corrected one is gone and the next one has
		// taken its place, unless it was the last one there.
		return (
			match === reached.match &&
			(onPage < reached.onPage ||
				(reached.isAhead && onPage === reached.onPage))
		);
	}

	#countOn(page: number): number {
		const matches: unknown = this.pageMatches?.[page];
		return Array.isArray(matches) ? matches.length : 0;
	}

	#ask(asked: FindOptions): void {
		const offset = this._offset as { matchIdx: number | null } | undefined;
		if (
			this.#isAhead &&
			asked.again &&
			!asked.previous &&
			offset !== undefined &&
			offset.matchIdx !== null
		) {
			offset.matchIdx -= 1;
		}
		this.#isAhead = false;
		this.#dispatch(asked);
	}

	#dispatch({ again, previous }: FindOptions): void {
		this._eventBus.dispatch("find", {
			source: this,
			type: again ? "again" : "",
			query: this.#query,
			caseSensitive: false,
			entireWord: false,
			highlightAll: true,
			findPrevious: previous,
			// Accent-sensitive: "rez" doesn't find "řež" (002).
			matchDiacritics: true,
		});
	}

	#report(state: number, { current, total }: MatchesCount): void {
		if (this.#query === "") {
			return;
		}
		if (state === FindState.PENDING) {
			this.#view.onResult({ state: "pending" });
		} else if (state === FindState.NOT_FOUND || total === 0) {
			this.#view.onResult({ state: "not-found" });
		} else {
			this.#view.onResult({ state: "found", current, total });
		}
	}
}
