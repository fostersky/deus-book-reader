export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const frame = () => new Promise(r => requestAnimationFrame(r));
/** The printed pages of a spread, left before right; none when only the cover shows. */
export const pagesOf = sp => [sp.left, sp.right].filter(r => r && r.k === 'page');
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

/** el('button.big', {onclick}, 'text', child, ...) */
export function el(spec, props, ...kids) {
  const [tag, ...cls] = spec.split('.');
  const n = document.createElement(tag || 'div');
  if (cls.length) n.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'html') n.innerHTML = v;
    else if (k in n && k !== 'style' && k !== 'list') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c);
  return n;
}

export function idle(ms = 600) {
  return new Promise(r => window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: ms }) : setTimeout(r, 60));
}

/** Runs jobs one at a time, highest priority first; asking again for the same key only raises its priority. */
export class Queue {
  constructor() { this.jobs = new Map(); this.busy = false; }
  add(key, priority, run) {
    let j = this.jobs.get(key);
    if (j) { j.priority = Math.max(j.priority, priority); return j.promise; }
    j = { key, priority, run };
    j.promise = new Promise((res, rej) => { j.res = res; j.rej = rej; });
    this.jobs.set(key, j);
    this.pump();
    return j.promise;
  }
  clear() {
    for (const j of this.jobs.values()) if (!j.on) { this.jobs.delete(j.key); j.res(null); }
  }
  async pump() {
    if (this.busy) return;
    this.busy = true;
    await null;
    for (;;) {
      let best = null;
      for (const j of this.jobs.values()) if (!best || j.priority > best.priority) best = j;
      if (!best) break;
      best.on = true;
      // work that depends on a page since thrown away may never report back; it must not hold up the rest
      try { best.res(await Promise.race([best.run(), sleep(25000)])); } catch (e) { best.rej(e); }
      this.jobs.delete(best.key);
    }
    this.busy = false;
  }
}

export function safeJSON(s, or) {
  try { return s ? JSON.parse(s) : or; } catch { return or; }
}

const WORD = /[\p{L}\p{N}\p{M}]+(?:['\u2019.\-\u2010\u2011][\p{L}\p{N}\p{M}]+)*/gu, SIGN = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/g;
/** How many words a text has. Chinese and Japanese don't mark theirs, so there every character counts as one. */
export function countWords(text) {
  const signs = (text.match(SIGN) || []).length;
  return { signs, words: ((signs ? text.replace(SIGN, ' ') : text).match(WORD) || []).length + signs };
}

/** XML that survives the usual slips: a stray BOM, HTML entities, a bare ampersand. */
export function parseXML(text) {
  const go = t => {
    const d = new DOMParser().parseFromString(t, 'text/xml');
    return d.getElementsByTagName('parsererror').length ? null : d;
  };
  let t = text.replace(/^[\s\uFEFF]+/, '');
  let d = go(t);
  if (d) return d;
  const box = document.createElement('textarea');
  t = t.replace(/&([a-zA-Z][\w]*);/g, (m, n) => {
    if (/^(amp|lt|gt|quot|apos)$/.test(n)) return m;
    box.innerHTML = m;
    return [...box.value].map(c => `&#${c.codePointAt(0)};`).join('');
  }).replace(/&(?!#?\w+;)/g, '&amp;');
  d = go(t);
  return d || new DOMParser().parseFromString(text, 'text/html');
}

const roman = n => {
  const m = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let s = '';
  for (const [v, r] of m) while (n >= v) { s += r; n -= v; }
  return s;
};
const alpha = (n, base) => {
  let s = '';
  while (n > 0) { n--; s = String.fromCharCode(base + n % 26) + s; n = Math.floor(n / 26); }
  return s;
};
export function ordinal(n, type) {
  switch (type) {
    case 'lower-alpha': case 'lower-latin': return n > 0 ? alpha(n, 97) : String(n);
    case 'upper-alpha': case 'upper-latin': return n > 0 ? alpha(n, 65) : String(n);
    case 'lower-roman': return n > 0 && n < 4000 ? roman(n) : String(n);
    case 'upper-roman': return n > 0 && n < 4000 ? roman(n).toUpperCase() : String(n);
    case 'decimal-leading-zero': return (n < 10 ? '0' : '') + n;
    default: return String(n);
  }
}
