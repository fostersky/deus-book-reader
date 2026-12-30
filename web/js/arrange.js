// The order of the books on the shelf, and moving them about by hand: hold one and drag it, or carry it with the D-pad.
import { $, el, clamp } from './util.js';
import { settings, change } from './settings.js';
import { TALK } from './words.js';

const HOLD = 360; // how long a finger rests on a book before it comes loose
const SLIP = 12;  // and how far it may slip meanwhile
const ORDERS = [['read', 'Last read'], ['title', 'Title'], ['author', 'Author'], ['mine', 'My order']];
const by = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const when = b => Math.max(b.state.read || 0, b.info.added || 0);
const title = b => (b.meta.title || '').replace(/^["'\u201c\u2018(\[]+/, '').replace(/^(the|an?)\s+(?=\S)/i, '');
/** The name an author is found under: Chesterton, G. K., but Teresa of \u00C1vila and Benedict XVI. */
export function filed(names) {
  const a = (names || '').split(/,(?=\s*\p{Lu}[\p{L}.]*\s+\p{Lu})| and | & |;/u)[0].replace(/,?\s+(jr|sr|ph\.? ?d|m\.?d|o\.?p|s\.?j|o\.?s\.?b)\.?$/i, '').trim(), bare = a.replace(/^((pope|saint|st\.?|blessed|bl\.|sir|father|fr\.?|dr\.?|king|emperor)\s+)+(?=\S)/i, '');
  if (/,/.test(a) || !/\s/.test(bare)) return bare;
  if (/ (of|the) /i.test(bare) || (/\s[IVX]+$/.test(bare) && (bare !== a || !/\s.*\s/.test(bare) || /^John Paul /.test(bare)))) return bare;
  return bare.replace(/\s+(II|III|IV)$/, '').replace(/^(.*)\s(\S+)$/, '$2, $1');
}
const author = b => filed(b.meta.author);

/** Puts books in the order that has been chosen. Books that came in since the last arranging stand in front. */
export function sorted(books) {
  const recent = (a, b) => when(b) - when(a);
  if (settings.sort === 'title') return books.sort((a, b) => by.compare(title(a), title(b)) || recent(a, b));
  if (settings.sort === 'author') return books.sort((a, b) => !author(a) - !author(b) || by.compare(author(a), author(b)) || by.compare(title(a), title(b)));
  if (settings.sort === 'mine') { const at = new Map(settings.order.map((id, i) => [id, i])), place = b => at.has(b.id) ? at.get(b.id) : -1; return books.sort((a, b) => place(a) - place(b) || recent(a, b)); }
  return books.sort(recent);
}

export class Arrange {
  constructor(lib) {
    this.lib = lib; this.grid = lib.grid; this.bar = $('#rank', lib.root);
    this.carried = null; // the book that is being moved with the D-pad, or by tapping where it should go
    this.held = null;    // the one under a finger
    this.quiet = 0;      // until when a tap doesn't count, because it was the end of a drag
    this.bind();
  }

  /** The line above the books: how they are ordered, and what can be done about it. */
  draw() {
    const pad = document.body.classList.contains('pad'), b = this.carried;
    this.bar.classList.toggle('moving', !!b);
    this.bar.replaceChildren(...(b ? [el('p', {}, pad ? TALK.move : 'Tap the place where it should go'), el('button', { onclick: () => this.put() }, 'Done')]
      : [...ORDERS.map(([k, name]) => el(`button${settings.sort === k ? '.on' : ''}`, { 'aria-pressed': String(settings.sort === k), onclick: () => this.order(k) }, name)), el('p', {}, TALK.drag)]));
    for (const c of this.grid.children) c.classList.toggle('carried', !!b && c.book === b);
  }

  order(sort) {
    if (sort === 'mine' && !settings.order.length) return this.keep(); // from here on they stay as they are
    change({ sort });
    const { lib } = this, was = this.places();
    lib.reorder(sorted([...lib.books]));
    this.fly(was);
    this.draw();
    this.grid.scrollTo({ top: 0, behavior: 'smooth' });
    const on = [...this.bar.children].find(n => n.classList.contains('on'));
    if (on && document.body.classList.contains('pad')) on.focus({ preventScroll: true });
  }

  /** The books have been read in again: whatever was in hand is let go of. */
  reset() {
    this.carried = null;
    const h = this.held;
    this.held = null;
    if (h) { cancelAnimationFrame(h.raf); h.ghost.remove(); }
    this.draw();
  }

  /** What stands on the shelf now is the reader's own order. */
  keep() { change({ sort: 'mine', order: this.lib.books.map(b => b.id) }); this.draw(); }

  /** Moves a book to another place among the others. */
  move(b, to) {
    const { lib } = this, from = lib.books.indexOf(b), n = lib.books.length;
    to = clamp(to, 0, n - 1);
    if (from < 0 || from === to) return false;
    const was = this.places(Math.min(from, to), Math.max(from, to)), list = [...lib.books];
    list.splice(from, 1);
    list.splice(to, 0, b);
    lib.reorder(list);
    this.fly(was);
    return true;
  }

  /** Where the books are at this moment, on their way or not. */
  places(from = 0, to = Infinity) { return new Map([...this.grid.children].slice(from, to + 1).map(c => [c, c.getBoundingClientRect()])); }
  /** Lets them slide from there to where they belong. */
  fly(was) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const [c, a] of was) {
      if (c.flight) c.flight.cancel();
      const b = c.getBoundingClientRect(), x = a.left - b.left, y = a.top - b.top;
      if (!c.isConnected || (!x && !y) || (b.bottom < 0 && a.bottom < 0) || (b.top > innerHeight && a.top > innerHeight)) continue;
      c.flight = c.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    }
  }

  // ------------------------------------------------------------------ with a finger

  bind() {
    const g = this.grid;
    let p = null;
    const drop = () => { if (p) clearTimeout(p.timer); p = null; };
    g.addEventListener('pointerdown', e => {
      const c = e.target.closest('.card');
      if (!c || (e.button && e.button !== 0) || this.held) return;
      drop();
      p = { id: e.pointerId, x: e.clientX, y: e.clientY, c };
      p.timer = setTimeout(() => { const q = p; if (q && this.lib.books.length > 1) this.lift(q); }, this.carried === c.book ? 90 : HOLD);
    });
    addEventListener('pointermove', e => {
      if (this.held && e.pointerId === this.held.id) return this.follow(e.clientX, e.clientY);
      if (!p || e.pointerId !== p.id || Math.hypot(e.clientX - p.x, e.clientY - p.y) <= SLIP) return;
      const q = p;
      drop(); // the list is being moved, not a book
      if (e.pointerType === 'mouse' && this.lib.books.length > 1) { this.lift(q); this.follow(e.clientX, e.clientY); } // unless it's a mouse, which has a wheel for the list
    });
    const end = e => { if (this.held && e.pointerId === this.held.id) this.land(e.type === 'pointercancel'); if (p && e.pointerId === p.id) drop(); };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    // once a book is loose the finger moves that, and no longer the list
    g.addEventListener('touchmove', e => { if (this.held && e.cancelable) e.preventDefault(); }, { passive: false });
    g.addEventListener('contextmenu', e => {
      e.preventDefault();
      const c = e.target.closest('.card');
      if (c && !this.held && e.pointerType === 'mouse') this.lib.options(c.book);
    });
    // the tap that a drag ends with, wherever it would land by now
    addEventListener('click', e => { if (e.isTrusted && performance.now() < this.quiet) { e.preventDefault(); e.stopPropagation(); } }, true);
    this.lib.root.addEventListener('click', e => {
      if (!this.carried || this.bar.contains(e.target)) return;
      if (!g.contains(e.target)) return this.put(); // on to something else
      const c = e.target.closest('.card');
      e.preventDefault(); e.stopPropagation();
      if (c && c.book !== this.carried) this.move(this.carried, this.lib.books.indexOf(c.book));
      if (c) this.put();
    }, true);
  }

  lift({ id, x, y, c }) {
    const r = c.getBoundingClientRect(), ghost = c.cloneNode(true);
    ghost.className = 'card ghost';
    $('img', ghost).loading = 'eager';
    ghost.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px`;
    document.body.append(ghost);
    c.classList.add('gone');
    this.held = { id, c, b: c.book, x0: x, y0: y, x, y, ghost, was: this.lib.books.map(b => b.id).join() };
    this.held.raf = requestAnimationFrame(() => this.edge());
  }

  follow(x, y) {
    const h = this.held, dx = x - h.x0, dy = y - h.y0;
    h.x = x; h.y = y;
    if (!h.far && Math.hypot(dx, dy) < SLIP) return;
    h.far = true;
    h.ghost.style.transform = `translate(${dx}px, ${dy}px) scale(1.05)`;
    this.aim();
  }

  /** The book makes room for itself where it is held. */
  aim() {
    const h = this.held, g = this.grid, r = g.getBoundingClientRect(), x = h.x - r.left, y = h.y - r.top + g.scrollTop, all = [...g.children];
    // by where the books belong, not by where they are while they slide
    let to = all.findIndex(c => x >= c.offsetLeft - 8 && x <= c.offsetLeft + c.offsetWidth + 8 && y >= c.offsetTop - 10 && y <= c.offsetTop + c.offsetHeight + 10);
    const last = all[all.length - 1];
    if (to < 0 && (y > last.offsetTop + last.offsetHeight || (y > last.offsetTop && x > last.offsetLeft + last.offsetWidth))) to = all.length - 1;
    if (to >= 0) this.move(h.b, to);
  }

  /** Near the top or the bottom the list moves on. */
  edge() {
    const h = this.held;
    if (!h) return;
    const g = this.grid, r = g.getBoundingClientRect(), zone = r.height * 0.14, over = h.far ? h.y < r.top + zone ? h.y - r.top - zone : h.y > r.bottom - zone ? h.y - r.bottom + zone : 0 : 0;
    if (over) { const at = g.scrollTop; g.scrollTop += clamp(over / zone, -1, 1) * r.height * 0.02; if (g.scrollTop !== at) this.aim(); }
    h.raf = requestAnimationFrame(() => this.edge());
  }

  land(cancelled) {
    const h = this.held;
    this.held = null;
    this.quiet = performance.now() + 350;
    cancelAnimationFrame(h.raf);
    const home = () => { h.ghost.remove(); h.c.classList.remove('gone'); };
    if (!h.far) { home(); if (!cancelled) this.lib.options(h.b); return; }
    if (h.c.flight) h.c.flight.cancel();
    const a = h.ghost.getBoundingClientRect(), b = h.c.getBoundingClientRect(), go = h.ghost.animate([{ transform: h.ghost.style.transform }, { transform: `translate(${b.left - parseFloat(h.ghost.style.left)}px, ${b.top - parseFloat(h.ghost.style.top)}px)` }], { duration: clamp(Math.hypot(a.left - b.left, a.top - b.top) * 0.9, 90, 220), easing: 'ease-out' });
    go.onfinish = go.oncancel = home;
    this.carried = null;
    if (this.lib.books.map(b => b.id).join() !== h.was) this.keep(); else this.draw();
  }

  // ------------------------------------------------------------------ with the D-pad, or by tapping a place

  /** Takes a book up, to be put down somewhere else. */
  carry(b) {
    this.lib.showAll(true);
    this.carried = b;
    this.was = { sort: settings.sort, list: [...this.lib.books] };
    this.draw();
    this.show();
  }

  show() {
    const c = [...this.grid.children].find(c => c.book === this.carried);
    if (!c) return;
    c.focus({ preventScroll: true });
    c.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  put() {
    const { carried, was } = this;
    if (!carried) return;
    this.carried = null;
    if (was.list.some((b, i) => b !== this.lib.books[i])) this.keep(); else this.draw();
  }

  /** Never mind: everything goes back to where it was. */
  cancel() {
    if (!this.carried) return false;
    const at = this.places();
    this.lib.reorder(this.was.list);
    this.fly(at);
    this.show();
    this.carried = null;
    this.draw();
    return true;
  }

  key(name, repeat) {
    const { carried: b, grid: g } = this, at = this.lib.books.indexOf(b), n = this.lib.books.length;
    if (name === 'ok') return repeat ? undefined : this.put();
    if (name === 'back') return this.cancel();
    const top = g.children[0].offsetTop, wide = Math.max(1, [...g.children].filter(c => c.offsetTop === top).length);
    const to = { left: at - 1, right: at + 1, up: at - wide, down: at + wide, l1: 0, r1: n - 1 }[name];
    if (to === undefined || (name === 'up' && to < 0)) return;
    if (this.move(b, to)) this.show();
  }
}
