// Takes the pictures that are in docs, where some of them stand one above the other: pictures.mjs <port> <photo for a cover> <folder>
// The server needs DEUS="-Ddeus.quick=true" and Orthodoxy, and is given a fresh shelf.
import { start } from './kit.mjs';
import fs from 'node:fs';
const [,, port = 8204, photo = '/tmp/pics/tall.jpg', out = '/tmp/docs'] = process.argv;
fs.mkdirSync(out, { recursive: true });
const { b, p } = await start('top', +port), snap = async (n, ms = 650) => { await p.waitForTimeout(ms); await p.screenshot({ path: `${out}/${n}.png` }); };
await p.evaluate(async () => { app.settings.heardOf = true; await app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title))); }); await p.still();
await p.evaluate(() => app.reader.goTo({ i: 6, o: 6000 }, { remember: false })); await p.waitForTimeout(1300); await p.still();
await p.key('l3'); await p.waitForFunction(() => app.listening.state === 'on'); for (let i = 0; i < 4; i++) await p.key('right', 250);
await p.waitForFunction(() => { const T = app.listening.teller, c = T.clips[0]; return c && c.k >= 0 && c.p.text.slice(c.words[c.k].from, c.words[c.k].to) === 'hero'; });
await snap('player', 0); await p.key('ok', 300);
await p.evaluate(() => app.listening.sheet()); await snap('listening');
await p.key('back', 200); await p.evaluate(() => { app.listening.stop(); app.leave(); }); await p.waitForTimeout(900);
await p.evaluate(() => app.free.open()); await p.waitForSelector('.pick'); await snap('free', 2500);
await p.evaluate(() => app.free.close ? app.free.close() : deus.key('back', 0)); await p.waitForTimeout(500);
await p.evaluate(() => { document.addEventListener('dev-photo', e => { window.wanted = e.detail; }); app.lib.load(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)).id); }); await p.waitForTimeout(500);
await p.locator('#lib-set').tap(); await p.waitForTimeout(700); await p.locator('.covers button', { hasText: 'photo' }).tap();
await p.evaluate(async b64 => { const id = window.wanted; await fetch(`/dev/photo?id=${id}`, { method: 'POST', body: Uint8Array.from(atob(b64), c => c.charCodeAt(0)) }); deus.on({ type: 'photo', id, ok: true }); }, fs.readFileSync(photo).toString('base64'));
await p.waitForTimeout(1500); await p.evaluate(() => { app.studio.alter({ words: 'top', cloth: 'oxblood', zoom: 1.07 }); document.querySelector('#s-list').scrollTop = 0; }); await snap('cover');
await p.locator('#s-pages').tap(); await snap('pages', 1800);
console.log('problems', p.problems.filter(t => !/404|Failed to load/.test(t)).length);
await b.close();
