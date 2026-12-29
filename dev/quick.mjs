// The chapter buttons in a hurry, from the middle of a chapter, before the pages are counted, on both screens, and at both ends of the book.
import { two } from './two.mjs';
const [,, which = 'top', re = 'Orthodoxy'] = process.argv;
const { b, p, q, problems } = await two(8203, which === 'bottom' ? { top: [620, 540] } : {});
const label = () => p.evaluate(() => { const r = app.reader, n = x => x && x.k === 'page' ? r.book.pageNumber(x) || `${x.i}:${x.p}` : x ? x.k : '-'; return `${n(r.cur.left)}|${n(r.cur.right)} "${r.book.label(r.cur)}"${r.book.kind === 'pdf' || r.book.allMarked ? '' : ' (counting)'}`; });
const toast = () => p.evaluate(() => { const t = document.querySelector('#toast'); return t && !t.hidden && t.classList.contains('up') ? t.textContent : (t && !t.hidden ? t.textContent : ''); });
await p.evaluate(re => { app.open(app.lib.books.find(b => new RegExp(re).test(b.meta.title)), { fresh: true, quick: true }); }, re);
await p.waitForFunction(() => app.reader.isOpen);
await p.key('l2'); await p.still(); console.log('L2 at the very start:', await label(), '| says', await toast());
for (let i = 0; i < 3; i++) { await p.key('r2'); await p.still(); console.log('R2 at once:', await label()); }
for (let i = 0; i < 4; i++) { await p.key('r1'); await p.still(); } console.log('four pages on:', await label());
await p.key('l2'); await p.still(); console.log('L2 from the middle:', await label());
await p.key('l2'); await p.still(); console.log('L2 again:', await label());
for (let i = 0; i < 4; i++) await p.key('r2', 40); await p.still(); console.log('R2 four times fast:', await label());
for (let i = 0; i < 9; i++) await p.key('l2', 25); await p.still(); console.log('L2 nine times fast:', await label());
for (let i = 0; i < 40; i++) { const was = await label(); await p.key('r2'); await p.still(); if (await label() === was) break; } console.log('to the last chapter:', await label(), '| says', await toast());
await p.waitForTimeout(300); console.log('below:', JSON.stringify(await q.says()).slice(0, 300));
console.log('contents marks:', await p.evaluate(async () => { deus.key('x', 0); await new Promise(r => setTimeout(r, 300)); const h = document.querySelector('#sheet .here'); return h ? h.textContent : 'none'; }));
console.log(problems.length ? problems : 'no errors');
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(0);
