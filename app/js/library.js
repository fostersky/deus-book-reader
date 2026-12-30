import { $, el, clamp, safeJSON } from './util.js';
import { native } from './native.js';
import { label, icon, ask, toast } from './ui.js';
import { prepare } from './prepare.js';
import { spent } from './clock.js';
import { Arrange, sorted } from './arrange.js';
import { TALK } from './words.js';
import { bookURL } from './where.js';

const why = {
  kindle: 'It\u2019s a Kindle file. Deus reads EPUB and PDF.',
  unsupported: 'It isn\u2019t an EPUB or a PDF.',
  damaged: 'The file is damaged or incomplete. Try downloading it again.',
  empty: 'The file is empty.',
  nospace: 'There isn\u2019t enough free storage.',
  drm: 'It\u2019s copy-protected, so only the store\u2019s own app can open it.',
  denied: TALK.denied,
};
/** "Page 57 of 312, 3 h 12 min read", as much of it as is known */
const record = (s, short) => {
  const at = s.page ? `Page ${s.page}${s.total && !short ? ` of ${s.total}` : ''}` : s.progress > 0 ? `${Math.round(s.progress * 100)}%${short ? '' : ' through'}` : '';
  return [at, s.time >= 60 ? `${spent(s.time)}${short ? '' : ' read'}` : ''].filter(Boolean).join(', ');
};
const size = b => b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`;

/** The shelf: one book in the light, its neighbours in the dark, and a grid for when there are many. */
export class Library {
  constructor(root, open, dress) {
    this.root = root; this.open = open; this.dress = dress;
    this.shelf = $('#shelf', root); this.plate = $('#plate', root); this.grid = $('#grid', root);
    this.books = []; this.at = 0; this.pos = 0; this.v = 0;
    label($('#lib-add', root), 'add', 'Add books');
    $('#lib-add', root).onclick = () => native.pick();
    $('#lib-view', root).onclick = () => this.showAll(!root.classList.contains('all'));
    this.arrange = new Arrange(this);
    this.showAll(false);
    this.bind();
    new ResizeObserver(() => this.layout()).observe(this.shelf);
  }

  load(focusId) {
    const read = r => ({ ...r, info: safeJSON(r.info, { name: '', size: 0, added: 0 }), meta: safeJSON(r.meta, null), state: safeJSON(r.state, {}) || {}, notes: safeJSON(r.notes, []) || [] });
    const keep = focusId || (this.books[this.at] && this.books[this.at].id);
    this.books = sorted(native.list().map(read).filter(b => b.meta));
    this.at = Math.max(0, this.books.findIndex(b => b.id === keep));
    this.pos = this.at;
    this.render();
  }

  /** A book has a new cover. Nothing else about it is read again, and the shelf stays as it is. */
  renew(id) {
    const i = this.books.findIndex(b => b.id === id), now = native.list().find(r => r.id === id);
    if (i < 0 || !now) return;
    const b = this.books[i];
    b.cover = now.cover; b.photo = now.photo;
    for (const at of [this.vols[i], this.grid.children[i]]) $('img', at).src = bookURL(id, `cover?v=${b.cover}`);
    if (this.onchange) this.onchange();
  }

  /** Books copied in but never read through, such as after the app was closed midway. */
  unprepared() { return native.list().filter(r => !safeJSON(r.meta, null)).map(r => ({ ...r, info: safeJSON(r.info, { name: '', size: 0 }), state: {} })); }

  get(id) { return this.books.find(b => b.id === id); }
  get current() { return this.books[this.at]; }

  // ------------------------------------------------------------------ building

  render() {
    this.vols = this.books.map((b, i) => {
      const img = el('img', { src: bookURL(b.id, `cover?v=${b.cover}`), alt: '', draggable: false, decoding: 'async', loading: 'lazy' });
      const v = el('div.vol', { role: 'option', 'aria-label': b.meta.title }, el('div.block'), el('div.face', {}, img));
      img.addEventListener('load', () => { b.ratio = clamp(img.naturalWidth / img.naturalHeight, 0.5, 1.5); this.layout(); });
      v.dataset.i = i;
      return v;
    });
    this.shelf.replaceChildren(el('div.pool'), ...this.vols);
    this.grid.replaceChildren(...this.books.map(b => {
      const c = el('button.card', { onclick: () => this.open(b), onfocus: () => { this.at = this.books.indexOf(b); } },
        el('div', { style: 'width:100%' }, el('div.pic', {}, el('img', { src: bookURL(b.id, `cover?v=${b.cover}`), alt: '', loading: 'lazy', draggable: false })),
          el('div.name', {}, b.meta.title), b.state.progress > 0 ? [el('div.record', {}, record(b.state, true)), this.thread(b)] : ''));
      c.book = b;
      return c;
    }));
    $('#lib-view', this.root).hidden = this.books.length < 2;
    $('#lib-set', this.root).hidden = !this.books.length;
    this.arrange.reset();
    this.layout();
    this.describe();
  }

  /** The same books in another order. */
  reorder(list) {
    const b = this.current, vols = new Map(this.books.map((b, i) => [b, this.vols[i]])), cards = new Map([...this.grid.children].map(c => [c.book, c]));
    this.books = list;
    this.vols = list.map((b, i) => { const v = vols.get(b); v.dataset.i = i; return v; });
    const on = document.activeElement;
    list.forEach((b, i) => { const c = cards.get(b); if (this.grid.children[i] !== c) this.grid.insertBefore(c, this.grid.children[i] || null); });
    if (on && on.book && document.activeElement !== on) on.focus({ preventScroll: true }); // moving a node takes the focus from it
    this.at = this.pos = Math.max(0, list.indexOf(b));
    this.v = 0;
    this.layout();
    if (this.onchange) this.onchange();
  }

  thread(b) { return el('div.thread', {}, el('i', { style: `width:${Math.round(clamp(b.state.progress || 0, 0, 1) * 100)}%` })); }

  describe() {
    const b = this.current;
    this.shown = b;
    if (this.onchange) this.onchange();
    if (!b) {
      this.root.classList.remove('all');
      this.plate.replaceChildren(el('div.none', {}, el('h2', {}, 'Your shelf is empty'), el('p', {}, 'Add EPUB or PDF files from this device, an SD card or Google Drive.')),
        el('div.acts', {}, el('button.solid', { onclick: () => native.pick() }, 'Add books')));
      return;
    }
    const s = b.state, begun = s.read && s.progress > 0;
    this.plate.replaceChildren(el('h2', {}, b.meta.title),
      el('p.by', {}, b.meta.author || (b.type === 'pdf' ? 'PDF' : 'EPUB')),
      ...(begun ? [el('p.by.record', {}, record(s)), this.thread(b)] : []),
      el('div.acts', {}, el('button.solid', { onclick: () => this.open(b) }, begun ? (s.progress > 0.995 ? 'Open again' : 'Continue') : 'Start reading'),
        el('button.line', { html: icon.more, 'aria-label': `Options for ${b.meta.title}`, onclick: () => this.options(b) })));
  }

  // ------------------------------------------------------------------ placing the books

  layout() {
    if (!this.vols) return;
    const H = this.shelf.clientHeight, W = this.shelf.clientWidth, rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    if (!H || !this.books.length) return;
    const tall = Math.min(H * 0.94, 19 * rem), n = this.books.length;
    const box = b => { const r = b.ratio || 0.66, h = r > 0.82 ? tall * 0.82 / r : tall; return [h * r, h]; };
    const lead = box(this.books[this.wrap(Math.round(this.pos))])[0];
    this.vols.forEach((v, i) => {
      const d = this.offset(i), a = Math.abs(d), near = Math.min(a, 1);
      const [w, h] = box(this.books[i]), s = Math.sign(d);
      const x = s * (near * (lead / 2 + w * 0.37 + 1.5 * rem) + Math.max(0, a - 1) * (tall * 0.36));
      if (a > 9 || (this.rounds && a > n / 2 - 0.5) || Math.abs(x) - w / 2 > W / 2) { v.style.display = 'none'; return; }
      v.style.display = '';
      v.style.width = `${w}px`; v.style.height = `${h}px`; v.style.marginLeft = `${-w / 2}px`; v.style.marginTop = `${tall / 2 - h}px`;
      v.style.transform = `translate3d(${x}px, ${near * tall * 0.055}px, ${-near * 60 - a * 12}px) rotateY(${-s * near * 24}deg) scale(${1 - 0.27 * near})`;
      v.style.zIndex = 100 - Math.round(a * 10);
      v.style.setProperty('--dim', (a < 1 ? a * 0.56 : Math.min(0.9, 0.56 + (a - 1) * 0.11)).toFixed(3));
      v.classList.toggle('on', i === this.at);
      v.setAttribute('aria-selected', i === this.at);
    });
  }

  // With enough books the shelf runs round in a ring, so there is always something on both sides.
  get rounds() { return this.books.length > 6; }
  wrap(i) { const n = this.books.length; return this.rounds ? ((i % n) + n) % n : clamp(i, 0, n - 1); }
  offset(i) { const n = this.books.length; let d = i - this.pos; if (this.rounds) d = ((d % n) + n * 1.5) % n - n / 2; return d; }

  select(i) {
    if (!this.books.length) return;
    this.at = this.wrap(i);
    if (this.current !== this.shown) this.describe();
    this.run();
  }

  run() {
    if (this.raf) return;
    let last = performance.now();
    const go = now => {
      const dt = Math.min(40, now - last) / 1000;
      last = now;
      const to = this.held ? this.pos : this.pos + this.offset(this.at); // the short way round
      // a critically damped spring: quick to answer, no wobble
      const w = 15, f = to - this.pos;
      this.v += (w * w * f - 2 * w * this.v) * dt;
      this.pos += this.v * dt;
      if (Math.abs(f) < 0.002 && Math.abs(this.v) < 0.01) { this.pos = this.held ? this.pos : this.at; this.v = 0; this.raf = 0; this.layout(); return; }
      this.layout();
      this.raf = requestAnimationFrame(go);
    };
    this.raf = requestAnimationFrame(go);
  }

  bind() {
    const s = this.shelf;
    let p = null;
    s.addEventListener('pointerdown', e => {
      if (!this.books.length) return;
      s.setPointerCapture(e.pointerId);
      p = { x: e.clientX, y: e.clientY, pos: this.pos, trace: [[performance.now(), e.clientX]], target: e.target.closest('.vol') };
      p.timer = setTimeout(() => { if (p && !p.far && p.target) { const b = this.books[+p.target.dataset.i]; p = null; this.held = false; this.options(b); } }, 560);
    });
    s.addEventListener('pointermove', e => {
      if (!p) return;
      const dx = e.clientX - p.x;
      if (!p.far && Math.abs(dx) < 8) return;
      p.far = true; this.held = true; clearTimeout(p.timer);
      p.trace.push([performance.now(), e.clientX]); if (p.trace.length > 6) p.trace.shift();
      this.pos = p.pos - dx / (s.clientHeight * 0.5);
      if (!this.rounds) this.pos = clamp(this.pos, -0.35, this.books.length - 0.65);
      const i = this.wrap(Math.round(this.pos));
      if (i !== this.at) { this.at = i; this.describe(); }
      this.layout();
    });
    const end = e => {
      if (!p) return;
      clearTimeout(p.timer);
      const q = p; p = null; this.held = false;
      if (q.far) {
        const a = q.trace[0], b = q.trace[q.trace.length - 1], v = b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
        this.select(Math.round(this.pos - v * 1000 / s.clientHeight * 0.42));
      } else if (e.type === 'pointerup' && q.target) {
        const i = +q.target.dataset.i;
        if (i === this.at) this.open(this.books[i]); else this.select(i);
      }
    };
    s.addEventListener('pointerup', end);
    s.addEventListener('pointercancel', end);
    s.addEventListener('contextmenu', e => e.preventDefault());
  }

  showAll(on) {
    this.arrange.put();
    this.root.classList.toggle('all', on);
    this.grid.hidden = this.arrange.bar.hidden = !on;
    label($('#lib-view', this.root), on ? 'shelf' : 'grid', on ? 'Shelf' : 'All books');
    if (!on) { this.pos = this.at; this.layout(); this.describe(); } else { const c = this.grid.children[this.at]; if (c) { c.scrollIntoView({ block: 'center' }); if (document.body.classList.contains('pad')) c.focus({ preventScroll: true }); } }
  }

  // ------------------------------------------------------------------ one book's options

  async options(b) {
    if (!b) return;
    const kind = `${b.type.toUpperCase()}, ${size(b.info.size)}`;
    const v = await ask({
      title: b.meta.title, text: [[b.meta.author, kind].filter(Boolean).join('. '), b.state.progress > 0 && record(b.state)].filter(Boolean), stack: true,
      actions: [{ label: b.state.progress > 0 ? 'Continue' : 'Start reading', kind: 'solid', value: 'open' }, b.state.progress > 0 && { label: 'Start from the beginning', value: 'fresh' }, { label: 'Change how it looks', value: 'look' }, this.books.length > 1 && { label: 'Move it on the shelf', value: 'move' }, { label: 'Remove from shelf', value: 'remove' }].filter(Boolean),
    });
    if (v === 'open') this.open(b);
    if (v === 'fresh') this.open(b, { fresh: true });
    if (v === 'look') this.dress(b);
    if (v === 'move') this.arrange.carry(this.get(b.id) || b);
    if (v === 'remove' && await ask({
      title: `Remove \u201C${b.meta.title}\u201D?`, text: 'This deletes the copy inside Deus and your place in it. The file you added it from stays where it is.',
      actions: [{ label: 'Keep it', value: false }, { label: 'Remove', kind: 'danger', value: true }],
    })) { native.remove(b.id); this.load(); toast('Removed'); }
  }

  // ------------------------------------------------------------------ taking in new books

  /** Reads title and cover for freshly copied files, one after another. */
  async take(list, quietly) {
    const good = [], bad = [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!quietly) toast(list.length > 1 ? `Reading ${i + 1} of ${list.length}` : 'Reading the book', { ms: 0, progress: (i + 0.5) / list.length });
      try { rec.meta = await prepare(rec); good.push(rec); } catch (e) {
        console.warn('could not read', rec.info.name, e && e.message);
        native.remove(rec.id);
        bad.push({ name: rec.info.name, reason: (e && e.code) || 'damaged' });
      }
    }
    return { good, bad };
  }

  /** Says what happened, plainly. */
  async report(good, bad, already = 0) {
    if (bad.length) {
      const text = bad.slice(0, 4).map(x => `${x.name}: ${why[x.reason] || why.damaged}`);
      if (bad.length > 4) text.push(`and ${bad.length - 4} more.`);
      $('#toast').hidden = true;
      await ask({ title: bad.length === 1 ? 'One file couldn\u2019t be added' : `${bad.length} files couldn\u2019t be added`, text, actions: [{ label: 'OK', kind: 'solid', value: true }] });
    }
    if (good.length) toast(good.length === 1 ? `Added \u201C${good[0].meta.title}\u201D` : `Added ${good.length} books`);
    else if (already) toast(already === 1 ? 'That book is already on your shelf' : 'Those books are already on your shelf');
    else if (!bad.length) toast('Nothing was added');
  }
}
