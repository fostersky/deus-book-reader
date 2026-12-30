// Listening in books that are out of the ordinary: scans, other languages, vertical text, a PDF, and with the app out of sight.
// corners.mjs <screen> <port>; the server needs DEUS=-Ddeus.quick=true. FROM=dark leaves out all but the last part.
import { start } from './kit.mjs';
const [,, screen = 'top', port = 8203] = process.argv;
const { b, p } = await start(screen, +port);
let right = 0, wrong = 0; const check = (what, ok, more = '') => { if (ok) right++; else { wrong++; } console.log(ok ? '  ok   ' : '  WRONG', what, typeof more === 'string' ? more : JSON.stringify(more)); };
await p.evaluate(() => { app.settings.heardOf = true; app.settings.goesOn = false; app.listening.pace(1); });
const open = async name => { await p.evaluate(async t => { if (document.body.classList.contains('reading')) { app.panels.hide(); app.leave(); await new Promise(r => setTimeout(r, 500)); } app.open(app.lib.books.find(b => b.meta.title.includes(t) || (b.name || '').includes(t))); }, name); await p.still(40000); };
const word = () => p.evaluate(() => { const T = app.listening.teller, c = T.clips[0]; return c && c.k >= 0 ? c.p.text.slice(c.words[c.k].from, c.words[c.k].to) : ''; });
const titles = await p.evaluate(() => app.lib.books.map(b => b.meta.title)); console.log(titles.join(' | '));

if (process.env.FROM !== 'dark') {
// a scan has no words
await open('Scanned'); await p.key('l3'); await p.waitForSelector('dialog[open], .ask, #ask', { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(500); await p.shot('c1');
check('a scan: says that there are no words', /no words to read/i.test(await p.evaluate(() => document.body.innerText))); check('and does not go on trying', await p.evaluate(() => app.listening.state) === 'off'); await p.key('ok', 400);
check('the message goes away', !/no words to read/i.test(await p.evaluate(() => [...document.querySelectorAll('dialog[open]')].map(d => d.innerText).join(' '))));

// a language that nobody speaks here
for (const [name, lang] of [['anti-cancer', 'ar'], ['草枕', 'ja']]) {
  const t = titles.find(t => t.includes(name)) || titles.find(t => (lang === 'ar' ? /[\u0600-\u06ff]/ : /[\u3040-\u30ff\u4e00-\u9fff]/).test(t)); if (!t) { console.log('  (no book in', lang, ')'); continue; }
  await open(t); await p.evaluate(() => app.reader.goTo(app.reader.book.placeOfStrip ? app.reader.book.placeOfStrip(Math.min(3, app.reader.book.strips - 1), 0) : { i: 1, o: 0 }, { remember: false })); await p.still(); await p.key('l3'); await p.waitForTimeout(1500);
  check(`${lang}: says that there is no voice for it`, /No voice for this language/i.test(await p.evaluate(() => document.body.innerText)), await p.evaluate(() => app.listening.teller.lang)); await p.shot(`c-${lang}`); await p.key('ok', 400);
  // and once Android has one
  await p.evaluate(lang => { const on = window.__on = deus.on; deus.on = ev => on.call(deus, ev.type === 'voice' && ev.id === `speaks-${lang}` ? { ...ev, ok: true } : ev); }, lang);
  await p.key('l3'); await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(700); await p.shot(`d-${lang}`);
  const w = await word(), lit = await p.evaluate(() => app.reader.lit().length); check(`${lang}: reads once there is a voice, and lights the words`, w && lit, [w, lit, await p.evaluate(() => app.listening.state)]);
  const from = await p.evaluate(() => app.reader.book.keyOf ? app.reader.keyOf(app.reader.cur) : ''); await p.waitForFunction(from => app.reader.keyOf(app.reader.cur) !== from && !app.reader.leaves.length, from, { timeout: 90000 }).catch(() => {});
  await p.waitForTimeout(900); const sees = await p.evaluate(() => { const T = app.listening.teller, c = T.clips[0]; return [app.listening.state, c && c.k >= 0 ? T.inSight(c, c.k) : null, app.reader.lit().length]; });
  check(`${lang}: turns the pages by itself and is on them`, sees[0] === 'on' && sees[1] && sees[2] && await p.evaluate(from => app.reader.keyOf(app.reader.cur) !== from, from), sees); await p.key('back', 300);
  await p.evaluate(() => { deus.on = window.__on; });
}

// a PDF: from the last sentence of the open pages on to the next ones
await open('Jekyll'); await p.evaluate(() => app.reader.goTo({ p: 10 }, { remember: false }).catch(() => app.reader.goTo({ i: 10, o: 0 }, { remember: false }))); await p.still(); await p.key('l3'); await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 15000 });
for (let turn = 0; turn < 3; turn++) {
  const from = await p.evaluate(() => app.reader.keyOf(app.reader.cur));
  for (let n = 0; n < 60 && await p.evaluate(from => app.reader.keyOf(app.reader.cur) === from, from); n++) await p.key('right', 260);
  await p.waitForFunction(() => !app.reader.leaves.length && !app.reader.waiting && app.listening.state === 'on', null, { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(700);
  const s = await p.evaluate(() => { const T = app.listening.teller, c = T.clips[0]; return [app.reader.keyOf(app.reader.cur), app.listening.state, c && c.k >= 0 ? T.inSight(c, c.k) : null, app.reader.lit().length]; });
  check(`a PDF: turn ${turn + 1} by the voice`, s[0] !== from && s[1] === 'on' && s[2] && s[3], [from, ...s, await word()]);
}
await p.shot('c3');
// left alone, without skipping
{ const from = await p.evaluate(() => app.reader.keyOf(app.reader.cur)); await p.evaluate(() => { app.listening.pace(2.5); }); await p.waitForFunction(from => app.reader.keyOf(app.reader.cur) !== from, from, { timeout: 150000 }).catch(() => {}); await p.waitForTimeout(1500);
  const s = await p.evaluate(() => { const T = app.listening.teller, c = T.clips[0]; return [app.reader.keyOf(app.reader.cur), app.listening.state, c && c.k >= 0 ? T.inSight(c, c.k) : null]; }); check('a PDF: turns when the words on the open pages have been said', s[0] !== from && s[1] === 'on' && s[2], [from, ...s]); await p.evaluate(() => app.listening.pace(1)); await p.key('back', 300); }

}
// out of sight
await open('Orthodoxy'); await p.key('l3'); await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 15000 });
const hide = on => p.evaluate(on => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => on ? 'hidden' : 'visible' }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); }, on);
await hide(true); await p.waitForTimeout(400); check('out of sight: pauses', await p.evaluate(() => app.listening.state) === 'paused'); await hide(false); await p.waitForTimeout(300); check('back in sight: still paused, nothing starts by itself', await p.evaluate(() => app.listening.state) === 'paused');
await p.evaluate(() => { app.settings.goesOn = true; app.listening.toggle(); app.listening.pace(2.5); }); await p.waitForFunction(() => app.listening.state === 'on'); const at = await p.evaluate(() => app.reader.keyOf(app.reader.cur)); await hide(true);
await p.waitForFunction(at => app.reader.keyOf(app.reader.cur) !== at, at, { timeout: 150000 }).catch(() => {}); await p.waitForTimeout(1200);
{ const s = await p.evaluate(() => { const T = app.listening.teller, c = T.clips[0]; return [app.reader.keyOf(app.reader.cur), app.listening.state, c && c.k >= 0 ? T.inSight(c, c.k) : null, app.reader.leaves.length]; }); check('told to keep reading: goes on out of sight, and the pages keep up', s[0] !== at && s[1] === 'on' && s[2] && !s[3], [at, ...s]); }
await hide(false); await p.waitForTimeout(900); { const s = await p.evaluate(() => { const T = app.listening.teller, c = T.clips[0]; return [app.listening.state, T.inSight(c, c.k), app.reader.lit().length]; }); check('back in sight: on the right pages with the word lit', s[0] === 'on' && s[1] && s[2], s); } await p.shot('c4');
await p.evaluate(() => { app.settings.goesOn = false; app.listening.pace(1); }); await p.key('back', 300);
console.log(`${screen}: ${right} right, ${wrong} wrong; problems: ${p.problems.length}`, p.problems.slice(0, 5));
await b.close();
