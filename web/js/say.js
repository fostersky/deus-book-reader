// How English is said: from text to the sounds Deus's own voice knows.
// The dictionaries and the rules around them come from misaki, by hexgrad and others (Apache License 2.0).
import { Tagger } from './tagger.js';
import { Guesser } from './guesser.js';
import { cardinal, ordinal, year, roman } from './numbers.js';
import { ROOT } from './where.js';

const PRIMARY = 'ˈ', SECONDARY = 'ˌ';
const VOWELS = new Set('AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻ'), CONSONANTS = new Set('bdfhjklmnpstvwzðŋɡɹɾʃʒʤʧθ');
const DIPHTHONGS = new Set('AIOQWYʤʧ'), TAUS = new Set('AIOWYiuæɑəɛɪɹʊʌ');
const PUNCT = new Set(';:,.!?—…"“”'), PAUSES = new Set(';:,.!?—…'), JUNK = new Set("',-._‘’/");
const CURRENCY = { $: ['dollar', 'cent'], '£': ['pound', 'pence'], '€': ['euro', 'cent'] };
const SYMBOLS = { '%': 'percent', '&': 'and', '+': 'plus', '@': 'at', '=': 'equals', '°': 'degrees', '§': 'section', '×': 'times' };
const PLAIN = /^[A-Za-z']+$/;
const lower = w => w === w.toLowerCase(), upper = w => w === w.toUpperCase();
const cap = w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const has = (s, set) => { for (const c of s) if (set.has(c)) return true; return false; };

/** What a shortened word stands for. A second entry is used in front of a name, a third in front of a number. */
const SHORT = {
  'mr.': 'Mr', 'mrs.': 'Mrs', 'ms.': 'Ms', 'messrs.': 'messers', 'dr.': 'doctor', 'st.': 'saint', 'prof.': 'professor', 'rev.': 'reverend', 'hon.': 'honorable',
  'capt.': 'captain', 'col.': 'colonel', 'gen.': 'general', 'lieut.': 'lieutenant', 'lt.': 'lieutenant', 'sgt.': 'sergeant', 'maj.': 'major', 'gov.': 'governor', 'sen.': 'senator', 'pres.': 'president',
  'esq.': 'esquire', 'jr.': 'junior', 'sr.': 'senior', 'jun.': 'junior', 'etc.': 'etc', '&c.': 'etc', '&c': 'etc', 'vs.': 'versus', 'viz.': 'namely', 'vol.': 'volume', 'vols.': 'volumes',
  'ch.': 'chapter', 'chap.': 'chapter', 'fig.': 'figure', 'mt.': 'mount', 'ft.': 'feet', 'lbs.': 'pounds', 'lb.': 'pound', 'oz.': 'ounces', 'dept.': 'department', 'bros.': 'brothers', 'inc.': 'incorporated', 'ltd.': 'limited',
  'jan.': 'january', 'feb.': 'february', 'aug.': 'august', 'sept.': 'september', 'oct.': 'october', 'nov.': 'november', 'dec.': 'december',
};
const HEADED = /^(chapter|book|part|volume|vol\.|act|scene|canto|section|letter|stave|psalm|no\.|number|article|appendix|lecture)$/i;
const PARTS = { 2: 'half', 4: 'quarter' };
const NUMBERED = { 'no.': 'number', 'nos.': 'numbers', 'p.': 'page', 'pp.': 'pages', 'art.': 'article', 'sec.': 'section', 'bk.': 'book', 'v.': 'verse' };

// -------------------------------------------------------------------- stress

function restress(ps) {
  const at = [...ps].map((c, i) => [i, c]);
  at.forEach(([i, c], n) => { if (c === PRIMARY || c === SECONDARY) { const v = at.findIndex(([, d], j) => j >= n && VOWELS.has(d)); if (v >= 0) at[n] = [v - 0.5, c]; else at[n] = [i, c]; } });
  return at.sort((a, b) => a[0] - b[0]).map(p => p[1]).join('');
}
export function stressed(ps, s) {
  if (s === null || s === undefined || !ps) return ps;
  const first = ps.includes(PRIMARY), second = ps.includes(SECONDARY);
  if (s < -1) return ps.replaceAll(PRIMARY, '').replaceAll(SECONDARY, '');
  if (s === -1 || ((s === 0 || s === -0.5) && first)) return ps.replaceAll(SECONDARY, '').replaceAll(PRIMARY, SECONDARY);
  if ((s === 0 || s === 0.5 || s === 1) && !first && !second) return has(ps, VOWELS) ? restress(SECONDARY + ps) : ps;
  if (s >= 1 && !first && second) return ps.replaceAll(SECONDARY, PRIMARY);
  if (s > 1 && !first && !second) return has(ps, VOWELS) ? restress(PRIMARY + ps) : ps;
  return ps;
}

// -------------------------------------------------------------------- the dictionary

/** Lines of "word<tab>sounds", in order, searched by halving: a hundred thousand words in one piece of text. */
class Words {
  constructor(text) {
    this.text = text;
    const at = [0];
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) at.push(i + 1);
    this.at = Uint32Array.from(at);
  }
  exact(w) {
    let lo = 0, hi = this.at.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1, from = this.at[m], tab = this.text.indexOf('\t', from), k = this.text.slice(from, tab);
      if (k === w) { const end = this.text.indexOf('\n', tab); return this.text.slice(tab + 1, end < 0 ? undefined : end); }
      if (k < w) lo = m + 1; else hi = m - 1;
    }
    return null;
  }
  /** Also finds "The" under "the", and "paris" under "Paris". */
  get(w) {
    const e = this.exact(w);
    if (e !== null || w.length < 2) return e;
    const l = w.toLowerCase(), c = cap(w);
    if (w === c && l !== w) return this.exact(l);
    if (w === l && c !== w) return this.exact(c);
    return null;
  }
}

const parent = t => !t ? t : t.startsWith('VB') ? 'VERB' : t.startsWith('NN') ? 'NOUN' : t.startsWith('RB') ? 'ADV' : t.startsWith('JJ') ? 'ADJ' : t;

class Lexicon {
  constructor(text, british) {
    const cut = text.indexOf('\n\n');
    this.gold = new Words(text.slice(0, cut)); this.silver = new Words(text.slice(cut + 2));
    this.british = british;
  }
  pick(entry, tag, ctx) {
    if (entry === null || !entry.includes('=')) return entry;
    const of = {};
    for (const p of entry.split('|')) { const i = p.indexOf('='); of[p.slice(0, i)] = p.slice(i + 1) || null; }
    if (ctx && ctx.vowel === null && 'None' in of) return of.None;
    if (tag in of) return of[tag];
    const p = parent(tag);
    return p in of ? of[p] : of.DEFAULT;
  }
  /** Letter by letter: BBC, or J. R. R. */
  spelled(word) {
    let ps = '';
    for (const c of word) { if (!/\p{L}/u.test(c)) continue; const s = this.gold.exact(c.toUpperCase()); if (s === null) return null; ps += s; }
    ps = stressed(ps, 0);
    const i = ps.lastIndexOf(SECONDARY);
    return i < 0 ? ps : ps.slice(0, i) + PRIMARY + ps.slice(i + 1);
  }
  known(word) {
    if (this.gold.get(word) !== null || SYMBOLS[word] || this.silver.get(word) !== null) return true;
    if (!/^[A-Za-z']+$/.test(word) || word.includes("'")) return false;
    if (word.length === 1) return true;
    if (upper(word) && this.gold.get(word.toLowerCase()) !== null) return true;
    return upper(word.slice(1));
  }
  lookup(word, tag, stress, ctx) {
    let name = null, e = this.gold.get(word);
    if (upper(word) && e === null) { word = word.toLowerCase(); name = tag === 'NNP'; e = this.gold.get(word); }
    if (e === null && !name) e = this.silver.get(word);
    const ps = this.pick(e, tag, ctx);
    if (ps === null || (name && !ps.includes(PRIMARY))) { const s = this.spelled(word); if (s !== null) return s; }
    return ps === null ? null : stressed(ps, stress);
  }
  special(word, tag, stress, ctx) {
    if (SYMBOLS[word]) return this.lookup(SYMBOLS[word], null, null, ctx);
    if (/^[^.].*\../.test(word) && /^[A-Za-z.]+$/.test(word) && Math.max(...word.split('.').map(p => p.length)) < 3) return this.spelled(word);
    const l = word.toLowerCase();
    switch (l) {
      case 'a': if (word === 'a' || tag === 'DT') return 'ɐ'; break;
      case 'am':
        if (/^NN/.test(tag)) return this.spelled(word);
        return ctx.vowel === null || word !== 'am' || stress > 0 ? this.pick(this.gold.exact('am'), null, null) : 'ɐm';
      case 'an': return word === 'AN' && /^NN/.test(tag) ? this.spelled(word) : 'ɐn';
      case 'i': if (word === 'I' && tag === 'PRP') return `${SECONDARY}I`; break;
      case 'by': if (parent(tag) === 'ADV') return 'bˈI'; break;
      case 'to': if (word !== 'TO' || tag === 'TO' || tag === 'IN') return ctx.vowel === null ? this.gold.exact('to') : ctx.vowel ? 'tʊ' : 'tə'; break;
      case 'the': if (word !== 'THE' || tag === 'DT') return ctx.vowel ? 'ði' : 'ðə'; break;
      case 'used': { const e = this.gold.exact('used'); return this.pick(e, (tag === 'VBD' || tag === 'JJ') && ctx.to ? 'VBD' : 'DEFAULT', null); }
    }
    return null;
  }
  s(stem) {
    if (!stem) return null;
    const z = stem.slice(-1);
    return stem + ('ptkfθ'.includes(z) ? 's' : 'szʃʒʧʤ'.includes(z) ? `${this.british ? 'ɪ' : 'ᵻ'}z` : 'z');
  }
  ed(stem) {
    if (!stem) return null;
    const z = stem.slice(-1), i = this.british ? 'ɪ' : 'ᵻ';
    if ('pkfθʃsʧ'.includes(z)) return stem + 't';
    if (z === 'd') return stem + i + 'd';
    if (z !== 't') return stem + 'd';
    if (this.british || stem.length < 2) return stem + 'ɪd';
    return TAUS.has(stem.slice(-2, -1)) ? `${stem.slice(0, -1)}ɾᵻd` : stem + 'ᵻd';
  }
  ing(stem) {
    if (!stem) return null;
    if (this.british) { if ('əː'.includes(stem.slice(-1))) return null; } else if (stem.length > 1 && stem.endsWith('t') && TAUS.has(stem.slice(-2, -1))) return `${stem.slice(0, -1)}ɾɪŋ`;
    return stem + 'ɪŋ';
  }
  /** A form the dictionary leaves out, made from the word it belongs to. */
  derived(word, tag, stress, ctx) {
    const from = (stem, how, s = stress) => { const ps = this.lookup(stem, tag, s, ctx); return ps && this[how](ps); };
    let n = word.length, ps = null;
    if (n > 2 && /s$/.test(word) && !/ss$/.test(word) && this.known(word.slice(0, -1))) ps = from(word.slice(0, -1), 's');
    else if ((/'s$/.test(word) || (n > 4 && /es$/.test(word))) && this.known(word.slice(0, -2))) ps = from(word.slice(0, -2), 's');
    else if (n > 4 && /ies$/.test(word) && this.known(`${word.slice(0, -3)}y`)) ps = from(`${word.slice(0, -3)}y`, 's');
    if (ps) return ps;
    if (/[^d]d$/.test(word) && this.known(word.slice(0, -1))) ps = from(word.slice(0, -1), 'ed');
    else if (/[^e]ed$/.test(word) && this.known(word.slice(0, -2))) ps = from(word.slice(0, -2), 'ed');
    if (ps) return ps;
    const s = stress === null ? 0.5 : stress;
    if (/ing$/.test(word)) {
      if (this.known(word.slice(0, -3))) ps = from(word.slice(0, -3), 'ing', s);
      else if (this.known(`${word.slice(0, -3)}e`)) ps = from(`${word.slice(0, -3)}e`, 'ing', s);
      else if (/([bcdgklmnprstvxz])\1ing$|cking$/.test(word) && this.known(word.slice(0, -4))) ps = from(word.slice(0, -4), 'ing', s);
    }
    return ps;
  }
  word(word, tag, stress, ctx) {
    const ps = this.special(word, tag, stress, ctx);
    if (ps !== null) return ps;
    if (this.known(word)) return this.lookup(word, tag, stress, ctx);
    if (/s'$/.test(word) && this.known(`${word.slice(0, -2)}'s`)) return this.lookup(`${word.slice(0, -2)}'s`, tag, stress, ctx);
    if (/'$/.test(word) && this.known(word.slice(0, -1))) return this.lookup(word.slice(0, -1), tag, stress, ctx);
    return this.derived(word, tag, stress, ctx);
  }
  /** Several plain words, one after another. */
  phrase(words) { return words.split(/[^a-z']+/).filter(w => w && w !== 'and').map(w => this.lookup(w, null, w === 'point' ? -2 : null, null) || '').filter(Boolean).join(' '); }

  number(word, head, currency) {
    const m = /^(-?)([\d,.]*\d)([a-z']*)$/.exec(word);
    if (!m) return null;
    const [, minus, raw, suffix] = m, n = raw.replace(/,/g, '');
    let said;
    if (!head && !n.includes('.')) {
      said = n[0] === '0' || n.length > 3 ? [...n].map(d => cardinal(+d)).join(' ')
        : n.length === 3 && !n.endsWith('00') ? `${cardinal(+n[0])} ${n[1] === '0' ? 'oh ' + cardinal(+n[2]) : cardinal(+n.slice(1))}` : cardinal(+n);
    } else if ((n.match(/\./g) || []).length > 1 || !head) said = n.split('.').filter(Boolean).map(p => p[0] === '0' || (p.length !== 2 && /[1-9]/.test(p.slice(1))) ? [...p].map(d => cardinal(+d)).join(' ') : cardinal(+p)).join(' point ');
    else if (currency && (!n.includes('.') || n.split('.')[1].length < 3)) {
      const [whole, part] = n.split('.').map(Number), [big, small] = CURRENCY[currency];
      const a = whole || !part ? `${cardinal(whole)} ${big}${whole === 1 ? '' : 's'}` : '', b = part ? `${cardinal(part)} ${small}${part === 1 || small === 'pence' ? '' : 's'}` : '';
      said = a && b ? `${a} ${b}` : a || b;
    } else if (/^\d+$/.test(raw) && /^(st|nd|rd|th|d)$/.test(suffix)) said = ordinal(+raw);
    else if (/^\d{4}$/.test(raw) && !minus) said = year(+raw);
    else said = n.length > 15 ? [...n].map(d => d === '.' ? 'point' : cardinal(+d)).join(' ') : cardinal(+n, n);
    let ps = this.phrase(said);
    if (!ps) return null;
    this.heard = `${minus ? 'minus ' : ''}${/^'?s$/.test(suffix) ? said.replace(/y$/, 'ie').replace(/x$/, 'xe') + 's' : said}`; // the 1880s are the eighteen eighties
    if (minus) ps = `${this.lookup('minus', null, null, null)} ${ps}`;
    return suffix === 's' || suffix === "'s" ? this.s(ps) : suffix === "'d" || suffix === 'ed' ? this.ed(ps) : suffix === 'ing' ? this.ing(ps) : ps;
  }

  /** The sounds of one piece of text, or null when it is in no dictionary. */
  say(text, tag, ctx, head, currency) {
    const word = text.replace(/[‘’]/g, "'").normalize('NFKC');
    if (/\d/.test(word) && /^-?[\d,.]*\d(st|nd|rd|th|d|s|'s|ed|'d|ing)?$/.test(word)) return this.number(word, head, currency);
    const stress = lower(word) ? null : upper(word) ? 2 : 0.5;
    let ps = this.word(word, tag, stress, ctx);
    if (ps !== null) return ps;
    if (!PLAIN.test(word)) return null;
    if (!lower(word) && (upper(word) || lower(word.slice(1)))) ps = this.word(word.toLowerCase(), tag, stress, ctx);
    return ps;
  }
}

// -------------------------------------------------------------------- text into pieces

const PIECES = /^['‘’]+|\p{Lu}(?=\p{Lu}\p{Ll})|(?:^-)?(?:\d?[,.]?\d)+|[-_]+|['‘’]{2,}|\p{L}*?(?:['‘’]\p{L})*?\p{Ll}(?=\p{Lu})|\p{L}+(?:['‘’]\p{L})*|[^-_\p{L}'‘’\d]|['‘’]+$/gu;
const OPEN = /^["“”„«»‹›(\[{<*_~]+|^['‘’](?=["“”(])/, SHUT = /["“”«»‹›)\]}>*_~`;:,.!?…—–]$/;
const LEAD = /^['‘’`](?=\S)/;

/** Splits text the way the tagger learned to read it. Each piece knows where it came from and what follows it. */
export function pieces(text) {
  const out = [];
  const put = (from, to) => { if (to > from) out.push({ from, to, t: text.slice(from, to), gap: false }); };
  for (const m of text.matchAll(/\S+/g)) {
    // dashes stand between words without any space
    let at = m.index;
    for (const part of m[0].split(/(—+|--+|\.\.\.+|…|⁠|(?<=\p{L})\/(?=\p{L}))/u)) {
      if (part) cutWord(text, at, at + part.length, put);
      at += part.length;
    }
    if (out.length) out[out.length - 1].gap = true;
  }
  return out;
}
function cutWord(text, from, to, put) {
  const w = text.slice(from, to);
  if (/^(—+|--+|\.\.\.+|…|\/)$/.test(w)) return put(from, to);
  let a = from, b = to;
  const tail = [];
  for (let m; (m = OPEN.exec(text.slice(a, b)));) { for (let k = 0; k < m[0].length; k++) put(a + k, a + k + 1); a += m[0].length; }
  // an opening single quote, unless it stands for a letter left out, as in ’tis
  if (/^['‘’]n['’]$/i.test(text.slice(a, b))) return put(a, b);
  if (LEAD.test(text.slice(a, b)) && !/^['‘’](?:(tis|twas|twere|twill|twould|em|til|bout|cause|round|neath|gainst|ere|n|d|s)\b|\d)/i.test(text.slice(a, b))) { put(a, a + 1); a++; }
  for (;;) {
    const s = text.slice(a, b);
    if (s.length < 2) break;
    const l = s.toLowerCase();
    if (SHORT[l] || NUMBERED[l] || /^(\p{L}\.)+$/u.test(s) || l === 'a.m.' || l === 'p.m.') break;
    if (!SHUT.test(s) && !(/['‘’]$/.test(s) && !/s['‘’]$/i.test(s))) break;
    tail.push([b - 1, b]); b--;
  }
  const core = text.slice(a, b), n = /^(.+?)(n['’]t|['’](?:s|ll|re|ve|d|m))$/i.exec(core);
  if (n && !/^(ca|wo|sha|ai)$/i.test(n[1])) { put(a, a + n[1].length); put(a + n[1].length, b); } else if (n) { put(a, a + n[1].length); put(a + n[1].length, b); } else if (/\p{L}-\p{L}/u.test(core)) {
    let p = a;
    for (const part of core.split(/(-)/)) { put(p, p + part.length); p += part.length; }
  } else if (/^[$£€]\d/.test(core)) { put(a, a + 1); put(a + 1, b); } else if (/\d%$/.test(core)) { put(a, b - 1); put(b - 1, b); } else put(a, b);
  for (const [x, y] of tail.reverse()) put(x, y);
}

// -------------------------------------------------------------------- the whole of it

const TAG = { '"': '"', '“': '"', '”': '"', '(': '(', ')': '(', '[': '(', ']': '(', ',': ',', '.': '.', '!': '.', '?': '.', ':': ':', ';': ':', '—': ':', '–': ':', '…': ':', '-': ':' };

export class English {
  /** @param land 'us' or 'gb' */
  static async load(land = 'us') {
    const [words, tagger, guesser] = await Promise.all([fetch(`${ROOT}app/voice/${land}.txt`).then(r => r.text()), Tagger.load(), Guesser.load()]);
    const e = new English();
    e.land = land; e.lexicon = new Lexicon(words, land === 'gb'); e.tagger = tagger; e.guesser = guesser; e.guessed = new Map();
    return e;
  }

  /** A word that is in no dictionary: most often somebody's name. */
  guess(word) {
    const w = word.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[‘’]/g, "'").replace(/ß/g, 'ss').replace(/æ/gi, 'e').replace(/œ/gi, 'e').replace(/[^A-Za-z']/g, '');
    if (!w) return '';
    const key = w + this.land;
    if (!this.guessed.has(key)) this.guessed.set(key, (w !== word && this.lexicon.say(w, 'NN', { vowel: null, to: false }, true)) || this.guesser.say(w, this.land === 'gb')); // café is in there as cafe
    return this.guessed.get(key);
  }

  /**
   * @returns a list of {from, to, say}: which part of the text it is, and its sounds. What stands between two words
   * (a space, a comma) belongs to neither, and comes as an entry without from and to. Where the words that are said
   * aren't those that are written, as with a number, they are there too: {from, to, say, as}.
   */
  say(text) {
    const lex = this.lexicon, toks = pieces(text).flatMap((t, i, all) => {
      if (!/^[IVXLC]\.$/.test(t.t) || !i || !HEADED.test(all[i - 1].t)) return [t]; // "Chapter I." has a full stop after a number
      return [{ ...t, to: t.to - 1, t: t.t[0], gap: false }, { ...t, from: t.to - 1, t: '.' }];
    });
    const tags = this.tagger.tag(toks.map(t => t.t));
    toks.forEach((t, i) => { t.tag = tags[i]; });

    // what is written short, and numbers in Roman letters
    toks.forEach((t, i) => {
      const l = t.t.toLowerCase().replace(/[‘’]/g, "'"), next = toks[i + 1], prev = toks[i - 1], two = /^(\d{1,2})([:/])(\d{1,2})$/.exec(t.t);
      if (two && two[2] === ':' && two[3].length === 2 && +two[3] < 60) t.as = `${cardinal(+two[1])}${+two[3] ? ` ${+two[3] < 10 ? 'oh ' : ''}${cardinal(+two[3])}` : ''}`;
      else if (two && two[2] === '/' && +two[1] < +two[3] && two[3] > 1) t.as = `${cardinal(+two[1])} ${PARTS[+two[3]] || ordinal(+two[3])}${+two[1] > 1 ? 's' : ''}`;
      else if (l === "'n'") t.as = 'and';
      if (t.as) return;
      if (NUMBERED[l] && next && /^\d|^[IVXLC]{2,}$/.test(next.t)) t.as = NUMBERED[l];
      else if (l === 'st.' && prev && /^[A-Z]/.test(prev.t) && !(next && /^[A-Z]/.test(next.t))) t.as = 'street';
      else if (SHORT[l]) t.as = SHORT[l];
      else if (/^[IVXLCDM]+$/.test(t.t)) {
        const n = roman(t.t), alone = toks.every((u, j) => j === i || TAG[u.t]), after = prev && HEADED.test(prev.t);
        const king = prev && t.t !== 'I' && /^[A-Z][a-z]+$/.test(prev.t) && /^(Henry|Louis|Charles|James|George|William|Edward|Richard|Pius|John|Paul|Leo|Gregory|Benedict|Innocent|Clement|Urban|Alexander|Philip|Francis|Frederick|Napoleon|Ferdinand|Peter|Ivan|Nicholas|Elizabeth|Mary|Catherine|Robert|David|Otto|Boniface|Sixtus|Julius|Celestine|Adrian|Martin|Eugene|Victor|Stephen|Christian|Gustavus|Ptolemy|Xerxes|Darius)$/.test(prev.t);
        const ends = !next || TAG[next.t], heading = after && /^[A-Z]/.test(prev.t) && ends;
        if (n && king) t.as = `the ${ordinal(n)}`;
        else if (n && n < 400 && (t.t === 'I' ? heading || (alone && toks.length < 3) : after || alone)) t.as = cardinal(n); // "the letter I wrote" has no number in it
        else if (n && t.t.length > 1 && lex.gold.exact(t.t) === null && lex.gold.exact(l) === null) t.as = cardinal(n);
      }
    });

    // pieces that touch are said as one word where the dictionary has it
    const units = [];
    let money = null;
    toks.forEach((t, i) => {
      const letters = /^(\p{L}\.)+$/u.test(t.t) && !t.as; // initials, whose dots are no pauses
      const parts = t.as || letters || TAG[t.t] ? [{ t: t.t, from: t.from, to: t.to }] : [...t.t.matchAll(PIECES)].map(m => ({ t: m[0], from: t.from + m.index, to: t.from + m.index + m[0].length }));
      parts.forEach((p, j) => {
        const u = { ...p, tag: t.tag, gap: j === parts.length - 1 && t.gap, as: t.as || null, say: null, head: true };
        if (letters) u.say = lex.spelled(p.t) || '';
        else if (p.t === '`') u.say = '“';
        else if (/^['‘’]$/.test(p.t) && parts.length === 1) u.say = t.gap || !toks[i + 1] || !/^[\p{L}\p{N}]/u.test(toks[i + 1].t) ? '”' : '“'; // speech between single quotation marks
        else if (CURRENCY[p.t]) { money = p.t; u.say = ''; } else if (TAG[p.t] !== undefined && !t.as) {
          u.say = p.t === '-' ? (t.gap || !units.length ? '—' : null) : p.t === '–' ? '—' : p.t === '[' ? '(' : p.t === ']' ? ')' : /[()]/.test(p.t) ? p.t : p.t === '"' ? this.quote(units, t.gap || i === toks.length - 1) : p.t === '.' && !t.gap && toks[i + 1] && /^[,;:]$/.test(toks[i + 1].t) ? '' : p.t;
          if (/^\.\.+$/.test(p.t)) u.say = '…';
        } else if (/^(—+|--+)$/.test(p.t)) u.say = '—';
        else if (/^\.\.+$/.test(p.t)) u.say = '…';
        else if (/^[«»„‹›]$/.test(p.t)) u.say = /[«„‹]/.test(p.t) ? '“' : '”';
        else if (/^[^\p{L}\p{N}]$/u.test(p.t) && !SYMBOLS[p.t] && !JUNK.has(p.t)) u.say = '';
        else if (money && /^\d/.test(p.t)) { u.money = money; money = null; } else money = null;
        if (u.as) { u.words = u.as; }
        const last = units[units.length - 1];
        const group = last && Array.isArray(last) ? last : null;
        if (u.say === null && !u.as && group && !group[group.length - 1].gap) { u.head = false; group.push(u); } else units.push(u.say !== null || u.as || u.gap ? u : [u]);
      });
    });

    // from the end backwards, because "the" and "to" depend on the sound that follows
    let ctx = { vowel: null, to: false };
    const note = (ps, text) => {
      for (const c of ps || '') { if (PAUSES.has(c)) { ctx = { vowel: null, to: false }; return; } if (VOWELS.has(c) || CONSONANTS.has(c)) { ctx = { vowel: VOWELS.has(c), to: /^to$/i.test(text) }; return; } }
      ctx = { vowel: ctx.vowel, to: /^to$/i.test(text) };
    };
    for (let i = units.length - 1; i >= 0; i--) {
      const u = units[i];
      if (!Array.isArray(u)) {
        if (u.say === null && u.words) u.say = u.words.split(' ').map((w, k) => lex.say(k || /^[a-z]/.test(u.t) ? w : cap(w), 'NN', { vowel: null, to: false }, true) || this.guess(w)).join(' ');
        else if (u.say === null) { lex.heard = ''; u.say = lex.say(u.t, u.tag, ctx, u.head, u.money); u.heard = lex.heard || SYMBOLS[u.t]; if (u.say === null) u.say = JUNK.has(u.t) ? '' : this.guess(u.t); }
        note(u.say, u.t);
        continue;
      }
      let l = 0, r = u.length, whole = false;
      while (l < r) {
        const part = u.slice(l, r), t = part.some(p => p.say !== null) ? null : part.map(p => p.t).join('');
        const tag = part.reduce((a, b) => weight(b.t) > weight(a.t) ? b : a).tag;
        lex.heard = '';
        const ps = t === null ? null : lex.say(t, tag, ctx, u[l].head, u[l].money);
        if (ps !== null) { part.forEach((p, k) => { p.say = k ? '' : ps; if (lex.heard) { p.heard = k ? '' : lex.heard; p.gone = k > 0; } else if (part.length === 1 && SYMBOLS[p.t]) p.heard = SYMBOLS[p.t]; }); note(ps, t); r = l; l = 0; } else if (l + 1 < r) l++; else {
          r--;
          if (u[r].say === null) { if ([...u[r].t].every(c => JUNK.has(c))) u[r].say = ''; else { whole = true; break; } }
          l = 0;
        }
      }
      if (whole) this.unknown(u); else soften(u);
      note(u.map(p => p.say).join(''), u[0].t);
    }

    const out = [];
    for (const v of units) {
      const u = [].concat(v), a = u[0], z = u[u.length - 1], say = u.map(p => `${p.space ? ' ' : ''}${p.say || ''}`).join('').trim(), as = u.some(p => p.words || p.heard) && u.filter(p => !p.gone).map(p => `${p.space ? ' ' : ''}${p.words || p.heard || p.t}`).join('').trim();
      if (u.some(p => /[\p{L}\p{N}]/u.test(p.t) || SYMBOLS[p.t])) out.push(as ? { from: a.from, to: z.to, say, as } : { from: a.from, to: z.to, say }); else if (say) out.push({ say });
      if (z.gap && out.length) out.push({ say: ' ' });
    }
    while (out.length && out[out.length - 1].say === ' ') out.pop();
    return out;
  }

  /** Whether something in capitals is an ordinary word all the same, and not a name that is spelled out, like BBC. */
  written(word) {
    const w = word.replace(/[\u2018\u2019]/g, "'").replace(/'S?$/, ''), l = w.toLowerCase(), { gold, silver } = this.lexicon, bare = s => s && s.replace(/[\u02c8\u02cc]/g, '');
    const low = gold.get(l) ?? silver.get(l);
    return low !== null ? gold.exact(w) === null || low.includes('=') || bare(gold.exact(w)) === bare(low) : w.length > 5;
  }

  /** A straight quotation mark opens or closes, depending on what stands before it. */
  quote(units, gap) { const u = units.flat().pop(); return !u || u.gap || (!gap && /[—(“]/.test(u.say || '')) ? '“' : '”'; }

  /** A word with a part nobody knows: say the parts that are known, and guess at the rest. */
  unknown(u) {
    const word = u.map(p => p.t).join('');
    if (u.length === 1 || !u.some(p => /[-/]/.test(p.t) || /\d/.test(p.t))) { u.forEach((p, k) => { p.say = k ? '' : this.guess(word); }); return; }
    for (const p of u) if (p.say === null) p.say = [...p.t].every(c => JUNK.has(c)) ? '' : this.lexicon.say(p.t, p.tag, { vowel: null, to: false }, p.head) || this.guess(p.t);
    u.forEach((p, k) => { p.space = k > 0 && !!p.say; });
  }
}

const weight = t => { let n = 0; for (const c of t) n += c === c.toLowerCase() ? 1 : 2; return n; };

/** Of the parts of one word, only some keep their full stress. */
function soften(u) {
  const text = u.map(p => p.t).join('');
  const kinds = new Set([...text].filter(c => !JUNK.has(c)).map(c => /\p{L}/u.test(c) ? 0 : /\d/.test(c) ? 1 : 2));
  const apart = text.includes('/') || kinds.size > 1;
  u.forEach((p, i) => { if (p.say === null) p.say = i === u.length - 1 && PAUSES.has(p.t) ? p.t : ''; else if (i && apart) p.space = !!p.say; });
  if (apart) return;
  const loud = u.map((p, i) => ({ i, first: p.say.includes(PRIMARY) ? 1 : 0, w: [...p.say].reduce((n, c) => n + (DIPHTHONGS.has(c) ? 2 : 1), 0) })).filter(x => u[x.i].say);
  if (loud.length === 2 && u[loud[0].i].t.length === 1) { const p = u[loud[1].i]; p.say = stressed(p.say, -0.5); return; }
  if (loud.length < 2 || loud.reduce((n, x) => n + x.first, 0) <= (loud.length + 1) >> 1) return;
  loud.sort((a, b) => a.first - b.first || a.w - b.w || a.i - b.i);
  for (const x of loud.slice(0, loud.length >> 1)) u[x.i].say = stressed(u[x.i].say, -0.5);
}
