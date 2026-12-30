/** SHA-1 a piece at a time, so that a book of any size can be weighed without being held in memory whole. */
export class Sha1 {
  constructor() { this.h = new Int32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]); this.w = new Int32Array(80); this.rest = new Uint8Array(64); this.n = 0; this.size = 0; }

  add(b) {
    this.size += b.length;
    let i = 0;
    if (this.n) { const k = Math.min(64 - this.n, b.length); this.rest.set(b.subarray(0, k), this.n); this.n += k; i = k; if (this.n < 64) return this; this.block(this.rest, 0); this.n = 0; }
    for (; i + 64 <= b.length; i += 64) this.block(b, i);
    if (i < b.length) { this.rest.set(b.subarray(i)); this.n = b.length - i; }
    return this;
  }

  block(b, at) {
    const { w, h } = this;
    for (let i = 0; i < 16; i++, at += 4) w[i] = b[at] << 24 | b[at + 1] << 16 | b[at + 2] << 8 | b[at + 3];
    for (let i = 16; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = x << 1 | x >>> 31; }
    let a = h[0], e = h[4], d = h[3], c = h[2], x = h[1];
    for (let i = 0; i < 80; i++) {
      const f = i < 20 ? (x & c | ~x & d) + 0x5a827999 : i < 40 ? (x ^ c ^ d) + 0x6ed9eba1 : i < 60 ? (x & c | x & d | c & d) + 0x8f1bbcdc : (x ^ c ^ d) + 0xca62c1d6;
      const t = (a << 5 | a >>> 27) + f + e + w[i] | 0;
      e = d; d = c; c = x << 30 | x >>> 2; x = a; a = t;
    }
    h[0] += a; h[1] += x; h[2] += c; h[3] += d; h[4] += e;
  }

  hex() {
    const bits = this.size * 8, end = new Uint8Array(this.n < 56 ? 64 : 128), v = new DataView(end.buffer);
    end.set(this.rest.subarray(0, this.n)); end[this.n] = 0x80;
    v.setUint32(end.length - 8, Math.floor(bits / 2 ** 32)); v.setUint32(end.length - 4, bits >>> 0);
    for (let i = 0; i < end.length; i += 64) this.block(end, i);
    return [...this.h].map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  bytes() { const s = this.hex(); return Uint8Array.from({ length: 20 }, (_, i) => parseInt(s.substr(i * 2, 2), 16)); }
}
