// Everything the player can be asked to do, with the quick, silent voice: player.mjs <screen> <port>
// The server needs DEUS=-Ddeus.quick=true and the books Orthodoxy, Jekyll (PDF), and one in Japanese.
import { start } from './kit.mjs';
const [screen, port] = [process.argv[2] || 'top', process.argv[3] || 8202];
const { b, p } = await start(screen, port);
let right = 0, wrong = 0;
const check = (name, ok, more = '') => { if (ok) right++; else { wrong++; console.log(`  WRONG  ${name}`, more); } };
const open = t => p.evaluate(async t => { app.settings.heardOf = true; await app.open(app.lib.books.find(b => new RegExp(t, 'i').test(b.meta.title + b.info.name))); }, t);
const T = f => p.evaluate(`(() => { const T = app.listening.teller, R = app.reader, L = app.listening, c = T.clips[0]; return (${f}); })()`);
const on = (ms = 20000) => p.waitForFunction(() => app.listening.state === 'on', null, { timeout: ms });
/** The sentence being said, and whether the word lit up belongs to it and is on the open pages. */
const now = () => p.evaluate(async () => {
  const T = app.listening.teller, R = app.reader, c = T.clips[0];
  if (!c || c.k < 0) return null;
  const w = c.words[c.k], q = c.p.spots.filter(s => s.from <= w.from).pop(), s = await T.telling.get(q);
  return { u: q.u, i: q.i, text: s.text.slice(0, 40), word: c.p.text.slice(w.from, w.to), lit: R.lit().length, sight: T.inSight(c, c.k), first: s.at[q.skip || 0] };
});
const topOf = () => p.evaluate(async () => { const R = app.reader, T = app.listening.teller, r = [R.cur.left, R.cur.right].find(r => r && r.k === 'page'); return T.telling.from(...Object.values(await R.book.begins(r))); });
const V = p.viewportSize();
const same = (a, c) => a && c && a.u === c.u && a.i === c.i;

// -------------------------------------------------------------------- an EPUB
await open('Orthodoxy'); await p.still();
await p.evaluate(() => app.reader.goTo({ i: 6, o: 6000 }, { remember: false })); await p.waitForTimeout(1300); await p.still();
// from here on every word said first is noted down, and every time the voice opens other pages
await p.evaluate(() => { const T = app.listening.teller, R = app.reader, show = T.show.bind(T), begin = T.begin.bind(T), open = T.open.bind(T); window.first = []; window.opened = []; let fresh = false;
  const from = T.from.bind(T); T.from = s => { fresh = true; return from(s); };
  T.show = (c, k) => { if (fresh && T.state === 'on') { fresh = false; first.push({ word: c.p.text.slice(c.words[k].from, c.words[k].to), u: c.p.u, at: c.p.at[c.words[k].from] }); } return show(c, k); };
  T.open = (c, k) => { opened.push([R.keyOf(R.cur), c.p.text.slice(c.words[k].from, c.words[k].to)]); return open(c, k); }; });
const before0 = await p.evaluate(() => app.reader.keyOf(app.reader.cur));
await p.key('l3'); await on(); await p.waitForTimeout(700);
let a = await now(), c;
check('begins with the first word of the page, without turning', await p.evaluate(async was => { const R = app.reader, r = [R.cur.left, R.cur.right].find(r => r && r.k === 'page'), b = await R.book.begins(r); return first[0].at === b.at && !opened.length && R.keyOf(R.cur) === was; }, before0), await p.evaluate(() => [first, opened, app.reader.keyOf(app.reader.cur)]));
c = await topOf(); check('starts at the top of the page', a.u === c.u && a.i - c.i >= 0 && a.i - c.i <= 1, [a, c]);
check('the word is lit', a.lit > 0 && a.sight, a);
await p.key('ok', 250);
check('A pauses', await T('L.state === "paused" && T.els[0].paused'));
check('stays lit while paused', await T('R.lit().length > 0'));
c = await T('T.els[0].currentTime'); await p.waitForTimeout(400);
check('stands still while paused', await T('T.els[0].currentTime') === c);
await p.key('ok', 300);
check('A goes on', await T('L.state === "on" && !T.els[0].paused'));

a = await now(); await p.key('right', 500); c = await now();
check('right: the next sentence', c && (c.u > a.u || c.i > a.i), [a, c]);
a = c; for (let n = 0; n < 3; n++) await p.key('right', 40); await p.waitForTimeout(700); await on(); await p.waitForTimeout(200); c = await now();
check('right three times', c && c.i >= a.i + 3 && c.i <= a.i + 5, [a, c]);
a = c; await p.key('left', 60); await p.key('left', 60); await p.waitForTimeout(600); await on(); c = await now();
check('left twice', c && c.i < a.i && c.i >= a.i - 3, [a, c]);
await p.key('ok', 200); a = await now(); await p.key('right', 700); 
check('right while paused stays paused', await T('L.state') === 'paused'); check('and lights the sentence', await T('R.lit().length > 0'));
await p.key('ok', 100); await on(); await p.waitForTimeout(300); c = await now(); check('and goes on from there', c && (c.i > a.i || c.u > a.u), [a, c]);

await p.key('up'); await p.key('up'); check('up: faster', await p.evaluate(() => app.settings.pace) === 1.2 && Math.abs(await T('T.els[0].playbackRate * c.speed') - 1.2) < 0.01, await T('[T.els[0].playbackRate, c.speed]'));
await p.key('down'); await p.key('down'); check('down: slower', await p.evaluate(() => app.settings.pace) === 1);

await p.key('r1', 350); check('turning the page silences the voice', await T('T.els[0].paused'), await T('L.state'));
await p.waitForTimeout(900); await on(); await p.waitForTimeout(400); c = await now();
check('and it goes on from the new page', same(c, await topOf()) && c.sight, [c, await topOf()]);
await p.key('l1', 100); await p.key('l1', 1700); await on(); await p.waitForTimeout(400); c = await now(); check('two pages back', same(c, await topOf()) && c.sight, [c, await topOf()]);
await p.key('ok', 150); await p.key('r1', 1500); check('turning while paused stays paused', await T('L.state') === 'paused');
await p.key('ok', 100); await on(); await p.waitForTimeout(400); c = await now(); check('and goes on from that page', same(c, await topOf()), [c, await topOf()]);

a = await now(); await p.evaluate(() => { app.listening.sheet(); [...document.querySelectorAll('.voices button')].find(b => /Emma/.test(b.textContent)).click(); });
await p.waitForTimeout(300); await on(); await p.waitForTimeout(300); c = await now();
check('another voice goes on from the same sentence', c && c.u === a.u && c.i >= a.i && c.i <= a.i + 1 && await T('T.voice.id') === 'emma', [a, c]);
check('the voice is remembered with the book', await p.evaluate(() => app.reader.rec.state.voice === 'emma' && app.settings.voice === 'emma'));
await p.key('back', 200); check('B closes the sheet, not the voice', await T('L.busy') && await p.evaluate(() => document.querySelector('#sheet').hidden));

// a finger resting on a word
await p.waitForTimeout(400); await p.still();
const spot = await p.evaluate(async () => { const R = app.reader, T = app.listening.teller, r = R.cur.right || R.cur.left, side = R.cur.right ? 1 : 0, u = r.i, list = await T.telling.of(u), at = await R.book.using(u, c => c.offsetAt(r.p)), s = list.find(s => s.at[0] > at + 40); const [[q]] = await R.book.spots(u, [[s.at[0], s.at[0] + 2]]), g = R.geo; const x = q.x + R.book.insetOf(side) + q.w / 2 + (side ? 0 : -g.pw) - (g.two ? 0 : g.pw / 2), y = q.y + q.h / 2 - g.ph / 2; return { x: (x + R.W / 2) / R.dpr, y: (y + R.H / 2) / R.dpr, u, i: list.indexOf(s), sight: R.book.keyOf(q.ref) === R.book.keyOf(r), open: R.keyOf(R.cur) }; });
const before = await now();
await p.mouse.move(spot.x, spot.y); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up(); await p.waitForTimeout(350); await p.evaluate(() => document.querySelector('#pick [aria-label=Listen]').click()); await p.waitForTimeout(500); await on(); await p.waitForTimeout(150); c = await now();
check('a finger held on a word: read from there', c && c.u === spot.u && c.i === spot.i, [spot, before, c, await T('[R.keyOf(R.cur), R.leaves.length]')]);

// and on words in the middle of sentences
for (let n = 0; n < 5; n++) {
  await p.waitForTimeout(300); await p.still(); await p.evaluate(() => { first.length = 0; });
  const w = await p.evaluate(async n => {
    const R = app.reader, T = app.listening.teller, r = R.cur.right || R.cur.left, side = R.cur.right ? 1 : 0, u = r.i, at = await R.book.using(u, c => c.offsetAt(r.p)), s = (await T.telling.of(u)).filter(s => s.at[0] > at && (s.text.match(/\S+/g) || []).length > 6)[n % 4];
    const m = [...s.text.matchAll(/\S+/g)][2 + n % 3], k = s.at[m.index], [[q]] = await R.book.spots(u, [[k, s.at[m.index + m[0].length - 1] + 1]]), g = R.geo;
    if (R.book.keyOf(q.ref) !== R.book.keyOf(r)) return null;
    const x = q.x + R.book.insetOf(side) + q.w / 2 + (side ? 0 : -g.pw) - (g.two ? 0 : g.pw / 2), y = q.y + q.h / 2 - g.ph / 2;
    return { x: (x + R.W / 2) / R.dpr, y: (y + R.H / 2) / R.dpr, u, at: k, word: m[0], open: R.keyOf(R.cur) };
  }, n);
  if (!w || w.y > V.height - 75) continue; // under the player
  await p.mouse.move(w.x, w.y); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up(); await p.waitForTimeout(350); await p.evaluate(() => document.querySelector('#pick [aria-label=Listen]').click()); await p.waitForTimeout(400); await on(); await p.waitForTimeout(150);
  const f = await p.evaluate(() => first[0]); check('a finger held on a word inside a sentence: begins with that word', f && f.u === w.u && f.at === w.at, [w, f]);
}

// other letters, another paper, while it reads
a = await now(); await p.evaluate(() => { app.settings.words[app.reader.shape] = 60; return app.reader.relayout(); }); await p.waitForTimeout(1200); await p.still(); await p.waitForTimeout(500); c = await now();
check('larger letters: still lit, on an open page', c && c.lit > 0 && c.sight && await T('L.state') === 'on', c);
await p.evaluate(() => { app.settings.paper = 'night'; return app.reader.relayout(); }); await p.waitForTimeout(700);
check('night paper: the light changes with it', await T('R.lit().some(m => m.tint[0] < 140)'), await T('JSON.stringify(R.lit())')); await p.shot(`${screen}-night`);
await p.evaluate(() => { app.settings.paper = 'cream'; app.settings.words[app.reader.shape] = 0; return app.reader.relayout(); }); await p.waitForTimeout(700);

// enlarged pages follow the voice
await p.evaluate(() => app.reader.closer(0)); await p.waitForTimeout(2500);
check('enlarged: the word stays in view', await p.evaluate(() => { const R = app.reader, m = R.lit().pop(); if (!m || R.leaves.length) return true; const x = ((m.x0 + m.x1) / 2 + (R.geo.two ? 0 : -R.geo.pw / 2) + R.view.x) * R.view.z, y = ((m.y0 + m.y1) / 2 + R.view.y) * R.view.z; return Math.abs(x) < R.W * 0.52 && Math.abs(y) < R.H * 0.5; }));
await p.evaluate(() => app.reader.farther()); await p.waitForTimeout(400);

await p.key('back', 200); check('B stops', await T('L.state') === 'off' && await T('R.lit().length') === 0);
await p.key('l3', 100); await on(); await p.waitForTimeout(200); c = await now(); a = await p.evaluate(() => app.reader.rec.state.heard); check('starts again where it stopped', c && c.first === a.at, [c, a]);
// buttons on headphones and in Android's own player
const media = async (act, ms = 250) => { await p.evaluate(act => deus.on({ type: 'media', act }), act); await p.waitForTimeout(ms); };
await media('pause'); check('headphones: pause', await T('L.state === "paused" && T.els[0].paused')); await media('pause'); check('headphones: pause again changes nothing', await T('L.state') === 'paused');
await media('play'); await on(); check('headphones: play', await T('L.state === "on" && !T.els[0].paused')); await media('play'); check('headphones: play again changes nothing', await T('L.state') === 'on');
a = await now(); await media('next', 400); await on(); c = await now(); check('headphones: a sentence on', c.u > a.u || c.i > a.i, [a, c]); a = c; await media('back', 60); await media('back', 400); await on(); c = await now(); check('headphones: a sentence back', c.u < a.u || c.i <= a.i, [a, c]);
await media('stop'); check('headphones: stop', await T('L.state') === 'off'); await media('play'); check('headphones: nothing starts by itself', await T('L.state') === 'off'); await p.key('l3', 100); await on();
await p.evaluate(() => app.leave()); await p.waitForTimeout(300); check('leaving the book ends it', await T('L.state') === 'off' && await T('T.els[0].paused'));

// the last pages
await open('Orthodoxy'); await p.still(); await p.evaluate(() => app.reader.goTo(app.reader.book.placeAt(1), { remember: false })); await p.waitForTimeout(1500); await p.still();
await p.evaluate(() => { app.settings.pace = 2.5; app.listening.start(); });
await p.waitForFunction(() => app.listening.state === 'off', null, { timeout: 90000 }).catch(() => {});
check('stops at the end of the book', await T('L.state') === 'off', await T('[L.state, T.clips.length]')); console.log('  said at the end:', await p.evaluate(() => document.querySelector('#toast').textContent + document.querySelector('#dialog').textContent));
await p.evaluate(() => { app.settings.pace = 1; }); await p.key('back', 200); await p.evaluate(() => { if (document.body.classList.contains('reading')) app.leave(); });
// from the cover
await p.evaluate(async () => { await app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)), { fresh: true }); }); await p.still(); await p.key('l3', 100); await on(); await p.waitForTimeout(900); c = await now(); check('from the cover: opens the book and begins', c && c.sight, c); console.log('  begins with:', c && c.text);
await p.evaluate(() => app.leave());

// -------------------------------------------------------------------- a PDF
await open('Jekyll_print'); await p.still(); await p.evaluate(() => app.reader.goTo({ p: 9 }, { remember: false })); await p.waitForTimeout(1300); await p.still();
await p.key('l3'); await on(); await p.waitForTimeout(500); c = await now(); check('PDF: lit', c && c.lit > 0 && c.sight, c); await p.shot(`${screen}-pdf`);
await p.key('right', 500); a = await now(); check('PDF: next sentence', a && (a.i > c.i || a.u > c.u), [c, a]);
await p.key('r1', 1500); await on(); await p.waitForTimeout(300); c = await now(); check('PDF: goes on from the page turned to', c && c.sight && c.lit > 0, c);
await p.evaluate(() => app.leave());

// -------------------------------------------------------------------- another language, and trouble
if (await p.evaluate(() => app.lib.books.some(b => /吾輩|草枕|kusamakura/i.test(b.meta.title + b.info.name)))) {
  await open('吾輩|草枕|kusamakura'); await p.still(); await p.key('l3', 1500);
  check('Japanese: says that there is no voice for it', await p.evaluate(() => /No voice for this language/.test(document.querySelector('#dialog').textContent)), await T('[L.state, T.lang]')); await p.key('back', 200); await p.evaluate(() => app.leave());
}
await open('Orthodoxy'); await p.still(); await p.evaluate(() => app.reader.goTo({ i: 6, o: 0 }, { remember: false })); await p.waitForTimeout(1300); await p.still();
await p.route('**/dev/say?*', r => r.fulfill({ body: '{"ok":false,"reason":"memory"}' }));
await p.key('l3', 1500); await on(); await p.waitForTimeout(400); c = await now(); check('own voice fails: Android\u2019s steps in', c && c.lit > 0 && await T('T.voice.of.name') === 'Android\u2019s voice', [c, await T('T.voice.of.name')]);
await p.key('back', 100); await p.route('**/dev/plain?*', r => r.fulfill({ body: '{"ok":false,"reason":"none"}' })); await p.key('l3', 1800);
check('both fail: says so', await p.evaluate(() => /stopped working/.test(document.querySelector('#dialog').textContent)) && await T('L.state') === 'off', await T('L.state'));
console.log(`${right} right, ${wrong} wrong; problems: ${p.problems.filter(t => !/voice memory|voice none/.test(t)).length}`, p.problems.filter(t => !/voice memory|voice none/.test(t)).slice(0, 5));
await b.close();
