import { $, clamp, lerp, sleep, pagesOf, Queue } from './util.js';
import { native } from './native.js';
import { Stage, turnFor, leanOf, turnAt } from './stage.js';
import { FlatStage } from './flatstage.js';
import { EpubBook } from './epubbook.js';
import { PdfBook } from './pdfbook.js';
import { lookOf, shapeOf } from './settings.js';
import { Clock } from './clock.js';
import { paintInk } from './notes.js';

const ease = {
  turn: x => lerp(Math.pow(x, 1.32), 1 - Math.pow(1 - x, 3), x), // lifts straight away, lands softly
  land: x => 1 - Math.pow(1 - x, 2.6),
};
const TURN = 720;      // one page, unhurried
const AWAKE = 12 * 60; // seconds the screen stays on after the last page turn

/** The space one page may take on a screen of W by H pixels, with S and B kept free for the stack of pages and the boards. */
export function roomFor(W, H, two, boards) {
  const S = Math.max(4, Math.round(H * 0.012)), B = boards ? Math.max(3, Math.round(H * 0.007)) : 0, air = boards ? 0 : Math.round(H * 0.012);
  return { room: { w: two ? Math.floor(W / 2) - S - B - (air >> 1) : W - 2 * (S + B) - air, h: H - 2 * B - 2 * air, two, short: Math.min(W, H, native.tallest * (window.devicePixelRatio || 1)) }, two, S, B };
}
/** The page look as it stands for one shape of screen. */
export const forShape = (look, shape) => ({ ...look, words: look.words[shape], size: look.size[shape], pages: look.pages[shape] });

/** How fast a finger was going as it left the glass; a finger that had stopped counts as still. */
function speed(p) {
  const now = performance.now(), t = p.trace.filter(q => now - q[0] < 110);
  if (t.length < 2) return [0, 0];
  const a = t[0], b = t[t.length - 1], dt = Math.max(8, now - a[0]);
  return [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt];
}

/** The open book: what is on screen, turning, zooming, and remembering the place. */
export class Reader {
  constructor(el, hooks) {
    this.el = el;
    this.hooks = hooks; // {onChange, onTap, onEnd, onJump, onLink, onHold, onDrag, onLift, onMark, onMoved, ink, askPassword}
    this.canvas = $('#stage', el);
    this.queue = new Queue();
    this.list = []; this.leaves = []; this.at = 0;
    this.gen = 0;
    this.view = { x: 0, y: 0, z: 1 };
    this.pointers = new Map();
    this.marks = []; // words lit up: {ref, x, y, w, h, tint}, in page pixels from the left edge of the page's text
    this.picked = []; // words chosen with a finger, in the same way
    this.clock = new Clock(() => { this.saveSoon(); this.hooks.onChange(); });
    this.bindTouch();
  }

  // ------------------------------------------------------------------ opening and closing

  makeStage() {
    if (this.stage) return;
    try { this.stage = new Stage(this.canvas); } catch (e) {
      console.warn('drawing without WebGL:', e.message);
      const c = this.canvas.cloneNode();
      this.canvas.replaceWith(c);
      this.canvas = c;
      this.bindTouch();
      this.stage = new FlatStage(c);
    }
    this.stage.onrestore = () => this.redraw();
  }

  /** @returns true once the book is open, false when something else was opened or closed meanwhile */
  async open(rec, { fresh = false, quick = false } = {}) {
    if (this.book) this.close();
    const token = this.token = {};
    this.gen++;
    this.queue = new Queue(); // nothing left over from the last book can stand in this one's way
    this.chain = null; this.waiting = 0; this.working = null; this.again = false;
    this.rec = rec;
    this.view = { x: 0, y: 0, z: 1 };
    this.trail = [];
    this.held = false;
    const book = rec.type === 'pdf' ? new PdfBook(rec) : new EpubBook(rec, $('#frames'));
    await book.open(this.hooks.askPassword);
    if (token !== this.token) { book.close(); return false; }
    this.book = book;
    this.makeStage();
    this.fit();
    const state = rec.state || {};
    const first = await book.start();
    const cur = fresh || !state.place ? first : await book.spreadAt(state.place).catch(() => first);
    if (token !== this.token) return false;
    this.anchor = state.place && !fresh ? state.place : null;
    this.cur = cur;
    this.stage.clear();
    this.geo = this.plan();
    this.near = new Map();
    await Promise.all([this.ensure(cur), book.boards ? this.ensure(first) : null]);
    if (token !== this.token) return false;
    this.isOpen = true;
    this.shown = this.gen;
    native.reading(rec.id);
    this.clock.open(rec.state);
    this.wake();
    // a bound book starts shut and opens at your page
    if (book.boards && !quick && this.keyOf(cur) !== this.keyOf(first)) {
      this.list = [first, cur];
      this.leaves = [{ t: 0, target: 0, hard: true, twist: 0 }];
      this.at = 1;
      await this.backing(cur);
      if (token !== this.token) return false;
      this.draw();
      this.opening = sleep(260).then(() => { if (this.leaves[0] && token === this.token) this.send(this.leaves[0], 1, 1050, ease.turn); });
    } else {
      this.list = [cur]; this.leaves = []; this.at = 0;
      this.draw();
    }
    book.onToc = () => this.hooks.onChange();
    this.hooks.onChange();
    this.settleSoon();
    return true;
  }

  close() {
    this.token = null;
    this.isOpen = false;
    this.clock.close();
    this.saveNow();
    native.reading('');
    native.keepOn(false);
    clearTimeout(this.awake);
    this.queue.clear();
    this.gen++;
    this.list = []; this.leaves = []; this.at = 0; this.marks = []; this.picked = [];
    clearTimeout(this.holding);
    this.drag = this.hold = this.glide = this.slide = this.pinch = null;
    this.pointers.clear();
    clearTimeout(this.settling); clearTimeout(this.sharpening); clearTimeout(this.tapTimer);
    this.tapAt = 0; this.arrive = 0; this.sharp = null;
    if (this.stage) this.stage.clear();
    if (this.book) this.book.close();
    this.book = null;
  }

  // ------------------------------------------------------------------ fitting the screen

  measureScreen() {
    const d = window.devicePixelRatio || 1;
    this.dpr = d;
    const f = $('#field'), r = f ? f.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }; // a phone with a notch has less to give than its whole screen
    this.left = r.left; this.top = r.top;
    this.W = this.exact ? this.exact.w : Math.round(r.width * d);
    this.H = this.exact ? this.exact.h : Math.round(r.height * d);
  }

  /** Works out the page size for this screen and hands it to the book. */
  fit() {
    this.measureScreen();
    const { W, H, book } = this;
    const shape = this.shape = shapeOf(W, H), look = lookOf(this.rec);
    const { room, two, S, B } = roomFor(W, H, look.pages[shape] === 2, book.boards);
    this.S = S; this.B = B; this.two = two;
    const { pw, ph } = book.configure(room, forShape(look, shape));
    book.cw = pw + S + B; book.ch = ph + 2 * B;
    return { pw, ph };
  }

  plan() {
    const { book, S, B } = this;
    return { pw: book.pw, ph: book.ph, cw: book.cw, ch: book.ch, S, B, two: this.two, boards: book.boards, tone: book.tone, W: this.W, H: this.H };
  }

  /** New size, screen or settings: lay out again behind the page being read, then swap. */
  relayout() {
    if (!this.book || !this.isOpen) return Promise.resolve();
    this.again = true;
    if (!this.working) this.working = (async () => {
      while (this.again && this.book) {
        this.again = false;
        await sleep(30);
        if (this.again || !this.book) continue;
        const token = this.token, book = this.book;
        this.queue.clear();
        const gen = ++this.gen;
        this.lay = (this.lay || 0) + 1; // page references from before no longer hold
        this.near = new Map();
        this.fit();
        const cur = await book.spreadAt(this.anchor).catch(() => book.start()).catch(() => null);
        if (!cur || token !== this.token || this.again) continue;
        await this.ensure(cur);
        if (token !== this.token || this.again) continue;
        this.cur = cur;
        this.held = true; // the place stays the one that was being read, or a few changes in a row would wander back through the book
        this.drag = this.hold = null;
        this.list = [cur]; this.leaves = []; this.at = 0;
        this.geo = this.plan();
        this.shown = gen;
        this.view = { x: 0, y: 0, z: 1 };
        for (const k of [...this.stage.tex.keys()]) if (!k.startsWith(`${gen}:`)) this.stage.drop(k);
        this.draw();
        this.hooks.onChange();
        this.settleSoon();
      }
      this.working = null;
    })();
    return this.working;
  }

  /** After the graphics memory was taken away: same layout, fresh textures. */
  async redraw() {
    if (!this.book) return;
    this.queue.clear();
    const gen = ++this.gen;
    await this.ensure(this.cur);
    if (gen !== this.gen || !this.book) return;
    this.shown = gen;
    this.list = [this.cur]; this.leaves = []; this.at = 0;
    this.draw();
    this.settleSoon();
  }

  // ------------------------------------------------------------------ pages as textures

  keyOf(sp) { return `${sp.left ? this.book.keyOf(sp.left) : '-'}|${sp.right ? this.book.keyOf(sp.right) : '-'}`; }
  texKey(ref, side, gen = this.gen) { return `${gen}:${ref.k === 'page' ? this.book.keyOf(ref) + (this.two ? 'lr'[side] : '') : ref.k}`; }

  /** A page as it lies in the book, with what the reader has marked on it. */
  async page(book, ref, side, zoom = 1) {
    const ink = ref.k === 'page' ? await this.hooks.ink(book, ref, side).catch(() => []) : [], c = await book.draw(ref, side, zoom);
    paintInk(c, ink, zoom, book.tone.dark);
    return c;
  }

  /** Something was marked: the open pages are drawn afresh, and the others when they are needed. */
  async reink() {
    const { book, gen, cur } = this;
    if (!book || !cur) return;
    const open = [[cur.left, 0], [cur.right, 1]].filter(([r]) => r && r.k === 'page'), keep = new Set(this.list.flatMap(sp => [sp.left && this.texKey(sp.left, 0), sp.right && this.texKey(sp.right, 1)]));
    this.queue.clear();
    for (const k of [...this.stage.tex.keys()]) if (!keep.has(k)) this.stage.drop(k);
    for (const [ref, side] of open) {
      const c = await this.page(book, ref, side).catch(() => null);
      if (gen !== this.gen || book !== this.book) return;
      if (c) { this.stage.put(this.texKey(ref, side), c); this.kick(); }
    }
    if (this.view.z > 1) this.sharpen();
    this.settleSoon();
  }

  paint(ref, side, priority) {
    if (!ref) return null;
    const key = this.texKey(ref, side);
    if (this.stage.has(key)) return null;
    const { book, gen } = this;
    return this.queue.add(key, priority, async () => {
      if (gen !== this.gen || book !== this.book || this.stage.has(key)) return;
      const c = await this.page(book, ref, side).catch(e => { if (book === this.book) console.warn('page', key, e && e.message); return null; });
      if (gen !== this.gen || book !== this.book || !c) return;
      this.stage.put(key, c);
      this.kick();
    });
  }

  ensure(sp, priority = 10) { return Promise.all([this.paint(sp.left, 0, priority), this.paint(sp.right, 1, priority)]); }

  /** Opening straight to page 200, the board swings over with pages lying against it: draw the two as one. */
  async backing(sp) {
    if (!this.book.boards || !sp.left || sp.left.k === 'inside' || !this.two) return;
    const { book, gen } = this, key = `${gen}:board/${this.texKey(sp.left, 0)}`;
    if (this.stage.has(key)) return;
    const page = await this.page(book, sp.left, 0).catch(() => null);
    if (!page || gen !== this.gen || book !== this.book) return;
    const c = document.createElement('canvas'), x = c.getContext('2d', { alpha: false });
    c.width = book.cw; c.height = book.ch;
    const rgb = v => `rgb(${v.map(n => n | 0)})`;
    x.fillStyle = rgb(book.boardColour || [30, 22, 16]); x.fillRect(0, 0, c.width, c.height);
    const top = (book.ch - book.ph) / 2, left = book.cw - book.pw, thick = Math.max(2, this.S * book.progress(sp));
    x.fillStyle = rgb(book.tone.edge.map(v => v * 0.8)); x.fillRect(left - thick, top + 1, thick, book.ph - 2);
    x.drawImage(page, left, top);
    this.stage.put(key, c);
  }

  async neighbour(sp, dir) {
    const key = `${dir > 0 ? '+' : '-'}${this.keyOf(sp)}`;
    const { near } = this;
    if (near.has(key)) return near.get(key);
    const job = (dir > 0 ? this.book.after(sp) : this.book.before(sp)).catch(() => null);
    near.set(key, job);
    const got = await job;
    near.set(key, got);
    return got;
  }

  settleSoon() { clearTimeout(this.settling); this.settling = setTimeout(() => this.settle(), 40); }

  /** The book is lying still: note the place, get the neighbouring pages ready, forget the far ones. */
  async settle() {
    const { book, token, gen, cur } = this;
    if (!book) return;
    const place = await book.placeOf(cur).catch(() => null);
    if (token !== this.token || cur !== this.cur || gen !== this.gen) return;
    if (place && !this.held) this.anchor = place;
    this.saveSoon();
    const keep = new Set();
    const mark = sp => { if (sp) { if (sp.left) keep.add(this.texKey(sp.left, 0)); if (sp.right) keep.add(this.texKey(sp.right, 1)); } };
    mark(cur);
    const ok = () => token === this.token && gen === this.gen && cur === this.cur;
    let a = cur, b = cur;
    for (const reach of [1, 2, 3]) {
      if (a) { a = await this.neighbour(a, 1); if (!ok()) return; if (a) { mark(a); this.ensure(a, 9 - reach * 2); } }
      if (b && reach < 3) { b = await this.neighbour(b, -1); if (!ok()) return; if (b) { mark(b); this.ensure(b, 8 - reach * 2); } }
    }
    for (const sp of this.list) mark(sp);
    for (const k of [...this.stage.tex.keys()]) if (!keep.has(k) && !k.endsWith(':blank')) this.stage.drop(k);
    if (book.boards || book.kind === 'epub') {
      book.countAll(() => this.quiet(), (key, counts) => {
        const st = this.rec.state = this.rec.state || {};
        const all = st.counts || {};
        st.counts = Object.fromEntries([...Object.entries(all).filter(([k]) => k !== key).slice(-5), [key, counts]]);
        this.saveSoon();
        const now = ++this.gen; // page numbers are known now, so print them
        Promise.all(this.list.map(sp => this.ensure(sp))).then(async () => {
          await Promise.all(this.list.map(sp => this.ensure(sp))); // and any page turned to meanwhile
          if (now !== this.gen || !this.book) return;
          this.shown = now;
          for (const k of [...this.stage.tex.keys()]) if (!k.startsWith(`${now}:`)) this.stage.drop(k);
          this.kick(); this.hooks.onChange(); this.settleSoon();
        });
      });
    }
  }

  /** Resolves once nothing is moving and nobody is touching the book. */
  async quiet() {
    while (this.leaves.length || this.pointers.size || this.queue.busy || performance.now() - (this.stirred || 0) < 700) {
      await sleep(120);
      if (!this.book) return;
    }
  }

  // ------------------------------------------------------------------ turning pages

  turn(dir) { this.press(() => this.step(dir)); }

  /** A few presses may wait their turn, not a whole pocketful. */
  press(work) {
    if (!this.isOpen || this.drag || this.waiting >= 4) return;
    this.stirred = performance.now();
    this.waiting = (this.waiting || 0) + 1;
    const token = this.token;
    this.next(work).then(() => { if (token === this.token) this.waiting--; });
  }

  /** Turns and jumps wait for one another; whatever is still waiting when a book closes is dropped. */
  next(work) {
    const token = this.token;
    this.chain = (this.chain || Promise.resolve()).then(() => token === this.token && this.isOpen ? work() : null).catch(e => { if (token === this.token) console.warn('turn', e && e.message); });
    return this.chain;
  }

  async step(dir) {
    if (this.drag) return;
    const token = this.token, lay = this.lay, from = this.cur;
    const to = await this.neighbour(from, dir);
    if (token !== this.token || from !== this.cur || lay !== this.lay) return;
    if (!to) { this.hooks.onEnd(dir); return; }
    // the paper waits a moment for its print, but never holds the reader up
    await Promise.race([this.ensure(to, 12), sleep(this.leaves.length ? 60 : 260)]);
    if (token !== this.token || from !== this.cur || this.drag) return;
    const leaf = this.leafFor(to, dir);
    const rush = this.waiting > 1 || this.leaves.length > 1;
    this.send(leaf, dir > 0 ? 1 : 0, (leaf.hard ? 1000 : TURN) * (rush ? 0.62 : 1), ease.turn);
    this.moved(to);
    this.ensure(to, 12);
    if (rush) await sleep(70);
  }

  /** Puts a sheet between the present spread and the next, or finds the one already in the air. */
  leafFor(to, dir) {
    const from = this.cur, beside = this.list[this.at + dir];
    // after a jump the sheet in the air leads somewhere else, so let it land before turning the next one
    if (beside && this.keyOf(beside) !== this.keyOf(to)) { this.list = [from]; this.leaves = []; this.at = 0; }
    const hard = this.book.boards && [from, to].some(s => s.right && s.right.k === 'cover');
    const twist = hard ? 0 : 0.17 + Math.random() * 0.05;
    if (dir > 0) {
      if (this.at === this.list.length - 1) { this.list.push(to); this.leaves.push({ t: 0, target: 0, hard, twist }); }
      this.at++;
      return this.leaves[this.at - 1];
    }
    if (this.at === 0) { this.list.unshift(to); this.leaves.unshift({ t: 1, target: 1, hard, twist }); } else this.at--;
    return this.leaves[this.at];
  }

  moved(to, by) {
    this.cur = to;
    this.held = false;
    this.hooks.onMoved(to, by);
    if (this.view.z > 1) {
      const my = this.play(this.view.z);
      this.slide = null;
      this.view = this.arrive < 0 ? this.spot(1, my) : this.spot(0, -my);
      this.arrive = 0;
      this.sharpen();
    }
    this.wake();
    this.hooks.onChange();
  }

  send(leaf, target, ms, curve) {
    const from = leanOf(leaf.t, leaf.hard);
    leaf.target = target;
    leaf.go = { from, to: target, start: performance.now(), ms: Math.max(120, ms * Math.pow(Math.abs(target - from), 0.7)), curve };
    this.kick();
  }

  /** Jump to a place: the book turns once, towards it. by says who asked for it, if it wasn't the reader. */
  goTo(place, opts) { return this.isOpen && place ? this.next(() => this.jump(place, opts)) : Promise.resolve(); }

  async jump(place, { remember = true, by } = {}) {
    const token = this.token, lay = this.lay, from = this.cur;
    const to = await this.book.spreadAt(place).catch(() => null);
    const ok = () => token === this.token && lay === this.lay && from === this.cur && !this.drag;
    if (!to || !ok() || this.keyOf(to) === this.keyOf(from)) return;
    if (remember && this.anchor) { this.trail.push(this.anchor); this.hooks.onJump(); }
    await this.ensure(to, 12);
    if (!ok()) return;
    if (document.hidden) { // nobody is looking, and nothing would move
      this.list = [to]; this.leaves = []; this.at = 0;
      this.moved(to, by);
      this.kick(); this.settleSoon();
      return;
    }
    const dir = this.compare(to, from);
    const hard = this.book.boards && [from, to].some(s => s.right && s.right.k === 'cover');
    if (hard) await this.backing(dir > 0 ? to : from);
    if (!ok()) return;
    this.list = dir > 0 ? [from, to] : [to, from];
    this.leaves = [{ t: dir > 0 ? 0 : 1, hard, twist: hard ? 0 : 0.2 }];
    this.at = dir > 0 ? 1 : 0;
    this.send(this.leaves[0], dir > 0 ? 1 : 0, hard ? 1000 : TURN * 1.1, ease.turn);
    this.moved(to, by);
  }

  goBack() { const p = this.trail.pop(); if (p) this.goTo(p, { remember: false }); }

  compare(a, b) {
    const v = s => { const r = s.left && s.left.k === 'page' ? s.left : s.right; return r.k === 'cover' ? -1 : (r.i || 0) * 1e6 + r.p; };
    return v(a) >= v(b) ? 1 : -1;
  }

  /** The section being read. With two pages open it is the right-hand one's, because that is where the next page follows on. */
  get here() { const last = this.cur && pagesOf(this.cur).pop(); return last && this.book ? this.book.sectionOf(last) : null; }

  /** On to where the next chapter begins; or back to where this one began, and then the one before. */
  chapter(dir) {
    if (!this.book || !this.book.toc.length) return this.turn(dir);
    this.press(() => this.toChapter(dir));
  }

  async toChapter(dir) {
    const { book, token, cur } = this, on = pagesOf(cur);
    const edge = !on.length ? -1 : book.where(dir > 0 ? on[on.length - 1] : on[0]);
    const beyond = () => book.toc.map(t => [t, book.whereToc(t)]).filter(([, v]) => dir > 0 ? v > edge : v < edge).sort((a, b) => dir * (a[1] - b[1])).map(([t]) => t);
    const near = beyond()[0];
    if (near) await book.locate(near);
    for (const t of beyond()) {
      const to = await book.spreadAt(book.tocPlace(t)).catch(() => null);
      if (token !== this.token || cur !== this.cur) return;
      // an entry may lead to an empty file or a wrong spot, and so to these same pages again
      if (to && this.keyOf(to) !== this.keyOf(cur) && this.compare(to, cur) === dir) return this.jump(book.tocPlace(t), { remember: false });
    }
    if (dir > 0) return this.hooks.onEnd(1, true);
    const first = await book.start();
    if (token !== this.token || cur !== this.cur) return;
    if (this.keyOf(first) === this.keyOf(cur)) this.hooks.onEnd(-1); else return this.jump({ cover: true }, { remember: false });
  }

  // ------------------------------------------------------------------ the picture

  kick() { if (!this.raf && this.stage) this.raf = requestAnimationFrame(() => { this.raf = 0; this.tick(); }); }

  tick() {
    if (!this.geo || !this.list.length) return;
    const now = performance.now();
    let moving = false;
    for (const l of this.leaves) {
      if (!l.go) continue;
      const x = clamp((now - l.go.start) / l.go.ms, 0, 1);
      l.t = turnAt(lerp(l.go.from, l.go.to, l.go.curve(x)), l.hard);
      if (x >= 1) { l.t = l.go.to; l.go = null; } else moving = true;
    }
    // no sheet may pass through the one it is following
    for (let j = 1; j < this.leaves.length; j++) {
      const a = this.leaves[j - 1], b = this.leaves[j];
      if (a.t >= b.t || a === this.drag || b === this.drag) continue;
      if ((b.go ? b.go.start : 0) >= (a.go ? a.go.start : 0)) b.t = a.t; else a.t = b.t;
    }
    // sheets that have come to rest become part of the book
    let landed = false;
    while (this.leaves.length && !this.leaves[0].go && this.leaves[0].t === 1 && this.at > 0 && this.drag !== this.leaves[0]) { this.leaves.shift(); this.list.shift(); this.at--; landed = true; }
    while (this.leaves.length && !this.leaves[this.leaves.length - 1].go && this.leaves[this.leaves.length - 1].t === 0 && this.at < this.list.length - 1 && this.drag !== this.leaves[this.leaves.length - 1]) { this.leaves.pop(); this.list.pop(); landed = true; }
    if (this.glide) moving = this.glideOn(now) || moving;
    if (this.slide) {
      const { from, to, start, ms } = this.slide, x = clamp((now - start) / ms, 0, 1), e = ease.land(x);
      this.view = { x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e), z: from.z * Math.pow(to.z / from.z, e) };
      if (x >= 1) { this.view = { ...to }; this.slide = null; } else moving = true;
    }
    this.draw();
    if (landed && !this.leaves.length) this.settleSoon();
    if (moving) this.kick();
  }

  draw() {
    const { geo: g, list, leaves, book } = this;
    if (!g || !book || !list.length) return;
    this.stage.resize(g.W, g.H);
    const first = list[0], last = list[list.length - 1];
    const gen = this.shown;
    const tex = (ref, side) => ref && { key: this.texKey(ref, side, gen), hard: g.boards && (ref.k === 'cover' || ref.k === 'inside') };
    const shut = sp => !g.two ? 0 : !sp.left ? -1 : !sp.right ? 1 : 0;
    // how far the book sits off centre, and how much of it lies on each side, both eased along with the sheets
    let c = shut(first), pr = book.progress(first);
    leaves.forEach((l, j) => {
      const s = l.t * l.t * (3 - 2 * l.t);
      c = lerp(c, shut(list[j + 1]), s);
      pr = lerp(pr, book.progress(list[j + 1]), s);
    });
    let shift = g.two ? c * (g.boards ? g.cw : g.pw) / 2 : -g.pw / 2;
    // land on whole pixels, or small type goes soft
    if (!leaves.length) shift = Math.round(g.W / 2 + shift) - g.W / 2;
    const drop = Math.round((g.H - g.ph) / 2) - (g.H - g.ph) / 2;
    const covered = !g.two || first.left;
    const S = { L: covered && g.two ? Math.max(pr > 0.004 ? 2 : 0, g.S * pr) : 0, R: last.right ? Math.max(pr < 0.997 ? 2 : 0, g.S * (1 - pr)) : 0 };
    this.stage.render({
      pw: g.pw, ph: g.ph, cw: g.cw, ch: g.ch,
      left: g.two ? tex(first.left, 0) : null, right: tex(last.right, 1),
      leaves: leaves.map((l, j) => {
        const a = list[j], b = list[j + 1];
        let back = g.two ? b.left && this.texKey(b.left, 0, gen) : `${gen}:blank`;
        if (l.hard && this.stage.has(`${gen}:board/${back}`)) back = `${gen}:board/${back}`;
        return Object.assign(l, {
          front: a.right && this.texKey(a.right, 1, gen), back,
          fade: g.two ? 1 : 1 - clamp((l.t - 0.6) / 0.34, 0, 1),
        });
      }),
      stackL: S.L, stackR: S.R,
      marks: leaves.length || gen !== this.gen ? null : this.lit(),
      board: g.boards ? { l: g.two ? (first.left ? -g.cw : 0) : -g.B, r: g.cw, h: g.ch / 2 } : null,
      shift, drop,
      view: this.view,
      look: { paper: g.tone.paper, edge: g.tone.edge, dark: g.tone.dark, cover: book.boardColour || [30, 22, 16], glow: 1 },
    });
  }

  /** The words lit up at the moment, where they lie on the open book: from the middle of the spine, y up. */
  lit() {
    const { geo: g, cur, book } = this, out = [];
    for (const m of [...this.marks, ...this.picked]) {
      const key = book.keyOf(m.ref), side = cur.right && cur.right.k === 'page' && book.keyOf(cur.right) === key ? 1 : cur.left && cur.left.k === 'page' && book.keyOf(cur.left) === key ? 0 : -1;
      if (side < 0) continue;
      const x = m.x + (m.inset ? book.insetOf(side) : 0) - (side ? 0 : g.pw), y = g.ph / 2 - m.y;
      out.push({ x0: x, x1: x + m.w, y0: y, y1: y - m.h, tint: m.tint });
    }
    return out;
  }
  light(marks) { this.marks = marks; this.kick(); }

  // ------------------------------------------------------------------ zoom

  /** Close enough that one page fills the width of the screen. */
  pageZoom() { return clamp(this.W * 0.965 / this.geo.pw, 1.3, 4.5); }
  get facing() { return this.geo.two && this.cur.left && this.cur.right; }

  /** Keeps the zoomed book on the screen. */
  held2d(x, y, z) {
    const g = this.geo, wide = this.facing ? g.pw : g.pw / 2;
    const mx = Math.max(0, wide - (this.W / 2 - 14) / z), my = this.play(z);
    return { x: clamp(x, -mx, mx), y: clamp(y, -my, my) };
  }
  play(z) { return Math.max(0, this.geo.ph / 2 - (this.H / 2 - 14) / z); } // how far there is to move up or down

  /** Where to look from: side 0 is the left page, y runs from -play (top) to +play (bottom). */
  spot(side, y) {
    const z = this.view.z;
    return { ...this.held2d(this.facing ? (side ? -1 : 1) * this.geo.pw / 2 : 0, y, z), z };
  }

  slideTo(view, ms = 300) { this.glide = null; this.slide = { from: { ...this.view }, to: view, start: performance.now(), ms }; this.kick(); }

  /** Brings one page close, starting at its top (or at the spot that was tapped). */
  closer(side = 0, sy) {
    const z = this.pageZoom(), from = { ...this.view };
    this.view = { ...from, z };
    const my = this.play(z);
    const to = this.spot(side, sy === undefined ? -my : sy / from.z + from.y);
    this.view = from;
    this.slideTo(to, 340);
    this.sharpen(z);
  }

  farther() { this.slideTo({ x: 0, y: 0, z: 1 }, 300); this.sharpen(1); }

  /** Reading close up: a screenful on, then the facing page, then over the leaf. */
  walk(dir) {
    const v = this.slide ? this.slide.to : this.view, my = this.play(v.z), step = this.H * 0.8 / v.z;
    const side = !this.facing ? 0 : v.x > 0 ? 0 : 1;
    if (dir > 0 ? v.y < my - 2 : v.y > -my + 2) return this.slideTo({ ...this.held2d(v.x, v.y + dir * step, v.z), z: v.z });
    if (this.facing && side === (dir > 0 ? 0 : 1)) return this.slideTo(this.spot(dir > 0 ? 1 : 0, dir > 0 ? -my : my), 420);
    this.arrive = dir;
    this.turn(dir);
  }

  zoomTo(z, sx = 0, sy = 0, quick) {
    z = clamp(z, 1, 4.5);
    const v = this.view;
    // the point under the fingers stays under them
    const x = v.x + sx / z - sx / v.z, y = v.y - (sy / z - sy / v.z);
    this.slide = null;
    this.view = z <= 1.02 ? { x: 0, y: 0, z: 1 } : { ...this.held2d(x, y, z), z };
    this.kick();
    if (!quick) this.sharpen();
  }

  /** Repaints the visible pages at the zoomed size, so enlarged type is as crisp as the rest. */
  sharpen(at) {
    clearTimeout(this.sharpening);
    this.sharpening = setTimeout(async () => {
      const { book, gen, cur } = this, z = at || this.view.z;
      if (!book || !cur) return;
      const g = this.geo;
      const want = z > 1.05 ? Math.min(z, 4096 / g.pw, 4096 / g.ph, Math.sqrt(1.5e7 / (g.pw * g.ph))) : 1;
      for (const [ref, side] of [[cur.left, 0], [cur.right, 1]]) {
        if (!ref || ref.k !== 'page') continue;
        const key = this.texKey(ref, side);
        if (want === 1 && !(this.sharp && this.sharp.has(key))) continue;
        await this.queue.add(`${key}@${want.toFixed(2)}`, 11, async () => {
          if (gen !== this.gen || book !== this.book) return;
          const c = await this.page(book, ref, side, want).catch(() => null);
          if (c && gen === this.gen && book === this.book) { this.stage.put(key, c); (this.sharp = this.sharp || new Set()).add(key); if (want === 1) this.sharp.delete(key); this.kick(); }
        });
        if (this.cur !== cur || book !== this.book || gen !== this.gen) return; // turned, closed or laid out again meanwhile
      }
    }, 180);
  }

  pan(dx, dy) { const v = this.view; this.view = { ...this.held2d(v.x + dx / v.z, v.y + dy / v.z, v.z), z: v.z }; this.kick(); }

  // ------------------------------------------------------------------ fingers

  bindTouch() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => this.down(e));
    c.addEventListener('pointermove', e => this.move(e));
    c.addEventListener('pointerup', e => this.up(e));
    c.addEventListener('pointercancel', e => this.up(e, true));
    c.addEventListener('contextmenu', e => e.preventDefault());
  }

  at2(e) { const d = this.dpr || 1; return { x: (e.clientX - (this.left || 0)) * d - this.W / 2, y: (e.clientY - (this.top || 0)) * d - this.H / 2 }; }

  down(e) {
    if (!this.isOpen || e.button > 0) return; // only a finger, or a mouse's first button
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events have no pointer to capture */ }
    const p = this.at2(e);
    this.pointers.set(e.pointerId, { ...p, x0: p.x, y0: p.y, t: performance.now(), trace: [[performance.now(), p.x, p.y]] });
    this.stirred = performance.now();
    this.wake();
    this.glide = this.slide = null;
    clearTimeout(this.holding);
    if (this.pointers.size === 1) this.holding = setTimeout(() => this.rested(e.pointerId), 480);
    if (this.pointers.size === 2) {
      if (this.drag) this.release(true);
      const [a, b] = [...this.pointers.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.view.z };
      this.moved2 = true;
    } else this.moved2 = false;
  }

  move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const q = this.at2(e), dx = q.x - p.x, dy = q.y - p.y;
    p.x = q.x; p.y = q.y;
    p.trace.push([performance.now(), q.x, q.y]);
    if (p.trace.length > 8) p.trace.shift();
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      this.pan(dx / 2, -dy / 2);
      this.zoomTo(this.pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / this.pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2, true);
      return;
    }
    if (this.moved2) return;
    if (p.rested) { this.hooks.onDrag(p); return; }
    if (this.view.z > 1) { if (p.far || Math.hypot(q.x - p.x0, q.y - p.y0) > 8 * this.dpr) { p.far = true; this.pan(dx, -dy); } return; }
    if (!this.drag && !p.tried && Math.abs(q.x - p.x0) > 9 * this.dpr && Math.abs(q.x - p.x0) > Math.abs(q.y - p.y0) * 0.8) { p.tried = q.x < p.x0 ? 1 : -1; this.grab(p, p.tried); }
    if (this.drag) this.follow(p);
  }

  /** A finger takes hold of a page. */
  async grab(p, dir) {
    const token = this.token, from = this.cur;
    const to = await this.neighbour(from, dir);
    if (token !== this.token || !this.pointers.size || this.cur !== from || this.drag || this.waiting || this.leaves.length > 2) return;
    if (!to) { p.end = dir; return; }
    this.ensure(to, 12);
    const leaf = this.leafFor(to, dir);
    // the corner nearer the finger leads
    if (!leaf.hard) leaf.twist = clamp((p.y0 / this.H + 0.18) * 0.62, -0.3, 0.34) * 1;
    leaf.go = null;
    this.drag = leaf;
    this.hold = { dir, from, to, x0: p.x0, side: leaf.t };
    this.cur = to;
    this.follow(p);
  }

  follow(p) {
    const h = this.hold, g = this.geo, leaf = this.drag;
    const w = leaf.hard ? g.cw : g.pw;
    const spine = g.two ? 0 : -g.pw / 2;
    // the finger's whole reach across the screen takes the page the whole way over
    const reach = h.dir > 0 ? Math.max(w * 0.8, h.x0 - (spine - w * 0.9)) : Math.max(w * 0.8, spine + w * 0.9 - h.x0);
    const gone = clamp((h.dir > 0 ? h.x0 - p.x : p.x - h.x0) / reach, 0, 1);
    const edge = h.dir > 0 ? 1 - 2 * gone : -1 + 2 * gone;
    leaf.t = clamp(turnFor(edge, leaf.hard), 0.0005, 0.9995);
    this.kick();
  }

  release(cancel) {
    const h = this.hold, leaf = this.drag;
    this.drag = this.hold = null;
    if (!leaf) return;
    const p = [...this.pointers.values()][0] || this.lastUp;
    const v = p ? speed(p)[0] / (this.dpr || 1) : 0;
    const on = h.dir > 0 ? (v < -0.32 || (leaf.t > 0.42 && v < 0.28)) : (v > 0.32 || (leaf.t < 0.58 && v > -0.28));
    if (on && !cancel) { this.send(leaf, h.dir > 0 ? 1 : 0, TURN * 0.95, ease.land); this.moved(h.to); } else {
      this.send(leaf, h.dir > 0 ? 0 : 1, TURN * 0.8, ease.land);
      this.cur = h.from;
      this.at += h.dir > 0 ? -1 : 1;
    }
  }

  up(e, cancelled) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    this.lastUp = p;
    this.stirred = performance.now();
    clearTimeout(this.holding);
    if (this.pinch) { if (this.pointers.size < 2) { this.pinch = null; this.sharpen(); } return; }
    if (p.rested) { this.hooks.onLift(); return; }
    if (this.drag) { this.release(cancelled); return; }
    if (p.end) { this.hooks.onEnd(p.end); return; }
    if (p.tried && !cancelled) { this.turn(p.tried); return; }
    if (this.moved2 || cancelled) return;
    if (p.far) { this.fling(p); return; }
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > 12 * this.dpr) return;
    this.tapped(p);
  }

  /** A finger that stays put on a word. */
  rested(id) {
    const p = this.pointers.get(id);
    if (!p || this.pointers.size > 1 || this.drag || p.tried || p.far || p.end || Math.hypot(p.x - p.x0, p.y - p.y0) > 12 * this.dpr) return;
    const hit = this.pageUnder(p);
    if (hit && this.hooks.onHold(hit)) p.rested = p.tried = true;
  }

  fling(p) {
    const [vx, vy] = speed(p);
    if (vx || vy) { this.glide = { vx, vy, at: performance.now() }; this.kick(); }
    this.sharpen();
  }
  glideOn(now) {
    const g = this.glide, dt = Math.min(40, now - g.at);
    g.at = now;
    this.view = { ...this.held2d(this.view.x + g.vx * dt / this.view.z, this.view.y - g.vy * dt / this.view.z, this.view.z), z: this.view.z };
    const k = Math.pow(0.994, dt); g.vx *= k; g.vy *= k;
    if (Math.hypot(g.vx, g.vy) < 0.03) { this.glide = null; return false; }
    return true;
  }

  async tapped(p) {
    const now = performance.now();
    const third = this.W * (this.two ? 0.27 : 0.25);
    const mid = Math.abs(p.x) < this.W / 2 - third;
    if (this.hooks.onTap('any')) return; // a menu was open and has closed
    const hit = await this.linkUnder(p);
    if (hit) { if (hit.url) this.hooks.onLink(hit.url); else this.goTo(hit.place); return; }
    const under = this.pageUnder(p);
    if (under && this.hooks.onMark(under)) return;
    if (this.view.z > 1 || mid) {
      if (this.tapAt && now - this.tapAt < 300) { // second tap: zoom
        clearTimeout(this.tapTimer); this.tapAt = 0;
        if (this.view.z > 1) this.farther(); else this.closer(this.facing && p.x > 0 ? 1 : 0, p.y);
        return;
      }
      this.tapAt = now;
      this.tapTimer = setTimeout(() => { this.tapAt = 0; this.hooks.onTap('middle'); }, 260);
      return;
    }
    this.turn(p.x > 0 ? 1 : -1);
  }

  async linkUnder(p) {
    const hit = this.pageUnder(p);
    return hit && this.book.tap(hit.ref, hit.side, hit.x, hit.y).catch(() => null);
  }

  /** Which page a finger is on, and where on it. */
  pageUnder(p) {
    const g = this.geo, v = this.view, sp = this.cur;
    if (this.leaves.length || !sp) return null;
    const shut = g.two && (!sp.left || !sp.right);
    const bx = p.x / v.z - v.x - (g.two ? (shut ? (sp.left ? 1 : -1) * (g.boards ? g.cw : g.pw) / 2 : 0) : -g.pw / 2), by = p.y / v.z + v.y;
    const side = g.two && bx < 0 ? 0 : 1, ref = side ? sp.right : sp.left;
    if (!ref || ref.k !== 'page') return null;
    const x = side ? bx : bx + g.pw, y = by + g.ph / 2;
    return x < 0 || x > g.pw || y < 0 || y > g.ph ? null : { ref, side, x, y };
  }

  /** The other way round: where a spot on a page is on the screen, in the page's own CSS pixels. */
  clientOf(side, x, y) {
    const g = this.geo, v = this.view, sp = this.cur, shut = g.two && (!sp.left || !sp.right);
    const bx = (side ? x : x - g.pw) + (g.two ? (shut ? (sp.left ? 1 : -1) * (g.boards ? g.cw : g.pw) / 2 : 0) : -g.pw / 2), by = y - g.ph / 2, d = this.dpr || 1;
    return { x: ((bx + v.x) * v.z + this.W / 2) / d, y: ((by - v.y) * v.z + this.H / 2) / d };
  }

  // ------------------------------------------------------------------ keeping the place

  saveSoon() { clearTimeout(this.saving); this.saving = setTimeout(() => this.saveNow(), 150); }
  saveNow() {
    clearTimeout(this.saving);
    if (!this.rec || !this.book || !this.anchor) return;
    const st = this.rec.state = { ...(this.rec.state || {}) };
    st.place = this.anchor;
    st.progress = this.book.progress(this.cur);
    st.page = this.book.pageNumber(this.cur.right && this.cur.right.k === 'page' ? this.cur.right : this.cur.left);
    st.total = this.book.total || 0;
    st.read = Date.now();
    Object.assign(st, this.clock.note());
    native.save(this.rec.id, 'state', st);
  }

  /** Somebody is reading: keep the screen on, and the clock running. */
  wake() {
    this.clock.stir();
    native.keepOn(true);
    clearTimeout(this.awake);
    this.awake = setTimeout(() => native.keepOn(false), AWAKE * 1000);
  }
}
