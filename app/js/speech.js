// A book as something to listen to: sentence by sentence, from any place in it.

const SHORT = new Set(['mr', 'mrs', 'ms', 'messrs', 'mme', 'mlle', 'dr', 'st', 'ste', 'prof', 'rev', 'hon', 'capt', 'col', 'gen', 'lieut', 'lt', 'sgt', 'maj', 'gov', 'sen', 'rep', 'pres', 'vs', 'viz', 'vol', 'vols', 'ch', 'chap', 'fig', 'figs', 'mt', 'ft',
  'no', 'nos', 'p', 'pp', 'cf', 'ca', 'ed', 'eds', 'trans', 'i.e', 'e.g', 'jan', 'feb', 'aug', 'sept', 'oct', 'nov', 'dec', 'art', 'sec', 'bk', 'herr', 'sig', 'mons', 'approx', 'dept']);
const END = /([.!?\u2026]+)(["'\u201d\u2019\u00bb)\]]*)(?=\s+["'\u201c\u2018\u2019\u00ab\u201e(\[\u2014]*[\p{Lu}\p{Lt}\p{Lo}\p{N}])|[\u3002\uff01\uff1f]+[\u201d\u2019\u300d\u300f\uff09]*/gu;

/** Where each sentence of a paragraph starts and ends. */
export function sentences(text) {
  const out = [];
  let from = 0;
  const cut = to => { while (from < to && /\s/.test(text[from])) from++; if (/[\p{L}\p{N}]/u.test(text.slice(from, to))) out.push([from, to]); else if (out.length) out[out.length - 1][1] = to; else return; from = to; };
  for (const m of text.matchAll(END)) {
    const end = m.index + m[0].length;
    if (m[1] === '.') {
      const w = (/[\p{L}.]+$/u.exec(text.slice(from, m.index)) || [''])[0], next = text.slice(end).trimStart();
      if (/^(no|nos|p|pp|vol|ch|chap|fig|art|sec)$/i.test(w) ? /^[\d\u2116IVXLC]/.test(next) : SHORT.has(w.toLowerCase())) continue;
      if (/^\p{L}$/u.test(w) && w !== 'I' && !/^[ao]$/.test(w)) continue; // an initial
      if (/^(\p{L}\.)+\p{L}$/u.test(w) && !(/^[ap]\.m$/i.test(w) && /^["\u201c\u2018\u2019]*\p{Lu}/u.test(next))) continue; // U.S. Army
    }
    cut(end);
  }
  cut(text.length);
  return out;
}

/** The sentences of a book, found strip by strip as they are needed. A spot is {u, i}: the i-th sentence of strip u. */
export class Telling {
  constructor(book) { this.book = book; this.kept = new Map(); }

  async own(u) {
    if (u < 0 || u >= this.book.strips) return [];
    if (!this.kept.has(u)) {
      this.kept.set(u, (async () => {
        const list = [];
        for (const b of await this.book.strip(u)) {
          const parts = sentences(b.text);
          parts.forEach(([a, z], k) => list.push({ u, text: b.text.slice(a, z), at: b.at.slice(a, z), over: 0, head: b.head, end: k < parts.length - 1 ? 's' : b.head ? 'h' : 'p', open: k === parts.length - 1 && !!b.open }));
        }
        return list;
      })());
      if (this.kept.size > 6) this.kept.delete(this.kept.keys().next().value);
    }
    return this.kept.get(u).catch(e => { this.kept.delete(u); throw e; });
  }

  /** With a sentence that runs on over the foot of a PDF page put together again. */
  async of(u) {
    let list = await this.own(u);
    if (this.book.kind !== 'pdf') return list;
    const last = list[list.length - 1], before = u > 0 ? (await this.own(u - 1)).slice(-1)[0] : null;
    if (before && before.open && list.length && list[0].end !== 'h') list = list.slice(1);
    if (last && last.open && list.length) {
      const next = (await this.own(u + 1))[0];
      if (next && next.end !== 'h') {
        const joined = /[\p{L}]-$/u.test(last.text) && /^\p{Ll}/u.test(next.text), text = joined ? last.text.slice(0, -1) : `${last.text} `, at = joined ? last.at.slice(0, -1) : [...last.at, last.at[last.at.length - 1]];
        list = [...list.slice(0, -1), { u, text: text + next.text, at: [...at, ...next.at], over: text.length, end: next.end, open: false, head: false }];
      }
    }
    return list;
  }

  async get(s) { return (await this.of(s.u))[s.i] || null; }
  async after(s) {
    if (s.i + 1 < (await this.of(s.u)).length) return { u: s.u, i: s.i + 1 };
    for (let u = s.u + 1; u < this.book.strips; u++) if ((await this.of(u)).length) return { u, i: 0 };
    return null;
  }
  async before(s) {
    if (s.i > 0) return { u: s.u, i: s.i - 1 };
    for (let u = s.u - 1; u >= 0; u--) { const n = (await this.of(u)).length; if (n) return { u, i: n - 1 }; }
    return null;
  }

  /** The sentence at a place, or the first one after it, and how far into it the place is. */
  async from(u, at) {
    for (; u < this.book.strips; u++, at = 0) {
      const list = await this.of(u);
      for (let i = 0; i < list.length; i++) {
        const s = list[i], end = s.at[(s.over || s.text.length) - 1];
        if (end < at) continue;
        let skip = 0;
        while (skip < s.text.length && s.at[skip] < at && !(s.over && skip >= s.over)) skip++;
        while (/\s/.test(s.text[skip])) skip++; // a space counts as standing where the next word does
        while (skip > 0 && /\S/.test(s.text[skip - 1])) skip--; // from the start of the word
        return { u, i, skip };
      }
    }
    return null;
  }
}

const CLAUSE = /[;:\u2014](?=\s?)|,(?=\s+(?:and|but|or|nor|for|so|yet|which|who|whom|whose|when|where|while|as|if|though|although|because|since|until|unless|that|then|with|without|in|on|at|by|from|to|not)\b)|[,\u2013](?=\s)/g;
/** The best spot to take a breath in a long sentence, no further than most. */
function breath(text, most) {
  let best = -1, least = Infinity;
  for (const m of text.matchAll(CLAUSE)) {
    const at = m.index + 1;
    if (at > most || at < 12 || text.length - at < 8) continue;
    const cost = Math.abs(at - Math.min(most * 0.8, text.length / 2)) / most + (/[;:\u2014]/.test(m[0]) ? 0 : /,(?=\s+\w)/.test(text.slice(m.index)) ? 0.25 : 0.4);
    if (cost < least) { least = cost; best = at; }
  }
  if (best < 0) best = text.lastIndexOf(' ', most);
  return best > 0 ? best : most;
}

/**
 * Goes on through the book in passages of a length that is good to speak: a few short sentences together, a long one
 * in parts. {text, at, u, over, end, spots}: at and over as in a sentence, spots the sentences in it with where each begins.
 * The first few are short, so that the voice can begin soon.
 */
export class Passages {
  /** @param size {ramp: [..], good, most} in characters */
  constructor(telling, size) { this.telling = telling; this.size = size; this.next = null; this.n = 0; }
  start(spot) { this.next = spot; this.n = 0; }
  /** About how long the passage after the next few will take to say, in seconds. */
  length(ahead = 0) { const { size, n } = this; return (size.ramp[n + ahead] || size.good) * 1.15 / 15; }

  async take() {
    const { telling, size } = this;
    let s = this.next;
    if (!s) return null;
    const p = { text: '', at: [], u: s.u, over: 0, end: 's', spots: [] };
    const ramp = size.ramp[this.n++], most = ramp || size.good;
    while (s && s.u === p.u) {
      const one = await telling.get(s);
      if (!one) break;
      const skip = s.skip || 0, text = one.text.slice(skip);
      if (p.text && p.text.length + text.length > most) break;
      let cut = text.length;
      if (!p.text && text.length > (ramp ? ramp * 1.5 : size.most)) cut = breath(text, ramp ? ramp * 1.2 : size.most * 0.75);
      if (p.text) {
        if (p.end !== 's' && !/[.!?:;,\u2026\u2014]["'\u201d\u2019)]*$/.test(p.text)) { p.text += '.'; p.at.push(p.at[p.at.length - 1]); } // a stop between two headings, so that they aren't run together
        p.text += ' '; p.at.push(one.at[skip]);
      }
      p.spots.push({ u: s.u, i: s.i, from: p.text.length, skip });
      if (one.over && one.over > skip && one.over < skip + cut) p.over = p.text.length + one.over - skip; else if (one.over && one.over <= skip && !p.over) p.over = p.text.length || -1;
      p.text += text.slice(0, cut); p.at.push(...one.at.slice(skip, skip + cut));
      if (cut < text.length) { p.end = 'c'; this.next = { u: s.u, i: s.i, skip: skip + cut }; while (/\s/.test(one.text[this.next.skip])) this.next.skip++; return p; }
      p.end = one.end;
      s = await telling.after(s);
      if (one.over || (one.end !== 's' && p.text.length > 24)) break; // a new paragraph gets a pause of its own, but no voice does well on a single word
      if (one.end === 'h' && s && !((await telling.get(s)) || {}).head) break;
    }
    this.next = s;
    return p.text ? p : this.next ? this.take() : null;
  }
}

/** Which strip the k-th character of a passage is in: a sentence can run on into the next page of a PDF. */
export const stripOf = (p, k) => p.over && k >= Math.max(0, p.over) ? p.u + 1 : p.u;

const COMMON = {
  en: 'the and of to a in he was that it his with as had is her not for at but you she on be have by they were this from',
  es: 'de la que el en y a los se del las un por con no una su para es al lo como m\u00e1s pero sus le ya',
  fr: 'de la le et les des en un une que est pour qui dans par sur au il pas plus se ne je vous elle son ce avec',
  de: 'der die und in den von zu das mit sich des auf f\u00fcr ist im dem nicht ein eine als auch es an er sie war ich',
  it: 'di che e la il un a per \u00e8 in una mi sono ho non ma lo ha le si ti i con cosa come del da',
  pt: 'de a o que e do da em um para \u00e9 com n\u00e3o uma os no se na por mais as dos como mas ao ele das',
  nl: 'de het een en van ik te dat in is je niet op zijn hij die er maar met voor ze aan ook was als',
  la: 'et in est non ad cum ut quod qui sed si de ex quae ab sunt esse atque per hoc nec enim aut',
};
/** What language a text is in, judged by its commonest words; '' when it can't be told. */
export function tongue(text) {
  if (/[\u3040-\u30ff]/.test(text)) return 'ja';
  const all = (text.match(/\p{L}/gu) || []).length, of = re => (text.match(re) || []).length > all * 0.4;
  if (!all) return '';
  for (const [re, l] of [[/[\uac00-\ud7af]/g, 'ko'], [/[\u4e00-\u9fff]/g, 'zh'], [/[\u0400-\u04ff]/g, 'ru'], [/[\u0370-\u03ff\u1f00-\u1fff]/g, 'el'], [/[\u0590-\u05ff]/g, 'he'], [/[\u0600-\u06ff]/g, 'ar'], [/[\u0900-\u097f]/g, 'hi'], [/[\u0e00-\u0e7f]/g, 'th']]) if (of(re)) return l;
  const words = text.toLowerCase().match(/\p{L}+/gu) || [];
  if (words.length < 12) return '';
  let best = '', most = 0;
  for (const [l, list] of Object.entries(COMMON)) {
    const set = new Set(list.split(' ')), n = words.reduce((k, w) => k + set.has(w), 0) / words.length;
    if (n > most) { most = n; best = l; }
  }
  return most > 0.12 ? best : '';
}
