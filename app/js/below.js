import { native } from './native.js';
import { lookOf, settings } from './settings.js';
import { PAPERS } from './tone.js';
import { spent } from './clock.js';
import { bookURL } from './where.js';

/** Where the reader stands: page numbers, the chapter, and how far through. */
export function whereabouts(reader) {
  const b = reader.book, sp = reader.cur;
  const no = ref => ref && ref.k === 'page' ? b.pageNumber(ref) : 0;
  const left = no(sp.left), right = no(sp.right);
  return {
    left, right, last: right || left, total: b.total || 0, through: b.progress(sp),
    cover: !!(sp.right && sp.right.k === 'cover'),
    section: reader.here,
  };
}

/** Decides what the bottom screen shows while Deus is on the top one: the open book, or else just the shelf. */
export class Below {
  constructor(lib, reader, listening, skip) { this.lib = lib; this.reader = reader; this.listening = listening; this.skip = skip; this.open = false; this.possible = false; this.up = false; }

  /** While the bottom screen shows the book, the buttons for listening are there and leave the page alone. */
  live() { this.reader.el.classList.toggle('lowered', !!(settings.lower && this.possible && this.open && (this.up || !native.real))); }

  update() {
    this.live();
    clearTimeout(this.soon);
    this.soon = setTimeout(() => {
      const say = settings.lower && this.possible ? JSON.stringify(this.open && this.reader.rec ? this.book() : this.shelf()) : '';
      if (say === this.said) return;
      this.said = say;
      native.lower(say);
    }, 30);
  }

  shelf() {
    const { books, current } = this.lib;
    return { view: 'shelf', at: current ? current.id : '', books: books.map(b => ({ id: b.id, title: b.meta.title, cover: bookURL(b.id, `cover?v=${b.cover}`), part: b.state.progress || 0 })) };
  }

  book() {
    const r = this.reader, { rec } = r, m = rec.meta || {};
    const scene = { view: 'book', id: rec.id, cover: bookURL(rec.id, `cover?v=${rec.cover}`), title: m.title || '', author: m.author || '', night: !!(PAPERS[lookOf(rec).paper] || {}).dark, facts: null };
    if (!r.isOpen || !r.book || !r.cur) return scene; // still opening
    const w = whereabouts(r), c = r.clock;
    const pages = n => `${n} page${n === 1 ? '' : 's'}`;
    const page = w.cover ? { big: 'Cover', small: w.total ? pages(w.total) : '' }
      : w.last ? { big: w.left && w.right ? `${w.left}\u200A\u2013\u200A${w.right}` : String(w.last), small: w.total ? `of ${pages(w.total)}` : 'counting the pages' }
        : { big: `${Math.round(w.through * 100)}%`, small: 'through, counting the pages' };
    page.part = w.cover ? 0 : w.through;
    const again = c.sitting + 60 < c.total;
    const time = { big: spent(c.total), small: !c.running ? 'Paused until you turn a page' : again ? `read so far, ${spent(c.sitting).toLowerCase().replace(/ /g, '\u00A0')} this sitting` : 'reading so far' };
    const s = w.section, end = s ? r.book.tocEnd(s) : 0, more = end - w.last;
    const chapter = s && s.label ? { big: s.label, small: !end || !w.last || more < 0 ? '' : more ? `${pages(more)} left in this chapter` : 'last page of this chapter' } : null;
    scene.facts = { page, time, chapter };
    scene.listen = this.listening.scene;
    scene.skip = this.skip.ahead;
    return scene;
  }
}
