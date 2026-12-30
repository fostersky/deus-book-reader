import { makeTone, css } from './tone.js';
import { paperSheet } from './paper.js';
import { pagesOf } from './util.js';
import { PdfText } from './pdftext.js';
import { scripture } from './verses.js';
import { ROOT, bookURL } from './where.js';

let lib = null;
/** The PDF engine, loaded the first time a PDF is opened. Its heavy work happens off the main thread. */
export function engine() {
  if (!lib) lib = (async () => {
    const pdf = await import('../vendor/pdfjs/pdf.min.mjs');
    const path = `${ROOT}app/vendor/pdfjs/pdf.worker.min.mjs`;
    pdf.GlobalWorkerOptions.workerSrc = path; // used if the line below is refused
    try {
      const code = await (await fetch(path)).blob();
      pdf.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
    } catch { /* falls back to the path above */ }
    return pdf;
  })();
  return lib;
}

export async function loadPdf(id, size, password, onPassword) {
  const pdf = await engine();
  const chunk = 1 << 18;
  const get = async (a, b) => new Uint8Array(await (await fetch(bookURL(id, `raw?off=${a}&len=${b - a}`))).arrayBuffer());
  const first = await get(0, Math.min(size, chunk));
  class Reader extends pdf.PDFDataRangeTransport {
    requestDataRange(a, b) { get(a, b).then(d => this.onDataRange(a, d)).catch(() => {}); }
  }
  const task = pdf.getDocument({
    range: new Reader(size, first), rangeChunkSize: chunk, disableAutoFetch: true, disableStream: true,
    password, isEvalSupported: false, enableXfa: false, useWorkerFetch: false,
    cMapUrl: `${ROOT}app/vendor/pdfjs/cmaps/`, cMapPacked: true, standardFontDataUrl: `${ROOT}app/vendor/pdfjs/standard_fonts/`,
    verbosity: 0, maxImageSize: 1 << 27, canvasMaxAreaInBytes: 1 << 28,
  });
  if (onPassword) task.onPassword = (again, why) => onPassword(again, why === pdf.PasswordResponses.INCORRECT_PASSWORD);
  return task.promise;
}

/** A PDF as a run of pages: {k:'page', p: 0-based page}. */
export class PdfBook {
  constructor(rec) {
    this.rec = rec;
    this.kind = 'pdf';
    this.boards = false;
    this.boxes = new Map();
  }

  async open(askPassword) {
    this.doc = await loadPdf(this.rec.id, this.rec.info.size, undefined, askPassword);
    const m = this.rec.meta || {};
    this.title = m.title || this.rec.info.name.replace(/\.pdf$/i, '');
    this.author = m.author || '';
    this.n = this.total = this.doc.numPages;
    const st = this.rec.state || {};
    this.startLeft = !!st.startLeft;
    this.toc = [];
    await this.measure();
    this.readContents().catch(() => {}).finally(() => { this.read = true; });
    return this;
  }

  async readContents() {
    const outline = await this.doc.getOutline();
    if (!outline) return;
    const toc = [];
    const walk = async (items, depth) => {
      for (const it of items) {
        let item = -1;
        try {
          const dest = typeof it.dest === 'string' ? await this.doc.getDestination(it.dest) : it.dest;
          if (dest) item = typeof dest[0] === 'object' ? await this.doc.getPageIndex(dest[0]) : dest[0] | 0;
        } catch { /* an entry that points nowhere */ }
        const label = (it.title || '').replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim(); // some makers leave line breaks in them
        if (label && item >= 0) toc.push({ label, depth, item });
        if (it.items && it.items.length && depth < 4) await walk(it.items, depth + 1);
        if (this.closed) return;
      }
    };
    await walk(outline, 0);
    this.toc = toc;
    if (this.onToc) this.onToc();
  }

  /** The commonest page shape, and the printed area within it, sampled from across the book. */
  async measure() {
    const picks = [...new Set([0, 1, 2, 3, 4, 5].map(j => Math.round((this.n - 1) * (0.18 + j * 0.13))).concat(Math.min(2, this.n - 1)))].filter(i => i >= 0 && i < this.n);
    const shapes = new Map();
    const prints = [];
    for (const i of picks) {
      const page = await this.doc.getPage(i + 1);
      const v = page.getViewport({ scale: 1 });
      const key = (v.width / v.height).toFixed(2);
      shapes.set(key, (shapes.get(key) || 0) + 1);
      prints.push({ i, key, w: v.width, h: v.height, page });
    }
    const main = [...shapes].sort((a, b) => b[1] - a[1])[0][0];
    const same = prints.filter(p => p.key === main);
    this.size = { w: same[0].w, h: same[0].h };
    // where the ink is, as shares of the page
    let box = null;
    for (const p of same) {
      const b = await inkBox(p.page).catch(() => null);
      if (!b) continue;
      box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
    }
    if (box) {
      const pad = 0.035;
      box = [Math.max(0, box[0] - pad), Math.max(0, box[1] - pad), Math.min(1, box[2] + pad), Math.min(1, box[3] + pad)];
      if ((box[2] - box[0]) * (box[3] - box[1]) > 0.93 || box[2] - box[0] < 0.25 || box[3] - box[1] < 0.25) box = null;
    }
    this.print = box;
  }

  configure(room, set) {
    this.two = room.two;
    this.tone = makeTone(set.paper);
    const trim = set.trim && this.print;
    this.crop = trim ? this.print : [0, 0, 1, 1];
    const w = this.size.w * (this.crop[2] - this.crop[0]), h = this.size.h * (this.crop[3] - this.crop[1]);
    const s = Math.min(room.w / w, room.h / h);
    this.pw = Math.floor(w * s); this.ph = Math.floor(h * s);
    this.key = `${this.pw}x${this.ph}|${!!trim}`;
    return { pw: this.pw, ph: this.ph };
  }

  // ------------------------------------------------------------------ order of pages

  side(ref) { return (ref.p % 2 === 0) !== this.startLeft ? 1 : 0; }

  async spreadOf(ref) {
    if (!this.two) return { left: null, right: ref };
    const p = ref.p, page = q => q >= 0 && q < this.n ? { k: 'page', p: q } : null;
    return this.side(ref) === 0 ? { left: page(p), right: page(p + 1) } : { left: page(p - 1), right: page(p) };
  }
  async after(sp) { const l = sp.right || sp.left; return l.p + 1 < this.n ? this.spreadOf({ k: 'page', p: l.p + 1 }) : null; }
  async before(sp) { const f = this.two ? sp.left || sp.right : sp.right; return f.p > 0 ? this.spreadOf({ k: 'page', p: f.p - 1 }) : null; }
  start() { return this.spreadOf({ k: 'page', p: 0 }); }

  async placeOf(sp) { return { p: (this.two && sp.left ? sp.left : sp.right || sp.left).p }; }
  async spreadAt(place) { return this.spreadOf({ k: 'page', p: Math.min(this.n - 1, Math.max(0, (place && place.p) | 0)) }); }
  pageNumber(ref) { return ref && ref.k === 'page' ? ref.p + 1 : 0; }
  progress(sp) { return ((sp.right || sp.left).p + 1) / this.n; }
  placeAt(f) { const p = Math.min(this.n - 1, Math.max(0, Math.round(f * this.n) - 1)); return { p, page: p + 1 }; }
  where(ref) { return ref.p || 0; }
  whereToc(t) { return t.item; }
  async locate() {}
  sectionOf(ref) { let best = null; for (const t of this.toc) if (t.item <= this.where(ref) && (!best || t.item >= best.item)) best = t; return best; }
  tocNumber(t) { return t.item + 1; }
  tocPlace(t) { return { p: t.item }; }
  tocEnd(t) { const next = this.toc.slice(this.toc.indexOf(t) + 1).find(u => u.item > t.item); return next ? next.item : this.n; }
  label(sp) { const last = pagesOf(sp).pop(), s = last && this.sectionOf(last); return s ? s.label : ''; }
  async countAll() {}

  // ------------------------------------------------------------------ drawing

  keyOf(ref) { return `p${ref.p}`; }

  async draw(ref, side, zoom = 1) {
    const page = await this.doc.getPage(ref.p + 1);
    const W = Math.round(this.pw * zoom), H = Math.round(this.ph * zoom);
    const base = page.getViewport({ scale: 1 });
    const c = this.crop;
    // odd-sized pages are fitted whole onto the common sheet
    const usual = Math.abs(base.width / base.height - this.size.w / this.size.h) < 0.02;
    const box = usual ? c : [0, 0, 1, 1];
    const bw = base.width * (box[2] - box[0]), bh = base.height * (box[3] - box[1]);
    const s = Math.min(W / bw, H / bh);
    const v = page.getViewport({ scale: s, offsetX: (W - bw * s) / 2 - box[0] * base.width * s, offsetY: (H - bh * s) / 2 - box[1] * base.height * s });
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const x = cv.getContext('2d', { alpha: false });
    x.fillStyle = '#fff';
    x.fillRect(0, 0, W, H);
    await page.render({ canvasContext: x, viewport: v, background: 'rgb(255,255,255)' }).promise;
    page.cleanup();
    this.tint(x, W, H);
    return cv;
  }

  /** Puts the page on the chosen paper: multiplied onto light papers, turned round for the dark one. */
  tint(x, W, H) {
    const t = this.tone;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    if (t.dark) {
      x.globalCompositeOperation = 'difference';
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
      x.globalCompositeOperation = 'multiply';
      x.fillStyle = css(t.ink); x.fillRect(0, 0, W, H);
      x.globalCompositeOperation = 'screen';
      x.drawImage(paperSheet(W, H, t), 0, 0);
    } else {
      x.globalCompositeOperation = 'multiply';
      x.drawImage(paperSheet(W, H, t), 0, 0);
    }
    x.globalCompositeOperation = 'source-over';
  }

  async tap(ref, side, px, py) {
    if (ref.k !== 'page') return null;
    const page = await this.doc.getPage(ref.p + 1);
    const notes = await page.getAnnotations().catch(() => []);
    const base = page.getViewport({ scale: 1 });
    const c = this.crop, s = Math.min(this.pw / (base.width * (c[2] - c[0])), this.ph / (base.height * (c[3] - c[1])));
    const v = page.getViewport({ scale: s, offsetX: -c[0] * base.width * s, offsetY: -c[1] * base.height * s });
    for (const a of notes) {
      if (a.subtype !== 'Link') continue;
      const [x1, y1, x2, y2] = v.convertToViewportRectangle(a.rect);
      if (px < Math.min(x1, x2) - 8 || px > Math.max(x1, x2) + 8 || py < Math.min(y1, y2) - 8 || py > Math.max(y1, y2) + 8) continue;
      if (a.url) return { url: a.url };
      const dest = typeof a.dest === 'string' ? await this.doc.getDestination(a.dest) : a.dest;
      if (dest) return { place: { p: typeof dest[0] === 'object' ? await this.doc.getPageIndex(dest[0]) : dest[0] | 0 } };
    }
    return null;
  }

  // ------------------------------------------------------------------ reading aloud

  get strips() { return this.n; }
  get words() { return (this.pdfText = this.pdfText || new PdfText(this.doc, () => scripture(this.title, this.toc.map(t => t.label)))); }
  strip(u) { return this.words.spoken(u); }
  /** How a page of the PDF is laid onto the page on screen: x and y on screen are s times the PDF's own, moved by dx and dy. */
  async fitted(p) {
    const base = (await this.doc.getPage(p + 1)).getViewport({ scale: 1 }), usual = Math.abs(base.width / base.height - this.size.w / this.size.h) < 0.02, box = usual ? this.crop : [0, 0, 1, 1];
    const bw = base.width * (box[2] - box[0]), bh = base.height * (box[3] - box[1]), s = Math.min(this.pw / bw, this.ph / bh);
    return { s, dx: (this.pw - bw * s) / 2 - box[0] * base.width * s, dy: (this.ph - bh * s) / 2 - box[1] * base.height * s };
  }
  async spots(u, list) {
    const { s, dx, dy } = await this.fitted(u), out = [];
    for (const [from, to] of list) out.push((await this.words.spot(u, from, to)).map(r => ({ ref: { k: 'page', p: u }, x: r.x * s + dx, y: r.y * s + dy, w: r.w * s, h: r.h * s })));
    return out;
  }
  insetOf() { return 0; }
  async begins(ref) { return { u: ref.p, at: 0 }; }
  async wordUnder(ref, side, x, y) {
    for (const b of await this.strip(ref.p)) for (const m of b.text.matchAll(/\S+/g)) {
      const from = b.at[m.index], to = b.at[m.index + m[0].length - 1] + 1;
      if ((await this.spots(ref.p, [[from, to]]))[0].some(r => x >= r.x - 5 && x <= r.x + r.w + 5 && y >= r.y - 4 && y <= r.y + r.h + 4)) return { u: ref.p, at: from };
    }
    return null;
  }
  placeOfStrip(u) { return { p: u }; }

  close() {
    this.closed = true;
    if (this.doc) this.doc.loadingTask.destroy().catch(() => {});
  }
}

/** The printed area of a page as [left, top, right, bottom] shares, found from a small rendering. */
async function inkBox(page) {
  const v0 = page.getViewport({ scale: 1 });
  const v = page.getViewport({ scale: 220 / Math.max(v0.width, v0.height) });
  const c = document.createElement('canvas');
  c.width = Math.ceil(v.width); c.height = Math.ceil(v.height);
  const x = c.getContext('2d', { willReadFrequently: true, alpha: false });
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: x, viewport: v }).promise;
  const d = x.getImageData(0, 0, c.width, c.height).data;
  // the background is whatever the corners agree on
  const at = (a, b) => { const i = (b * c.width + a) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const bg = at(1, 1);
  if (Math.min(...bg) < 215) return [0, 0, 1, 1]; // colour right to the edge: there is no margin to trim
  let l = c.width, t = c.height, r = 0, b = 0;
  for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
    const p = at(i, j);
    if (Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) > 70) { if (i < l) l = i; if (i > r) r = i; if (j < t) t = j; if (j > b) b = j; }
  }
  return r > l && b > t ? [l / c.width, t / c.height, (r + 1) / c.width, (b + 1) / c.height] : null;
}
