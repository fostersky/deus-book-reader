// Both pages in Chromium 110, the oldest engine a Thor is likely to have; then Deus on the bottom screen.
import fs from 'node:fs';
const D = process.env.OLD_CHROME; // a folder with Chromium 110 and a playwright-core of its time
const pw = (await import(`${D}/node_modules/playwright-core/index.js`)).default;
const b = await pw.chromium.launch({ executablePath: `${D}/chromium`, args: ['--no-sandbox', '--headless', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], env: { ...process.env, LD_LIBRARY_PATH: `${D}/lib:${D}` } });
console.log('engine', b.version());
const ctx = await b.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2, hasTouch: true, bypassCSP: true }); const bad = [];
const watch = (p, n) => { p.on('pageerror', e => { bad.push(e.message); console.log(n, 'pageerror', e.message); }); p.on('console', m => { if (m.type() === 'error' && !/sandboxed/.test(m.text())) { bad.push(m.text()); console.log(n, 'error', m.text().slice(0, 200)); } }); };
const p = await ctx.newPage(); watch(p, 'top'); await p.goto('http://127.0.0.1:8203/app/index.html'); await p.waitForFunction(() => document.body.classList.contains('up'));
const q = await ctx.newPage(); watch(q, 'bottom'); await q.setViewportSize({ width: 620, height: 540 }); await q.goto('http://127.0.0.1:8203/app/lower.html'); await q.waitForFunction(() => document.body.classList.contains('up')); await q.waitForTimeout(600);
await q.screenshot({ path: '/tmp/h0.png' });
await q.locator('.card', { hasText: 'Orthodoxy' }).tap(); await p.waitForFunction(() => app.reader.isOpen && !app.reader.leaves.length && !app.reader.queue.busy, null, { timeout: 40000 });
await p.evaluate(() => app.reader.goTo(app.reader.book.placeAt(0.4))); await p.waitForTimeout(3000); await q.waitForTimeout(300);
await q.screenshot({ path: '/tmp/h1.png' }); await p.evaluate(() => app.menu(true)); await p.waitForTimeout(500); await p.screenshot({ path: '/tmp/h2.png' });
await p.evaluate(() => { document.querySelector('#r-swap').click(); }); await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/h3.png' });
console.log('errors:', bad.length);
// Deus itself on the bottom screen: nothing is sent, the button moves the app at once, no question asked
const r = await ctx.newPage(); watch(r, 'app below'); await r.setViewportSize({ width: 620, height: 540 }); await r.addInitScript(() => { window.__screen = '{"bottom":true,"others":1}'; window.swaps = 0; document.addEventListener('dev-swap', () => window.swaps++); });
await r.goto('http://127.0.0.1:8203/app/index.html'); await r.waitForFunction(() => document.body.classList.contains('up')); await r.waitForTimeout(500);
console.log('on the bottom, says:', JSON.stringify(await r.evaluate(() => app.below.said)), 'shows', await r.evaluate(() => [document.body.classList.contains('reading') ? 'a book' : 'the shelf', app.lib.books.length + ' books']));
await r.click('#lib-swap'); await r.waitForTimeout(200); console.log('button there:', await r.evaluate(() => [document.querySelector('#lib-swap').getAttribute('aria-label'), 'moves', window.swaps, 'dialog', !document.querySelector('#dialog').hidden]));
await r.screenshot({ path: '/tmp/h4.png' });
// the Settings screen
const photo = fs.readFileSync(process.env.PHOTO || '/tmp/pics/wide.jpg').toString('base64');
await r.evaluate(async b64 => { const id = app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)).id; await fetch(`/dev/photo?id=${id}`, { method: 'POST', body: Uint8Array.from(atob(b64), c => c.charCodeAt(0)) }); deus.on({ type: 'photo', id, ok: true }); }, photo); await r.waitForTimeout(1500);
await r.locator('#s-list button', { hasText: 'Bottom' }).first().tap(); await r.locator('.cloths button', { hasText: 'Oxblood' }).tap(); await r.waitForTimeout(1300); await r.screenshot({ path: '/tmp/h5.png' });
await r.locator('#s-pages').tap(); await r.waitForFunction(() => app.studio.sample && document.querySelector('.words')); await r.waitForTimeout(800); const was = await r.locator('.words b').textContent();
await r.locator('.words .big').tap(); await r.locator('.words .big').tap(); await r.waitForTimeout(700); console.log('settings:', was, 'then', await r.locator('.words b').textContent(), JSON.stringify(await r.evaluate(() => app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)).meta.look))); await r.screenshot({ path: '/tmp/h6.png' });
await r.evaluate(() => { const c = [...document.querySelectorAll('#s-list button')].find(b => b.textContent === 'Back to the standard page'); c.click(); }); await r.waitForTimeout(500); await r.locator('#s-book').tap(); await r.waitForTimeout(500); await r.evaluate(() => { [...document.querySelectorAll('#s-list button')].find(b => b.textContent === 'Back to how it came').click(); }); await r.waitForTimeout(1000); await r.locator('#s-close').tap();
// listening, with the quick and silent voice (the server needs DEUS=-Ddeus.quick=true), and the free library
await r.evaluate(async () => { app.settings.heardOf = true; await app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title))); await app.reader.goTo({ i: 6, o: 3000 }, { remember: false }); }); await r.waitForTimeout(2500);
await r.evaluate(() => { app.listening.start(); }); await r.waitForFunction(() => app.listening.state === 'on', null, { timeout: 30000 }); await r.waitForTimeout(900); await r.screenshot({ path: '/tmp/h7.png' });
const said = () => r.evaluate(() => { const T = app.listening.teller, c = T.clips[0]; return [c.p.text.slice(c.words[c.k].from, c.words[c.k].to), app.reader.lit().length]; });
const a = await said(); await r.waitForTimeout(1500); console.log('listening:', a, 'then', await said()); await r.evaluate(() => { deus.key('ok', 0); }); await r.waitForTimeout(200); console.log('paused:', await r.evaluate(() => app.listening.state)); await r.evaluate(() => { app.leave(); app.free.open(); }); await r.waitForSelector('.pick'); await r.waitForTimeout(600);
await r.fill('#f-words', 'dostoevsky'); await r.waitForTimeout(900); console.log('free library:', await r.evaluate(() => [app.free.found.length, document.querySelectorAll('.pick b')[1].textContent])); await r.screenshot({ path: '/tmp/h8.png' });
console.log('errors in all:', bad.filter(t => !/404|500/.test(t)).length);
fs.writeFileSync('/tmp/shots.txt', [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => `/tmp/h${i}.png`).join('\n') + '\n');
await b.close();
