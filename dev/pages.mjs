// One spread in many looks: pages.mjs <title> <place 0..1> <port> <look as JSON> ...
import { start } from './kit.mjs';
import fs from 'node:fs';
const [,, re, at, port, ...looks] = process.argv, shots = [];
const { b, p } = await start('top', +port);
await p.evaluate(re => app.open(app.lib.books.find(b => new RegExp(re).test(b.meta.title)), { quick: true, fresh: true }), re); await p.waitForFunction(() => app.reader.isOpen); await p.still(30000);
for (const [i, l] of looks.entries()) {
  await p.evaluate(async ([l, at]) => { const s = await import('/app/js/settings.js'); Object.assign(app.settings, structuredClone(s.PAGE)); const { words, pages, ...rest } = JSON.parse(l); Object.assign(app.settings, rest); if (words) app.settings.words.wide = words; if (pages) app.settings.pages.wide = pages; await app.reader.relayout(); }, [l, +at]);
  await p.still(30000); await p.waitForFunction(() => app.reader.book.total, null, { timeout: 90000 }); await p.still(30000);
  await p.evaluate(at => app.reader.goTo(at < 1 ? app.reader.book.placeAt(at) : { i: at | 0, f: at % 1 }, { remember: false }), +at); await p.still(30000); await p.waitForTimeout(400);
  const f = `/tmp/pg-${i}.png`; await p.screenshot({ path: f }); shots.push(f); console.log(i, l, await p.evaluate(() => app.reader.book.label(app.reader.cur)));
}
fs.writeFileSync('/tmp/shots.txt', shots.join('\n') + '\n');
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(0);
