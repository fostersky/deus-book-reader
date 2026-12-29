import { Epub, resolve } from './epub.js';
import { Chapter } from './chapter.js';
import { makeTone, css, mix } from './tone.js';
import { paperSheet, frontBoard, endpaper, coverColours } from './paper.js';
import { idle, pagesOf } from './util.js';

export const SIZES = [0.72, 0.8, 0.9, 1, 1.1, 1.22, 1.36, 1.52, 1.72, 2, 2.4];
const LINES = { book: 0, tight: 1.24, open: 1.6 };
const KEEP = 5; // chapters kept laid out

/**
 * An EPUB as a run of pages. A page is {k:'page', i: file, p: page in that file}; the covers and
 * blanks that make it a book are {k:'cover'}, {k:'inside'} and {k:'blank'}.
 */
export class EpubBook {
  constructor(rec, host) {
    this.rec = rec; this.host = host;
    this.kind = 'epub';
    this.live = new Map();
    this.loading = new Map();
    this.counts = [];
    this.boards = true;
  }

  async open() {
    this.epub = await new Epub(this.rec.id).open();
    const m = this.rec.meta || {};
    this.title = m.title || this.epub.title;
    this.author = m.author || this.epub.author;
    this.n = this.epub.spine.length;
    this.sizes = this.epub.spine.map(s => s.size);
    this.bytes = this.sizes.reduce((a, b) => a + b, 0) || 1;
    this.toc = this.epub.toc;
    const files = new Set(); // for each file, which of its sections comes first
    for (const t of this.toc) { t.top = !files.has(t.item); files.add(t.item); }
    this.fixed = this.epub.fixed ? await this.fixedSize() : null;
    [this.em, this.lead] = this.fixed ? [16, 1.4] : await this.bodySize();
    if (this.epub.cover) {
      const im = new Image();
      im.src = this.epub.url(this.epub.cover);
      await im.decode().then(() => { this.coverImg = im; }).catch(() => {});
    }
    this.boardColour = this.coverImg ? mix(coverColours(this.coverImg).edge, [12, 9, 6], 0.5) : [30, 22, 16];
    return this;
  }

  /** The size and leading this book sets its main text in, so "text size" means the same thing in every book. */
  async bodySize() {
    const kept = this.rec.state && this.rec.state.body;
    if (kept) return kept;
    const order = this.sizes.map((s, i) => [s, i]).filter(([s]) => s < 400000).sort((a, b) => b[0] - a[0]);
    const i = order.length ? order[0][1] : 0;
    try {
      const c = await Chapter.load(this.epub, this.epub.spine[i], { cw: 400, ch: 500, font: 'book', line: 0 }, this.host);
      const tally = new Map();
      for (const t of (c.doc ? c.textMap() : [])) {
        const cs = c.win.getComputedStyle(t.node.parentElement), size = parseFloat(cs.fontSize);
        const s = `${size.toFixed(1)}/${((parseFloat(cs.lineHeight) || size * 1.3) / size).toFixed(3)}`;
        tally.set(s, (tally.get(s) || 0) + t.len);
      }
      c.destroy();
      const best = [...tally].sort((a, b) => b[1] - a[1])[0];
      const [em, lead] = best ? best[0].split('/').map(Number) : [16, 1.42];
      const found = [em >= 6 && em <= 60 ? em : 16, lead > 0.9 && lead < 3 ? lead : 1.42];
      (this.rec.state = this.rec.state || {}).body = found;
      return found;
    } catch { return [16, 1.42]; }
  }

  async fixedSize() {
    for (const s of this.epub.spine.slice(0, 4)) {
      const t = s.svg ? '' : await this.epub.text(s.path) || '';
      const m = /name=["']viewport["'][^>]*content=["']([^"']+)/i.exec(t) || /content=["']([^"']+)["'][^>]*name=["']viewport["']/i.exec(t);
      const w = m && /width\s*=\s*([\d.]+)/i.exec(m[1]), h = m && /height\s*=\s*([\d.]+)/i.exec(m[1]);
      if (w && h) return { w: +w[1], h: +h[1] };
    }
    const c = this.coverImg;
    return c ? { w: 1000, h: Math.round(1000 * c.naturalHeight / c.naturalWidth) } : { w: 1000, h: 1400 };
  }

  // ------------------------------------------------------------------ fitting the screen

  /**
   * @param room {w, h, two, short} the space one page may take, in device pixels
   * @returns {pw, ph}
   */
  configure(room, set) {
    this.two = room.two;
    this.tone = makeTone(set.paper);
    this.boards = !this.fixed;
    let pw = room.w, ph = room.h;
    if (this.fixed) {
      const s = Math.min(room.w / this.fixed.w, room.h / this.fixed.h);
      pw = Math.floor(this.fixed.w * s); ph = Math.floor(this.fixed.h * s);
      this.k = s; this.inner = this.outer = this.top = 0;
      this.layout = { cw: this.fixed.w, ch: this.fixed.h, font: 'book', line: 0, fixed: true };
    } else {
      if (!room.two) pw = Math.min(pw, Math.round(ph * 1.16));
      const m = { narrow: 0.62, normal: 1, wide: 1.5 }[set.margin] || 1;
      const side = (0.052 * pw + 0.030 * ph) * m;
      this.plain = set.margin === 'narrow'; // no running heads when margins are this small
      this.inner = Math.round(side * (room.two ? 1.06 : 1));
      this.outer = Math.round(side * (room.two ? 0.94 : 1));
      const head = ph * (this.plain ? 0.048 : 0.086), foot = ph * (this.plain ? 0.066 : 0.084);
      this.k = room.short * 0.0372 * SIZES[set.size] / this.em; // about 8 point on the top screen, 7 on the bottom
      const cw = Math.max(60, Math.floor((pw - this.inner - this.outer) / this.k));
      // a whole number of lines, so the last one always sits on the bottom margin
      const line = this.em * (LINES[set.line] || this.lead), lines = Math.max(4, Math.round((ph - head - foot) / this.k / line));
      const ch = Math.ceil(lines * line + 0.7);
      this.top = Math.round((ph - ch * this.k) * head / (head + foot));
      this.layout = { cw, ch, font: set.font, line: LINES[set.line] || 0 };
    }
    this.pw = pw; this.ph = ph;
    const l = this.layout;
    const key = `${l.cw}x${l.ch}|${l.font}|${l.line}|${this.em}|4`; // the last number goes up whenever the same settings would give other pages
    if (key !== this.key) {
      this.key = key;
      for (const c of this.live.values()) c.destroy();
      this.live = new Map(); this.loading = new Map();
      const saved = this.rec.state && this.rec.state.counts && this.rec.state.counts[key];
      const good = saved && saved.n.length === this.n && saved.toc.length === this.toc.length;
      this.counts = good ? saved.n.slice() : new Array(this.n);
      this.marks = good ? saved.toc.slice() : new Array(this.toc.length); // the page within its file on which each section begins
      this.allMarked = !!good;
      this.number();
      this.pass = (this.pass || 0) + 1;
    }
    return { pw, ph };
  }

  /** A laid-out chapter. The last few stay loaded. */
  async chapter(i) {
    let c = this.live.get(i);
    if (c) { this.live.delete(i); this.live.set(i, c); return c; }
    if (this.loading.has(i)) return this.loading.get(i);
    if (this.closed) throw new Error('closed');
    const key = this.key;
    const job = Chapter.load(this.epub, this.epub.spine[i], this.layout, this.host).then(ch => {
      if (this.loading.get(i) === job) this.loading.delete(i);
      if (this.closed) { ch.destroy(); throw new Error('closed'); }
      if (key !== this.key) { ch.destroy(); return this.chapter(i); } // the screen changed meanwhile
      this.live.set(i, ch);
      this.mark(i, ch);
      if (this.counts[i] !== ch.pages) { this.counts[i] = ch.pages; this.number(); }
      this.trim();
      return ch;
    });
    this.loading.set(i, job);
    job.catch(() => { if (this.loading.get(i) === job) this.loading.delete(i); });
    return job;
  }

  /** Lets go of the chapters read longest ago, but never one that is being drawn from. */
  trim() {
    for (const [k, c] of this.live) {
      if (this.live.size <= KEEP) break;
      if (!c.held) { this.live.delete(k); c.destroy(); }
    }
  }

  /** Runs work with a chapter that is sure to stay loaded until it is done. */
  async using(i, work) {
    let c = await this.chapter(i);
    if (c.gone) c = await this.chapter(i);
    c.held = (c.held || 0) + 1;
    try { return await work(c); } finally { if (--c.held === 0 && this.closed) c.destroy(); }
  }

  async count(i) {
    if (this.counts[i] === undefined) await this.chapter(i);
    return this.counts[i];
  }

  // ------------------------------------------------------------------ order of pages

  async next(ref) {
    if (ref.k === 'cover') return this.firstFrom(0, 1);
    if (ref.p + 1 < await this.count(ref.i)) return { k: 'page', i: ref.i, p: ref.p + 1 };
    return this.firstFrom(ref.i + 1, 1);
  }

  async prev(ref) {
    if (ref.k === 'cover') return null;
    if (ref.p > 0) return { k: 'page', i: ref.i, p: ref.p - 1 };
    return await this.firstFrom(ref.i - 1, -1) || (this.fixed ? null : { k: 'cover' });
  }

  async firstFrom(i, step) {
    for (; i >= 0 && i < this.n; i += step) {
      const n = await this.count(i);
      if (n > 0) return { k: 'page', i, p: step > 0 ? 0 : n - 1 };
    }
    return null;
  }

  /**
   * 1 when a page falls on the right. Chapters open on a right-hand page, as in print; single
   * leaves such as a title page or a dedication simply take the next side.
   */
  async side(ref) {
    if (ref.k === 'cover') return 1;
    if (this.fixed) {
      const p = this.epub.spine[ref.i].props;
      return /page-spread-left/.test(p) ? 0 : /page-spread-right/.test(p) ? 1 : ref.i % 2 ? 0 : 1;
    }
    let i = ref.i, flips = 0;
    while (await this.count(i) === 1) {
      let j = i - 1;
      while (j >= 0 && await this.count(j) === 0) j--;
      if (j < 0) break;
      if (await this.count(j) > 1) { flips += this.counts[j]; break; } // that one began on the right
      flips++; i = j;
    }
    return (ref.p + flips) % 2 ? 0 : 1;
  }

  async spreadOf(ref) {
    if (!this.two) return { left: null, right: ref };
    if (ref.k === 'cover') return { left: null, right: ref };
    if (await this.side(ref) === 0) {
      const n = await this.next(ref);
      return { left: ref, right: n && await this.side(n) === 1 ? n : { k: 'blank' } };
    }
    const p = await this.prev(ref);
    const left = !p ? null : p.k === 'cover' ? { k: 'inside' } : await this.side(p) === 0 ? p : { k: 'blank' };
    return { left, right: ref };
  }

  async after(sp) {
    const last = sp.right && /page|cover/.test(sp.right.k) ? sp.right : sp.left;
    const n = await this.next(last);
    return n && this.spreadOf(n);
  }

  async before(sp) {
    const first = sp.left && sp.left.k === 'page' ? sp.left : sp.right;
    const p = await this.prev(first);
    return p && this.spreadOf(p);
  }

  start() { return this.spreadOf(this.fixed ? { k: 'page', i: 0, p: 0 } : { k: 'cover' }); }

  // ------------------------------------------------------------------ remembering the place

  async placeOf(sp) {
    const ref = sp.left && sp.left.k === 'page' ? sp.left : sp.right;
    if (!ref || ref.k !== 'page') return { cover: true };
    const key = this.key;
    return this.using(ref.i, c => ({ i: ref.i, p: ref.p, o: ref.p ? c.offsetAt(ref.p) : 0, key }));
  }

  async spreadAt(place) {
    if (!place || place.cover) return this.start();
    const i = Math.min(this.n - 1, Math.max(0, place.i | 0));
    const c = await this.chapter(i);
    if (!c.pages) return this.spreadOf(await this.firstFrom(i, 1) || await this.firstFrom(i, -1) || { k: 'cover' });
    const p = place.id ? c.pageOfId(place.id) : place.key === this.key && place.p < c.pages ? place.p
      : place.f !== undefined ? Math.min(c.pages - 1, Math.floor(place.f * c.pages)) : c.pageAt(place.o || 0);
    return this.spreadOf({ k: 'page', i, p });
  }

  // ------------------------------------------------------------------ page numbers

  number() {
    this.base = new Array(this.n);
    let at = 1;
    for (let i = 0; i < this.n; i++) {
      const n = this.counts[i];
      if (n === undefined) { this.total = 0; return; }
      if (n > 1 && this.two && !this.fixed && at % 2 === 0) at++;
      this.base[i] = at;
      at += n;
    }
    this.total = at - 1;
  }

  pageNumber(ref) { return ref && ref.k === 'page' && this.base[ref.i] !== undefined ? this.base[ref.i] + ref.p : 0; }

  /** 0..1 through the book; exact once every chapter has been counted. */
  progress(sp) {
    const ref = sp.right && sp.right.k === 'page' ? sp.right : sp.left;
    if (!ref || ref.k !== 'page') return 0;
    if (this.total) return this.pageNumber(ref) / this.total;
    let b = 0;
    for (let i = 0; i < ref.i; i++) b += this.sizes[i];
    return (b + this.sizes[ref.i] * (ref.p + 1) / (this.counts[ref.i] || ref.p + 1)) / this.bytes;
  }

  /** The place for a spot on the slider. */
  placeAt(f) {
    if (f <= 0) return { cover: true };
    if (this.total) {
      const want = Math.max(1, Math.round(f * this.total));
      let i = 0;
      while (i < this.n - 1 && !(this.counts[i] > 0 && want < this.base[i] + this.counts[i])) i++;
      return { i, p: Math.max(0, want - this.base[i]), key: this.key, page: want };
    }
    let b = f * this.bytes, i = 0;
    while (i < this.n - 1 && b > this.sizes[i]) b -= this.sizes[i++];
    return { i, f: Math.min(0.999, b / this.sizes[i]) };
  }

  /** Notes where the sections in a file begin, as soon as the file has been laid out. */
  mark(i, c) { this.toc.forEach((t, j) => { if (t.item === i && t.frag && this.marks[j] === undefined) this.marks[j] = c.gone ? 0 : c.pageOfId(t.frag); }); }
  marked(t) { return !t.frag || this.marks[this.toc.indexOf(t)] !== undefined; }
  pageOfToc(t) { return t.frag && this.marks[this.toc.indexOf(t)] || 0; }
  tocNumber(t) { return this.total && this.marked(t) ? this.base[t.item] + this.pageOfToc(t) : 0; }

  /** Pages and beginnings of sections on one scale, so that they can be compared. In a file not laid out yet, only the first beginning is known. */
  where(ref) { return ref.i * 1e5 + (ref.p || 0); }
  whereToc(t) { return t.item * 1e5 + (this.marked(t) ? this.pageOfToc(t) : t.top ? 0 : 5e4); }
  async locate(t) { if (!this.marked(t)) await this.chapter(t.item).catch(() => null); }

  /** The section a page belongs to: the last one to begin on it or before it. */
  sectionOf(ref) {
    const at = this.where(ref);
    let best = null, from = 0;
    for (const t of this.toc) { const v = this.whereToc(t); if (v <= at && v >= from) { best = t; from = v; } }
    return best;
  }
  tocPlace(t) { return { i: t.item, id: t.frag || '', o: 0 }; }

  /** The number of a section's last page, or 0 while pages are still being counted. */
  tocEnd(t) {
    if (!this.total || !this.allMarked) return 0;
    const from = this.tocNumber(t), next = this.toc.slice(this.toc.indexOf(t) + 1).find(u => this.tocNumber(u) > from);
    if (!next) return this.total;
    if (this.pageOfToc(next)) return this.tocNumber(next) - 1;
    let i = next.item - 1;
    while (i > t.item && !this.counts[i]) i--; // files with nothing to show
    return this.base[i] + Math.max(1, this.counts[i]) - 1;
  }

  label(sp) { const last = pagesOf(sp).pop(), s = last && this.sectionOf(last); return s ? s.label : ''; }

  /** Counts every chapter's pages in quiet moments, so page numbers and the slider become exact. */
  async countAll(quiet, onDone) {
    const pass = this.pass;
    if ((this.total && this.allMarked) || this.counting === pass) return;
    this.counting = pass;
    for (let i = 0; i < this.n; i++) {
      if (this.counts[i] !== undefined && this.toc.every(t => t.item !== i || this.marked(t))) continue;
      await quiet();
      await idle(400);
      if (pass !== this.pass || this.closed) return;
      const kept = this.live.get(i);
      const c = kept || await Chapter.load(this.epub, this.epub.spine[i], this.layout, this.host).catch(() => null);
      if (pass !== this.pass || this.closed) { if (c && !kept) c.destroy(); return; }
      this.counts[i] = c ? c.pages : 0;
      if (c) this.mark(i, c);
      if (c && !kept) c.destroy();
    }
    this.marks = Array.from(this.toc, (t, j) => this.marks[j] || 0);
    this.allMarked = true;
    this.number();
    if (this.total) onDone(this.key, { n: this.counts.slice(), toc: this.marks.slice() });
  }

  // ------------------------------------------------------------------ drawing

  keyOf(ref) { return ref.k === 'page' ? `${ref.i}/${ref.p}` : ref.k; }

  /** @returns a canvas the size of the page (times zoom) */
  async draw(ref, sideOf, zoom = 1) {
    if (ref.k === 'blank') return paperSheet(this.pw, this.ph, this.tone);
    if (ref.k === 'cover') return frontBoard(this.cw, this.ch, this.coverImg, this.title, this.author);
    if (ref.k === 'inside') return endpaper(this.cw, this.ch, this.coverImg ? coverColours(this.coverImg).cast : [60, 44, 32], Math.round(this.ph * 0.012));
    return this.using(ref.i, c => this.drawFrom(c, ref, sideOf, zoom));
  }

  /** Must stay free of waiting: the chapter it draws from can only be relied on within one breath. */
  drawFrom(c, ref, sideOf, zoom) {
    const W = Math.round(this.pw * zoom), H = Math.round(this.ph * zoom), k = this.k * zoom;
    const cv = c.canvas(W, H);
    const x = cv.getContext('2d', { alpha: false });
    x.drawImage(paperSheet(W, H, this.tone), 0, 0);
    const right = sideOf === 1;
    const ox = (this.two ? (right ? this.inner : this.outer) : this.inner) * zoom;
    // odd leftovers from rounding go to the outer margin
    c.paint(x, ref.p, k, ox, this.top * zoom, this.tone);
    if (!this.fixed) this.furniture(x, c, ref, right, zoom, ox, this.layout.cw * k);
    return cv;
  }

  /** Running head and page number, set small in the margins. */
  furniture(x, c, ref, right, zoom, ox, width) {
    const alone = this.counts[ref.i] === 1 && this.sizes[ref.i] < 6000;
    if (alone || !c.doc) return;
    const size = Math.max(11, this.ph * 0.0215) * zoom;
    const font = s => `${s}${size}px "Deus Garamond", serif`;
    x.fillStyle = css(mix(this.tone.paper, this.tone.ink, 0.62));
    x.textAlign = 'center';
    x.textBaseline = 'alphabetic';
    const mid = ox + width / 2;
    const n = this.pageNumber(ref);
    if (n) { x.font = font(''); x.fillText(String(n), mid, this.ph * zoom * (this.plain ? 0.977 : 0.963)); }
    if (this.plain || ref.p === 0) return;
    const s = right || !this.two ? this.sectionOf(ref) : null;
    let head = (s && s.label) || this.title;
    x.font = font('italic ');
    if (x.measureText(head).width > width) {
      while (head.length > 4 && x.measureText(head + '\u2026').width > width) head = head.slice(0, -1);
      head = head.trimEnd() + '\u2026';
    }
    x.fillText(head, mid, this.ph * zoom * 0.052);
  }

  /** What a tap on the page hit: a link to follow, or null. x and y in page pixels. */
  async tap(ref, side, x, y) {
    if (ref.k !== 'page') return null;
    const ox = this.two ? (side === 1 ? this.inner : this.outer) : this.inner;
    const href = await this.using(ref.i, c => c.linkAt(ref.p, (x - ox) / this.k, (y - this.top) / this.k, 9 / this.k * 2));
    if (!href) return null;
    if (/^[a-z][\w+.-]*:/i.test(href)) return /^(https?|mailto):/i.test(href) ? { url: href } : null;
    const t = resolve(this.epub.spine[ref.i].path, href);
    const i = this.epub.itemOf(this.epub.real(t.path) || t.path);
    return i < 0 ? null : { place: { i, id: t.frag, o: 0 } };
  }

  close() {
    this.closed = true;
    for (const c of this.live.values()) if (!c.held) c.destroy();
    this.live.clear();
  }
}
