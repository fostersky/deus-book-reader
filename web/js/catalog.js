import { ROOT } from './where.js';
// The free library's list: some seventy thousand books of Project Gutenberg, the best known first.

const cat = re => shelf => re.test(shelf);
/** The shelves one can browse. on(shelves, subjects) tells which books belong there; free/list.mjs uses it to make the list. */
export const SHELVES = [
  { name: 'Popular' }, // the hundred most read
  { name: 'Classics', on: cat(/Category: Classics of Literature|Best Books Ever|Harvard Classics/) },
  { name: 'Adventure', on: cat(/Category: Adventure/) },
  { name: 'Mystery and crime', on: cat(/Category: Crime, Thrillers and Mystery|Detective Fiction/) },
  { name: 'Horror and ghosts', on: (s, a) => /\bHorror\b|Gothic Fiction/.test(s) || /Horror tales|Ghost stories|Vampires|Gothic fiction|Paranormal fiction|Haunted houses/i.test(a) },
  { name: 'Science fiction and fantasy', on: cat(/Category: Science-Fiction & Fantasy/) },
  { name: 'Westerns', on: (s, a) => /Western stories|Cowboys -- Fiction|Ranch life -- Fiction/i.test(a) },
  { name: 'Romance', on: cat(/Category: Romance/) },
  { name: 'Historical novels', on: cat(/Category: Historical Novels/) },
  { name: 'Short stories', on: cat(/Category: Short Stories/) },
  { name: 'Children', on: cat(/Category: Children & Young Adult Reading/) },
  { name: 'Humor', on: cat(/Category: Humour/) },
  { name: 'Poetry', on: cat(/Category: Poetry/) },
  { name: 'Plays', on: cat(/Category: Plays/) },
  { name: 'Myths and legends', on: cat(/Category: Mythology/) },
  { name: 'Philosophy', on: cat(/Category: Philosophy/) },
  { name: 'Religion', on: cat(/Category: Religion/) },
  { name: 'History', on: cat(/Category: History/) },
  { name: 'Lives', on: cat(/Category: Biographies/) },
  { name: 'Travel', on: cat(/Category: Travel/) },
  { name: 'Essays and letters', on: cat(/Category: Essays/) },
  { name: 'Science and nature', on: cat(/Category: Science -|Category: Nature/) },
  { name: 'Art and music', on: cat(/Category: (Art|Music|Architecture)/) },
];

/** Letters without case or accents, so that "bronte" finds Brontë. Keeps line breaks and tabs. */
const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/\u0153/g, 'oe').replace(/\u00e6/g, 'ae').replace(/\u00f8/g, 'o').replace(/\u0142/g, 'l').replace(/[\u2018\u2019']/g, '');
const letter = /[\p{L}\p{N}]/u;

export const LANGUAGES = { en: 'English', fr: 'French', fi: 'Finnish', de: 'German', nl: 'Dutch', it: 'Italian', es: 'Spanish', pt: 'Portuguese', hu: 'Hungarian', zh: 'Chinese', sv: 'Swedish', el: 'Greek', eo: 'Esperanto', la: 'Latin', ca: 'Catalan', da: 'Danish', tl: 'Tagalog', pl: 'Polish', no: 'Norwegian', ja: 'Japanese' };

/** How many letters have to be changed, added, dropped or swapped to turn one word into another; stops counting past most. */
function apart(a, b, most) {
  let two = [], one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
      least = Math.min(least, row[j]);
    }
    if (least > most) return least;
    two = one; one = row;
  }
  return one[b.length];
}

let kept = null;
export class Catalog {
  /** Reads the list that comes with the app. It takes a moment, so it is only done once. */
  static load() {
    kept = kept || (async () => {
      const r = await fetch(`${ROOT}app/free/list.gz`);
      if (!r.ok) throw new Error('no list');
      return new Catalog(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text());
    })().catch(e => { kept = null; throw e; });
    return kept;
  }

  constructor(text) {
    this.lines = text.split('\n');
    if (!this.lines[this.lines.length - 1]) this.lines.pop();
    this.names = null;
  }

  book(i) {
    const [id, lang, bits, title, by, tr] = this.lines[i].split('\t');
    return { id: +id, lang, bits: parseInt(bits, 36), title, by: by || '', tr: tr || '' };
  }

  /** @returns the places in the list of the books that fit, the best first. shelf is a number in SHELVES, or -1 for all. */
  find({ words = '', lang = 'en', shelf = -1 }) {
    const { lines } = this, out = [], terms = fold(words).split(/[^\p{L}\p{N}]+/u).filter(Boolean), bit = shelf >= 0 ? 1 << shelf : 0, whole = terms.join(' ');
    if (terms.length && !this.names) this.names = fold(lines.map(l => { let at = -1; for (let n = 0; n < 3; n++) at = l.indexOf('\t', at + 1); return l.slice(at + 1); }).join('\n')).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i], a = l.indexOf('\t'), b = l.indexOf('\t', a + 1);
      if (lang && l.slice(a + 1, b) !== lang) continue;
      if (bit && !(parseInt(l.slice(b + 1, l.indexOf('\t', b + 1)), 36) & bit)) continue;
      if (!terms.length) { out.push(i); continue; }
      const name = this.names[i];
      let at = i, fits = true;
      for (const t of terms) {
        let p = name.indexOf(t), best = 200000; // in the middle of a word
        if (p < 0) { fits = false; break; }
        for (; p >= 0 && best; p = name.indexOf(t, p + 1)) if (p === 0 || !letter.test(name[p - 1])) best = p + t.length >= name.length || !letter.test(name[p + t.length]) ? 0 : Math.min(best, 100000);
        at += best;
      }
      if (!fits) continue;
      const end = name.indexOf('\t'), title = (end < 0 ? name : name.slice(0, end)).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (title === whole || title === `the ${whole}` || title === `a ${whole}`) at -= 30000; else if (title.startsWith(`${whole} `) || title.startsWith(`the ${whole} `)) at -= 6000;
      out.push([at, i]);
    }
    return terms.length ? out.sort((a, b) => a[0] - b[0]).map(p => p[1]) : out;
  }

  /** The words as they may have been meant: each one that hardly occurs is swapped for the commonest that is spelled almost like it. */
  meant(words, lang) {
    if (!this.names) return '';
    if (this.wordsOf !== lang) {
      this.wordsOf = lang; this.count = new Map();
      this.names.forEach((n, i) => { if (!this.lines[i].includes(`\t${lang}\t`)) return; for (const w of n.match(/[\p{L}\p{N}]+/gu) || []) if (w.length > 3) this.count.set(w, (this.count.get(w) || 0) + 1); });
    }
    const terms = fold(words).split(/[^\p{L}\p{N}]+/u).filter(Boolean), like = terms.map(t => {
      const own = this.count.get(t) || 0, far = t.length < 8 ? 1 : 2, near = [];
      if (t.length < 4) return { near, rare: false };
      for (const [w, n] of this.count) if (w !== t && Math.abs(w.length - t.length) <= far && (w[0] === t[0] || w[1] === t[1]) && apart(w, t, far) <= far) near.push([n, w]);
      return { near: near.sort((a, b) => b[0] - a[0]).slice(0, 5), rare: t.length > 4 && own <= 20 && near.length && near[0][0] > own * 4 };
    });
    const out = terms.map((t, i) => like[i].rare ? like[i].near[0][1] : t), fits = w => this.find({ words: w.join(' '), lang }).length;
    if (out.some((w, i) => w !== terms[i]) && fits(out)) return out.join(' ');
    // words that all exist, but not together: "Edgar Allen Poe"
    if (!fits(terms)) for (let i = 0; i < terms.length; i++) for (const [, w] of like[i].near) { const now = terms.map((t, j) => j === i ? w : t); if (fits(now)) return now.join(' '); }
    return '';
  }
}
