// Settings: how a book looks on its shelf, and how its pages look. Every change shows at once on the left.
import { $, el, clamp } from './util.js';
import { native } from './native.js';
import { icon, ask, toast, step, press, nudge } from './ui.js';
import { BARE, jacketOf, picture, ownPicture, shapeFor, slid, enlarged, drawJacket, note, paint } from './jacket.js';
import { CLOTHS, INKS, lettersReady } from './paper.js';
import { css } from './tone.js';
import { pageControls, opt, choice } from './pagelook.js';
import { lookOf, shapeOf } from './settings.js';
import { forShape, roomFor } from './reader.js';
import { EpubBook } from './epubbook.js';
import { PdfBook } from './pdfbook.js';
import { Epub } from './epub.js';
import { TALK } from './words.js';
import { bookURL } from './where.js';

const why = {
  denied: TALK.deniedPhoto,
  damaged: 'Deus couldn\u2019t read that picture. Try another one.',
  big: 'That picture is too large to open. Try a smaller one.',
  nospace: 'There isn\u2019t enough free storage for the picture.',
  nopicker: 'No app on this device can pick a picture.',
};

export class Studio {
  /** @param screen () => {W, H}, the size of this screen in real pixels */
  constructor(lib, screen) {
    this.lib = lib; this.screen = screen; this.tab = 'book'; this.turn = 0; this.pics = {};
    this.ready = false; // whether the cover on the stand is that of the book in hand
    this.root = $('#studio'); this.list = $('#s-list'); this.stand = $('#s-stand');
    this.cover = el('canvas'); this.sheet = el('canvas');
    this.tome = el('div.tome', {}, el('div.block'), el('div.face', {}, this.cover));
    this.leaf = el('div.leaf', {}, this.sheet);
    this.stand.append(this.tome, this.leaf);
    $('#s-prev').innerHTML = icon.prev; $('#s-next').innerHTML = icon.next; $('#s-close').innerHTML = icon.close;
    $('#s-prev').onclick = () => this.along(-1);
    $('#s-next').onclick = () => this.along(1);
    $('#s-close').onclick = () => this.close();
    $('#s-book').onclick = () => this.show(this.id, 'book');
    $('#s-pages').onclick = () => this.show(this.id, 'pages');
    $('#s-listen').onclick = () => this.show(this.id, 'listen');
    this.bindPhoto();
    new ResizeObserver(() => { if (this.shown) { this.drawCover(); if (this.tab === 'pages') this.redrawPage(); } }).observe(this.stand);
  }

  get shown() { return !this.root.hidden; }
  get rec() { return this.lib.get(this.id); }

  open(id, tab) {
    const b = this.lib.get(id) || this.lib.current;
    if (!b) return;
    this.root.hidden = false;
    document.body.classList.add('dressing');
    return this.show(b.id, tab || this.tab);
  }

  close() {
    if (!this.shown) return false;
    this.keep();
    this.listening.hushSample();
    this.turn++;
    this.dropSample();
    this.moving = this.ready = false;
    this.root.hidden = true;
    document.body.classList.remove('dressing');
    this.lib.load(this.id);
    if (document.body.classList.contains('pad')) this.lib.shelf.focus();
    return true;
  }

  /** The book before or after this one on the shelf. */
  along(dir) {
    const { books } = this.lib, at = books.findIndex(b => b.id === this.id);
    if (books.length > 1) this.show(books[(at + dir + books.length) % books.length].id, this.tab);
  }

  async show(id, tab) {
    this.keep();
    const turn = ++this.turn;
    this.id = id; this.tab = tab; this.moving = this.ready = false;
    const rec = this.rec;
    if (!rec) return void this.close();
    for (const [n, t] of [['#s-book', 'book'], ['#s-pages', 'pages'], ['#s-listen', 'listen']]) { $(n).classList.toggle('on', t === tab); $(n).setAttribute('aria-pressed', String(t === tab)); }
    this.root.classList.toggle('few', this.lib.books.length < 2);
    this.say();
    this.tome.hidden = tab === 'pages'; this.leaf.hidden = tab !== 'pages';
    this.list.scrollTop = 0;
    if (this.sample && this.sample.id !== id) this.dropSample();
    this.listening.hushSample();
    if (tab !== 'pages') {
      this.look = jacketOf(rec);
      const pics = await this.picturesOf(rec);
      if (turn !== this.turn) return;
      this.pics = pics; this.ready = true;
      this.drawCover();
      if (tab === 'book') this.fill(this.bookControls());
      else { const again = () => { if (turn === this.turn) this.fill(this.listening.controls({ rec: this.rec }, again)); }; again(); }
    } else await this.openSample(turn);
    if (turn === this.turn && document.body.classList.contains('pad') && !this.root.contains(document.activeElement)) $(`#s-${tab}`).focus();
  }

  /** The line under the picture. */
  say(note) {
    const { rec } = this, m = rec.meta;
    $('#s-title').textContent = m.title;
    $('#s-note').textContent = note !== undefined ? note : this.tab === 'pages' ? 'Its pages on this screen' : this.tab === 'book' && this.look && this.look.kind === 'photo' && this.pics.photo ? (this.moving ? 'Move it with the D-pad, then press A' : 'Drag to move the photo, pinch to enlarge it') : m.author || '';
  }

  /** Swaps in new controls without losing the place, or the button that was in focus. */
  fill(nodes) {
    const on = this.list.contains(document.activeElement) ? document.activeElement : null, name = n => n.getAttribute('aria-label') || n.textContent, was = on && name(on), top = this.list.scrollTop;
    this.list.replaceChildren(...nodes);
    this.list.scrollTop = top;
    if (was) { const n = [...this.list.querySelectorAll('button, input')].find(n => name(n) === was); if (n) n.focus({ preventScroll: true }); }
  }

  // ------------------------------------------------------------------ the cover

  /** Whatever a cover can be made from. */
  async picturesOf(rec) {
    const { id, meta } = rec;
    const [own, photo] = await Promise.all([ownPicture(rec).catch(() => null), rec.photo ? picture(bookURL(id, `photo?v=${rec.photo}`)).catch(() => null) : null, lettersReady(`${meta.title}${meta.author || ''}`.toUpperCase())]);
    return { own, photo };
  }

  drawCover() {
    if (this.tome.hidden || !this.ready) return;
    const { look, pics, rec } = this;
    this.tome.style.setProperty('--shape', shapeFor(look, pics.own).toFixed(4));
    const d = window.devicePixelRatio || 1, w = Math.round(this.cover.clientWidth * d), h = Math.round(this.cover.clientHeight * d);
    if (!w || !h) return;
    if (this.cover.width !== w || this.cover.height !== h) { this.cover.width = w; this.cover.height = h; }
    drawJacket(this.cover.getContext('2d', { alpha: false }), w, h, look, pics, rec.meta.title, rec.meta.author || '');
    const loose = look.kind === 'photo' && !!pics.photo && this.tab === 'book';
    this.tome.classList.toggle('loose', loose);
    this.tome.tabIndex = loose ? 0 : -1;
    this.say();
  }

  /** Something about the cover has changed: show it, and save it once the changes stop coming. */
  alter(patch, redraw = true) {
    if (!this.ready) return;
    this.look = { ...this.look, ...patch };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.drawCover());
    if (redraw) this.fill(this.bookControls());
    this.later();
  }

  later() { clearTimeout(this.saving); this.saving = setTimeout(() => this.keep(), 500); }

  /** Saves the cover if there is anything to save. */
  keep() {
    if (!this.saving) return;
    clearTimeout(this.saving);
    this.saving = 0;
    this.put(this.id, this.look, this.pics);
  }

  /** Gives a book a look. That is written down at once; its cover is drawn once those before it are done, whatever this screen shows by then. */
  put(id, look, pics) {
    const rec = this.lib.get(id);
    if (!rec) return;
    note(rec, look);
    if (this.sample && this.sample.id === id) this.sample.old = true; // bound in the cover it had
    const draw = async () => { const r = this.lib.get(id); if (r) await paint(r, look, pics || await this.picturesOf(r)); };
    this.busy = (this.busy || Promise.resolve()).then(draw).catch(e => console.warn('cover', e && e.message)).then(() => this.lib.renew(id));
  }

  bookControls() {
    const { look, pics, rec } = this, out = [], pdf = rec.type === 'pdf';
    const small = draw => { const c = el('canvas', { width: 160, height: 240 }); draw(c.getContext('2d', { alpha: false })); return c; };
    const tile = (kind, name, pic, go) => el(`button${look.kind === kind ? '.on' : ''}`, { 'aria-label': name, 'aria-pressed': String(look.kind === kind), onclick: go }, el('div.pic', {}, pic), el('small', {}, name));
    const fit = p => small(x => drawJacket(x, 160, 240, { ...BARE, kind: 'own' }, { own: p }));
    out.push(opt('Cover', el('div.covers', {},
      tile('own', 'Original', pics.own ? fit(pics.own) : '', () => this.alter({ kind: 'own' })),
      tile('photo', pics.photo ? 'Your photo' : 'Add a photo', pics.photo ? small(x => drawJacket(x, 160, 240, { ...look, kind: 'photo', words: 'none', cloth: '' }, pics)) : el('i', { html: icon.photo }), () => { if (pics.photo) this.alter({ kind: 'photo' }); else native.photo(rec.id); }),
      tile('plain', 'Plain cloth', small(x => drawJacket(x, 160, 240, { ...look, kind: 'plain', stamp: look.stamp === 'none' ? 'none' : look.stamp }, pics, rec.meta.title, rec.meta.author || '')), () => this.alter({ kind: 'plain' })))));

    const slider = (name, value, set, say) => {
      const n = el('b', {}, say(value)), bar = el('input', { type: 'range', min: 0, max: 100, step: 1, 'aria-label': name });
      const show = v => { bar.style.setProperty('--fill', `${v}%`); n.textContent = say(v); };
      bar.value = value; show(value);
      bar.oninput = () => { show(+bar.value); set(+bar.value); };
      const o = opt(name, bar); o.firstChild.append(n);
      return o;
    };
    if (look.kind === 'photo') {
      out.push(el('div.opt', {}, el('button.line.wide', { onclick: () => native.photo(rec.id) }, el('i', { html: icon.photo }), 'Choose another photo')));
      const { width: w, height: h } = this.cover;
      out.push(this.zoomBar = slider('Size of the photo', Math.round(Math.log(look.zoom) / Math.log(5) * 100), v => this.alter(enlarged(pics.photo, this.look, w, h, Math.pow(5, v / 100)), false), v => `${Math.round(Math.pow(5, v / 100) * 100)}%`));
      out.push(slider('Darken the photo', Math.round(look.shade * 100), v => this.alter({ shade: v / 100 }, false), v => v ? `${v}%` : 'Not at all'));
    }
    if (look.kind !== 'own') {
      const key = look.kind === 'plain' ? 'stamp' : 'words';
      out.push(opt('Title and author on it', choice([['none', 'None'], ['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], look[key], v => this.alter({ [key]: v }))));
      if (look[key] !== 'none') out.push(opt('Lettering', choice(Object.entries(INKS).map(([k, i]) => [k, ['Aa', el('small', {}, i.name)], { style: `background:${i.dark ? '#c9bb9b' : '#231a12'};color:${css(i.c)}` }]), look.ink, v => this.alter({ ink: v }), 'div.papers.inks')));
    }
    if (!pdf || look.kind === 'plain') {
      const cloths = Object.entries(CLOTHS).map(([k, c]) => [k, c.name, { style: `background:${css(k === 'black' ? [24, 18, 13] : c.c)};color:${c.light ? '#1b120a' : '#f1e6cd'}` }]);
      const plain = look.kind === 'plain';
      out.push(opt(plain ? 'Cloth' : 'Binding', choice(plain ? cloths : [['', 'Match', {}], ...cloths], plain ? look.cloth || 'black' : look.cloth, v => {
        const light = v && CLOTHS[v].light, dark = INKS[this.look.ink].dark; // keep the title readable
        this.alter({ cloth: v, ...(plain && light && !dark ? { ink: 'black' } : plain && !light && dark ? { ink: 'cream' } : {}) });
      }, 'div.cloths')));
    }
    const field = (key, name) => el('button.field', { 'aria-label': `Change the ${name.toLowerCase()}`, onclick: () => this.rename(key, name) }, el('small', {}, name), el('span', {}, rec.meta[key] || 'None'), el('i', { html: icon.pen }));
    out.push(opt('Name on the shelf', field('title', 'Title'), field('author', 'Author')));
    if (rec.meta.look || rec.meta.was || look.kind !== 'own' || look.cloth) out.push(el('div.opt', {}, el('button.line', { onclick: () => this.undress() }, 'Back to how it came')));
    return out;
  }

  async rename(key, name) {
    if (!this.ready) return;
    const { id } = this, was = this.rec.meta[key] || '';
    const v = await ask({ title: name, input: { value: was, label: name }, actions: [{ label: 'Cancel', value: null }, { label: 'Save', kind: 'solid' }] });
    const t = String(v === null ? was : v).replace(/\s+/g, ' ').trim();
    if (t === was || (key === 'title' && !t)) return;
    await this.knowLettering(id);
    this.redo(id, m => { m.was = m.was || { title: m.title, author: m.author || '' }; m[key] = t; });
  }

  async undress() {
    if (!this.ready) return;
    const { id } = this;
    await this.knowLettering(id);
    this.redo(id, m => { if (m.was) { Object.assign(m, m.was); delete m.was; } }, { ...BARE });
  }

  /** Changes a book's name, and with it whatever that is printed on. */
  async redo(id, alter, look) {
    const rec = this.lib.get(id), here = id === this.id && this.ready, turn = this.turn;
    if (!rec) return;
    if (here) { clearTimeout(this.saving); this.saving = 0; } // goes along with this
    alter(rec.meta);
    look = look || (here ? this.look : jacketOf(rec));
    this.put(id, look);
    if (!here) return;
    this.look = look;
    const pics = await this.picturesOf(rec);
    if (turn !== this.turn) return;
    this.pics = pics;
    this.drawCover();
    this.fill(this.bookControls());
  }

  /** Books added before this was noted down: did Deus letter their cover, or did it come with the book? */
  async knowLettering(id) {
    const { type, meta } = this.lib.get(id);
    if (meta.lettered !== undefined || type === 'pdf') return;
    const lettered = await new Epub(id).open().then(e => !e.cover).catch(() => false), rec = this.lib.get(id);
    if (rec) rec.meta.lettered = lettered;
  }

  /** News from the picture picker. */
  async photo(ev) {
    if (!ev.ok) { if (why[ev.reason]) toast(why[ev.reason], { ms: 5000 }); return; }
    this.keep();
    const rec = this.lib.get(ev.id);
    if (!rec) return;
    this.lib.renew(ev.id);
    this.put(ev.id, { ...jacketOf(rec), kind: 'photo', x: 0.5, y: 0.5, zoom: 1 });
    return this.open(ev.id, 'book');
  }

  // ------------------------------------------------------------------ moving the photo about

  bindPhoto() {
    const c = this.cover, on = new Map();
    let pinch = null;
    const loose = () => this.tome.classList.contains('loose');
    const at = e => { const r = c.getBoundingClientRect(), k = c.width / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
    c.addEventListener('pointerdown', e => {
      if (!loose()) return;
      try { c.setPointerCapture(e.pointerId); } catch { /* synthetic events have no pointer to capture */ }
      on.set(e.pointerId, at(e));
      if (on.size === 2) { const [a, b] = [...on.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: this.look.zoom }; }
    });
    c.addEventListener('pointermove', e => {
      const p = on.get(e.pointerId);
      if (!p || !loose() || !this.ready) return;
      const q = at(e), { photo } = this.pics;
      on.set(e.pointerId, q);
      if (pinch && on.size >= 2) {
        const [a, b] = [...on.values()];
        this.alter(enlarged(photo, this.look, c.width, c.height, pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2), false);
      } else if (!pinch) this.alter(slid(photo, this.look, c.width, c.height, q.x - p.x, q.y - p.y), false);
    });
    const up = e => { if (!on.delete(e.pointerId)) return; if (!on.size) { if (pinch) this.fill(this.bookControls()); pinch = null; } };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  // ------------------------------------------------------------------ a page as it will look

  dropSample() { if (this.sample) this.sample.book.close(); this.sample = null; }

  async openSample(turn) {
    const { rec } = this, tell = text => this.list.replaceChildren(el('div.opt', {}, el('p.note', {}, text)));
    this.list.replaceChildren();
    const slow = setTimeout(() => { if (turn === this.turn) tell('Opening the book'); }, 350);
    if (!this.sample || this.sample.old) { // otherwise it is still open from a moment ago
      this.dropSample();
      this.sheet.width = this.sheet.height = 0;
      const book = rec.type === 'pdf' ? new PdfBook(rec) : new EpubBook(rec, $('#frames')), measured = rec.state.body;
      try { await book.open(() => { throw new Error('locked'); }); } catch (e) {
        clearTimeout(slow);
        if (turn !== this.turn) return;
        this.say('');
        tell(rec.meta.locked ? 'This PDF has a password. Open it to change how its pages look: the button is in the reading menu.' : 'The pages of this book can\u2019t be shown here.');
        return;
      }
      if (turn !== this.turn) { clearTimeout(slow); book.close(); return; }
      if (rec.state.body !== measured && this.lib.get(rec.id) === rec) native.save(rec.id, 'state', rec.state); // so that it is measured only once
      book.guessing = true; // nobody waits for a sample to have all its pages counted
      this.sample = { book, id: rec.id, place: null, old: false };
    }
    const { book } = this.sample;
    try { await this.drawPage(turn); } catch (e) {
      if (turn === this.turn) console.warn('sample', e && e.message); // otherwise it was put away before it was done
    }
    clearTimeout(slow);
    if (turn !== this.turn) return;
    const { W, H } = this.screen(), shape = shapeOf(W, H), now = () => this.lib.get(rec.id) || rec;
    const ctx = { get rec() { return now(); }, shape, book, room: two => roomFor(W, H, two, book.boards).room, apply: () => this.redrawPage(), startLeft: v => { const r = now(); r.state = { ...r.state, startLeft: v }; native.save(r.id, 'state', r.state); } };
    const fill = () => this.fill(pageControls(ctx, fill));
    fill();
  }

  redrawPage() {
    if (!this.sample) return;
    this.again = true;
    if (!this.drawing) this.drawing = (async () => { while (this.again && this.sample) { const s = this.sample; this.again = false; await this.drawPage(this.turn).catch(e => { if (s === this.sample) console.warn('sample', e && e.message); }); } this.drawing = null; })();
  }

  /** One page of the book, laid out for this screen and shown a little smaller than life. */
  async drawPage(turn) {
    const s = this.sample, { book, id } = s, rec = this.lib.get(id);
    if (!rec) return;
    const { W, H } = this.screen(), set = forShape(lookOf(rec), shapeOf(W, H));
    const { room, S, B } = roomFor(W, H, set.pages === 2, book.boards), { pw, ph } = book.configure(room, set);
    book.cw = pw + S + B; book.ch = ph + 2 * B;
    const box = this.stand, d = window.devicePixelRatio || 1, pad = getComputedStyle(box);
    const wide = box.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight), high = box.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
    if (wide < 20 || high < 20) return;
    let sp = null;
    if (s.place) sp = await book.spreadAt(s.place);
    else if (rec.state.place && !rec.state.place.cover) sp = await book.spreadAt(rec.state.place);
    else if (book.kind === 'epub' && !book.fixed) { // nothing read yet: the second opening of the first real chapter, but not of one that takes long to lay out
      const real = Math.max(...book.sizes) * 0.45, good = book.sizes.findIndex(n => n >= Math.min(real, 24000) && n < 150000);
      const first = await book.spreadAt({ i: good < 0 ? book.sizes.findIndex(n => n >= real) : good, o: 0 });
      sp = await book.after(first) || first;
    } else { const first = await book.start(); sp = await book.after(first) || first; }
    const pages = [[sp.right, 1], [sp.left, 0]].filter(([r]) => r && r.k === 'page');
    if (!pages.length || turn !== this.turn || s !== this.sample) return;
    // a chapter's last page is seldom a full one
    const full = pages.find(([r]) => book.kind !== 'epub' || r.p + 1 < book.counts[r.i]) || pages[0], [ref, side] = full;
    if (!s.place) s.place = await book.placeOf(sp);
    const zoom = Math.min(wide * d / pw, high * d / ph, 1), c = await book.draw(ref, side, zoom);
    if (turn !== this.turn || s !== this.sample || !c) return;
    const out = this.sheet, x = out.getContext('2d', { alpha: false });
    out.width = c.width; out.height = c.height;
    out.style.width = `${c.width / d}px`; out.style.height = `${c.height / d}px`;
    x.drawImage(c, 0, 0);
    if (set.pages === 2) { // the page falls away towards the spine
      const g = x.createLinearGradient(side ? 0 : out.width, 0, side ? out.width * 0.13 : out.width * 0.87, 0), k = book.tone.dark ? '255,240,214,.07' : '48,28,10,.42';
      g.addColorStop(0, `rgba(${k})`); g.addColorStop(1, `rgba(${k.replace(/[^,]+$/, '0')})`);
      x.fillStyle = g; x.fillRect(0, 0, out.width, out.height);
    }
    this.leaf.style.setProperty('--board', css(book.boardColour || [30, 22, 16]));
    this.leaf.style.setProperty('--edge', css(book.tone.edge));
    this.leaf.className = `leaf${book.boards ? ' bound' : ''}${side ? '' : ' verso'}`;
  }

  // ------------------------------------------------------------------ buttons

  key(name, repeat) {
    if (this.moving) {
      if (name === 'ok' || name === 'back') { this.moving = false; this.tome.classList.remove('held'); this.say(); return; }
      const dir = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[name], by = this.cover.width * (repeat > 6 ? 0.06 : 0.025);
      if (dir) this.alter(slid(this.pics.photo, this.look, this.cover.width, this.cover.height, dir[0] * by, dir[1] * by), false);
      return;
    }
    if (name === 'back') return void this.close();
    if (name === 'l1' || name === 'r1') { if (!repeat) this.along(name === 'l1' ? -1 : 1); return; }
    if (name === 'x' || name === 'y') { if (!repeat) { const tabs = ['book', 'pages', 'listen']; this.show(this.id, tabs[(tabs.indexOf(this.tab) + (name === 'y' ? 1 : 2)) % 3]); } return; }
    if ((name === 'left' || name === 'right') && nudge(name === 'left' ? -1 : 1, repeat)) return;
    if (name === 'ok') {
      if (document.activeElement === this.tome) { this.moving = true; this.tome.classList.add('held'); this.say(); return; }
      return press();
    }
    if (/^(up|down|left|right)$/.test(name)) step(this.root, name);
  }
}
