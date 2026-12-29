// Asks for so many words on a page, then counts how many really are on the full pages.
import { start } from './kit.mjs';
const [,, only = '.', port = 8203] = process.argv;
const { b, p } = await start('top', +port);
const titles = await p.evaluate(re => app.lib.books.filter(b => b.type === 'epub' && new RegExp(re).test(b.meta.title)).map(b => b.meta.title), only);
let n = 0, sum = 0, worst = 0;
for (const t of titles) {
  const out = await p.evaluate(async t => {
    const { EpubBook } = await import('/app/js/epubbook.js'); const { roomFor } = await import('/app/js/reader.js');
    const rec = app.lib.books.find(b => b.meta.title === t), base = { paper: 'cream', font: 'book', line: 'book', margin: 'normal', align: 'auto', para: 'book', heads: true, nums: true, size: 3, pages: 2 };
    const book = new EpubBook({ ...rec, state: {} }, document.getElementById('frames')); await book.open();
    if (book.fixed) { book.close(); return null; }
    const big = book.sizes.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(x => x[1]), rows = [];
    for (const [name, W, H, two] of [['top, two', 1920, 1080, true], ['top, one', 1920, 1080, false], ['bottom, two', 1240, 1080, true], ['bottom, one', 1240, 1080, false]]) {
      for (const [words, more] of [[60], [100], [140], [140, { font: 'literata' }], [140, { font: 'atkinson', line: 'open' }], [140, { margin: 'wide', para: 'indent' }], [200], [280]]) {
        const { room } = roomFor(W, H, two, true), set = { ...base, words, ...more };
        const r = book.reach(room, set); if (words < r.least || words > r.most) { rows.push([name, words, more, 'out of reach']); continue; }
        book.configure(room, set);
        let got = 0, pages = 0;
        for (const i of big) { const c = await book.chapter(i).catch(() => null); const w = c && c.wordsAPage(); if (w) { got += w * (c.pages - 2); pages += c.pages - 2; } }
        rows.push([name, words, more, pages ? Math.round(got / pages) : 0, pages, +book.scale.toFixed(2)]);
      }
    }
    const { run, para, fix, em, lead, signs } = book.body; book.close();
    return { rows, body: { run: +run.toFixed(2), para: Math.round(para), fix: +fix.toFixed(2), em, lead, signs } };
  }, t);
  if (!out) { console.log(t, 'has fixed pages'); continue; }
  console.log(`\n${t}`, JSON.stringify(out.body));
  for (const [name, want, more, got, pages, scale] of out.rows) {
    if (got === 'out of reach') continue;
    if (!pages) continue;
    const off = got / want - 1; n++; sum += Math.abs(off); worst = Math.max(worst, Math.abs(off));
    if (Math.abs(off) > 0.1 || process.argv[4]) console.log(`  ${name.padEnd(12)} asked ${want} got ${got} (${(off * 100).toFixed(0)}%) over ${pages} pages, size ${scale}`, more ? JSON.stringify(more) : '');
  }
}
console.log(`\n${n} settings tried: off by ${(sum / n * 100).toFixed(1)}% on average, ${(worst * 100).toFixed(0)}% at worst`);
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(0);
