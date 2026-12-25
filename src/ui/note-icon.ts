// The icon of a note (023) for documents that don't bring their own picture of
// it. Used on the page (by pdf.js) and in the thumbnails.
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 22 22" width="22" height="22"><path d="M2 2h18v13h-9l-5 5v-5H2z" fill="#ffd84d" stroke="#5c4a00" stroke-width="1.5" stroke-linejoin="round"/><path d="M6 6.5h10M6 10.5h7" stroke="#5c4a00" stroke-width="1.5" stroke-linecap="round"/></svg>`;

export const NOTE_ICON_URL = `data:image/svg+xml,${encodeURIComponent(SVG)}`;

/** Size of the icon in points (the same as in pdf.js). */
export const NOTE_ICON_SIZE = 22;
