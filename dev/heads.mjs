// At every page of a book: which chapter does the app say this is, and which headings are really on or before it?
import { two } from './two.mjs';
const [,, want = 'Start Here', max = 40] = process.argv;
const { b, p, q } = await two(8203);
await p.evaluate(t => { app.open(app.lib.books.find(b => b.meta.title.startsWith(t)), { fresh: true }); }, want);
await p.waitForFunction(() => app.reader.isOpen);
const early = []; for (let i = 0; i < 6; i++) { early.push(await p.evaluate(() => { const r = app.reader; return `${r.book.label(r.cur)}${r.book.allMarked ? '' : ' (not counted yet)'}`; })); await p.key('r1', 700); }
console.log('at first:', early);
await p.waitForFunction(() => app.reader.book.allMarked, null, { timeout: 120000 });
console.log(await p.evaluate(() => app.reader.book.toc.map(t => `${t.label} @${app.reader.book.tocNumber(t)}`).slice(0, 30)));
await p.evaluate(() => app.reader.goTo({ cover: true })); await p.still(); 
for (let i = 0; i < +max; i++) {
  const s = await p.evaluate(() => { const r = app.reader, B = r.book, n = x => x && x.k === 'page' ? B.pageNumber(x) : 0; const l = n(r.cur.left), t = n(r.cur.right), last = t || l;
    const right = B.toc.filter(x => B.tocNumber(x) <= last).pop(); return { l, t, says: B.label(r.cur), should: right ? right.label : '' }; });
  console.log(s.says === s.should ? 'ok  ' : 'BAD ', s.l, s.t, s.says, s.says === s.should ? '' : `  should be ${s.should}`);
  const k = await p.evaluate(() => JSON.stringify(app.reader.cur.left) + JSON.stringify(app.reader.cur.right)); await p.key('r1'); await p.still(); await p.waitForTimeout(80);
  if (k === await p.evaluate(() => JSON.stringify(app.reader.cur.left) + JSON.stringify(app.reader.cur.right))) break;
}
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(0);
