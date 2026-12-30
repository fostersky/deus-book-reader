// Random, impatient use of the Settings screen; then every book must be wearing what its notes say. fidget.mjs [screen] [secs] [seed] [port]
import { start } from './kit.mjs';
import fs from 'node:fs';
const [,, screen = 'top', secs = 40, seed0 = 1, port = 8202] = process.argv;
const { b, p } = await start(screen, +port);
let seed = +seed0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = l => l[Math.floor(rnd() * l.length)];
const beat = async (fn, arg) => { let t; const stuck = new Promise((_, r) => { t = setTimeout(() => r(new Error('STUCK')), 15000); }); try { return await Promise.race([p.evaluate(fn, arg), stuck]); } finally { clearTimeout(t); } };
const photos = ['/tmp/pics/wide.jpg', '/tmp/pics/tall.jpg'].map(f => fs.readFileSync(f).toString('base64')), last = [];
try {
  await beat(() => { document.addEventListener('dev-photo', e => { window.wanted = e.detail; }); app.studio.open(); });
  const end = Date.now() + secs * 1000; let n = 0;
  while (Date.now() < end) {
    const r = rnd(), a = r < 0.42 ? ['press', rnd()] : r < 0.55 ? ['slide', rnd(), rnd()] : r < 0.63 ? ['tab'] : r < 0.7 ? ['along', rnd() < .5 ? 1 : -1] : r < 0.76 ? ['close and open'] : r < 0.82 ? ['drag', rnd(), rnd()] : r < 0.86 ? ['photo', rnd() < .5 ? 0 : 1] : r < 0.95 ? ['key', pick(['up', 'down', 'left', 'right', 'ok', 'l1', 'r1', 'y', 'back'])] : r < 0.97 ? ['read'] : ['wait', rnd() * 900];
    last.push(a.join(' ')); if (last.length > 12) last.shift();
    if (!(await beat(() => app.studio.shown || document.body.classList.contains('reading')))) await beat(() => { app.studio.open(); });
    if (a[0] === 'press') await beat(f => { if (!document.querySelector('#dialog').hidden) { deus.back(); return; } const l = [...document.querySelectorAll('#s-list button')].filter(x => !/photo|Change the/i.test(x.getAttribute('aria-label') || x.textContent)); const x = l[Math.floor(f * l.length)]; if (x) x.click(); }, a[1]);
    if (a[0] === 'slide') await beat(([f, v]) => { const l = [...document.querySelectorAll('#s-list input[type=range]')], x = l[Math.floor(f * l.length)]; if (!x) return; for (const k of [0.3, 0.7, 1]) { x.value = +x.value + (v * x.max - x.value) * k; x.dispatchEvent(new Event('input')); } x.dispatchEvent(new Event('change')); }, a.slice(1));
    if (a[0] === 'tab') await beat(() => { if (app.studio.shown) document.querySelector({ book: '#s-pages', pages: '#s-listen', listen: '#s-book' }[app.studio.tab]).click(); });
    if (a[0] === 'along') await beat(d => { if (app.studio.shown) app.studio.along(d); }, a[1]);
    if (a[0] === 'close and open') await beat(() => { app.studio.close(); if (!document.body.classList.contains('reading')) app.studio.open(); });
    if (a[0] === 'drag') { const q = await beat(() => { const r = document.querySelector('.tome canvas').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }); if (q[2]) { await p.mouse.move(q[0] + q[2] * .5, q[1] + q[3] * .5); await p.mouse.down(); await p.mouse.move(q[0] + q[2] * a[1], q[1] + q[3] * a[2], { steps: 4 }); await p.mouse.up(); } }
    if (a[0] === 'photo') await beat(async b64 => { const id = app.studio.id || app.lib.current.id; await fetch(`/dev/photo?id=${id}`, { method: 'POST', body: Uint8Array.from(atob(b64), c => c.charCodeAt(0)) }); deus.on({ type: 'photo', id, ok: true }); }, photos[a[1]]);
    if (a[0] === 'key') await beat(k => { deus.key(k, 0); }, a[1]);
    if (a[0] === 'read') { await beat(() => { app.studio.close(); app.open(app.lib.current); }); await p.waitForTimeout(500 + rnd() * 1500); await beat(() => { app.leave(); app.studio.open(); }); }
    if (a[0] === 'wait') await p.waitForTimeout(a[1]);
    await p.waitForTimeout(rnd() * 160); n++;
  }
  await beat(() => { deus.back(); app.studio.close(); if (document.body.classList.contains('reading')) app.leave(); }); await p.waitForTimeout(1500); await beat(async () => { await app.studio.busy; });
  // does each saved cover match the saved look?
  const wrong = await p.evaluate(async () => {
    const J = await import('/app/js/jacket.js'), out = []; app.lib.load();
    for (const rec of app.lib.books) {
      const look = J.jacketOf(rec), own = await J.ownPicture(rec), photo = rec.photo ? await J.picture(`/book/${rec.id}/photo?v=${rec.photo}`) : null, worn = await J.picture(`/book/${rec.id}/cover?v=${rec.cover}&n=${Math.random()}`);
      const w = 60, h = Math.round(60 / J.shapeFor(look, own)), get = draw => { const c = document.createElement('canvas'); c.width = w * 8; c.height = h * 8; const x = c.getContext('2d'); draw(x, c.width, c.height); const s = document.createElement('canvas'); s.width = w; s.height = h; const y = s.getContext('2d', { willReadFrequently: true }); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, w, h); return y.getImageData(0, 0, w, h).data; };
      const a = get((x, W, H) => J.drawJacket(x, W, H, look, { own, photo }, rec.meta.title, rec.meta.author || '')), b = get((x, W, H) => x.drawImage(worn, 0, 0, W, H));
      let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); d /= a.length;
      if (d > 6 || Math.abs(worn.naturalWidth / worn.naturalHeight - w / h) > 0.03) out.push(`${rec.meta.title}: ${look.kind} ${look.cloth}, off by ${d.toFixed(1)}`);
    }
    return out;
  });
  const s = await beat(() => ({ frames: document.querySelectorAll('#frames iframe').length, shown: app.studio.shown, words: app.settings.words, kinds: app.lib.books.map(b => (b.meta.look || { kind: '-' }).kind).join(',') }));
  console.log(screen, 'seed', seed0, `${n} actions`, JSON.stringify(s), wrong.length ? `COVERS WRONG ${JSON.stringify(wrong)}` : 'every cover as noted', p.problems.length ? `PROBLEMS ${JSON.stringify([...new Set(p.problems)].slice(0, 4))}` : 'clean');
} catch (e) { console.log('!!', e.message, 'after', last.join(' | ')); }
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(0);
