// Highlights and notes: choosing words with a finger, the ink on the page, and the list of everything that was marked.
import { $, el, clamp } from './util.js';
import { native } from './native.js';
import { icon, ask, step, press } from './ui.js';
import * as panels from './panels.js';
import { settings, change } from './settings.js';
import { bookURL } from './where.js';

const NAMES = ['Yellow', 'Green', 'Blue', 'Pink'];
const DOTS = ['#f0c14b', '#8cc46a', '#6fb0e6', '#e88aa0'];
// multiplied onto light papers, added to dark ones
const INK = { light: ['#ffe27a', '#c1e8a0', '#acd4f7', '#fabcc8'], dark: ['#5c440c', '#224a1e', '#143a5e', '#622032'] };
const PICKED = { light: [255, 214, 140], dark: [96, 70, 30] };
const WORD = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu;
const stripOf = (book, ref) => book.kind === 'pdf' ? ref.p : ref.i;
const count = n => `${n} annotation${n === 1 ? '' : 's'}`;

/** Puts the ink onto a page that has just been drawn. */
export function paintInk(canvas, ink, zoom, dark) {
  if (!canvas || !ink.length) return;
  const x = canvas.getContext('2d');
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalAlpha = 1;
  x.globalCompositeOperation = dark ? 'screen' : 'multiply';
  for (const r of ink) { x.fillStyle = INK[dark ? 'dark' : 'light'][r.c]; x.fillRect((r.x - r.h * 0.05) * zoom, (r.y + r.h * 0.05) * zoom, (r.w + r.h * 0.1) * zoom, r.h * 0.92 * zoom); }
  x.globalCompositeOperation = 'source-over';
  for (const r of ink) if (r.note) { x.fillStyle = DOTS[r.c]; x.beginPath(); x.arc((r.x + r.w + r.h * 0.05) * zoom, (r.y + r.h * 0.1) * zoom, r.h * 0.17 * zoom, 0, 7); x.fill(); } // a dot where there is a note to read
  x.restore();
}

export class Notes {
  /** @param hooks {pause() → whether it did, resume(), listen({u, at}), changed()} */
  constructor(reader, hooks) {
    this.reader = reader; this.hooks = hooks;
    this.bar = $('#pick');
    this.ends = [0, 1].map(i => this.handle($(`#pick-${i}`), i));
    this.kept = new Map(); this.inked = new Map();
  }
  get busy() { return !!this.sel; }

  // ------------------------------------------------------------------ choosing words

  /** Every word on a page and where it stands, in page pixels. */
  async words(ref, side) {
    const { reader } = this, { book } = reader, u = stripOf(book, ref), key = `${reader.lay}|${book.keyOf(ref)}|${side}`;
    if (this.of !== book) { this.of = book; this.kept.clear(); }
    if (this.kept.has(key)) return this.kept.get(key);
    let from = 0, to = Infinity;
    if (book.kind !== 'pdf') { from = (await book.begins(ref)).at - 40; to = (await book.begins({ ...ref, p: ref.p + 1 })).at + 1; if (to <= from) to = Infinity; }
    const list = [];
    for (const b of await book.strip(u)) {
      if (b.at[b.at.length - 1] < from || b.at[0] > to) continue;
      for (const m of b.text.matchAll(WORD)) { const a = b.at[m.index], z = b.at[m.index + m[0].length - 1] + 1; if (z >= from && a <= to) list.push({ u, a, z }); }
    }
    const spots = await book.spots(u, list.map(w => [w.a, w.z])), inset = book.insetOf(side), out = [];
    list.forEach((w, i) => { for (const r of spots[i]) if (book.keyOf(r.ref) === book.keyOf(ref)) out.push({ ...w, x: r.x + (r.inset ? inset : 0), y: r.y, w: r.w, h: r.h }); });
    if (this.kept.size > 5) this.kept.clear();
    this.kept.set(key, out);
    return out;
  }

  nearest(words, x, y, most = Infinity) {
    let best = null, least = most;
    for (const w of words) { const d = Math.max(0, w.y - y, y - w.y - w.h) * 3 + Math.max(0, w.x - x, x - w.x - w.w); if (d < least) { least = d; best = w; } }
    return best;
  }

  /** A finger rests on the page: the word under it is taken. */
  async hold(hit) {
    this.cancel();
    const { reader } = this, mine = this.trying = {}, { cur } = reader, words = await this.words(hit.ref, hit.side), w = this.nearest(words, hit.x, hit.y, reader.H * 0.03);
    if (mine !== this.trying || !w || cur !== reader.cur || reader.leaves.length) return;
    this.paused = this.hooks.pause();
    this.pages = [cur.left, cur.right].map((r, side) => r && r.k === 'page' && stripOf(reader.book, r) === w.u ? { ref: r, side } : null);
    for (const p of this.pages) if (p) this.words(p.ref, p.side).then(ws => { p.words = ws; }, () => {});
    this.sel = { u: w.u, a: w, b: w };
    this.light();
    if (this.lifted) this.lift(); // the finger was quicker
  }
  /** The finger moves on: up to the word it is at now. */
  drag(p) {
    const hit = this.sel && this.reader.pageUnder(p), page = hit && this.pages[hit.side];
    if (!page || !page.words) return;
    const w = this.nearest(page.words, hit.x, hit.y);
    if (w && w.a !== this.sel.b.a) { this.sel.b = w; this.light(); }
  }
  lift() {
    this.lifted = true;
    if (!this.sel) return;
    this.show();
  }

  get range() { const { a, b } = this.sel; return [Math.min(a.a, b.a), Math.max(a.z, b.z)]; }

  async light() {
    const { reader, sel } = this, mine = this.lighting = {}, [rs] = await reader.book.spots(sel.u, [this.range]).catch(() => [[]]);
    if (mine !== this.lighting || this.sel !== sel || !reader.book) return;
    const tint = PICKED[reader.book.tone.dark ? 'dark' : 'light'];
    this.rects = rs;
    reader.picked = rs.map(r => ({ ...r, y: r.y + r.h * 0.03, h: r.h * 0.95, tint }));
    reader.kick();
    if (!this.bar.hidden) this.place();
  }

  /** The small bar beside the chosen words. */
  show() {
    const c = this.cur, b = (name, pic, go) => el('button.quiet', { 'aria-label': name, onclick: go }, el('i', { html: icon[pic] }), el('span', {}, name));
    this.bar.replaceChildren(...NAMES.map((name, i) => el(`button.dot${c && c.c === i ? '.on' : ''}`, { style: `--dot:${DOTS[i]}`, 'aria-label': name, onclick: () => this.mark({ c: i }) })),
      b(c && c.n ? 'Edit note' : 'Note', 'pen', () => this.write()), b('Listen', 'listen', () => { const [at] = this.range, { u } = this.sel; this.paused = false; this.cancel(); this.hooks.listen({ u, at }); }),
      ...(c ? [b('Delete', 'bin', () => this.erase())] : []));
    this.bar.hidden = false;
    this.place();
    if (document.body.classList.contains('pad')) this.bar.firstChild.focus();
  }

  place() {
    const { reader } = this, { cur, book } = reader;
    if (!this.sel || !this.rects) return;
    const seen = this.rects.map(r => { const side = cur.right && cur.right.k === 'page' && book.keyOf(cur.right) === book.keyOf(r.ref) ? 1 : cur.left && cur.left.k === 'page' && book.keyOf(cur.left) === book.keyOf(r.ref) ? 0 : -1; if (side < 0) return null; const x = r.x + (r.inset ? book.insetOf(side) : 0), a = reader.clientOf(side, x, r.y), z = reader.clientOf(side, x + r.w, r.y + r.h); return { l: a.x, t: a.y, r: z.x, b: z.y }; }).filter(Boolean);
    if (!seen.length) return;
    const first = seen[0], last = seen[seen.length - 1], top = Math.min(...seen.map(s => s.t)), low = Math.max(...seen.map(s => s.b)), W = reader.W / (reader.dpr || 1), H = reader.H / (reader.dpr || 1), bw = this.bar.offsetWidth, bh = this.bar.offsetHeight;
    this.ends[0].style.transform = `translate(${first.l}px, ${first.b}px)`;
    this.ends[1].style.transform = `translate(${last.r}px, ${last.b}px)`;
    for (const h of this.ends) h.hidden = false;
    const y = top - bh - 12 > 4 ? top - bh - 12 : low + 34 + bh < H ? low + 34 : 8;
    this.bar.style.transform = `translate(${clamp((Math.min(...seen.map(s => s.l)) + Math.max(...seen.map(s => s.r))) / 2 - bw / 2, 6, W - bw - 6)}px, ${y}px)`;
  }

  /** The two ends of the choice can be moved. */
  handle(node, i) {
    let on = false;
    node.onpointerdown = e => {
      e.preventDefault();
      node.setPointerCapture(e.pointerId);
      const { a, b } = this.sel, [early, late] = a.a <= b.a ? [a, b] : [b, a];
      this.sel = { u: this.sel.u, a: i ? early : late, b: i ? late : early };
      on = true;
    };
    node.onpointermove = e => { if (on && this.sel) this.drag(this.reader.at2({ clientX: e.clientX, clientY: e.clientY - 24 })); };
    node.onpointerup = node.onpointercancel = () => { if (!on) return; on = false; if (this.cur && this.sel) this.mark({}, true); };
    return node;
  }

  cancel() {
    this.trying = null; this.lifted = false;
    if (!this.sel) return false;
    this.sel = this.cur = this.rects = null;
    this.bar.hidden = true;
    for (const h of this.ends) h.hidden = true;
    this.reader.picked = [];
    this.reader.kick();
    if (this.paused) { this.paused = false; this.hooks.resume(); }
    return true;
  }

  key(name) {
    if (name === 'back') return void this.cancel();
    if (name === 'ok') return press();
    if (/^(up|down|left|right)$/.test(name)) return void step(this.bar, name);
  }

  // ------------------------------------------------------------------ keeping them

  /** What stands in the book from one place to another. */
  async quote(u, a, z) {
    const out = [];
    for (const b of await this.reader.book.strip(u)) {
      if (b.at[b.at.length - 1] < a || b.at[0] >= z) continue;
      let i = 0; while (b.at[i] < a) i++;
      let j = i; while (j < b.at.length && b.at[j] < z) j++;
      out.push(b.text.slice(i, j).trim());
    }
    return out.join('\n').replace(/[,;:]$/, '');
  }

  /** Marks the chosen words, or changes the mark that is there. */
  async mark(patch, stay) {
    const { reader } = this, { rec, book } = reader, { u } = this.sel, cur = this.cur;
    let [a, z] = this.range;
    const list = rec.notes = rec.notes || [], over = list.filter(n => n !== cur && n.u === u && n.a < z && n.z > a); // marks that touch become one
    for (const n of over) { a = Math.min(a, n.a); z = Math.max(z, n.z); }
    const q = await this.quote(u, a, z);
    if (reader.rec !== rec || !this.sel) return;
    const seat = this.rects && this.rects[0] ? this.rects[0].ref : reader.cur.right, s = seat && seat.k === 'page' ? book.sectionOf(seat) : null;
    const n = cur || { u, c: settings.mark, n: '', t: Date.now() };
    Object.assign(n, { a, z, q, h: (s && s.label) || '', f: +book.progress(reader.cur).toFixed(4) }, patch);
    n.n = [n.n, ...over.map(o => o.n)].filter(Boolean).join('\n');
    rec.notes = [...list.filter(o => o !== cur && !over.includes(o)), n].sort((x, y) => x.u - y.u || x.a - y.a);
    if (patch.c !== undefined && patch.c !== settings.mark) change({ mark: patch.c });
    if (!stay) this.cancel();
    this.keep();
  }

  async write() {
    const was = this.cur, [a, z] = this.range, { u } = this.sel, sel = this.sel, words = await this.quote(u, a, z);
    this.bar.hidden = true;
    const v = await ask({ title: was && was.n ? 'Edit note' : 'Note', text: words.length > 170 ? `${words.slice(0, 170)}\u2026` : words, input: { value: was ? was.n : '', label: 'Your note', long: true }, actions: [{ label: 'Cancel', value: null }, { label: 'Save', kind: 'solid' }] });
    if (this.sel !== sel) return;
    if (v === null) return void this.cancel();
    if (!was && !v.trim()) return void this.cancel();
    this.mark({ n: v.trim() });
  }

  erase() {
    const { rec } = this.reader, n = this.cur;
    rec.notes = (rec.notes || []).filter(o => o !== n);
    this.cancel();
    this.keep();
  }

  keep() {
    const { rec } = this.reader;
    native.save(rec.id, 'notes', rec.notes);
    this.reader.reink();
    this.hooks.changed();
  }

  // ------------------------------------------------------------------ on the page

  /** Where there is ink on a page. */
  async ink(book, ref, side) {
    const u = stripOf(book, ref), { rec, lay } = this.reader, mine = ((rec && rec.notes) || []).filter(n => n.u === u), key = `${lay}|${book.keyOf(ref)}`, out = [];
    if (mine.length) {
      const spots = await book.spots(u, mine.map(n => [n.a, n.z])), inset = book.insetOf(side);
      mine.forEach((n, i) => { const rs = spots[i]; rs.forEach((r, k) => { if (book.keyOf(r.ref) === book.keyOf(ref)) out.push({ x: r.x + (r.inset ? inset : 0), y: r.y, w: r.w, h: r.h, c: n.c, n, note: !!n.n && k === rs.length - 1 }); }); });
    }
    if (this.inked.size > 40) this.inked.clear();
    this.inked.set(key, out);
    return out;
  }

  /** A tap on a mark opens it. */
  tapped(hit) {
    const { reader } = this, r = (this.inked.get(`${reader.lay}|${reader.book.keyOf(hit.ref)}`) || []).find(r => hit.x >= r.x - 4 && hit.x <= r.x + r.w + 4 && hit.y >= r.y - 2 && hit.y <= r.y + r.h + 2);
    if (!r) return false;
    this.cancel();
    this.paused = this.hooks.pause();
    const { cur, book } = reader, { n } = r;
    this.cur = n;
    this.pages = [cur.left, cur.right].map((ref, side) => ref && ref.k === 'page' && stripOf(book, ref) === n.u ? { ref, side } : null);
    for (const p of this.pages) if (p) this.words(p.ref, p.side).then(ws => { p.words = ws; }, () => {});
    this.sel = { u: n.u, a: { a: n.a, z: n.a + 1 }, b: { a: n.z - 1, z: n.z } };
    this.light().then(() => { if (this.cur === n) this.show(); });
    return true;
  }

  // ------------------------------------------------------------------ this book's list

  sheet(go) {
    const list = this.reader.rec.notes || [];
    panels.show('left', 'Annotations', el('div.scroll', {}, list.length ? list.map(n => row(n, this.reader.rec, () => { panels.hide(); go(n); }))
      : el('div.opt', {}, el('p.note', {}, 'Nothing marked in this book yet. Hold a finger on a word, drag to the last one you want, then pick a color or write a note.'))));
  }
}

/** One mark: the words, what was written about them, and where they stand. */
function row(n, rec, go) {
  const where = rec.type === 'pdf' ? `Page ${n.u + 1}` : n.h || `${Math.round((n.f || 0) * 100)}% through`;
  return el('button.noted', { style: `--dot:${DOTS[n.c] || DOTS[0]}`, onclick: go }, el('q', {}, n.q), n.n ? el('b', {}, n.n) : '', el('small', {}, where));
}

/** Everything that was marked in any book: the section on the main page. */
export class Album {
  /** @param open(rec, note) */
  constructor(lib, open) {
    this.lib = lib; this.go = open;
    this.root = $('#album'); this.list = $('#a-list');
    $('#a-back').innerHTML = icon.back;
    $('#a-back').onclick = () => this.close();
  }
  get shown() { return !this.root.hidden; }
  open() {
    const late = b => Math.max(...b.notes.map(n => n.t || 0)), books = this.lib.books.filter(b => b.notes && b.notes.length).sort((a, b) => late(b) - late(a)), all = books.reduce((n, b) => n + b.notes.length, 0);
    $('#a-count').textContent = all ? `${count(all)} in ${books.length} book${books.length === 1 ? '' : 's'}` : '';
    this.list.replaceChildren(...(all ? books.map(b => el('section', {},
      el('header', {}, el('div.pic', {}, el('img', { src: bookURL(b.id, `cover?v=${b.cover}`), alt: '', loading: 'lazy', draggable: false })), el('div.what', {}, el('b', {}, b.meta.title), el('small', {}, [b.meta.author, count(b.notes.length)].filter(Boolean).join(', ')))),
      b.notes.map(n => row(n, b, () => { this.close(); this.go(b, n); }))))
      : [el('p.note', {}, 'Nothing marked yet. While you read, hold a finger on a word and drag to the last one you want. Then pick a color or write a note. Everything you mark is listed here, book by book.')]));
    this.root.hidden = false;
    this.list.scrollTop = 0;
    document.body.classList.add('browsing');
    if (document.body.classList.contains('pad')) { const b = $('.noted', this.list); if (b) b.focus(); }
  }
  close() {
    if (!this.shown) return false;
    this.root.hidden = true;
    document.body.classList.remove('browsing');
    if (document.body.classList.contains('pad')) this.lib.shelf.focus();
    return true;
  }
  key(name) {
    if (name === 'back') return void this.close();
    if (name === 'ok') return press();
    if (/^[lr][12]$/.test(name)) { this.list.scrollBy({ top: this.list.clientHeight * 0.85 * (name[0] === 'l' ? -1 : 1), behavior: 'smooth' }); return; }
    if (/^(up|down|left|right)$/.test(name)) step(this.root, name);
  }
}
