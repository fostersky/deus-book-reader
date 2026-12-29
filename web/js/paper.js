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

/** For a book without a cover picture: black cloth, title in spaced cream capitals. */
export async function letteredCover(w, h, title, author) {
  await Promise.all([document.fonts.load('40px "Deus Fell"'), document.fonts.load('italic 40px "Deus Fell"')]);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { alpha: false });
  const g = x.createRadialGradient(w / 2, h * 0.1, 0, w / 2, h * 0.1, h * 0.95);
  g.addColorStop(0, '#2b2018'); g.addColorStop(0.5, '#120d09'); g.addColorStop(1, '#040302');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  const u = Math.min(w, h * 0.68);
  x.fillStyle = '#eadfc6';
  let size = u * 0.115, lines = [];
  const words = title.toUpperCase();
  for (; size > u * 0.045; size *= 0.92) {
    x.font = `${size}px "Deus Fell"`;
    if ('letterSpacing' in x) x.letterSpacing = `${size * 0.16}px`;
    lines = wrap(x, words, u * 0.82);
    if (lines.length <= 5 && lines.every(l => x.measureText(l).width <= u * 0.84)) break;
  }
  const step = size * 1.32;
  let y = h * 0.4 - (lines.length - 1) * step / 2;
  for (const l of lines) { x.fillText(l, w / 2 + size * 0.08, y); y += step; }
  if (author) {
    const a = u * 0.05;
    x.font = `${a}px "Deus Fell"`;
    if ('letterSpacing' in x) x.letterSpacing = `${a * 0.14}px`;
    x.fillStyle = '#b8aa8c';
    const al = wrap(x, author.toUpperCase(), u * 0.8).slice(0, 3);
    al.forEach((l, i) => x.fillText(l, w / 2, h * 0.88 - (al.length - 1 - i) * a * 1.35));
  }
  if ('letterSpacing' in x) x.letterSpacing = '0px';
  return c;
}

/** The front board, with the cover picture carried out to the edges and a hinge by the spine. */
export async function frontBoard(w, h, img, title, author) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { alpha: false });
  if (!img) x.drawImage(await letteredCover(w, h, title, author), 0, 0);
  else {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const { edge } = coverColours(img);
    x.fillStyle = css(edge); x.fillRect(0, 0, w, h);
    if (lum(edge) > 0.012) { // a coloured cover runs on into its own blurred likeness; a black one is already endless
      x.save();
      x.filter = `blur(${Math.round(w / 14)}px) brightness(.5) saturate(1.1)`;
      const f = Math.max(w / iw, h / ih) * 1.25;
      x.drawImage(img, (w - iw * f) / 2, (h - ih * f) / 2, iw * f, ih * f);
      x.restore();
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
