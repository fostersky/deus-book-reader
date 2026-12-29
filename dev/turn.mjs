import { start } from './kit.mjs';
import fs from 'node:fs';
const [,, screen = 'top', title = 'Orthodoxy', dir = '1'] = process.argv;
const { b, p } = await start(screen, 8203);
const id = await p.evaluate(t => app.lib.books.find(b => b.meta.title.includes(t)).id, title);
await p.evaluate(id => app.open(app.lib.get(id), { fresh: true }), id); await p.still(30000);
await p.evaluate(() => app.reader.goTo(app.reader.book.placeAt(0.3))); await p.waitForTimeout(400); await p.still(30000); await p.waitForTimeout(8000 - 0);
await p.evaluate(() => { const r = app.reader; let now = performance.now(); performance.now = () => now; window.tickTo = ms => { now += ms; if (r.raf) cancelAnimationFrame(r.raf); r.raf = 0; r.tick(); if (r.raf) cancelAnimationFrame(r.raf); r.raf = 1; }; r.raf = 1; });
await p.evaluate(async d => { await app.reader.step(d); }, +dir);
const files = []; let t = 0;
for (const at of [50, 110, 180, 260, 340, 430, 520, 610, 730]) { await p.evaluate(ms => tickTo(ms), at - t); t = at; const f = `/tmp/turn-${screen}-${at}.png`; await p.screenshot({ path: f }); files.push(f); }
fs.writeFileSync('/tmp/shots.txt', files.join('\n') + '\n');
await b.close();
