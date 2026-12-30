// Where chapter one of a book begins, and the button that skips to it.
import { $ } from './util.js';
import { label } from './ui.js';

const ONES = 'one|first|erstes|erster|eins|premier|première|un|une|uno|una|primero|primer|primera|primo|prima|primeiro|um|een|eerste';
const TWOS = 'two|second|zweites|zweiter|zwei|deuxième|second|deux|dos|segundo|segunda|secondo|seconda|due|dois|twee|tweede';
const NUM = `\\d{1,3}|[ivx]{1,4}|${ONES}|${TWOS}`;
const one = new RegExp(`^(1|i|${ONES})$`), two = new RegExp(`^(2|ii|${TWOS})$`);
const LEAD = new RegExp(`^(?:([\\p{L}][\\p{L}.]*)\\s+)?(${NUM})(?![\\p{L}\\p{N}])(?!\\.\\d)[\\s.:)\\-]*(.*)$`, 'u'), TRAIL = new RegExp(`^(.*[^\\s\\d])\\s+(${NUM})$`, 'u');
const CHAPTER = /^(chapter|chap\.?|ch\.?|kapitel|chapitre|cap[ií]tulo|capitolo|hoofdstuk|letter|brief|lettre|carta|stave|canto|book|part|lecture|day|psalm)$/;
const PLATES = /^(fig(ure)?s?\.?|maps?|tables?|plates?|illustrations?|appendix|notes?|pages?|p\.|photos?|images?|box|exhibit|volume|vol\.?)$/;
/** What stands before the first chapter. */
const FRONT = new RegExp(`^((front |back )?cover|(half[- ]?|full )?title([- ]?page)?|copyright( .*)?|imprint|colophon|uncopyright|legal( .*)?|(the )?(dedication|epigraph|contents|foreword|preface|introduction|prologue|prelude|proem|preamble|acknowledge?ments?|frontispiece|chronology|timeline|abbreviations|collaborators|contributors|characters|maps?|illustrations?)\\b.*|table of contents|toc|list of .*|praise\\b.*|also (by|available)\\b.*|(other )?(books|titles|works) by .*|by the same author.*|about (the|this) .*|(a |an )?(brief |short )?(note|word|letter)s? (on|from|to|about) .*|(author|editor|translator|publisher|transcriber)[\\u2019']?s?[\\u2019']? .*|introductory\\b.*|how to use .*|dramatis personae|cast of characters|newsletter.*|start|welcome|(front|body|back) ?matter|(d[ée]dicace|couverture|page de titre|pr[ée]face|avant-propos|sommaire|titelseite|widmung|inhalt.*|vorwort|einleitung|impressum|portada|cubierta|cr[ée]ditos|dedicatoria|[íi]ndice|pr[óo]logo|introducci[óo]n))$`, 'iu');
const ESSAY = /^(the |an? )?(\p{L}+[\u2019']s?[\u2019']? )?(preface|foreword|introduct|prologue|acknowl|note|avant-propos|pr[ée]face|vorwort|einleitung|pr[óo]logo|introducc)/iu;
const BEGIN = /^(begin(ning)?|start|commencer|empezar|beginnen)\b.*(read|lecture|leer|lesen|lezen)?/i;

const plain = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, ' ').trim();
const letters = s => plain(s).replace(/[^\p{L}\p{N}]/gu, ''); // titles in contents lose a space now and then

/** The ways in which a heading can be numbered: [{form, first, second, rest, named}] */
function ways(text) {
  const t = plain(text), out = [], add = (form, n, rest, named) => { if (one.test(n) || two.test(n)) out.push({ form, first: one.test(n), rest, named }); };
  const a = LEAD.exec(t), b = TRAIL.exec(t);
  // "Chapter 1", "I. The Door", "First Letter"
  if (a && !(a[1] && PLATES.test(a[1]))) add(a[1] || (CHAPTER.test(a[3]) ? a[3] : '#'), a[2], CHAPTER.test(a[3]) ? '' : a[3], CHAPTER.test(a[1] || a[3]));
  // "Genesis 1"
  if (b && !PLATES.test(b[1].split(' ')[0])) add(`${b[1]} #`, b[2], '', CHAPTER.test(b[1]));
  return out;
}

/** Among a book's sections, the one that is its first chapter; or null. */
export function firstOf(toc, title = '', author = '') {
  const known = toc.map(t => ways(t.label)), same = [title, title.split(/[:;(]/)[0], author].map(letters).filter(Boolean);
  const front = t => { const p = plain(t.label).replace(/[.:]$/, ''); return FRONT.test(p) || same.includes(letters(p)) || /^\[.*\]$/.test(p) || (/\d/.test(p) && PLATES.test(p.split(' ')[0])); };
  // the parts of a preface may be numbered too; but what stands under the book's own title is the book
  let deep = Infinity;
  const inFront = toc.map(t => { if (t.depth <= deep) deep = Infinity; if (deep < Infinity) return true; const f = front(t); if (f && ESSAY.test(plain(t.label))) deep = t.depth; return f; });
  /** The first section numbered one that has a number two after it */
  const numbered = (from, to) => {
    for (let i = from; i < to; i++) for (const w of known[i]) {
      if (!w.first || (inFront[i] && !w.named)) continue;
      const next = n => { for (let j = n; j < toc.length && j < i + 400; j++) if (toc[j].depth === toc[i].depth) { const v = known[j].find(v => !v.first && v.form === w.form); if (v) return [j, v]; } return null; }, pair = next(i + 1);
      if (!pair) { if (w.named) return [i, to]; continue; }
      if (w.form === '#' && w.rest && w.rest.replace(/\d+/g, '#') === pair[1].rest.replace(/\d+/g, '#')) continue; // 1 Samuel, 2 Samuel
      if (/ #$/.test(w.form) && !w.named && !third(toc, pair[0], w.form)) continue; // World War I, World War II
      return [i, pair[0]];
    }
    return null;
  };
  let found = numbered(0, toc.length);
  if (found) {
    // Part One, and in it Chapter One
    for (let n = 0, inner; n < 4 && (inner = numbered(found[0] + 1, found[1])); n++) found = inner;
    return { at: toc[found[0]], sure: true };
  }
  const i = toc.findIndex((t, j) => !inFront[j] && !BEGIN.test(t.label));
  const at = i >= 0 ? toc[i] : toc.find(t => BEGIN.test(t.label));
  return at ? { at, sure: false } : null;
}
function third(toc, from, form) {
  const want = new RegExp(`^${form.slice(0, -2).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(3|iii|three|drei|trois|tres|tre)$`);
  return toc.slice(from + 1, from + 400).some(t => want.test(plain(t.label)));
}

/** A PDF can be anything. If its first section doesn't say that it is one, there have to be sections of some length. */
function bookish(book, at) {
  if (book.kind !== 'pdf') return true;
  const on = book.toc.filter(t => t.depth === at.depth).map(t => t.item), gaps = on.slice(1).map((v, i) => v - on[i]).sort((a, b) => a - b);
  return gaps.length > 2 && gaps[gaps.length >> 1] > 3;
}

/** In a book without contents, the heading of its first chapter is looked for in the text. @returns {u, at} or null */
async function search(book, token) {
  const HEAD = /^(chapter|chap\.|kapitel|chapitre|cap[ií]tulo|capitolo|hoofdstuk)\s/i, last = Math.min(book.strips, book.kind === 'pdf' ? 80 : 30);
  for (let u = 0; u < last; u++) {
    await token.quiet();
    if (token.over()) return undefined;
    const list = (await book.strip(u).catch(() => [])).filter(b => b.text.length < 110 && HEAD.test(b.text));
    if (list.length > 2) continue; // a list of chapters
    const b = list.find(b => ways(b.text).some(w => w.first && w.named) && !/[.\u2026]{2,}\s*\d+$/.test(b.text));
    if (b) return { u, at: b.at[0] };
  }
  return null;
}

/** The button: there for a moment when a book is opened, and with the menu, for as long as chapter one is still ahead. */
export class Skip {
  /** @param changed called when chapter one is ahead, and when it no longer is */
  constructor(reader, view, changed) {
    this.reader = reader; this.view = view; this.changed = changed;
    this.button = $('#r-skip', view);
    label(this.button, 'skip', 'Skip to chapter one');
    this.button.onclick = () => this.go();
    this.ahead = false;
  }

  /** A book has just been opened. */
  async opened() {
    const { reader } = this, { book, token, rec } = reader, over = () => token !== reader.token;
    this.forget();
    if (!book) return;
    const known = (rec.state || {}).begin;
    let place = null;
    for (let n = 0; n < 40 && book.kind === 'pdf' && !book.read; n++) { await new Promise(r => setTimeout(r, 50)); if (over()) return; } // its contents come in a little later
    const f = firstOf(book.toc, book.title, book.author);
    if (f && (f.sure || bookish(book, f.at))) place = book.tocPlace(f.at);
    else if (known && known.v === 1) place = known.u === undefined ? null : book.placeOfStrip(known.u, known.at);
    else {
      const got = await search(book, { over, quiet: () => reader.quiet() });
      if (over() || got === undefined) return;
      (rec.state = rec.state || {}).begin = got ? { v: 1, ...got } : { v: 1 };
      reader.saveSoon();
      place = got && book.placeOfStrip(got.u, got.at);
    }
    if (over() || !place) return;
    this.place = place;
    await this.look();
    if (!over() && this.ahead) this.linger();
  }

  forget() { this.place = null; this.to = null; this.set(false); clearTimeout(this.dim); this.button.classList.remove('up'); }

  /** Whether chapter one still lies ahead of the open pages. */
  async look() {
    const { reader, place } = this, { book, token } = reader;
    if (!place || !book || !reader.cur) return this.set(false);
    if (!this.to || this.geo !== reader.geo) {
      const { geo } = reader, to = await book.spreadAt(place).catch(() => null);
      if (token !== reader.token || geo !== reader.geo || place !== this.place) return;
      this.to = to; this.geo = geo;
    }
    this.set(!!this.to && reader.keyOf(this.to) !== reader.keyOf(reader.cur) && reader.compare(this.to, reader.cur) === 1);
  }

  set(on) {
    if (on === this.ahead) return;
    this.ahead = on;
    this.view.classList.toggle('ahead', on);
    this.changed();
  }

  /** Shows for a moment, and then leaves the page to itself. */
  linger(ms = 3500) {
    clearTimeout(this.dim);
    this.button.classList.add('up');
    this.dim = setTimeout(() => this.button.classList.remove('up'), ms);
  }

  go() { if (this.place) this.reader.goTo(this.place); }
}
