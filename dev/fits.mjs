// The bottom page at other densities, with a navigation bar taking some height, and with long names.
import { two } from './two.mjs';
import fs from 'node:fs';
const shots = []; let bad = 0;
for (const [name, bottom, dpr] of [['320 dpi', [620, 540], 2], ['with a nav bar', [620, 492], 2], ['480 dpi', [413, 360], 3], ['400 dpi + bar', [496, 384], 2.5]]) {
  const { b, p, q } = await two(8203, { bottom, dpr });
  const out = async what => { const r = await q.evaluate(() => { const o = []; for (const e of document.querySelectorAll('#book *, #hide')) { if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') continue; if (e.closest('.beam') || getComputedStyle(e).visibility === 'hidden') continue; const r = e.getBoundingClientRect(); if (r.width && (r.left < -2 || r.right > innerWidth + 2 || r.top < -2 || r.bottom > innerHeight + 2)) o.push(`${e.id || e.className || e.tagName} ${r.left | 0}..${r.right | 0} x ${r.top | 0}..${r.bottom | 0}`); } return o; }); if (r.length) { bad++; console.log(name, what, r.slice(0, 5)); } };
  await p.evaluate(() => { app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)), { fresh: true }); }); await p.still(40000); await p.evaluate(() => app.reader.goTo(app.reader.book.placeAt(0.5), { remember: false })); await p.waitForFunction(() => app.reader.book.total && app.reader.book.allMarked, null, { timeout: 90000 }); await p.still(40000); await q.waitForTimeout(400); await out('usual');
  await p.evaluate(() => { const r = app.reader; r.clock.total = 400000; r.clock.sitting = 9000; r.rec.meta = { ...r.rec.meta, title: 'The Extraordinarily Long and Winding Title of a Book That Would Not Stop, Being a Full Account of Everything', author: 'An Author With a Great Many Names, and Another Author With Even More Names' }; r.book.toc.forEach(t => { t.label = 'Chapter the Forty-Seventh, in Which a Great Deal Happens to a Number of People, Most of It Regrettable'; }); const n = r.book.pageNumber.bind(r.book); r.book.pageNumber = x => n(x) + 10000; r.hooks.onChange(); }); await q.waitForTimeout(500); await out('long');
  const f = `/tmp/fit-${shots.length}.png`; await q.screenshot({ path: f }); shots.push(f); await b.close();
}
fs.writeFileSync('/tmp/shots.txt', shots.join('\n') + '\n'); console.log(bad ? `${bad} views stick out` : 'nothing sticks out');
