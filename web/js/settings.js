import { native } from './native.js';
import { safeJSON } from './util.js';

/** wide: the Thor's top screen. square: the bottom one. tall: a phone held upright. */
export const shapeOf = (w, h) => w / h > 1.4 ? 'wide' : w / h > 0.95 ? 'square' : 'tall';

const defaults = {
  paper: 'cream', font: 'book', line: 'book', margin: 'normal', trim: true,
  size: { wide: 3, square: 3, tall: 3 },   // step on the size scale, kept per screen
  pages: { wide: 2, square: 2, tall: 1 },
  lower: true,                             // while on the top screen, show the book's details on the bottom one
};

const saved = safeJSON(native.loadShared('settings'), {});
export const settings = { ...defaults, ...saved, size: { ...defaults.size, ...saved.size }, pages: { ...defaults.pages, ...saved.pages } };

export function change(patch) {
  Object.assign(settings, patch);
  native.saveShared('settings', settings);
}
