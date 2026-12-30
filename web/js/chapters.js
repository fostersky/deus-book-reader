// The chapters inside an audiobook file: M4B and M4A keep them in one of two places, MP3 in its tag.

const text = b => new TextDecoder(b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(b).replace(/^\ufeff/, '').replace(/\0+$/, '').trim();

/** @returns [[start in seconds, title], ...], empty when the file has none */
export async function chaptersOf(url, { size = 0, name = '' }) {
  const get = async (from, n) => {
    const r = await fetch(url, { headers: { Range: `bytes=${from}-${Math.min(size, from + n) - 1}` } });
    const b = new Uint8Array(await r.arrayBuffer());
    return r.status === 206 && b.length <= n ? b : b.subarray(from, from + n);
  };
  const head = await get(0, 16);
  const list = String.fromCharCode(...head.subarray(4, 8)) === 'ftyp' ? await inMp4(get, size) : String.fromCharCode(...head.subarray(0, 3)) === 'ID3' ? await inMp3(get, head) : [];
  return list.sort((a, b) => a[0] - b[0]).map(([t, title], i) => [Math.round(t * 1000) / 1000, title || `Chapter ${i + 1}`]);
}

// -------------------------------------------------------------------- MP4

/** The boxes in a stretch of bytes: [{type, from, to}], without their headers. */
function boxes(b, from = 0, to = b.length) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = [];
  while (from + 8 <= to) {
    let n = v.getUint32(from), h = 8;
    if (n === 1 && from + 16 <= to) { n = v.getUint32(from + 8) * 2 ** 32 + v.getUint32(from + 12); h = 16; }
    if (n === 0) n = to - from;
    if (n < h) break;
    out.push({ type: String.fromCharCode(b[from + 4], b[from + 5], b[from + 6], b[from + 7]), from: from + h, to: Math.min(to, from + n) });
    from += n;
  }
  return out;
}

async function inMp4(get, size) {
  let moov = null;
  for (let at = 0, n = 0; at + 8 <= size && n < 60 && !moov; n++) {
    const h = await get(at, 16), v = new DataView(h.buffer, h.byteOffset, h.byteLength);
    let len = v.getUint32(0);
    if (len === 1) len = v.getUint32(8) * 2 ** 32 + v.getUint32(12); else if (len === 0) len = size - at;
    if (len < 8) break;
    if (String.fromCharCode(h[4], h[5], h[6], h[7]) === 'moov') { if (len > 8e7) return []; moov = await get(at, len); }
    at += len;
  }
  if (!moov) return [];
  const v = new DataView(moov.buffer, moov.byteOffset, moov.byteLength), find = (p, ...path) => path.reduce((q, t) => q && boxes(moov, q.from, q.to).find(x => x.type === t), p);
  const root = boxes(moov)[0], traks = boxes(moov, root.from, root.to).filter(x => x.type === 'trak');
  // a track of titles that another track calls its chapters
  for (const t of traks) {
    const refs = find(t, 'tref', 'chap');
    for (let r = refs ? refs.from : 1; refs && r + 4 <= refs.to; r += 4) {
      const id = v.getUint32(r), trak = traks.find(x => { const k = find(x, 'tkhd'); return k && v.getUint32(k.from + (moov[k.from] === 1 ? 20 : 12)) === id; });
      const got = trak && await titles(trak).catch(() => []);
      if (got && got.length) return got;
    }
  }
  const c = find(root, 'udta', 'chpl');
  if (!c) return [];
  let at = c.from + (moov[c.from] === 1 ? 8 : 4);
  const out = [];
  for (let n = moov[at++]; n > 0 && at + 9 <= c.to; n--) {
    const start = (v.getUint32(at) * 2 ** 32 + v.getUint32(at + 4)) / 1e7, len = moov[at + 8];
    out.push([start, text(moov.subarray(at + 9, at + 9 + len))]);
    at += 9 + len;
  }
  return out;

  async function titles(trak) {
    const mdhd = find(trak, 'mdia', 'mdhd'), stbl = find(trak, 'mdia', 'minf', 'stbl'), scale = v.getUint32(mdhd.from + (moov[mdhd.from] === 1 ? 20 : 12));
    const [stts, stsz, stsc] = ['stts', 'stsz', 'stsc'].map(k => find(stbl, k)), co = find(stbl, 'stco') || find(stbl, 'co64'), wide = co.type === 'co64';
    const starts = [], sizes = [], places = [];
    for (let i = 0, t = 0; i < v.getUint32(stts.from + 4); i++) for (let n = v.getUint32(stts.from + 8 + i * 8), d = v.getUint32(stts.from + 12 + i * 8); n > 0 && starts.length < 2000; n--) { starts.push(t / scale); t += d; }
    const same = v.getUint32(stsz.from + 4), count = Math.min(2000, v.getUint32(stsz.from + 8));
    for (let i = 0; i < count; i++) sizes.push(same || v.getUint32(stsz.from + 12 + i * 4));
    const runs = v.getUint32(stsc.from + 4), chunks = v.getUint32(co.from + 4);
    for (let c = 0, r = 0, s = 0; c < chunks && s < count; c++) {
      while (r + 1 < runs && v.getUint32(stsc.from + 8 + (r + 1) * 12) <= c + 1) r++;
      let at = wide ? v.getUint32(co.from + 8 + c * 8) * 2 ** 32 + v.getUint32(co.from + 12 + c * 8) : v.getUint32(co.from + 8 + c * 4);
      for (let n = v.getUint32(stsc.from + 12 + r * 12); n > 0 && s < count; n--) { places.push(at); at += sizes[s++]; }
    }
    const out = [];
    for (let i = 0; i < places.length; i++) {
      const b = await get(places[i], Math.min(sizes[i], 600)), n = b[0] << 8 | b[1];
      out.push([starts[i], text(b.subarray(2, 2 + n))]);
    }
    return out;
  }
}

// -------------------------------------------------------------------- MP3

async function inMp3(get, head) {
  const seven = (b, i) => b[i] << 21 | b[i + 1] << 14 | b[i + 2] << 7 | b[i + 3], len = seven(head, 6), ver = head[3];
  if (ver < 3 || len > 6e7) return [];
  const b = await get(10, len), v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = [];
  const size = i => ver === 4 ? seven(b, i) : v.getUint32(i);
  for (let at = 0; at + 10 <= b.length && b[at]; at += 10 + size(at + 4)) {
    if (String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]) !== 'CHAP') continue;
    const end = Math.min(b.length, at + 10 + size(at + 4));
    let p = at + 10, title = '';
    while (p < end && b[p]) p++;
    const start = v.getUint32(p + 1) / 1000;
    for (p += 17; p + 10 <= end; p += 10 + size(p + 4)) {
      if (String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]) !== 'TIT2') continue;
      const raw = b.subarray(p + 11, p + 10 + size(p + 4)), kind = b[p + 10];
      title = kind === 0 ? [...raw].map(c => String.fromCharCode(c)).join('').replace(/\0+$/, '') : kind === 2 ? new TextDecoder('utf-16be').decode(raw).replace(/\0+$/, '') : text(raw);
    }
    out.push([start, title]);
  }
  return out;
}
