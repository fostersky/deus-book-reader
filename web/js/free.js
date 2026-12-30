// The free library: Project Gutenberg's books, with a button beside each that puts it on the shelf.
import { $, el } from './util.js';
import { native } from './native.js';
import { icon, ask, toast, step, press } from './ui.js';
import { Catalog, SHELVES, LANGUAGES } from './catalog.js';
import { ROOT } from './where.js';

const PAGE = 40; // rows added at a time
const AT_ONCE = 3; // covers on their way at the same time
const why = {
  offline: 'No connection. The list works without one, but fetching a book needs the internet.',
  busy: 'Project Gutenberg is turning visitors away at the moment. Try again in a while.',
  gone: 'Project Gutenberg doesn\u2019t have this one as an ebook.',
  nospace: 'There isn\u2019t enough free storage.',
  damaged: 'The book didn\u2019t arrive in one piece. Try again.',
};

/** Fetches the covers of the rows in sight, a few at a time, so that they never hold up anything else. */
class Covers {
  constructor(root) {
    this.line = new Map(); // row → its picture
    this.rows = new WeakMap();
    this.now = 0;
    this.eye = new IntersectionObserver(seen => {
      for (const { target, isIntersecting } of seen) if (isIntersecting && this.rows.has(target)) this.line.set(target, this.rows.get(target)); else this.line.delete(target);
      this.go();
    }, { root, rootMargin: '35% 0px' });
  }
  watch(row, pic, id) { this.rows.set(row, { pic, id }); this.eye.observe(row); }
  go() {
    for (const [row, { pic, id }] of this.line) {
      if (this.now >= AT_ONCE) return;
      this.line.delete(row); this.rows.delete(row); this.eye.unobserve(row);
      this.now++;
      const done = good => { if (!good) pic.remove(); this.now--; this.go(); };
      pic.onload = () => done(true);
      pic.onerror = () => done(false);
      pic.src = `${ROOT}free/cover/${id}`;
    }
  }
  /** Those that haven't been asked for are not wanted any more. */
  clear() { this.eye.disconnect(); this.line.clear(); }
}

export class Free {
  /** @param hooks {open(id), arrived(id)}: opens a book from the shelf; prepares one that has just come in */
  constructor(lib, hooks) {
    this.lib = lib; this.hooks = hooks;
    this.root = $('#free'); this.list = $('#f-list'); this.field = $('#f-words'); this.chips = $('#f-shelves');
    this.shelf = 0; this.lang = 'en'; this.coming = new Map(); // id → how much of it is here, 0..1
    $('#f-back').innerHTML = icon.back;
    $('#f-back').onclick = () => this.close();
    $('#f-find').innerHTML = icon.search;
    this.field.addEventListener('focus', () => native.typing(true));
    this.field.addEventListener('blur', () => native.typing(false));
    this.field.addEventListener('input', () => { clearTimeout(this.soon); this.soon = setTimeout(() => this.fill(), 180); });
    this.field.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.field.blur(); this.fill(); } });
    this.list.addEventListener('scroll', () => this.more(), { passive: true });
    this.covers = new Covers(this.list);
  }

  get shown() { return !this.root.hidden; }

  async open() {
    this.root.hidden = false;
    document.body.classList.add('browsing');
    this.shelves();
    if (!this.catalog) {
      this.list.replaceChildren(el('p.note', {}, 'Getting out the list'));
      try { this.catalog = await Catalog.load(); } catch (e) { console.warn('list', e && e.message); this.list.replaceChildren(el('p.note', {}, 'The list of books can\u2019t be read on this device.')); return; }
      if (!this.shown) return;
    }
    this.fill();
    if (document.body.classList.contains('pad')) { const b = $('.get', this.list); if (b) b.focus(); }
  }

  close() {
    if (!this.shown) return false;
    this.field.blur();
    this.covers.clear();
    this.root.hidden = true;
    document.body.classList.remove('browsing');
    this.lib.load(this.last);
    if (document.body.classList.contains('pad')) this.lib.shelf.focus();
    return true;
  }

  shelves() {
    this.chips.replaceChildren(...SHELVES.map((s, i) => el(`button${i === this.shelf ? '.on' : ''}`, { 'aria-pressed': String(i === this.shelf), onclick: () => this.pick(i) }, s.name)),
      el('button.lang', { onclick: () => this.languages(), 'aria-label': `Language: ${LANGUAGES[this.lang]}` }, LANGUAGES[this.lang]));
    const on = $('.on', this.chips);
    if (on) this.chips.scrollLeft = on.offsetLeft - (this.chips.clientWidth - on.offsetWidth) / 2;
  }

  pick(i) { this.shelf = i; this.field.value = ''; this.shelves(); this.fill(); }

  async languages() {
    const v = await ask({ title: 'Books in which language?', stack: true, actions: Object.entries(LANGUAGES).map(([k, name]) => ({ label: name, value: k, on: k === this.lang })) });
    if (!v) return;
    this.lang = v;
    this.shelves(); this.fill();
  }

  // ------------------------------------------------------------------ the list

  fill() {
    if (!this.catalog) return;
    const words = this.field.value.trim();
    this.root.classList.toggle('finding', !!words);
    const own = this.lang === 'en' || this.shelf > 0 || words;
    this.found = this.catalog.find({ words, lang: this.lang, shelf: words ? -1 : own ? this.shelf : -1 }); // the hundred most read are English
    // few or none: perhaps a name is spelled another way
    const meant = words && this.found.length < 5 ? this.catalog.meant(words, this.lang) : '';
    if (meant) { const had = new Set(this.found); this.found.push(...this.catalog.find({ words: meant, lang: this.lang }).filter(i => !had.has(i))); }
    this.at = 0;
    this.count();
    this.list.scrollTop = 0;
    this.covers.clear();
    this.list.replaceChildren();
    if (!this.found.length) this.list.append(el('p.note', {}, words ? `Nothing in ${LANGUAGES[this.lang]} called \u201c${words}\u201d. Only free books are here, nearly all of them older than ninety-five years.` : `No ${LANGUAGES[this.lang]} books on this shelf.`));
    this.more();
  }

  /** Which of them are on the shelf. One that was downloaded by hand can be told by its name. */
  count() { this.owned = new Map(this.lib.books.map(b => [(/^pg(\d+)(-(images|noimages|h)(-\d+|-new)?)?( ?\(\d+\)|-\d+)?\.epub$/.exec(b.info.name) || [])[1], b.id]));
  }
  recount() { if (!this.owned) return; const had = this.owned; this.count(); for (const id of this.owned.keys()) if (id && !had.has(id)) this.refresh(id); }

  more() {
    if (!this.found) return;
    while (this.at < this.found.length && this.list.scrollHeight - this.list.scrollTop < this.list.clientHeight * 2.5) {
      this.list.append(...this.found.slice(this.at, this.at + PAGE).map(i => this.row(this.catalog.book(i))));
      this.at += PAGE;
    }
  }

  row(b) {
    const pic = el('img', { alt: '', decoding: 'async', draggable: false });
    const node = el('div.pick', {}, el('div.pic', {}, el('span', {}, b.title), pic),
      el('div.what', {}, el('b', {}, b.title), el('small', {}, [b.by, b.tr && `translated by ${b.tr}`].filter(Boolean).join(', '))), el('button.get', {}));
    node.dataset.id = b.id;
    this.covers.watch(node, pic, b.id);
    this.button(node, b);
    return node;
  }

  /** The button beside a book: Add, how far along it is, or Open. */
  button(node, b) {
    const n = $('.get', node), here = this.owned.get(String(b.id)), part = this.coming.get(b.id);
    n.className = `get ${here ? 'line' : part !== undefined ? 'coming' : 'solid'}`;
    n.style.setProperty('--part', `${Math.round((part || 0) * 100)}%`);
    n.textContent = here ? 'Open' : part !== undefined ? (part > 0 ? `${Math.round(part * 100)}%` : 'Adding') : 'Add';
    n.setAttribute('aria-label', `${here ? 'Open' : part !== undefined ? 'Adding' : 'Add'} ${b.title}`);
    n.onclick = () => { if (here) return this.hooks.open(here); if (part === undefined) this.add(b); };
  }

  refresh(id) {
    const node = $(`.pick[data-id="${id}"]`, this.list);
    if (!node) return;
    const i = this.found.find(i => this.catalog.lines[i].startsWith(`${id}\t`));
    if (i !== undefined) this.button(node, this.catalog.book(i));
  }

  add(b) {
    this.coming.set(b.id, 0);
    this.titles = this.titles || new Map(); this.titles.set(b.id, b.title);
    this.refresh(b.id);
    native.fetchFree(b.id);
  }

  /** News about a book that is on its way. */
  async news(ev) {
    const { id } = ev;
    if (ev.stage === 'progress') { if (this.coming.has(id)) { this.coming.set(id, ev.part); this.refresh(id); } return; }
    if (ev.stage === 'aside') { this.coming.delete(id); this.refresh(id); return; } // it will come in like any other file
    const title = (this.titles && this.titles.get(id)) || 'The book';
    if (ev.stage === 'failed') {
      this.coming.delete(id); this.refresh(id);
      toast(`${title} wasn\u2019t added. ${why[ev.reason] || why.damaged}`, { ms: 6000 });
      return;
    }
    const good = await (this.line = (this.line || Promise.resolve()).then(() => this.hooks.arrived(ev.book)).catch(() => false)); // one after another
    this.coming.delete(id);
    if (good) { this.last = ev.book; if (this.owned) this.owned.set(String(id), ev.book); }
    this.refresh(id);
    if (good) toast(`${title} is on your shelf`, { ms: 2600 }); else toast(`${title} wasn\u2019t added. ${why.damaged}`, { ms: 6000 });
  }

  // ------------------------------------------------------------------ buttons

  key(name, repeat) {
    if (name === 'back') return void this.close();
    if (name === 'x') return void this.field.focus();
    if (name === 'y') return void this.languages();
    if (name === 'l1' || name === 'r1') { this.pick((this.shelf + (name === 'l1' ? SHELVES.length - 1 : 1)) % SHELVES.length); const b = $('.get', this.list); if (b) b.focus(); return; }
    if (name === 'l2' || name === 'r2') { this.list.scrollBy({ top: this.list.clientHeight * 0.85 * (name === 'l2' ? -1 : 1), behavior: 'smooth' }); return; }
    if (name === 'ok') return press();
    if (/^(up|down|left|right)$/.test(name)) { step(this.root, name); this.more(); }
  }
}
