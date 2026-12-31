// The same text as somebody would write it down for a reader who takes everything at its word: numbers and short forms
// written out, and of all the signs only those that a voice takes a breath at.
import { roman } from './numbers.js';

const SIGNS = { '\u2014': ',', '\u2026': '...', '(': ',', ')': ',' }, FULL = { etc: 'et cetera', Mr: 'Mr.', Mrs: 'Mrs.', Ms: 'Ms.' };
const big = w => w[0].toUpperCase() + w.slice(1), small = w => w.replace(/\p{L}+(?:['\u2019]\p{L}+)*/gu, p => p[0] + p.slice(1).toLowerCase());

/** A heading in capitals is not a row of letters to be spelled out. Nothing changes its place, so what is found in it still stands where it stood. */
export function calm(text, how) {
  const words = [...text.matchAll(/[\p{L}'\u2019-]+/gu)].filter(m => /\p{L}/u.test(m[0])), loud = w => !/\p{Ll}/u.test(w) && /\p{Lu}/u.test(w), out = [...text];
  if (out.length !== text.length) return text; // signs that take up two places
  for (let i = 0; i < words.length;) {
    let j = i;
    while (j < words.length && loud(words[j][0])) j++;
    const run = words.slice(i, j), all = run.length > 1 && run.some(m => m[0].length > 3 && how.written(m[0]));
    for (const m of run) if (m[0].length > 1 && !roman(m[0]) && (all || how.written(m[0]))) small(m[0]).split('').forEach((c, k) => { out[m.index + k] = c; });
    i = Math.max(j, i + 1);
  }
  return out.join('').replace(/[[\]]/g, ' '); // a word that an editor has put in is read like the rest
}

/**
 * @param units what English.say() has made of the text
 * @returns {text, words: [{from, to, say, pause}]}: pause is whether there may be a silence before the word
 */
export function plain(text, units) {
  let out = '', pause = true, close = false; // close: whether the next word belongs right behind what is there
  const words = [];
  for (const u of units) {
    if (u.from === undefined) {
      if (u.say === ' ') { out += ' '; continue; }
      pause = true;
      if (u.say === '\u201c') { out = `${out.trimEnd()} "`; close = true; } else if (u.say === '\u201d') { out = `${out.trimEnd()}"`; close = false; } else { out = out.trimEnd() + (SIGNS[u.say] || u.say); close = false; }
      continue;
    }
    if (!u.say) continue; // nobody could say it
    const own = text.slice(u.from, u.to), w = !u.as ? own.replace(/[\u2018\u2019]/g, "'").replace(/[\u00ad\u200b\u2060\ufeff]/g, '').normalize('NFC') : FULL[u.as] || (/^\p{Lu}\p{Ll}/u.test(own) ? big(u.as) : u.as);
    out = close || !out ? out.trimEnd() + w : `${out.trimEnd()} ${w}`;
    close = false;
    words.push({ from: u.from, to: u.to, say: u.say, pause }); pause = false;
  }
  out = out.replace(/,(?:\s*,)+/g, ',').replace(/([.;:!?]"|[;:!?]),/g, '$1').replace(/,(?=[.;:!?])/g, '').replace(/^[\s,;:.]+/, '').replace(/ {2,}/g, ' ');
  return { text: out.trim(), words };
}
