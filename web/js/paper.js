import { css, mix, lum } from './tone.js';

let grain = null;
function grainTile() {
  if (grain) return grain;
  const n = 192, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d'), d = x.createImageData(n, n);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < d.data.length; i += 4) {
    const v = rnd() < 0.5 ? 0 : 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = rnd() * 9;
  }
  x.putImageData(d, 0, 0);
  x.globalAlpha = 0.05; // a few fibres
  x.lineWidth = 0.7;
  for (let i = 0; i < 26; i++) {
    x.strokeStyle = i % 2 ? '#000' : '#fff';
    const a = rnd() * n, b = rnd() * n;
    x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + rnd() * 24 - 12, b + rnd() * 24 - 12, a + rnd() * 36 - 18, b + rnd() * 36 - 18); x.stroke();
  }
  return (grain = c);
}

const sheets = new Map();
/** A clean sheet in the chosen paper. */
export function paperSheet(w, h, tone) {
  const key = `${w}x${h}:${tone.key}`;
  let c = sheets.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { alpha: false });
  x.fillStyle = css(tone.paper);
  x.fillRect(0, 0, w, h);
  x.globalAlpha = tone.dark ? 0.35 : 0.8;
  x.fillStyle = x.createPattern(grainTile(), 'repeat');
  x.fillRect(0, 0, w, h);
  if (sheets.size > 5) sheets.delete(sheets.keys().next().value);
  sheets.set(key, c);
  return c;
}

/** Colours of a cover picture: its edge (so the board can carry on from it) and its overall cast. */
export function coverColours(img) {
  const n = 24, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, n, n);
  x.drawImage(img, 0, 0, n, n);
  const d = x.getImageData(0, 0, n, n).data;
  const sum = [0, 0, 0], side = [0, 0, 0];
  let sn = 0;
  for (let i = 0; i < n * n; i++) {
    const col = i % n;
    for (let k = 0; k < 3; k++) sum[k] += d[i * 4 + k];
    if (col === 0 || col === n - 1) { for (let k = 0; k < 3; k++) side[k] += d[i * 4 + k]; sn++; }
  }
  return { edge: side.map(v => v / sn), cast: sum.map(v => v / (n * n)) };
}

function wrap(x, text, max) {
  const lines = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (line && x.measureText(t).width > max) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

/** The cloths a book can be bound in. */
export const CLOTHS = {
  black: { name: 'Black', c: [43, 32, 24] },
  oxblood: { name: 'Oxblood', c: [112, 24, 28] },
  rust: { name: 'Rust', c: [150, 68, 34] },
  bone: { name: 'Bone', c: [221, 207, 178], light: true },
  forest: { name: 'Forest', c: [30, 78, 56] },
  navy: { name: 'Navy', c: [30, 50, 98] },
  plum: { name: 'Plum', c: [84, 36, 80] },
  slate: { name: 'Slate', c: [78, 88, 98] },
  gold: { name: 'Gold', c: [186, 142, 62], light: true },
};
/** The colours a title can be stamped in. */
export const INKS = {
  cream: { name: 'Cream', c: [234, 223, 198] },
  white: { name: 'White', c: [255, 255, 255] },
  gold: { name: 'Gold', c: [226, 184, 100] },
  black: { name: 'Black', c: [21, 15, 10], dark: true },
};

let weave = null;
function weaveTile() {
  if (weave) return weave;
  const n = 6, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(255,255,255,.055)'; x.fillRect(0, 0, 3, 1.4); x.fillRect(3, 3, 3, 1.4);
  x.fillStyle = 'rgba(0,0,0,.13)'; x.fillRect(0, 1.6, 3, 1.2); x.fillRect(3, 4.6, 3, 1.2); x.fillRect(2.6, 0, .8, 6);
  return (weave = c);
}

/** Bookcloth, lit from above. */
export function drawCloth(x, w, h, key = 'black') {
  const { c } = CLOTHS[key] || CLOTHS.black, black = key === 'black' || !CLOTHS[key];
  const g = x.createRadialGradient(w / 2, h * 0.1, 0, w / 2, h * 0.1, h * 0.95);
  if (black) { g.addColorStop(0, '#2b2018'); g.addColorStop(0.5, '#120d09'); g.addColorStop(1, '#040302'); } else {
    g.addColorStop(0, css(mix(c, [255, 238, 208], 0.14))); g.addColorStop(0.45, css(c)); g.addColorStop(1, css(mix(c, [8, 5, 3], 0.52)));
  }
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  if (!black) { x.fillStyle = x.createPattern(weaveTile(), 'repeat'); x.fillRect(0, 0, w, h); }
}

/** A strip of cloth over the spine, as on a quarter-bound book. */
export function drawSpine(x, w, h, key) {
  const s = Math.round(w * 0.075);
  x.save();
  x.beginPath(); x.rect(0, 0, s, h); x.clip();
  drawCloth(x, w, h, key);
  x.restore();
  const g = x.createLinearGradient(s, 0, s + w * 0.014, 0);
  g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(s, 0, w * 0.014, h);
}

/**
 * Title and author in spaced capitals, sized to fit.
 * @param place 'top' | 'middle' | 'bottom', where the title goes; the author's name stands at the foot
 * @param over  true when they are printed over a picture and need setting off from it
 */
export function drawLetters(x, w, h, title, author, { place = 'middle', ink = 'cream', over = false } = {}) {
  const { c, dark } = INKS[ink] || INKS.cream, u = Math.min(w, h * 0.68);
  x.save();
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  if (over) { x.shadowColor = dark ? 'rgba(255,248,232,.7)' : 'rgba(0,0,0,.75)'; x.shadowBlur = u * 0.035; }
  let size = u * 0.115, lines = [];
  const words = title.toUpperCase();
  for (; size > u * 0.045; size *= 0.92) {
    x.font = `${size}px "Deus Fell"`;
    if ('letterSpacing' in x) x.letterSpacing = `${size * 0.16}px`;
    lines = wrap(x, words, u * 0.82);
    if (lines.length <= 5 && lines.every(l => x.measureText(l).width <= u * 0.84)) break;
  }
  const step = size * 1.32, tall = (lines.length - 1) * step;
  let y = place === 'top' ? h * 0.085 + size * 0.8 : place === 'bottom' ? h * (author ? 0.8 : 0.9) - tall : h * 0.4 - tall / 2;
  x.fillStyle = css(c);
  const print = (t, cx, cy) => { x.fillText(t, cx, cy); if (over) x.fillText(t, cx, cy); }; // twice, for a firmer edge against the picture
  for (const l of lines) { print(l, w / 2 + size * 0.08, y); y += step; }
  if (author) {
    const a = u * 0.05;
    x.font = `${a}px "Deus Fell"`;
    if ('letterSpacing' in x) x.letterSpacing = `${a * 0.14}px`;
    x.fillStyle = over ? css(c) : css(dark ? mix(c, [150, 130, 100], 0.25) : mix(c, [120, 104, 74], 0.42));
    const al = wrap(x, author.toUpperCase(), u * 0.8).slice(0, 3), foot = place === 'bottom' ? 0.91 : 0.88;
    al.forEach((l, i) => print(l, w / 2, h * foot - (al.length - 1 - i) * a * 1.35));
  }
  x.restore();
  if ('letterSpacing' in x) x.letterSpacing = '0px';
}

/** The typeface that covers are lettered in has to be there before anything is drawn. */
export const lettersReady = text => Promise.all([document.fonts.load('40px "Deus Fell"', text || 'A'), document.fonts.load('italic 40px "Deus Fell"')]);

/** For a book without a cover picture: cloth, with the title stamped on it. */
export async function letteredCover(w, h, title, author, look = {}) {
  await lettersReady(`${title}${author || ''}`.toUpperCase());
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { alpha: false });
  drawCloth(x, w, h, look.cloth);
  if (look.words !== 'none') drawLetters(x, w, h, title, author, { place: look.words, ink: look.ink });
  return c;
}

/** Safari can't blur while it draws: there the picture is made very small and then large again, a step at a time. */
function haze(x, img, w, h, fw, fh) {
  let from = document.createElement('canvas');
  from.width = 7; from.height = Math.max(3, Math.round(7 * h / w));
  const y = from.getContext('2d', { alpha: false }), k = from.width / w;
  y.imageSmoothingQuality = 'high';
  y.drawImage(img, (w - fw) / 2 * k, (h - fh) / 2 * k, fw * k, fh * k);
  for (let n = from.width * 2; ; n *= 2) {
    const last = n * 1.5 >= w, to = last ? null : document.createElement('canvas'), z = last ? x : to.getContext('2d', { alpha: false }), tw = last ? w : n, th = last ? h : Math.round(n * h / w);
    if (to) { to.width = tw; to.height = th; }
    z.imageSmoothingQuality = 'high';
    z.drawImage(from, 0.5, 0.5, from.width - 1, from.height - 1, 0, 0, tw, th);
    if (last) break;
    from = to;
  }
  x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(0, 0, w, h);
}

/** The front board, with the cover picture carried out to the edges and a hinge by the spine. look: see jacket.js */
export async function frontBoard(w, h, img, title, author, look = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { alpha: false });
  if (!img || look.kind === 'plain') x.drawImage(await letteredCover(w, h, title, author, look.kind === 'plain' ? { ...look, words: look.stamp } : { cloth: look.cloth }), 0, 0);
  else if (look.cloth) { // the picture laid on cloth of the chosen colour
    drawCloth(x, w, h, look.cloth);
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const s = Math.min(w / iw, h / ih), dw = Math.round(iw * s), dh = Math.round(ih * s);
    x.imageSmoothingQuality = 'high';
    x.save();
    if (w - dw > 4) { x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = w * 0.02; }
    x.drawImage(img, (w - dw) >> 1, (h - dh) >> 1, dw, dh);
    x.restore();
  } else {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const { edge } = coverColours(img);
    x.fillStyle = css(edge); x.fillRect(0, 0, w, h);
    if (lum(edge) > 0.012) { // a coloured cover runs on into its own blurred likeness; a black one is already endless
      const f = Math.max(w / iw, h / ih) * 1.25;
      if ('filter' in x) {
        x.save();
        x.filter = `blur(${Math.round(w / 14)}px) brightness(.5) saturate(1.1)`;
        x.drawImage(img, (w - iw * f) / 2, (h - ih * f) / 2, iw * f, ih * f);
        x.restore();
      } else haze(x, img, w, h, iw * f, ih * f);
    }
    const plain = lum(edge) <= 0.012;
    const fit = Math.min(w / iw, h / ih), fill = Math.max(w / iw, h / ih);
    const s = fill / fit < 1.1 ? fill : fit; // a hair's difference is trimmed, anything more is framed
    const dw = iw * s, dh = ih * s, dx = (w - dw) / 2, dy = (h - dh) / 2;
    x.imageSmoothingQuality = 'high';
    x.drawImage(img, dx, dy, dw, dh);
    if (dx > 2 && plain) {
      const soft = Math.min(dw * 0.05, 40), e = css(edge), clear = css(edge, 0);
      for (const [a, b] of [[dx, dx + soft], [dx + dw, dx + dw - soft]]) {
        const g = x.createLinearGradient(a, 0, b, 0);
        g.addColorStop(0, e); g.addColorStop(1, clear);
        x.fillStyle = g; x.fillRect(Math.min(a, b) - 1, 0, soft + 2, h);
      }
    } else if (dx > 2) {
      for (const [a, b] of [[dx, dx - w * 0.05], [dx + dw, dx + dw + w * 0.05]]) {
        const g = x.createLinearGradient(a, 0, b, 0);
        g.addColorStop(0, 'rgba(0,0,0,.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g; x.fillRect(Math.min(a, b), 0, w * 0.05, h);
      }
    }
  }
  hinge(x, w, h);
  return c;
}

export function hinge(x, w, h) {
  const g = x.createLinearGradient(0, 0, w * 0.07, 0);
  g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(0.16, 'rgba(255,240,214,.10)'); g.addColorStop(0.42, 'rgba(0,0,0,.04)');
  g.addColorStop(0.62, 'rgba(0,0,0,.36)'); g.addColorStop(0.74, 'rgba(255,240,214,.09)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, w * 0.07, h);
}

/** Inside the front board: endpaper in the cover's own colour, taken down to a deep shade. */
export function endpaper(w, h, cast, inset) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { alpha: false });
  const deep = mix([22, 15, 10], cast, 0.3);
  const base = lum(deep) > 0.06 ? mix(deep, [18, 12, 8], 0.5) : deep;
  x.fillStyle = css(mix(base, [10, 7, 5], 0.6)); x.fillRect(0, 0, w, h);
  x.save();
  x.beginPath(); x.rect(inset, inset, w - inset, h - inset * 2); x.clip();
  x.fillStyle = css(base); x.fillRect(0, 0, w, h);
  // a small printed repeat, just visible, as on old library bindings
  const step = Math.max(26, Math.round(h / 26));
  x.strokeStyle = css(mix(base, [226, 200, 150], 0.13)); x.lineWidth = Math.max(1, step / 26);
  for (let j = 0, y = 0; y < h + step; j++, y += step * 0.5) for (let i = (j % 2) * step * 0.5 - step; i < w + step; i += step) {
    x.beginPath();
    x.ellipse(i, y, step * 0.22, step * 0.36, 0, 0, 7);
    x.moveTo(i, y - step * 0.16); x.lineTo(i, y + step * 0.16); x.moveTo(i - step * 0.1, y - step * 0.04); x.lineTo(i + step * 0.1, y - step * 0.04);
    x.stroke();
  }
  x.globalAlpha = 0.6; x.fillStyle = x.createPattern(grainTile(), 'repeat'); x.fillRect(0, 0, w, h);
  x.restore();
  return c;
}
