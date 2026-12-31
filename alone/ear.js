// Finds out when each word is said. The voice that phones use only hands over the sound, so this listens to it: a small
// network names the sound of every hundredth of a second, and since it is known which sounds have to come one after
// another, the likeliest way through them says where each word begins. voice/ear.py taught it.
const HOP = 240, WINDOW = 600, SIZE = 1024, BANDS = 24, SIDE = 4, WIDE = (BANDS + 1) * (2 * SIDE + 1), FIRST = 96, SECOND = 64; // at 24000 samples a second
const SOUNDS = [...'_i\u026a\u025b\u00e6\u0251\u0254\u028au\u028c\u025cAIOWYpbtdk\u0261\u02a7\u02a4fv\u03b8\u00f0sz\u0283\u0292hmn\u014bl\u0279wj'], AT = new Map(SOUNDS.map((s, i) => [s, i])), SAME = { '\u1d7b': '\u026a', '\u0250': '\u028c', '\u0259': '\u028c', '\u1d4a': '\u028c', '\u0252': '\u0251', '\u025a': '\u025c', Q: 'O', '\u027e': 'd', T: 'd', a: '\u00e6', o: '\u0254', e: '\u025b', r: '\u0279', g: '\u0261', x: 'k', '\u0294': 't', '\u026c': 'l' };
const LASTS = SOUNDS.map(s => s === '_' ? 20 : 'i\u0251\u0254u\u025cAIOWY\u00e6'.includes(s) ? 9 : '\u026a\u025b\u028a\u028csz\u0283\u02a7mn\u014bl'.includes(s) ? 6.5 : 5.5), LEAN = 0.35; // how long each usually goes on, in hundredths

const half = h => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023; return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * m * 2 ** -24; };
const mel = f => 1127 * Math.log1p(f / 700);

/** The sounds of a word, as the network counts them, out of how it is said. */
export const soundsOf = say => { const out = []; for (const c of say) { const k = AT.get(SAME[c] || c); if (k > 0) out.push(k); } return out; };

export class Ear {
  /** @param data what it has learned: numbers in half precision */
  constructor(data) {
    const all = Float32Array.from(new Uint16Array(data), half), n = SOUNDS.length;
    let at = 0;
    const take = k => all.subarray(at, at += k);
    this.usual = take(n).map(p => 0.6 * Math.log(p + 1e-4));
    this.layers = [[WIDE, FIRST], [FIRST, SECOND], [SECOND, n]].map(([from, to]) => ({ from, to, w: take(from * to), b: take(to) }));
    this.shape = Float32Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / WINDOW));
    this.cos = Float32Array.from({ length: SIZE / 2 }, (_, i) => Math.cos(2 * Math.PI * i / SIZE)); this.sin = this.cos.map((_, i) => -Math.sin(2 * Math.PI * i / SIZE));
    this.turned = Uint16Array.from({ length: SIZE }, (_, i) => { let r = 0; for (let b = 1; b < SIZE; b <<= 1) { r = r << 1 | (i & b ? 1 : 0); } return r; });
    const lo = mel(80), step = (mel(7600) - lo) / (BANDS + 1);
    this.bands = Array.from({ length: BANDS }, (_, b) => { const from = lo + b * step, w = []; let first = -1; for (let k = 0; k <= SIZE / 2; k++) { const m = mel(k * 24000 / SIZE), v = Math.min((m - from) / step, (from + 2 * step - m) / step); if (v > 0) { if (first < 0) first = k; w.push(v); } } return { first, w: Float32Array.from(w) }; });
  }

  /** How much of each pitch there is at every step, with the voice's own balance taken out, and how loud it is. */
  hear(pcm) {
    const n = Math.max(1, Math.floor(pcm.length / HOP)), out = new Float32Array(n * (BANDS + 1)), re = new Float32Array(SIZE), im = new Float32Array(SIZE), loud = new Float32Array(n), { shape, cos, sin, turned, bands } = this;
    for (let t = 0; t < n; t++) {
      re.fill(0); im.fill(0);
      for (let i = 0; i < WINDOW; i++) { const k = t * HOP + i - WINDOW / 2; if (k >= 0 && k < pcm.length) re[turned[i]] = pcm[k] * shape[i]; }
      for (let len = 2; len <= SIZE; len <<= 1) for (let h = len >> 1, s = SIZE / len, i = 0; i < SIZE; i += len) for (let k = 0; k < h; k++) { const c = cos[k * s], d = sin[k * s], a = i + k, b = a + h, x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; }
      let sum = 0;
      for (let k = 0; k <= SIZE / 2; k++) { re[k] = re[k] * re[k] + im[k] * im[k]; if (k > 2) sum += re[k]; }
      loud[t] = Math.log(sum + 1e-6);
      for (let b = 0; b < BANDS; b++) { const { first, w } = bands[b]; let e = 0; for (let k = 0; k < w.length; k++) e += re[first + k] * w[k]; out[t * (BANDS + 1) + b] = Math.log(e + 1e-6); }
    }
    const top = loud.slice().sort()[n > 3 ? Math.floor(n * 0.95) : n - 1], mean = new Float32Array(BANDS);
    let many = 0;
    for (const all of [false, true]) { if (many > 5) break; many = 0; mean.fill(0); for (let t = 0; t < n; t++) if (all || loud[t] > top - 6) { many++; for (let b = 0; b < BANDS; b++) mean[b] += out[t * (BANDS + 1) + b]; } }
    for (let t = 0; t < n; t++) { for (let b = 0; b < BANDS; b++) out[t * (BANDS + 1) + b] = (out[t * (BANDS + 1) + b] - mean[b] / many) / 3; out[t * (BANDS + 1) + BANDS] = (loud[t] - top) / 3; }
    return { n, out, quiet: t => out[t * (BANDS + 1) + BANDS] };
  }

  /** How likely each sound is at every step. */
  guess({ n, out, quiet }) {
    const S = SOUNDS.length, res = new Float32Array(n * S);
    for (let t = 0; t < n; t++) {
      let x = new Float32Array(WIDE);
      for (let k = -SIDE; k <= SIDE; k++) x.set(out.subarray(Math.min(n - 1, Math.max(0, t + k)) * (BANDS + 1), (Math.min(n - 1, Math.max(0, t + k)) + 1) * (BANDS + 1)), (k + SIDE) * (BANDS + 1));
      this.layers.forEach(({ from, to, w, b }, l) => { const y = new Float32Array(to); for (let j = 0; j < to; j++) { let s = b[j]; for (let i = 0, a = j * from; i < from; i++) s += w[a + i] * x[i]; y[j] = l < 2 && s < 0 ? 0 : s; } x = y; });
      let max = -Infinity, sum = 0, best = -Infinity;
      for (const v of x) max = Math.max(max, v);
      for (const v of x) sum += Math.exp(v - max);
      for (let k = 0; k < S; k++) best = Math.max(best, res[t * S + k] = x[k] - max - Math.log(sum) - this.usual[k]);
      const q = quiet(t);
      for (let k = 0; k < S; k++) res[t * S + k] = Math.max(res[t * S + k], best - 9);
      res[t * S] += q < -1.9 ? 1.5 : q > -1.1 ? -4 : 0;
    }
    return res;
  }

  /**
   * @param words [{sounds: [..], pause}]: pause is whether there may be a silence before it
   * @returns [[from, to]] for every word, in hundredths of a second, or null when the sound is too short for all of them
   */
  align(pcm, words) {
    const heard = this.hear(pcm), like = this.guess(heard), { n } = heard, S = SOUNDS.length, s = [0], own = [-1], cost = [0];
    words.forEach(({ sounds }, w) => { for (const c of sounds) { s.push(c); own.push(w); cost.push(0); } s.push(0); own.push(-1); cost.push(w + 1 === words.length || words[w + 1].pause ? 0 : -5); });
    const N = s.length, stay = s.map(c => Math.log(1 - 1 / LASTS[c]) * LEAN * 3), go = s.map(c => Math.log(1 / LASTS[c]) * LEAN), back = new Uint8Array(n * N);
    if (words.reduce((k, w) => k + w.sounds.length, 0) > n) return null;
    let v = new Float64Array(N).fill(-1e9), u = new Float64Array(N);
    v[0] = like[0]; v[1] = like[s[1]] - 1;
    for (let t = 1; t < n; t++) {
      for (let k = 0; k < N; k++) {
        let best = v[k] + stay[k], from = 0;
        if (k > 0) { const a = v[k - 1] + go[k - 1] + cost[k]; if (a > best) { best = a; from = 1; } }
        if (k > 1 && s[k - 1] === 0) { const a = v[k - 2] + go[k - 2]; if (a > best) { best = a; from = 2; } } // past a silence that isn't there
        u[k] = best + like[t * S + s[k]]; back[t * N + k] = from;
      }
      [v, u] = [u, v];
    }
    let k = v[N - 1] >= v[N - 2] ? N - 1 : N - 2;
    const out = words.map(() => null);
    for (let t = n - 1; t >= 0; t--) { const w = own[k]; if (w >= 0) { if (out[w]) out[w][0] = t; else out[w] = [t, t + 1]; } k -= back[t * N + k]; }
    return out.every(Boolean) ? Object.assign(out, { quiet: heard.quiet, n }) : null;
  }
}
