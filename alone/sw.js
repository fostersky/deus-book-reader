// Stands between the page and the internet: hands out the app's own files, so that it opens without a connection,
// and whatever is inside a book. dev/site.mjs puts the names of the files in and packs this into one file.
import { answerBook } from './answer.js';

const { VERSION, FIRST, LATER } = self.DEUS; // FIRST has to be there before the app can open, LATER may come when it likes
const ROOT = new URL('./', self.location).pathname, CACHE = `deus ${VERSION}`, SHARED = ['deus voices', 'deus people'];
// With these two, the page may use several processor cores at once, which the voice is glad of.
const ALONE = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' };

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE), old = (await caches.keys()).filter(k => k.startsWith('deus ') && k !== CACHE && !SHARED.includes(k));
  await Promise.all(FIRST.map(async ([path, mark]) => { // what hasn't changed since the last version needn't come over the line again
    for (const k of old) { const had = await (await caches.open(k)).match(`${ROOT}${path}?${mark}`); if (had) return c.put(`${ROOT}${path}?${mark}`, had); }
    const r = await fetch(`${ROOT}${path}`, { cache: 'reload' });
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return c.put(`${ROOT}${path}?${mark}`, r);
  }));
  // the rest is taken over as far as it was there
  for (const k of old) { const had = await caches.open(k); await Promise.all(LATER.map(async ([path, mark]) => { const key = `${ROOT}${path}?${mark}`, r = await had.match(key); if (r) await c.put(key, r); })).catch(() => {}); }
  if (!old.length) await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('deus ') && k !== CACHE && !SHARED.includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('message', e => {
  if (e.data === 'now') self.skipWaiting();
  if (e.data && e.data.rest) e.waitUntil((async () => { // one after another, so that nothing else has to wait for them
    const c = await caches.open(CACHE), without = new RegExp(e.data.without);
    for (const [path, mark] of LATER) { if (without.test(path)) continue; const key = `${ROOT}${path}?${mark}`; if (await c.match(key)) continue; const r = await fetch(`${ROOT}${path}`).catch(() => null); if (!r) return; if (r.ok) await c.put(key, r); }
  })());
});

const marks = new Map([...FIRST, ...LATER]);
async function own(path) {
  const mark = marks.get(path), key = `${ROOT}${path}?${mark}`, c = mark && await caches.open(CACHE), had = c && await c.match(key);
  if (had) return had;
  const r = await fetch(`${ROOT}${path}`);
  if (c && r.ok) await c.put(key, r.clone());
  return r;
}
const alone = async r => { const got = await r, h = new Headers(got.headers); for (const [k, v] of Object.entries(ALONE)) h.set(k, v); return new Response(got.body, { status: got.status, headers: h }); };

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin || !u.pathname.startsWith(ROOT) || e.request.method !== 'GET') return;
  const path = decodeURI(u.pathname.slice(ROOT.length));
  if (path.startsWith('book/')) { const got = answerBook(u.pathname.slice(ROOT.length + 5), u.searchParams, e.request.headers.get('range')); return e.respondWith(e.request.mode === 'navigate' ? alone(got) : got); }
  if (path.startsWith('free/cover/')) { const n = parseInt(path.slice(11), 10); return e.respondWith(fetch(`https://www.gutenberg.org/cache/epub/${n}/pg${n}.cover.medium.jpg`, { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => new Response('', { status: 404 }))); }
  if (path === '' || path === 'index.html') return e.respondWith(alone(own('index.html')));
  if (marks.has(path)) return e.respondWith(/worker/.test(e.request.destination) || /\.mjs$|voice/.test(path) ? alone(own(path)) : own(path));
});
