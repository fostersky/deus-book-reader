// What the Settings screen does to a book: covers, names, quick exits, and the way back. dress.mjs [top|bottom] [port]
import { start } from './kit.mjs';
import fs from 'node:fs'; import crypto from 'node:crypto';
const [,, screen = 'top', port = 8203] = process.argv, dir = `/tmp/dev-${port}/library`;
const { b, p } = await start(screen, +port);
let bad = 0, good = 0;
const is = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? good++ : bad++; console.log(ok ? '  ok  ' : '  BAD ', what, ok ? '' : `got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`); };
const sum = (id, f) => { try { return crypto.createHash('md5').update(fs.readFileSync(`${dir}/${id}/${f}`)).digest('hex').slice(0, 8); } catch { return null; } };
const meta = id => JSON.parse(fs.readFileSync(`${dir}/${id}/meta.json`, 'utf8')), state = id => { try { return JSON.parse(fs.readFileSync(`${dir}/${id}/state.json`, 'utf8')); } catch { return {}; } };
const idOf = re => p.evaluate(re => app.lib.books.find(b => new RegExp(re).test(b.meta.title)).id, re.source || re);
const saved = async () => { await p.waitForTimeout(700); await p.evaluate(async () => { await app.studio.busy; }); await p.waitForTimeout(60); };
const settled = () => p.waitForFunction(() => document.querySelector('#s-list').children.length > 0 && (app.studio.tab === 'pages' ? app.studio.sample && !app.studio.drawing : app.studio.pics.own), null, { timeout: 20000 });
const photo = (id, f) => p.evaluate(async ([id, b64]) => { await fetch(`/dev/photo?id=${id}`, { method: 'POST', body: Uint8Array.from(atob(b64), c => c.charCodeAt(0)) }); deus.on({ type: 'photo', id, ok: true }); }, [id, fs.readFileSync(f).toString('base64')]);
const tapOn = t => p.locator('#studio button', { hasText: t }).first().tap();
const look = () => p.evaluate(() => app.studio.look);
await p.evaluate(() => { document.addEventListener('dev-photo', e => { window.wanted = e.detail; }); });

const orth = await idOf(/Orthodoxy/), moby = await idOf(/Moby/), guide = await idOf(/Start Here/), pdf = await p.evaluate(() => app.lib.books.find(b => b.type === 'pdf').id), waste = await idOf(/Waste/);
const first = sum(orth, 'cover.jpg');

console.log('A photo on a cover');
await p.evaluate(id => app.lib.load(id), orth); await p.locator('#plate button').nth(1).tap(); await p.locator('#dialog button', { hasText: 'Change how it looks' }).tap(); await settled();
is('opens on the right book', await p.locator('#s-title').textContent(), 'Orthodoxy');
await tapOn('Add a photo'); is('asks Android for a photo for this book', await p.evaluate(() => window.wanted), orth);
await photo(orth, '/tmp/pics/wide.jpg'); await settled(); await saved();
is('the photo is on', [(await look()).kind, meta(orth).look.kind], ['photo', 'photo']);
is('the cover on disk is a new one, the old one is kept', [sum(orth, 'cover.jpg') !== first, sum(orth, 'own.jpg')], [true, first]);
const box = await p.locator('.tome canvas').boundingBox(), cdp = await p.context().newCDPSession(p);
const touch = async (type, pts) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }); await p.waitForTimeout(type === 'touchEnd' ? 250 : 12); }; // no thumb is faster
const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
await touch('touchStart', [[cx, cy]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[cx - i * 6, cy]]); await touch('touchEnd', []);
const x1 = (await look()).x; is('a drag to the left shows more of the right', x1 > 0.55, true);
await touch('touchStart', [[cx - 20, cy], [cx + 20, cy]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[cx - 20 - i * 5, cy], [cx + 20 + i * 5, cy]]); await touch('touchEnd', []);
const z = (await look()).zoom; is('a pinch enlarges it', z > 2 && z < 4, true);
is('and the slider agrees', await p.evaluate(() => Math.round(Math.pow(5, app.studio.zoomBar.querySelector('input').value / 100) * 10) / 10), Math.round(z * 10) / 10);
for (let i = 0; i < 30; i++) await p.evaluate(() => app.studio.alter({ x: app.studio.look.x + 0.1 }, false)); // far too much
await touch('touchStart', [[cx, cy]]); for (let i = 1; i <= 8; i++) await touch('touchMove', [[cx - i * 6, cy]]); await touch('touchEnd', []);
is('it can\u2019t be pulled off the cover', (await look()).x <= 1, true);
const c1 = sum(orth, 'cover.jpg'); await tapOn('Top'); await p.locator('.inks button', { hasText: 'Gold' }).tap();
await p.locator('#s-close').tap(); await p.waitForTimeout(400); await p.evaluate(async () => { await app.studio.busy; });
is('closing at once still saves', [meta(orth).look.words, meta(orth).look.ink, sum(orth, 'cover.jpg') !== c1], ['top', 'gold', true]);
is('the shelf shows it', await p.evaluate(id => { const b = app.lib.get(id), n = app.lib.vols[app.lib.books.indexOf(b)].querySelector('img').src; return n.endsWith(`v=${b.cover}`); }, orth), true);

console.log('Changing books in a hurry');
await p.evaluate(id => app.studio.open(id, 'book'), moby); await settled(); const m1 = sum(moby, 'cover.jpg');
await tapOn('Plain cloth'); await p.evaluate(id => app.studio.show(id, 'book'), waste); await settled(); await saved();
is('the change stays with the book it was made for', [meta(moby).look.kind, !!meta(waste).look, sum(moby, 'own.jpg') === m1], ['plain', false, true]);
await p.evaluate(id => app.studio.show(id, 'book'), moby); await settled(); await p.locator('.cloths button', { hasText: 'Bone' }).tap(); is('pale cloth gets dark letters', (await look()).ink, 'black');
await p.locator('.cloths button', { hasText: 'Navy' }).tap(); is('and dark cloth pale ones', (await look()).ink, 'cream');
await p.evaluate(id => { app.studio.close(); app.open(app.lib.get(id), { fresh: true }); }, moby); await p.waitForFunction(() => app.reader.isOpen); await p.still(30000);
is('opened straight away, the book wears it', await p.evaluate(() => [app.reader.book.jacket.kind, app.reader.book.jacket.cloth, app.reader.book.boardColour.map(Math.round)]), ['plain', 'navy', [23, 34, 63]]);
await p.screenshot({ path: `/tmp/dr-${screen}-board.png` }); await p.evaluate(() => app.leave()); await p.waitForTimeout(400);

console.log('Names');
await p.evaluate(id => app.studio.open(id, 'book'), guide); await settled(); const g1 = sum(guide, 'cover.jpg');
await p.locator('.field', { hasText: 'Title' }).tap(); is('the old name is there to edit', await p.locator('#dialog input').inputValue(), 'Start Here');
await p.locator('#dialog input').fill('  Read   Me First '); await p.locator('#dialog button', { hasText: 'Save' }).tap(); await p.waitForTimeout(500); await saved();
is('renamed, with the spaces tidied', [meta(guide).title, meta(guide).was], ['Read Me First', { title: 'Start Here', author: meta(guide).was.author }]);
is('a cover that Deus lettered gets the new name', sum(guide, 'cover.jpg') !== g1, true);
await p.locator('.field', { hasText: 'Author' }).tap(); await p.locator('#dialog input').fill('Nobody'); await p.keyboard.press('Enter'); await p.waitForTimeout(500); await saved();
is('Enter saves too', meta(guide).author, 'Nobody');
await p.locator('.field', { hasText: 'Title' }).tap(); await p.locator('#dialog input').fill('   '); await p.locator('#dialog button', { hasText: 'Save' }).tap(); await p.waitForTimeout(300);
is('an empty title is not taken', meta(guide).title, 'Read Me First');
await tapOn('Back to how it came'); await p.waitForTimeout(500); await saved();
is('and back again', [meta(guide).title, meta(guide).was, meta(guide).look], ['Start Here', undefined, undefined]);
await p.evaluate(id => app.studio.show(id, 'book'), orth); await settled(); await tapOn('Back to how it came'); await p.waitForTimeout(400); await saved();
is('the first book has its own cover back, to the byte', [sum(orth, 'cover.jpg'), sum(orth, 'own.jpg'), meta(orth).look], [first, null, undefined]);
is('its photo is kept for another time', await p.locator('.covers button').nth(1).textContent(), 'Your photo');

console.log('News from the picker at odd moments');
await p.locator('#s-close').tap(); await p.waitForTimeout(300);
await p.evaluate(id => app.open(app.lib.get(id), { quick: true }), waste); await p.waitForFunction(() => app.reader.isOpen); await photo(waste, '/tmp/pics/tall.jpg'); await settled(); await saved();
is('while reading: the book closes and its cover comes up', [await p.evaluate(() => document.body.classList.contains('reading')), await p.evaluate(() => app.studio.id), meta(waste).look.kind], [false, waste, 'photo']);
await p.evaluate(id => deus.on({ type: 'photo', id, ok: false, reason: 'damaged' }), waste); is('a file that is no picture', await p.locator('#toast').textContent(), 'Deus couldn\u2019t read that picture. Try another one.');
await p.evaluate(id => app.studio.show(id, 'book'), pdf); await settled(); is('a PDF has no boards to bind', await p.locator('.opt', { hasText: 'Binding' }).count(), 0);
await tapOn('Plain cloth'); await saved(); is('but can wear cloth', [meta(pdf).look.kind, await p.locator('.cloths').count()], ['plain', 1]);

console.log('Pages');
await p.evaluate(id => app.studio.show(id, 'pages'), orth); await settled(); await p.waitForTimeout(300);
const shape = screen === 'top' ? 'wide' : 'square', want = screen === 'top' ? 200 : 100;
await p.evaluate(w => { const s = app.studio, bar = document.querySelector('.words input'); const { least, most } = (() => { const { W, H } = s.screen(); const L = app.settings; return s.sample.book.reach({ ...s.sample.book.room }, s.sample.book.set); })(); bar.value = Math.round(Math.log(w / least) / Math.log(most / least) * 1000); bar.dispatchEvent(new Event('input')); bar.dispatchEvent(new Event('change')); }, want); await p.waitForTimeout(900);
is('the slider sets the words', [await p.evaluate(s => app.settings.words[s], shape), await p.locator('.words b').textContent()], [want, `About ${want}`]);
const size = () => p.evaluate(() => +app.studio.sample.book.scale.toFixed(3)), s1 = await size();
await p.locator('.opt', { hasText: 'Margins' }).locator('button', { hasText: 'Wide' }).tap(); await p.waitForTimeout(700); const s2 = await size();
is('wider margins leave the letters alone', Math.abs(s2 / s1 - 1) < 0.05, true); is('and the number follows', await p.evaluate(s => app.settings.words[s], shape) < want, true);
await tapOn('Only this book'); await p.waitForTimeout(400); await p.locator('.papers button', { hasText: 'Rose' }).tap(); await p.waitForTimeout(500);
is('one book can differ from the rest', [state(orth).look.paper, await p.evaluate(() => app.settings.paper)], ['rose', 'cream']);
await p.evaluate(id => { app.studio.close(); app.open(app.lib.get(id), { quick: true }); }, orth); await p.waitForFunction(() => app.reader.isOpen); is('and opens that way', await p.evaluate(() => app.reader.book.tone.key), 'rose');
await p.evaluate(() => app.leave()); await p.evaluate(id => app.open(app.lib.get(id), { quick: true }), waste); await p.waitForFunction(() => app.reader.isOpen); is('while others don\u2019t', await p.evaluate(() => app.reader.book.tone.key), 'cream');
await p.evaluate(() => app.leave()); await p.evaluate(id => app.studio.open(id, 'pages'), orth); await settled(); await p.waitForTimeout(300); await tapOn('All books'); await p.waitForTimeout(500);
is('back with the others', await p.evaluate(() => app.studio.sample.book.tone.key), 'cream');
await tapOn('Only this book'); await p.waitForTimeout(500); is('its own look was kept', await p.evaluate(() => app.studio.sample.book.tone.key), 'rose');
await tapOn('Back to the standard page'); await p.waitForTimeout(600); is('the standard page', await p.evaluate(() => [app.studio.sample.book.tone.key, app.studio.sample.book.set.margin, app.studio.sample.book.set.words]), ['cream', 'normal', 0]);
await tapOn('All books'); await p.waitForTimeout(300); await tapOn('Back to the standard page'); await p.waitForTimeout(500);

console.log('From a cover straight to the pages, with the cover still being saved');
await p.evaluate(id => app.studio.show(id, 'book'), waste); await settled(); await p.locator('.cloths button', { hasText: 'Forest' }).first().tap(); await p.locator('#s-pages').tap(); await settled();
await tapOn('Only this book'); await p.locator('.papers button', { hasText: 'Sage' }).tap(); await saved(); await p.locator('#s-book').tap(); await settled(); await p.waitForTimeout(200); await p.locator('#s-pages').tap(); await settled(); await p.waitForTimeout(400);
const both = () => [meta(waste).look.cloth, state(waste).look.on, state(waste).look.paper], lit = () => p.evaluate(() => [document.querySelector('#s-list .opt button.on').textContent, app.studio.sample.book.tone.key]);
is('both are kept', [both(), await lit()], [['forest', true, 'sage'], ['Only this book', 'sage']]);
await p.evaluate(() => app.lib.load()); await p.locator('.papers button', { hasText: 'Gray' }).tap(); await p.waitForTimeout(400); await p.locator('#s-book').tap(); await settled(); await p.locator('#s-pages').tap(); await settled(); await p.waitForTimeout(400);
is('also when books came in meanwhile', [both(), await lit()], [['forest', true, 'grey'], ['Only this book', 'grey']]);
await tapOn('Back to the standard page'); await p.waitForTimeout(300); await tapOn('All books'); await p.waitForTimeout(400);

console.log('With the buttons');
await p.evaluate(() => app.studio.close()); await p.evaluate(id => app.lib.load(id), orth); await p.key('left'); await p.key('right'); await p.waitForTimeout(300);
await p.evaluate(id => app.studio.open(id, 'book'), orth); await settled(); await p.waitForTimeout(200);
is('something has the focus', await p.evaluate(() => document.querySelector('#studio').contains(document.activeElement)), true);
const seen = new Set(); for (let i = 0; i < 40; i++) { await p.key('down', 25); seen.add(await p.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.textContent)); } is('down gets to the last control', [...seen].some(t => /Author|author/.test(t)), true);
await p.key('r1', 700); await settled(); is('R1 goes to the next book', await p.evaluate(() => app.studio.id) !== orth, true); await p.key('l1', 700); await settled(); is('L1 comes back', await p.evaluate(() => app.studio.id), orth);
await p.evaluate(() => { app.studio.alter({ kind: 'photo' }); }); await p.waitForTimeout(100); await p.evaluate(() => app.studio.tome.focus()); const x0 = (await look()).x; await p.key('ok'); await p.key('right'); await p.key('right');
is('A takes hold of the photo, the D-pad moves it', [(await p.locator('#s-note').textContent()).slice(0, 24), (await look()).x < x0], ['Move it with the D-pad, ', true]); await p.key('ok'); is('and A lets go', await p.evaluate(() => app.studio.moving), false);
await p.evaluate(() => { const n = app.studio.zoomBar.querySelector('input'); n.focus(); }); await p.key('right'); await p.key('right'); is('left and right move a slider', (await look()).zoom > 1.05, true);
await p.key('y', 900); await settled(); is('Y changes to the pages', await p.evaluate(() => app.studio.tab), 'pages');
await p.evaluate(() => document.querySelector('.words input').focus()); const w0 = await p.locator('.words b').textContent(); await p.key('left'); await p.waitForTimeout(500); const w1 = await p.locator('.words b').textContent(); is('fewer words, a step at a time', +w1.slice(6) < +w0.slice(6), true);
await p.key('back'); is('B closes it', await p.evaluate(() => app.studio.shown), false); await p.waitForTimeout(800); await p.evaluate(async () => { await app.studio.busy; });
await p.evaluate(async () => { const s = await import('/app/js/settings.js'); s.change(structuredClone(s.PAGE)); });

console.log(`\n${good} right, ${bad} wrong${p.problems.length ? `; ${JSON.stringify(p.problems.slice(0, 5))}` : ', no errors'}`);
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(0);
