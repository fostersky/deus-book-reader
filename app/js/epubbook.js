import { Epub, resolve } from './epub.js';
import { Chapter, FACES } from './chapter.js';
import { makeTone, css, mix } from './tone.js';
import { paperSheet, frontBoard, endpaper, coverColours, CLOTHS } from './paper.js';
import { jacketOf } from './jacket.js';
import { scripture } from './verses.js';
import { clamp, countWords, idle, pagesOf } from './util.js';
import { bookURL } from './where.js';

const SIZES = [0.72, 0.8, 0.9, 1, 1.1, 1.22, 1.36, 1.52, 1.72, 2, 2.4];
const SMALL = 0.6, LARGE = 2.6;
const LINES = { book: 0, tight: 1.24, open: 1.6, wide: 1.9 };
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
    this.author = m.author ?? this.epub.author;
    this.jacket = jacketOf(this.rec);
    this.n = this.epub.spine.length;
    this.sizes = this.epub.spine.map(s => s.size);
    this.bytes = this.sizes.reduce((a, b) => a + b, 0) || 1;
    this.toc = this.epub.toc;
    this.epub.bible = scripture(this.title, this.toc.map(t => t.label));
    if (this.epub.bible) for (const part of [0.4, 0.6, 0.8]) { // how it sets its verse numbers, so that those in its introductions aren't taken for some
      const s = this.epub.spine[Math.floor(this.n * part)];
      if (s.size < 500000 && ((await this.epub.text(s.path) || '').match(/<sup\b[^>]*>\s*(<[^>]+>\s*)*\d{1,3}\s*</g) || []).length > 4) { this.epub.raised = true; break; }
    }
    const files = new Set(); // for each file, which of its sections comes first
    for (const t of this.toc) { t.top = !files.has(t.item); files.add(t.item); }
    this.fixed = this.epub.fixed ? await this.fixedSize() : null;
    this.body = this.fixed ? { em: 16, lead: 1.4 } : await this.readBody();
    this.em = this.body.em; this.lead = this.body.lead;
    const worn = this.jacket.kind === 'photo' ? bookURL(this.rec.id, `cover?v=${this.rec.cover}`) : this.jacket.kind === 'own' && this.epub.cover ? this.epub.url(this.epub.cover) : '';
    if (worn) {
      const im = new Image();
      im.src = worn;
      await im.decode().then(() => { this.coverImg = im; }).catch(() => {});
    }
    const cloth = CLOTHS[this.jacket.cloth] && CLOTHS[this.jacket.cloth].c;
    this.boardColour = cloth ? mix(cloth, [12, 9, 6], 0.38) : this.coverImg ? mix(coverColours(this.coverImg).edge, [12, 9, 6], 0.5) : [30, 22, 16];
    this.lining = cloth || (this.coverImg ? coverColours(this.coverImg).cast : [60, 44, 32]);
    return this;
  }

  /**
   * How this book sets its main text, read from its longest chapter: size and leading, so that "text size"
   * means the same thing in every book, and how its words and paragraphs run, so that a page can be made to
   * hold a given number of words.
   */
  async readBody() {
    const kept = this.rec.state && this.rec.state.body;
    if (kept && kept.v === 2) return kept;
    const plain = { em: 16, lead: 1.42, run: 2.6, para: 60, fix: 1, faces: {}, signs: false };
    const order = this.sizes.map((s, i) => [s, i]).filter(([s]) => s < 400000).sort((a, b) => b[0] - a[0]);
    const i = order.length ? order[0][1] : 0, cw = 400, ch = 500;
    try {
      const c = await Chapter.load(this.epub, this.epub.spine[i], { cw, ch, font: 'book', line: 0 }, this.host);
      const tally = new Map(), map = c.doc ? c.textMap() : [], blocks = new Map();
      let words = 0, signs = 0;
      for (const t of map) {
        const e = t.node.parentElement, cs = c.win.getComputedStyle(e), size = parseFloat(cs.fontSize);
        const s = `${size.toFixed(1)}/${((parseFloat(cs.lineHeight) || size * 1.3) / size).toFixed(3)}`;
        const b = tally.get(s) || { len: 0, font: cs.fontFamily };
        b.len += t.len; tally.set(s, b);
        const n = countWords(t.node.data.replace(/\u00AD/g, '')), at = e.closest('p,li,blockquote,dd,h1,h2,h3,h4,h5,h6,td,div') || e;
        blocks.set(at, (blocks.get(at) || 0) + n.words);
        words += n.words; signs += n.signs;
      }
      const [key, main] = [...tally].sort((a, b) => b[1].len - a[1].len)[0] || [];
      if (!key) { c.destroy(); return plain; }
      let [em, lead] = key.split('/').map(Number);
      em = em >= 6 && em <= 60 ? em : 16; lead = lead > 0.9 && lead < 3 ? lead : 1.42;
      const found = { ...plain, v: 2, em, lead, signs: signs > words / 2, para: clamp(words / Math.max(1, [...blocks.values()].filter(Boolean).length), 3, 400) };
      // the width of its own words, in its own typeface and in each of the app's
      const text = map.filter(t => t.len > 60).slice(2, 12).map(t => t.node.data.replace(/\u00AD/g, '').replace(/\s+/g, ' ')).join(' ').slice(0, 1500) || 'It was the best of times, it was the worst of times';
      const x = c.canvas(8, 8).getContext('2d'), n = Math.max(1, countWords(text).words);
      const width = (ctx, font) => { ctx.font = `100px ${font}`; return ctx.measureText(text).width / 100 / n; };
      found.run = clamp(width(x, main.font), 0.5, 12);
      const y = document.createElement('canvas').getContext('2d');
      await Promise.all(Object.values(FACES).filter(f => f.family).map(f => document.fonts.load(`100px ${f.family}`, text).catch(() => null)));
      for (const [k, f] of Object.entries(FACES)) if (f.family) found.faces[k] = clamp(width(y, `${f.family},"Deus Garamond",serif`), 0.5, 12);
      // what the sum leaves out (headings, gaps, words that didn't fit a line) is taken from pages really laid out
      const real = c.wordsAPage();
      if (real) found.fix = clamp(real / this.fill(found, 'book', cw / em, Math.floor(ch / em / lead + 0.01)), 0.5, 1.4);
      c.destroy();
      (this.rec.state = this.rec.state || {}).body = found;
      return found;
    } catch { return plain; }
  }

  /**
   * Words on a full page of so many lines, each so many ems long. Every line stops a little short because the
   * next word won't fit, and the last line of a paragraph is half empty on average.
   */
  fill(b, font, ems, lines) { const run = b.faces[font] || b.run, line = Math.max(1, ems - run * 0.4); return b.fix * lines * line / (run + line / 2 / b.para); }

  async fixedSize() {
    for (const s of this.epub.spine.slice(0, 4)) {
      if (s.svg) {
        const im = new Image();
        im.src = this.epub.url(s.path);
        const found = await im.decode().then(() => ({ w: im.naturalWidth, h: im.naturalHeight })).catch(() => null);
        if (found && found.w > 60 && found.h > 60) return found;
        continue;
      }
      const t = await this.epub.text(s.path) || '';
      const m = /name=["']viewport["'][^>]*content=["']([^"']+)/i.exec(t) || /content=["']([^"']+)["'][^>]*name=["']viewport["']/i.exec(t);
      const w = m && /width\s*=\s*([\d.]+)/i.exec(m[1]), h = m && /height\s*=\s*([\d.]+)/i.exec(m[1]);
      if (w && h) return { w: +w[1], h: +h[1] };
    }
    const c = this.coverImg;
    return c ? { w: 1000, h: Math.round(1000 * c.naturalHeight / c.naturalWidth) } : { w: 1000, h: 1400 };
  }

  // ------------------------------------------------------------------ fitting the screen

  /** The text area of a page for a given size of type; wide is in ems, high in lines. */
  area(room, set, scale) {
    const ph = room.h, pw = room.two ? room.w : Math.min(room.w, Math.round(ph * 1.16));
    const side = (0.052 * pw + 0.030 * ph) * ({ narrow: 0.62, normal: 1, wide: 1.5 }[set.margin] || 1);
    const slim = set.margin === 'narrow';
    const head = ph * (slim ? 0.048 : 0.086), foot = ph * (slim ? 0.066 : 0.084);
    const inner = Math.round(side * (room.two ? 1.06 : 1)), outer = Math.round(side * (room.two ? 0.94 : 1));
    const k = room.short * 0.0372 * scale / this.em; // at 1, about 8 point on the top screen and 7 on the bottom
    const line = this.em * (LINES[set.line] || this.lead);
    return { pw, ph, slim, head, foot, inner, outer, k, line, wide: (pw - inner - outer) / k / this.em, high: (ph - head - foot) / k / line };
  }

  /** How many words a full page holds at this size of type. */
  wordsAt(scale, room, set) { const a = this.area(room, set, scale); return this.fill(this.body, set.font, a.wide, Math.max(4, a.high)); }

  /** The size of type that puts so many words on a full page. */
  scaleFor(words, room, set) {
    let lo = Math.log(SMALL), hi = Math.log(LARGE);
    if (this.wordsAt(SMALL, room, set) <= words) return SMALL;
    if (this.wordsAt(LARGE, room, set) >= words) return LARGE;
    for (let n = 0; n < 24; n++) { const m = (lo + hi) / 2; if (this.wordsAt(Math.exp(m), room, set) > words) lo = m; else hi = m; }
    // a page has a whole number of lines, so of the sizes close by, take the one whose lines come out best
    let best = Math.exp(lo), least = Infinity;
    for (let d = -0.06; d <= 0.0601; d += 0.004) {
      const s = Math.exp(lo) * (1 + d);
      if (s < SMALL || s > LARGE) continue;
      const a = this.area(room, set, s), lines = Math.max(4, Math.round(a.high));
      // lines squeezed in beyond the space there is would crowd the chapter name
      const off = Math.abs(this.fill(this.body, set.font, a.wide, lines) / words - 1) + Math.abs(d) * 0.2 + Math.max(0, lines - a.high - 0.1) * 0.2;
      if (off < least) { least = off; best = s; }
    }
    return best;
  }

  /** The size of type these settings ask for: by words on a page once that has been chosen, by size until then. */
  scaleOf(room, set) { return set.words ? this.scaleFor(set.words, room, set) : SIZES[set.size] || 1; }

  /** For the settings: words on a full page now, and the least and the most there can be. */
  reach(room, set) {
    const at = s => this.wordsAt(s, room, set);
    return { now: set.words || at(this.scaleOf(room, set)), least: at(LARGE), most: at(SMALL) };
  }

  /**
   * @param room {w, h, two, short} the space one page may take, in device pixels
   * @returns {pw, ph}
   */
  configure(room, set) {
    this.room = room; this.set = set;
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
      this.scale = this.scaleOf(room, set);
      const a = this.area(room, set, this.scale);
      pw = a.pw; ph = a.ph;
      this.k = a.k; this.inner = a.inner; this.outer = a.outer;
      this.heads = set.heads && !a.slim; // no room for a chapter name when margins are this small
      this.slim = a.slim;
      const cw = Math.max(60, Math.floor((a.pw - a.inner - a.outer) / a.k));
      // a whole number of lines, so the last one always sits on the bottom margin
      const ch = Math.ceil(Math.max(4, Math.round(a.high)) * a.line + 0.7);
      this.top = Math.round((ph - ch * this.k) * a.head / (a.head + a.foot));
      this.layout = { cw, ch, em: this.em, font: set.font, line: LINES[set.line] || 0, align: set.align, para: set.para };
    }
    this.pw = pw; this.ph = ph;
    const l = this.layout;
    const key = `${l.cw}x${l.ch}|${l.font}|${l.line}|${this.em}|4${l.align && l.align !== 'auto' ? `|${l.align}` : ''}${l.para && l.para !== 'book' ? `|${l.para}` : ''}`; // the last number goes up whenever the same settings would give other pages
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

  /** A likely page number, for a sample page whose book hasn't been counted. Right-hand pages are odd, as always. */
  guess(ref, right) {
    const part = this.sizes[ref.i] / (this.counts[ref.i] || 1);
    let b = 0;
    for (let i = 0; i < ref.i; i++) b += this.sizes[i];
    const n = Math.round(b / part) + ref.p + 1;
    return this.two && (n % 2 === 1) !== right ? n + 1 : n;
  }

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
    if (ref.k === 'cover') return frontBoard(this.cw, this.ch, this.coverImg, this.title, this.author, this.jacket);
    if (ref.k === 'inside') return endpaper(this.cw, this.ch, this.lining, Math.round(this.ph * 0.012));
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
    const n = this.pageNumber(ref) || (this.guessing ? this.guess(ref, right) : 0);
    if (n && this.set.nums) { x.font = font(''); x.fillText(String(n), mid, this.ph * zoom * (this.slim ? 0.977 : 0.963)); }
    if (!this.heads || ref.p === 0) return;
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

  // ------------------------------------------------------------------ reading aloud

  /** A book is read out strip by strip: here that is one file, in a PDF one page. */
  get strips() { return this.n; }
  async strip(u) { return this.using(u, c => c.spoken()); }
  /** Where stretches of text stand, for each [from, to] a list of {ref, x, y, w, h} in page pixels. inset: x still lacks the margin, which depends on the side of the spread. */
  async spots(u, list) {
    const { k, top } = this, got = await this.using(u, c => list.map(([from, to]) => c.spot(from, to)));
    return got.map(rs => rs.map(r => ({ ref: { k: 'page', i: u, p: r.page }, x: r.x * k, y: r.y * k + top, w: r.w * k, h: r.h * k, inset: true })));
  }
  /** How far the text starts from the left edge of a page. */
  insetOf(side) { return this.two ? (side === 1 ? this.inner : this.outer) : this.inner; }
  /** Where to begin reading out for a page: {u, at}. */
  async begins(ref) { return { u: ref.i, at: await this.using(ref.i, c => c.offsetAt(ref.p)) }; }
  async wordUnder(ref, side, x, y) {
    const at = await this.using(ref.i, c => c.wordAt(ref.p, (x - this.insetOf(side)) / this.k, (y - this.top) / this.k));
    return at < 0 ? null : { u: ref.i, at };
  }
  placeOfStrip(u, at) { return { i: u, o: at }; }

  close() {
    this.closed = true;
    for (const c of this.live.values()) if (!c.held) c.destroy();
    this.live.clear();
  }
}
