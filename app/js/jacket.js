// What a book wears: the cover it came with, a photo, or plain cloth with its name on it.
import { clamp } from './util.js';
import { drawCloth, drawLetters, drawSpine, letteredCover, lettersReady } from './paper.js';
import { native } from './native.js';
import { bookURL } from './where.js';

/**
 * kind   'own' | 'photo' | 'plain'
 * x, y   0..1, which part of the photo shows when it is larger than the cover
 * zoom   1 when the photo just fills the cover
 * shade  0..1, how far the photo is darkened
 * words  'none' | 'top' | 'middle' | 'bottom', where the title is printed on a photo
 * stamp  the same for plain cloth
 * ink    a key of INKS
 * cloth  a key of CLOTHS, or '' for a binding that matches the cover
 */
export const BARE = { kind: 'own', x: 0.5, y: 0.5, zoom: 1, shade: 0, words: 'none', stamp: 'middle', ink: 'cream', cloth: '' };
export const jacketOf = rec => ({ ...BARE, ...(rec.meta && rec.meta.look) });
export const SHAPE = 2 / 3;

export async function picture(src) {
  const im = new Image();
  im.src = src;
  await im.decode();
  return im;
}

/** Where the photo lies on a cover of w by h. */
export function placed(photo, look, w, h) {
  const s = Math.max(w / photo.naturalWidth, h / photo.naturalHeight) * look.zoom;
  const dw = photo.naturalWidth * s, dh = photo.naturalHeight * s;
  return { dw, dh, dx: (w - dw) * look.x, dy: (h - dh) * look.y };
}

/** Slides the photo by a distance, measured on a cover of w by h. */
export function slid(photo, look, w, h, by, down) {
  const p = placed(photo, look, w, h);
  return { ...look, x: p.dw - w > 0.5 ? clamp((p.dx + by) / (w - p.dw), 0, 1) : 0.5, y: p.dh - h > 0.5 ? clamp((p.dy + down) / (h - p.dh), 0, 1) : 0.5 };
}

/** Enlarges the photo, keeping whatever lies at (cx, cy) where it is. */
export function enlarged(photo, look, w, h, zoom, cx = w / 2, cy = h / 2) {
  const a = placed(photo, look, w, h), next = { ...look, zoom: clamp(zoom, 1, 5) }, k = next.zoom / look.zoom;
  const dw = a.dw * k, dh = a.dh * k, dx = cx - (cx - a.dx) * k, dy = cy - (cy - a.dy) * k;
  return { ...next, x: dw - w > 0.5 ? clamp(dx / (w - dw), 0, 1) : 0.5, y: dh - h > 0.5 ? clamp(dy / (h - dh), 0, 1) : 0.5 };
}

/** The cover a book came with. One that Deus lettered itself is lettered afresh, since the name may have changed. */
export function ownPicture(rec) {
  const { title, author, lettered } = rec.meta;
  return lettered ? letteredCover(600, 900, title, author) : picture(bookURL(rec.id, `own?v=${rec.cover}`));
}

/** The proportions of a cover: its own, or those of an ordinary book. */
export const shapeFor = (look, own) => look.kind === 'own' && own ? clamp((own.naturalWidth || own.width) / (own.naturalHeight || own.height), 0.5, 1.5) : SHAPE;

/** Draws a cover. pics is {own, photo}. The lettering's typeface must have been loaded: see lettersReady. */
export function drawJacket(x, w, h, look, pics, title, author) {
  x.imageSmoothingQuality = 'high';
  if (look.kind === 'own' && pics.own) {
    const p = pics.own, iw = p.naturalWidth || p.width, ih = p.naturalHeight || p.height, s = Math.max(w / iw, h / ih);
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    x.drawImage(p, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s);
  } else if (look.kind === 'photo' && pics.photo) {
    const p = placed(pics.photo, look, w, h);
    x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
    x.drawImage(pics.photo, p.dx, p.dy, p.dw, p.dh);
    if (look.shade > 0) { x.fillStyle = `rgba(0,0,0,${look.shade * 0.92})`; x.fillRect(0, 0, w, h); }
  } else drawCloth(x, w, h, look.cloth);
  if (look.cloth && look.kind !== 'plain') drawSpine(x, w, h, look.cloth);
  const place = look.kind === 'photo' ? look.words : look.kind === 'plain' ? look.stamp : 'none';
  if (place !== 'none') drawLetters(x, w, h, title, author, { place, ink: look.ink, over: look.kind === 'photo' });
}

const TALL = 1200; // sharp at the largest size a cover is shown
const jpeg = c => c.toDataURL('image/jpeg', 0.9).split(',')[1];

const bare = look => look.kind === 'own' && !look.cloth;

/** Writes down what a book wears. The cover that goes with it is drawn by paint. */
export function note(rec, look) {
  if (bare(look)) delete rec.meta.look; else rec.meta.look = look;
  native.save(rec.id, 'meta', rec.meta);
}

/** Draws the cover for a look and puts it on the book. */
export async function paint(rec, look, pics) {
  const { title, author } = rec.meta;
  await lettersReady(`${title}${author || ''}`.toUpperCase());
  if (bare(look)) {
    native.dress(rec.id, '');
    if (rec.meta.lettered) native.saveCover(rec.id, jpeg(await letteredCover(600, 900, title, author)));
    return;
  }
  if ((look.kind === 'photo' && !pics.photo) || (look.kind === 'own' && !pics.own)) return; // nothing to draw it from
  const c = document.createElement('canvas');
  c.height = TALL; c.width = Math.round(TALL * shapeFor(look, pics.own));
  drawJacket(c.getContext('2d', { alpha: false }), c.width, c.height, look, pics, title, author || '');
  native.dress(rec.id, jpeg(c));
}
