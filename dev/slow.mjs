// A slow connection must not hold up anything but the covers themselves: slow.mjs <screen> <port> <port of the stand-in>
//   SLOW=4000 node dev/gutenberg.mjs 8301 <folder>
//   DEUS="-Ddeus.quick=true -Ddeus.oneByOne=true -Ddeus.gutenberg=http://127.0.0.1:8301" dev/serve.sh <port> <Orthodoxy>
import { start } from './kit.mjs';
const [,, screen = 'top', port = 8204, site = 8301] = process.argv;
const { b, p } = await start(screen, +port);
let right = 0, wrong = 0; const check = (what, ok, more = '') => { if (ok) right++; else wrong++; console.log(ok ? '  ok   ' : '  WRONG', what, more); };
const orthodoxy = () => p.evaluate(() => { app.settings.heardOf = true; app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title))); });
let t = Date.now(); await orthodoxy(); await p.still(); const usual = Date.now() - t; await p.evaluate(() => app.leave()); await p.waitForTimeout(700);
await p.evaluate(() => app.free.open()); await p.waitForSelector('.pick'); await p.waitForTimeout(500);
check('no more than three covers are asked for at once', await p.evaluate(() => app.free.covers.now) === 3, await p.evaluate(() => app.free.covers.now));
t = Date.now(); await p.evaluate(() => document.querySelector('.pick[data-id="1342"] .get').click()); await p.waitForFunction(() => !app.free.coming.size, null, { timeout: 30000 }); check('a book can be added while they are on their way', Date.now() - t < 3500, `${Date.now() - t} ms`);
for (let i = 0; i < 12; i++) { await p.evaluate(() => { const l = document.querySelector('#f-list'); l.scrollBy(0, l.clientHeight * 1.5); }); await p.waitForTimeout(60); }
await p.waitForTimeout(300); const waiting = await p.evaluate(() => app.free.covers.line.size), rows = await p.evaluate(() => { const l = document.querySelector('#f-list').getBoundingClientRect(); return [...document.querySelectorAll('.pick')].filter(n => { const r = n.getBoundingClientRect(); return r.bottom > l.top - l.height * 0.4 && r.top < l.bottom + l.height * 0.4; }).length; });
check('those scrolled past are forgotten', waiting <= rows, `${waiting} waiting, ${rows} rows in or near sight, ${await p.evaluate(() => document.querySelectorAll('.pick').length)} in all`);
await p.evaluate(() => app.free.close()); check('none are asked for after leaving', await p.evaluate(() => app.free.covers.line.size) === 0);
t = Date.now(); await orthodoxy(); await p.still(); const now = Date.now() - t; check('a book opens as fast as ever', now < usual * 1.6 + 250, `${now} ms, before ${usual} ms`);
t = Date.now(); await p.key('l3', 0); await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 20000 }); check('and is read out', Date.now() - t < 2500, `${Date.now() - t} ms`); await p.key('back', 300);
await p.evaluate(() => { app.leave(); app.free.open(); }); await p.waitForTimeout(9500);
const seen = await p.evaluate(() => [...document.querySelectorAll('.pick img')].filter(i => i.complete && i.naturalWidth).length); check('the covers come in the end', seen >= 4, `${seen} so far`); await p.shot(`${screen}-slow`);
check('never more than three at the site', +(await (await fetch(`http://127.0.0.1:${site}/most`)).text()) <= 3);
console.log(`${screen}: ${right} right, ${wrong} wrong; problems:`, p.problems.filter(t => !/404|Failed to load/.test(t)));
await b.close();
