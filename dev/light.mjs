// The light voices, on a page dressed up as a phone: fetching them, reading, the words that light up, turning pages, no
// silence between two passages, going on out of sight, and doing without a connection.
//   node dev/site.mjs; node dev/web.mjs & node dev/light.mjs
import { pocket } from './pocket.mjs';
import { chromium } from 'playwright';
import fs from 'node:fs';
let right = 0, wrong = 0;
const check = (what, ok, more = '') => { if (ok) right++; else { wrong++; console.log('  WRONG', what, JSON.stringify(more)); } };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const { b, ctx, p } = await pocket('phone', { browser }); await p.bring(['/tmp/books/epub/se-orthodoxy.epub']);
const now = () => p.evaluate(() => { const t = app.listening.teller, c = t.clips[0], w = c && c.words[Math.max(0, c.k)]; return { state: app.listening.state, voice: t.voice && t.voice.of.name, word: w ? c.p.text.slice(w.from, w.to) : '', marks: app.reader.marks.length, page: app.reader.isOpen && app.reader.book.pageNumber(app.reader.cur.right || app.reader.cur.left), starved: t.starved || 0, pace: t.voice && t.voice.pace, ready: t.clips.length }; });
const open = async () => { await p.evaluate(() => { app.settings.heardOf = true; app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)), { fresh: true }); }); await p.still(60000); };
await open(); await p.evaluate(() => { app.skip.go(); }); await p.waitForTimeout(1500); await p.still();
check('nothing of the voices is there yet', await p.evaluate(() => DeusNative.voices) === 'away');
await p.evaluate(() => { app.menu(true); }); await p.waitForTimeout(300); await p.click('#r-listen'); await p.waitForTimeout(500);
const ask = await p.evaluate(() => document.querySelector('#dialog').textContent); check('it offers to fetch them', /Get Deus.s voices/.test(ask) && /75 MB/.test(ask), ask); await p.shot('light-ask');
// what is played, watched from the outside: at least one player has to be going at every moment
await p.evaluate(() => { window.gaps = []; window.log = []; let last = performance.now(); const t = app.listening.teller, look = () => { const n = performance.now(), on = [...t.tapes, t.hum].filter(a => !a.paused && !a.ended).length; if (t.state === 'on' || t.state === 'loading') { if (!on) gaps.push(Math.round(n - last)); } last = n; }; setInterval(look, 10); for (const a of t.tapes) for (const e of ['playing', 'pause', 'ended']) a.addEventListener(e, () => log.push([Math.round(performance.now()), t.tapes.indexOf(a), e, Math.round(a.currentTime * 100) / 100, a.duration])); });
const t0 = Date.now(); await p.click('#dialog button:has-text("Get the voices")'); await p.waitForTimeout(400); await p.shot('light-getting');
await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 120000 }); console.log('  from the tap to the first word', Date.now() - t0, 'ms');
await p.waitForTimeout(1200); await p.shot('light-reading'); const a = await now(); check('Hadley reads', a.voice === 'Hadley' && a.marks > 0 && a.word, a);
const words = []; for (let i = 0; i < 100; i++) { await p.waitForTimeout(150); const l = await now(); words.push(l); }
check('it goes on', words.filter(w => w.state === 'on').length > 85, words.map(w => w.state).join(' ')); check('and words light up', new Set(words.map(w => w.word)).size > 18 && words.filter(w => w.marks).length > 85, new Set(words.map(w => w.word)).size);
console.log('  work for a second of speech', (await now()).pace, 'memory', await p.evaluate(() => performance.memory && Math.round(performance.memory.usedJSHeapSize / 1e6)));
// the times: every word after the one before, and none outside the sound
const bad = await p.evaluate(() => app.listening.teller.clips.flatMap(c => c.words.filter((w, i) => w.t1 < w.t0 || w.t0 < (i ? c.words[i - 1].t0 : 0) || w.t1 > c.length + 0.02).map(w => [c.p.text.slice(w.from, w.to), w.t0, w.t1, c.length]))); check('the times make sense', !bad.length, bad.slice(0, 5));
const from = (await now()).page; await p.waitForFunction(from => app.reader.book.pageNumber(app.reader.cur.right || app.reader.cur.left) > from, from, { timeout: 120000 }).then(() => check('it turns the page', true), () => check('it turns the page', false)); await p.waitForTimeout(2500); check('and reads on there', (await now()).marks > 0, await now());
// out of sight
await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(9000); check('it reads on out of sight', (await now()).state === 'on', await now());
await p.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
const gaps = await p.evaluate(() => gaps), log = await p.evaluate(() => log); check('never a moment without a sound being played', !gaps.length, gaps.slice(0, 20)); console.log('  passages', log.filter(l => l[2] === 'playing').length, 'times it had to wait', (await now()).starved);
fs.writeFileSync('/tmp/w/light-log.json', JSON.stringify(log));
// pause, go on, a sentence on, another speed
await p.evaluate(() => { app.listening.toggle(); }); await p.waitForTimeout(500); const w1 = await now(); check('it pauses', w1.state === 'paused' && await p.evaluate(() => [...app.listening.teller.tapes, app.listening.teller.hum].every(a => a.paused)), w1);
await p.evaluate(() => { app.listening.toggle(); }); await p.waitForTimeout(600); check('it goes on', (await now()).state === 'on', await now());
await p.evaluate(() => { app.listening.skip(1); }); await p.waitForTimeout(400); await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 20000 }).then(() => check('a sentence on', true), () => check('a sentence on', false)); await p.evaluate(() => { app.listening.pace(1.5); }); await p.waitForTimeout(800); check('faster', await p.evaluate(() => app.listening.teller.els[0].playbackRate) === 1.5);
await p.evaluate(() => { app.listening.pace(1); });
// the phone itself stops it, as with a call
await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 20000 }); await p.evaluate(() => { app.listening.teller.els[0].pause(); }); await p.waitForTimeout(700); check('when the phone stops it, it knows', (await now()).state === 'paused', await now()); await p.evaluate(() => app.listening.teller.els[0].play()); await p.waitForTimeout(500); check('and when it lets it go on, too', (await now()).state === 'on', await now());
// the list of voices, and another one
await p.evaluate(() => { app.listening.sheet(); }); await p.waitForTimeout(600); await p.shot('light-list'); const names = await p.evaluate(() => [...document.querySelectorAll('.voices b')].map(x => x.textContent)); check('fourteen voices and the phone\'s', names.length === 15 && names.includes("Maeve") && names[14] === 'This iPhone\u2019s voice', names); check('and whether it goes on', await p.evaluate(() => /With Deus closed or the screen off/.test(document.body.textContent)));
await p.click('.voices button:has-text("Mortlake")'); await p.waitForFunction(() => app.listening.state === 'on' && app.listening.teller.voice.id === 'mortlake', null, { timeout: 40000 }).then(() => check('another voice', true), () => check('another voice', false)); await p.waitForTimeout(1500); await p.evaluate(() => { app.leave(); }); await p.waitForTimeout(500); check('it stops with the book', (await now()).state === 'off' && await p.evaluate(() => [...app.listening.teller.tapes, app.listening.teller.hum].every(a => a.paused)));
// without a connection, after opening Deus again
await p.waitForTimeout(6500); await ctx.setOffline(true); await p.reload(); await p.up(); await p.waitForTimeout(500); check('they are still there', await p.evaluate(() => DeusNative.voices) === 'here', await p.evaluate(() => DeusNative.voices)); await open(); await p.evaluate(() => { app.listening.start(); }); await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 60000 }).then(() => check('it reads without a connection', true), async () => check('it reads without a connection', false, await now())); await p.waitForTimeout(1500); check('with the same voice', (await now()).voice === 'Mortlake', await now());
await ctx.setOffline(false); const problems = p.problems.filter(x => !/ERR_INTERNET_DISCONNECTED/.test(x)); check('no problems', !problems.length, problems.slice(0, 8));
console.log(`${right} right, ${wrong} wrong`); await b.close(); process.exit(wrong ? 1 : 0);
