// Tells nouns from verbs, so that "read", "live" and "object" are said the right way. An averaged perceptron
// that learned from two million words of older novels; see voice/tag.py.
import { ROOT } from './where.js';
let kept = null;

export class Tagger {
  static load() {
    kept = kept || fetch(`${ROOT}app/voice/tag.json`).then(r => r.json()).then(d => new Tagger(d)).catch(e => { kept = null; throw e; });
    return kept;
  }
  constructor({ tags, sure, w }) {
    this.tags = tags;
    this.sure = new Map(Object.entries(sure));
    this.w = new Map(Object.entries(w)); // for each clue, pairs of tag and weight written as text: "3+12 7-4"
    this.sum = new Float64Array(tags.length);
  }
  weights(clue) {
    let r = this.w.get(clue);
    if (typeof r === 'string') { r = Int16Array.from(r.match(/\d+|[+-]\d+/g), Number); this.w.set(clue, r); }
    return r;
  }
  tag(words) {
    const out = [], { sum, tags } = this;
    const at = i => i < 0 ? '^' : i >= words.length ? '$' : words[i].toLowerCase();
    let p1 = '^', p2 = '^';
    for (let i = 0; i < words.length; i++) {
      const lo = at(i);
      let best = this.sure.get(lo);
      if (best === undefined) {
        const a = at(i - 1), a2 = at(i - 2), b = at(i + 1), b2 = at(i + 2), w = words[i];
        const shape = w === w.toUpperCase() && w !== lo && lo.length > 1 ? 'X' : w === lo ? 'x' : 'X-', first = i && !'.!?"\u201c\u2014'.includes(a) ? '' : '^';
        const clues = ['b', 'w' + lo, '3' + lo.slice(-3), '2' + lo.slice(-2), 's' + shape + first, 'p' + p1, 'q' + p2 + p1, 'r' + p1 + ' ' + lo, 'a' + a, 'A' + a2, 'n' + b, 'N' + b2, 'e' + b.slice(-3), 'f' + a.slice(-3), 't' + p1 + b.slice(-2), 'u' + lo.slice(0, 2) + lo.slice(-2)];
        sum.fill(0);
        for (const c of clues) { const r = this.weights(c); if (r) for (let k = 0; k < r.length; k += 2) sum[r[k]] += r[k + 1]; }
        let n = 0;
        for (let k = 1; k < sum.length; k++) if (sum[k] >= sum[n]) n = k;
        best = tags[n];
      }
      out.push(best);
      p2 = p1; p1 = best;
    }
    return out;
  }
}
