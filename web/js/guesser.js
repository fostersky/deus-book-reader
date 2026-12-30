// Guesses how a word is said from how it is spelled, for names and other words that are in no dictionary.
// A small neural network that learned from the dictionaries; see voice/guess.py.
import { ROOT } from './where.js';
const LETTERS = "'abcdefghijklmnopqrstuvwxyz", SOUNDS = 'AIOWYbdfhijklmnpstuvwzæðŋɑɔəɛɜɡɪɹɾʃʊʌʒʤʧˈˌθᵊᵻ';
let kept = null;

export class Guesser {
  static load() {
    kept = kept || fetch(`${ROOT}app/voice/guess.bin`).then(r => r.arrayBuffer()).then(b => new Guesser(b)).catch(e => { kept = null; throw e; });
    return kept;
  }
  /** One line of JSON naming the tables, then each table: a scale for every row, and the rows in 8 bits. */
  constructor(buffer) {
    const bytes = new Uint8Array(buffer), end = bytes.indexOf(10), list = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end)));
    let at = end + 1;
    this.t = {};
    for (const [name, rows, cols] of list) {
      const scale = new Float32Array(buffer.slice(at, at + rows * 4)), q = new Int8Array(buffer, at + rows * 4, rows * cols), v = new Float32Array(rows * cols);
      for (let i = 0, k = 0; i < rows; i++) for (let j = 0; j < cols; j++, k++) v[k] = q[k] * scale[i];
      this.t[name] = { v, rows, cols };
      at += rows * 4 + rows * cols;
    }
  }

  /** One direction of one layer: reads the word letter by letter and leaves what it made of it so far. */
  gru(input, name) {
    const wi = this.t[`${name}.ih`], wh = this.t[`${name}.hh`], b = this.t[`${name}.b`].v, h = wh.cols, n = wi.cols, out = [], a = new Float32Array(3 * h), c = new Float32Array(h);
    let s = new Float32Array(h);
    for (const x of input) {
      for (let i = 0; i < 3 * h; i++) { let v = b[i]; for (let j = 0, k = i * n; j < n; j++) v += wi.v[k + j] * x[j]; a[i] = v; }
      const next = new Float32Array(h);
      for (let i = 0; i < 2 * h; i++) { let v = a[i] + b[3 * h + i]; for (let j = 0, k = i * h; j < h; j++) v += wh.v[k + j] * s[j]; a[i] = 1 / (1 + Math.exp(-v)); }
      for (let i = 0; i < h; i++) { let v = b[5 * h + i]; for (let j = 0, k = (2 * h + i) * h; j < h; j++) v += wh.v[k + j] * s[j]; c[i] = v; }
      for (let i = 0; i < h; i++) { const z = a[h + i]; next[i] = (1 - z) * Math.tanh(a[2 * h + i] + a[i] * c[i]) + z * s[i]; }
      out.push(s = next);
    }
    return out;
  }
  layer(input, name) {
    const f = this.gru(input, `${name}.f`), r = this.gru([...input].reverse(), `${name}.r`).reverse();
    return f.map((x, i) => { const y = new Float32Array(x.length * 2); y.set(x); y.set(r[i], x.length); return y; });
  }

  say(word, british) {
    const name = word[0] !== word[0].toLowerCase(), { t } = this;
    const row = (m, i) => m.v.subarray(i * m.cols, (i + 1) * m.cols);
    let x = [...word.toLowerCase()].map(c => { const y = new Float32Array(t.emb.cols + t.cap.cols); y.set(row(t.emb, LETTERS.indexOf(c) + 1)); y.set(row(t.cap, +name), t.emb.cols); return y; });
    x = this.layer(this.layer(x, 'a'), 'b');
    const V = SOUNDS.length + 1, { v, rows, cols } = t.out, bias = t['out.b'].v;
    let ps = '', last = 0;
    for (const y of x) {
      for (let s = 0; s < rows / V; s++) {
        let best = 0, most = -Infinity;
        for (let k = 0; k < V; k++) { const r = s * V + k; let sum = bias[r]; for (let j = 0, q = r * cols; j < cols; j++) sum += v[q + j] * y[j]; if (sum > most) { most = sum; best = k; } }
        if (best && best !== last) ps += SOUNDS[best - 1];
        last = best;
      }
    }
    ps = tidy(ps);
    return british ? overseas(ps) : ps;
  }
}

const VOWEL = 'AIOQWYiuæɑɔəɛɜɪʊʌᵻ';
/** Every word has one main stress, in front of a vowel. */
function tidy(ps) {
  ps = ps.replace(/[ˈˌ]+(?=[ˈˌ])/g, '').replace(/[ˈˌ]$/, '');
  const first = ps.indexOf('ˈ');
  if (first >= 0) ps = ps.slice(0, first + 1) + ps.slice(first + 1).replace(/ˈ/g, 'ˌ');
  else if (ps.includes('ˌ')) ps = ps.replace('ˌ', 'ˈ');
  else { const v = [...ps].findIndex(c => VOWEL.includes(c)); if (v >= 0) ps = `${[...ps].slice(0, v).join('')}ˈ${[...ps].slice(v).join('')}`; }
  return ps;
}
/** The same sounds as an English person would make them. */
function overseas(ps) {
  return ps.replace(/ᵻ/g, 'ɪ').replace(/ɾ/g, 't').replace(/O/g, 'Q').replace(/æ/g, 'a').replace(/ɜɹ(?=[ˈˌ]?[AIOQWYiuaɑɔəɛɜɪʊʌ])/g, 'ɜːɹ').replace(/ɜɹ/g, 'ɜː')
    .replace(/ɔɹ(?![ˈˌ]?[AIOQWYiuaɑɔəɛɜɪʊʌ])/g, 'ɔː').replace(/ɑɹ(?![ˈˌ]?[AIOQWYiuaɑɔəɛɜɪʊʌ])/g, 'ɑː').replace(/ɛɹ(?![ˈˌ]?[AIOQWYiuaɑɔəɛɜɪʊʌ])/g, 'ɛː').replace(/([ɪʊ])ɹ(?![ˈˌ]?[AIOQWYiuaɑɔəɛɜɪʊʌ])/g, '$1ə').replace(/əɹ(?![ˈˌ]?[AIOQWYiuaɑɔəɛɜɪʊʌ])/g, 'ə')
    .replace(/ɑ(?!ː)/g, 'ɒ').replace(/ɔ(?!ː)/g, 'ɔː').replace(/([ˈˌ])([iu])(?!ː)/g, '$1$2ː');
}
