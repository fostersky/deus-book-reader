// Answers what the page asks about a book, as the Android app does: a file inside it, a stretch of it, its cover.
import { store } from './store.js';
import { Zip } from './zip.js';

const MIME = Object.fromEntries(`html text/html,htm text/html,css text/css,js text/javascript,svg image/svg+xml,png image/png,jpg image/jpeg,jpeg image/jpeg,jpe image/jpeg,gif image/gif,webp image/webp,avif image/avif,bmp image/bmp,
ttf font/ttf,otf font/otf,ttc font/collection,woff font/woff,woff2 font/woff2,xhtml application/xhtml+xml,xht application/xhtml+xml,opf text/xml,ncx text/xml,xml text/xml,json application/json,
mp3 audio/mpeg,m4a audio/mp4,m4b audio/mp4,mp4 audio/mp4,aac audio/aac,ogg audio/ogg,oga audio/ogg,opus audio/ogg,flac audio/flac,wav audio/wav,weba audio/webm,webm audio/webm`.split(/,\s*/).map(x => x.split(' ')));
const kindOf = p => MIME[(/\.([^./]+)$/.exec(p) || ['', ''])[1].toLowerCase()] || 'application/octet-stream';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const open = new Map(); // the last few books, kept open while they are being read
const missing = () => new Response('', { status: 404 });
const answer = (body, type, more) => new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store', ...more } });
const plain = s => { try { return decodeURIComponent(s); } catch { return s; } };

/** The page says that it has saved something before it is quite there; so a miss is given another look. */
async function soon(get, good = Boolean, ms = 4000) {
  for (let wait = 15, end = Date.now() + ms; ; wait = Math.min(250, wait * 1.6)) { const v = await get(); if (good(v) || Date.now() > end) return v; await sleep(wait); }
}

async function zipOf(id, book) {
  if (!open.has(id)) {
    const z = Zip.open({ size: book.size, read: (at, n) => store.stretch(`${id}/book`, book.size, at, n) });
    open.set(id, z);
    z.catch(() => open.delete(id));
    if (open.size > 3) open.delete(open.keys().next().value);
  }
  return open.get(id);
}

/** The encoding a broken page claims for itself; the HTML parser would otherwise have to guess. */
function declared(b) {
  const m = /encoding=(["'])\s*([a-z0-9_-]{2,30})\s*\1/i.exec(String.fromCharCode(...b.subarray(0, 400)));
  return m ? m[2].toLowerCase() : 'utf-8';
}

/** A sound file, or the stretch of it that was asked for: a few megabytes at a time. */
async function sound(id, n, range) {
  const book = await soon(() => store.book(id), b => b && (b.audio || []).some(f => f.n === n)), f = book && (book.audio || []).find(f => f.n === n);
  if (!f) return missing();
  const m = /^bytes=(\d*)-(\d*)$/.exec((range || '').trim()), type = kindOf(f.name), key = `${id}/audio/${n}`;
  if (!m || !(m[1] || m[2])) {
    let at = 0;
    return answer(new ReadableStream({ async pull(c) { const b = await store.stretch(key, f.size, at, 1 << 20); at += b.length; if (b.length) c.enqueue(b); if (at >= f.size || !b.length) c.close(); } }), type, { 'Content-Length': f.size, 'Accept-Ranges': 'bytes' });
  }
  const from = m[1] ? +m[1] : Math.max(0, f.size - +m[2]), to = Math.min(f.size - 1, m[1] && m[2] ? +m[2] : f.size - 1, from + (1 << 22) - 1);
  if (from > to) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${f.size}` } });
  return new Response(await store.stretch(key, f.size, from, to - from + 1), { status: 206, headers: { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Length': to - from + 1, 'Content-Range': `bytes ${from}-${to}/${f.size}` } });
}

/** @param rest what comes after "book/" in the address, still encoded */
export async function answerBook(rest, query, range) {
  try {
    const [, id, what] = /^([0-9a-f]{16})\/(.*)$/.exec(rest) || [];
    if (!id) return missing();
    if (what.startsWith('audio/')) return await sound(id, parseInt(what.slice(6), 10), range);
    const book = await soon(() => store.book(id));
    if (!book) return missing();
    if (what === 'cover' || what === 'own' || what === 'photo') {
      const v = +query.get('v') || 0, get = k => store.picture(`${id}/${k}`);
      let p = what === 'own' ? await get('own') : null;
      if (!p) p = await soon(() => get(what === 'own' ? 'cover' : what), p => p && (what === 'own' || p.at >= v), v ? 4000 : 0); // still wearing it
      return p ? answer(p.data, 'image/jpeg') : missing();
    }
    if (what === 'raw') return answer(await store.stretch(`${id}/book`, book.size, +query.get('off') || 0, Math.min(+query.get('len') || 0, 1 << 24)), 'application/octet-stream');
    const zip = await zipOf(id, book);
    if (what === 'index') return answer(JSON.stringify(zip.index()), 'application/json');
    if (!what.startsWith('z/')) return missing();
    const path = plain(what.slice(2)).split('/').reduce((out, p) => { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); return out; }, []).join('/'), data = await zip.read(path);
    if (!data) return missing();
    let type = kindOf(path);
    if (type === 'text/html') type = 'application/xhtml+xml'; // EPUB pages are XHTML whatever the name says
    if (query.get('as') === 'html') type = `text/html; charset=${declared(data)}`;
    else if (/^text\/css|svg/.test(type)) type += '; charset=utf-8';
    return answer(data, type, { 'Content-Security-Policy': "default-src 'self' data: blob:; style-src 'self' 'unsafe-inline' data:; script-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'self'" });
  } catch (e) {
    open.clear();
    return new Response(String(e && e.message), { status: 500 });
  }
}
