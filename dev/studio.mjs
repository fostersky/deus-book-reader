// The Settings screen, step by step, on either screen. studio.mjs [top|bottom] [port]
import { start } from './kit.mjs';
import fs from 'node:fs';
const [,, screen = 'top', port = 8203] = process.argv, shots = [];
const { b, p } = await start(screen, +port), problems = []; p.on('pageerror', e => problems.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
const snap = async n => { await p.waitForTimeout(650); const f = `/tmp/st-${screen}-${n}.png`; await p.screenshot({ path: f }); shots.push(f); };
const give = (f = '/tmp/pics/wide.jpg') => p.evaluate(async b64 => { const id = window.wanted || app.studio.id; await fetch(`/dev/photo?id=${id}`, { method: 'POST', body: Uint8Array.from(atob(b64), c => c.charCodeAt(0)) }); deus.on({ type: 'photo', id, ok: true }); }, fs.readFileSync(f).toString('base64'));
await p.evaluate(() => { document.addEventListener('dev-photo', e => { window.wanted = e.detail; }); app.lib.load(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)).id); });
await p.waitForTimeout(500); await snap('shelf');
await p.locator('#lib-set').tap(); await snap('own');
await p.locator('.covers button', { hasText: 'photo' }).tap(); console.log('asked for a photo for', await p.evaluate(() => window.wanted));
await give(); await snap('photo');
await p.evaluate(() => { const s = app.studio; s.alter({ words: 'top', shade: 0.3 }); }); await snap('titled');
await p.evaluate(() => { document.querySelector('#s-list').scrollTop = 9999; }); await snap('more');
await p.evaluate(() => { app.studio.alter({ kind: 'plain', cloth: 'oxblood', ink: 'gold' }); document.querySelector('#s-list').scrollTop = 0; }); await snap('plain');
await p.evaluate(() => { app.studio.alter({ kind: 'own', cloth: 'forest' }); }); await snap('bound');
await p.locator('#s-pages').tap(); await p.waitForTimeout(1500); await snap('pages');
console.log(problems.length ? problems : 'no errors'); fs.writeFileSync('/tmp/shots.txt', shots.join('\n') + '\n');
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(0);
