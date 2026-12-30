/** Where Deus lives: "/" inside the Android app, a folder of a website or of a program elsewhere. */
export const ROOT = new URL('../../', import.meta.url).pathname;
/** The book's own things: its cover, a file inside it, a stretch of it. */
export const bookURL = (id, what) => `${ROOT}book/${id}/${what}`;
