import { native } from './native.js';
import { safeJSON } from './util.js';

/** wide: the Thor's top screen. square: the bottom one. tall: a phone held upright. */
export const shapeOf = (w, h) => w / h > 1.4 ? 'wide' : w / h > 0.95 ? 'square' : 'tall';

/** How pages look. All of it can be set for every book at once, or for one book alone. */
export const PAGE = {
  paper: 'cream', font: 'book', line: 'book', margin: 'normal', align: 'auto', para: 'book',
  heads: true, nums: true, trim: true,
  words: { wide: 0, square: 0, tall: 0 },  // words on a full page, kept per screen; 0 until somebody chooses
  size: { wide: 3, square: 3, tall: 3 },   // a step on the size scale, which counts until then
  pages: { wide: 2, square: 2, tall: 1 },
};
const defaults = {
  ...PAGE,
  lower: true, // while on the top screen, show the book's details on the bottom one
  voice: 'heart', pace: 1, glow: 'both', // who reads aloud to begin with, how fast, and what lights up meanwhile
  mark: 0, // the color used last for marking
  goesOn: true, // whether to go on reading aloud when Deus is closed or the screen goes off
  sort: 'read', order: [], // how the shelf is ordered: read, title, author or mine, and for mine the books one after another
};

const whole = (base, over) => {
  const o = { ...base, ...over };
  for (const k of ['words', 'size', 'pages']) o[k] = { ...base[k], ...(over && over[k]) };
  return o;
};

export const settings = whole(defaults, safeJSON(native.loadShared('settings'), {}));

export function change(patch) {
  Object.assign(settings, patch);
  native.saveShared('settings', settings);
}

// -------------------------------------------------------------------- one book's own pages

const own = rec => (rec && rec.state && rec.state.look && rec.state.look.on ? rec.state.look : null);
const keep = rec => native.save(rec.id, 'state', rec.state);

/** The page look that counts for this book. */
export const lookOf = rec => { const o = own(rec); return o ? whole(settings, o) : settings; };
export const hasOwn = rec => !!own(rec);

/** Changes the look of this book if it has one of its own, and otherwise that of all the others. */
export function changeLook(rec, patch) {
  const o = own(rec);
  if (!o) { change(patch); return; }
  rec.state.look = { ...o, ...patch };
  keep(rec);
}

/** Gives a book pages of its own, starting from how they look now, or lets it follow the others again. */
export function setOwn(rec, on) {
  const st = rec.state = rec.state || {};
  if (on) st.look = { ...Object.fromEntries(Object.keys(PAGE).map(k => [k, settings[k]])), ...st.look, on: true };
  else if (st.look) st.look = { ...st.look, on: false }; // kept, in case it is wanted again
  keep(rec);
}
