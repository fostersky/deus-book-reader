// What goes into the network that speaks, and what comes out of it. Used by the thread in the browser and by the
// program for computers alike; see Voice.java for the same on Android.
const STYLE = 256, TIMES = '/encoder/Clip_output_0';

const half = h => { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023; return e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * m * 2 ** -24; };

export class Network {
  /** @param file (name) => the bytes of one of the voices' files */
  constructor(ort, session, file) { this.ort = ort; this.session = session; this.file = file; this.tables = new Map(); }

  /** A voice is a table with a row for each length of sentence, in half-precision numbers. */
  async style(voice, length) {
    if (!/^[a-z]+$/.test(voice)) throw new Error('no such voice');
    if (!this.tables.has(voice)) { const b = await this.file(`${voice}.bin`); this.tables.set(voice, new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))); }
    const t = this.tables.get(voice), row = Math.min(length, t.length / STYLE - 1) * STYLE;
    return Float32Array.from({ length: STYLE }, (_, i) => half(t[row + i]));
  }

  /** How many sounds there are, how long each lasts in fortieths of a second, and then the sound itself in 16 bits. */
  async say({ voice, speed, sounds }) {
    const { Tensor } = this.ort, s = sounds.trim().split(/ +/).map(BigInt), ids = new BigInt64Array(s.length + 2);
    if (!s.length || s.length > 510) throw new Error('nothing to say, or too much');
    ids.set(s, 1);
    const out = await this.session.run({ tokens: new Tensor('int64', ids, [1, ids.length]), style: new Tensor('float32', await this.style(voice, s.length), [1, STYLE]), speed: new Tensor('float32', [Math.max(0.5, Math.min(2, speed))], [1]) });
    const pcm = out.audio.data, times = out[TIMES].data, n = times.length, b = new ArrayBuffer(4 + n * 2 + pcm.length * 2), v = new DataView(b), t = new Int16Array(b, 4, n), p = new Int16Array(b, 4 + n * 2, pcm.length);
    v.setInt32(0, n, true);
    for (let i = 0; i < n; i++) t[i] = Math.min(32767, Math.round(Number(times[i])));
    for (let i = 0; i < pcm.length; i++) { const x = pcm[i] * 32767; p[i] = x > 32767 ? 32767 : x < -32768 ? -32768 : x; }
    for (const k of Object.keys(out)) if (out[k].dispose) out[k].dispose();
    return b;
  }
}

/** Why it didn't work, for the page. */
export const why = e => /memory|alloc/i.test(String(e && e.message)) ? 'memory' : String(e && e.message || e);
