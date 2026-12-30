import { Sha1 } from './sha1.js';

const utf8 = new TextDecoder(), strict = new TextDecoder('utf-8', { fatal: true });
const name = b => { try { return strict.decode(b); } catch { return Array.from(b, c => String.fromCharCode(c)).join(''); } }; // old tools wrote names in other encodings
const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };

async function inflate(b, size) {
  const out = [], r = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  let n = 0;
  try { for (;;) { const { done, value } = await r.read(); if (done) break; out.push(value); n += value.length; } } catch (e) { if (n < size) throw e; } // some files have a few bytes too many at the end
  if (out.length === 1) return out[0];
  const all = new Uint8Array(n);
  n = 0;
  for (const p of out) { all.set(p, n); n += p.length; }
  return all;
}

/** An EPUB, read from where it is kept without unpacking it. from: {size, read(at, n)} */
export class Zip {
  static async open(from) {
    const z = new Zip();
    z.from = from; z.files = new Map();
    const { size } = from, tail = await from.read(Math.max(0, size - 65600), Math.min(size, 65600)), v = new DataView(tail.buffer, tail.byteOffset, tail.length);
    let e = tail.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('no end to this zip');
    let count = v.getUint16(e + 10, true), length = v.getUint32(e + 12, true), at = v.getUint32(e + 16, true), base = size - tail.length + e - length - at; // something may have been put in front of it
    if ((count === 0xffff || at === 0xffffffff || length === 0xffffffff) && e >= 20 && v.getUint32(e - 20, true) === 0x07064b50) {
      const far = await from.read(Number(v.getBigUint64(e - 12, true)), 56), f = new DataView(far.buffer, far.byteOffset, far.length);
      count = Number(f.getBigUint64(32, true)); length = Number(f.getBigUint64(40, true)); at = Number(f.getBigUint64(48, true)); base = 0;
    }
    if (base < 0 || base > size) base = 0;
    const dir = await from.read(at + base, length), d = new DataView(dir.buffer, dir.byteOffset, dir.length);
    for (let i = 0, p = 0; i < count && p + 46 <= dir.length && d.getUint32(p, true) === 0x02014b50; i++) {
      const n = d.getUint16(p + 28, true), x = d.getUint16(p + 30, true), c = d.getUint16(p + 32, true), f = { how: d.getUint16(p + 10, true), packed: d.getUint32(p + 20, true), size: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true) + base, locked: d.getUint16(p + 8, true) & 1 };
      if (f.packed === 0xffffffff || f.size === 0xffffffff || f.at - base === 0xffffffff) for (let q = p + 46 + n; q + 4 <= p + 46 + n + x; q += 4 + d.getUint16(q + 2, true)) if (d.getUint16(q, true) === 1) { // the long form
        let r = q + 4; const next = () => { const k = Number(d.getBigUint64(r, true)); r += 8; return k; };
        if (f.size === 0xffffffff) f.size = next(); if (f.packed === 0xffffffff) f.packed = next(); if (f.at - base === 0xffffffff) f.at = next() + base;
      }
      const called = name(dir.subarray(p + 46, p + 46 + n));
      if (!called.endsWith('/')) z.files.set(called, f);
      p += 46 + n + x + c;
    }
    return z;
  }

  /** Some books link to "Images/x.jpg" when the file is "images/X.jpg"; be forgiving about it. */
  find(path) {
    if (this.files.has(path)) return path;
    const want = path.toLowerCase();
    if (!this.loose) { this.loose = new Map(); for (const k of this.files.keys()) { const l = k.replace(/\\/g, '/').toLowerCase(); if (!this.loose.has(l)) this.loose.set(l, k); } }
    return this.loose.get(want);
  }

  index() { return Object.fromEntries([...this.files].map(([k, f]) => [k, f.size]).sort((a, b) => a[0] < b[0] ? -1 : 1)); }

  /** @returns the bytes of a file in it, or null when there is none of that name */
  async read(path) {
    const key = this.find(path), f = key && this.files.get(key);
    if (!f) return null;
    const head = await this.from.read(f.at, 30), h = new DataView(head.buffer, head.byteOffset, head.length);
    if (head.length < 30 || h.getUint32(0, true) !== 0x04034b50 || f.locked) throw new Error('damaged');
    const b = await this.from.read(f.at + 30 + h.getUint16(26, true) + h.getUint16(28, true), f.packed);
    if (f.how !== 0 && f.how !== 8) throw new Error('packed in a way nobody uses');
    const data = f.how ? await inflate(b, f.size) : b.slice();
    return /\.(otf|ttf|ttc|woff2?)$/i.test(key) ? this.unscramble(key, data) : data;
  }

  async text(path) { const b = await this.read(path); return b && utf8.decode(b); }

  /**
   * Publishers' tools mask the start of embedded fonts (EPUB "font obfuscation"). The key is the book's own
   * identifier, so undoing it is part of reading the format; it is not copy protection.
   */
  async unscramble(key, data) {
    this.masks = this.masks || this.readMasks().catch(() => ({ how: new Map() }));
    const { how, idpf, adobe } = await this.masks, kind = how.get(key), mask = kind === 1 ? idpf : kind === 2 ? adobe : null;
    if (mask && mask.length) for (let i = 0, n = Math.min(data.length, kind === 1 ? 1040 : 1024); i < n; i++) data[i] ^= mask[i % mask.length];
    return data;
  }

  async readMasks() {
    const how = new Map(), xml = this.find('META-INF/encryption.xml') ? await this.text('META-INF/encryption.xml') : '', one = (s, re) => (re.exec(s) || [])[1];
    for (const [block] of xml.matchAll(/<(?:\w+:)?EncryptedData\b[\s\S]*?<\/(?:\w+:)?EncryptedData>/g)) {
      const alg = one(block, /Algorithm\s*=\s*["']([^"']+)/), uri = one(block, /URI\s*=\s*["']([^"']+)/), kind = !alg || !uri ? 0 : alg.includes('idpf.org/2008/embedding') ? 1 : alg.includes('ns.adobe.com/pdf/enc#RC') ? 2 : 0;
      if (kind) how.set(decode(uri), kind);
    }
    if (!how.size) return { how };
    const opf = await this.text(decode(one(await this.text('META-INF/container.xml'), /full-path\s*=\s*["']([^"']+)/)));
    const uid = one(opf, /<(?:\w+:)?package\b[^>]*unique-identifier\s*=\s*["']([^"']+)/), quoted = uid && uid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const value = uid && one(opf, new RegExp(`<(?:\\w+:)?identifier\\b[^>]*\\bid\\s*=\\s*["']${quoted}["'][^>]*>([^<]*)<`)), uuid = one(opf, /identifier\b[^>]*>\s*(?:urn:uuid:)?([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/);
    return { how, idpf: value ? new Sha1().add(new TextEncoder().encode(value.replace(/[ \t\r\n]/g, ''))).bytes() : null, adobe: uuid ? Uint8Array.from(uuid.replace(/-/g, '').match(/../g), x => parseInt(x, 16)) : null };
  }
}
