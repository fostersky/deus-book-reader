// Random use on the top screen, with fingers on the bottom one too. After each step the bottom must tell the truth.
import { two } from './two.mjs';
const [,, secs = 60, seed0 = 1] = process.argv;
const { b, p, q, problems } = await two(8203);
let seed = +seed0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let checks = 0, wrong = 0, late = 0, missed = 0, last = [];
const truth = () => p.evaluate(() => {
  const r = app.reader, reading = document.body.classList.contains('reading');
  if (!app.settings.lower) return { off: true };
  if (!reading) return { view: 'shelf', at: app.lib.current.meta.title, books: app.lib.books.map(b => b.meta.title) };
  if (!r.isOpen || r.leaves.length || r.waiting || r.queue.busy || r.working) return null; // still busy
  const n = x => x && x.k === 'page' ? r.book.pageNumber(x) : 0, l = n(r.cur.left), t = n(r.cur.right);
  return { view: 'book', title: r.rec.meta.title, nums: r.cur.right && r.cur.right.k === 'cover' ? 'Cover' : l && t ? `${l}–${t}` : l || t ? String(l || t) : '%', chapter: r.book.label(r.cur) || null };
});
const check = async () => {
  let t = null; for (let i = 0; i < 200 && !t; i++) { t = await truth(); if (!t) await p.waitForTimeout(60); }
  if (!t) { console.log('  never settled'); return; }
  await p.waitForTimeout(140); const t2 = await truth(); if (JSON.stringify(t2) !== JSON.stringify(t)) return; // moved on by itself, e.g. page numbers arrived
  checks++;
  if (t.off) { if (await p.evaluate(() => app.below.said) !== '') { wrong++; console.log('  should be silent'); } return; }
  const fits = s => t.view === 'shelf' ? s.view === 'shelf' && s.at === t.at && JSON.stringify(s.books) === JSON.stringify(t.books)
    : s.view === 'book' && s.title === t.title && (t.nums === '%' ? /%$/.test(s.page[0]) : s.page[0].replace(/\u200a/g, '') === t.nums) && s.chapter[0] === t.chapter;
  let s = await q.says(), ok = fits(s);
  if (!ok) { // is it only late?
    const faded = await q.evaluate(() => document.querySelector('#book').classList.contains('waiting')), t0 = Date.now();
    while (!fits(s) && Date.now() - t0 < 2000) { await p.waitForTimeout(20); s = await q.says(); t = await truth() || t; } // the truth can move on too, once pages are counted
    if (fits(s)) { late++; console.log(`  late by ${Date.now() - t0 + 140} ms, ${faded ? 'faded out meanwhile' : 'SHOWING THE OLD MEANWHILE'}: ${t.title || t.view} after ${last.slice(-2).join(' | ')}`); return; }
  }
  if (!ok) { wrong++; console.log('  MISMATCH', JSON.stringify(t).slice(0, 300), '\n     below:', JSON.stringify(s).slice(0, 300), '\n     after', last.slice(-4).join(' | ')); }
};
const end = Date.now() + secs * 1000; let n = 0;
while (Date.now() < end) {
  const reading = await p.evaluate(() => document.body.classList.contains('reading')), r = rnd(); let a;
  if (!reading) a = r < 0.45 ? 'tap below' : r < 0.6 ? 'select' : r < 0.75 ? 'open above' : r < 0.85 ? 'all books' : 'toggle';
  else a = r < 0.42 ? 'r1' : r < 0.54 ? 'l1' : r < 0.65 ? 'r2' : r < 0.7 ? 'l2' : r < 0.8 ? 'jump' : r < 0.87 ? 'leave' : r < 0.91 ? 'size' : r < 0.95 ? 'paper' : 'toggle';
  last.push(a);
  if (a === 'tap below') { if (await p.evaluate(() => app.settings.lower)) { const cards = q.locator('.card'); const k = Math.floor(rnd() * await cards.count()); try { await cards.nth(k).tap({ timeout: 1500 }); } catch { missed++; } await p.waitForTimeout(150); } }
  if (a === 'select') await p.evaluate(d => app.lib.select(app.lib.at + d), rnd() < .5 ? 1 : -1);
  if (a === 'open above') await p.evaluate(() => { app.open(app.lib.current); });
  if (a === 'all books') await p.evaluate(() => { document.querySelector('#lib-view').click(); });
  if (a === 'toggle') await p.evaluate(() => { app.settings.lower = !app.settings.lower; app.below.update(); });
  if (/^[rl]\d$/.test(a)) await p.key(a);
  if (a === 'jump') await p.evaluate(f => { const r = app.reader; if (r.isOpen) r.goTo(r.book.placeAt(f)); }, rnd());
  if (a === 'leave') await p.evaluate(() => app.leave());
  if (a === 'size') await p.key(rnd() < .5 ? 'up' : 'down');
  if (a === 'paper') await p.evaluate(() => { app.settings.paper = app.settings.paper === 'night' ? 'cream' : 'night'; app.reader.relayout(); });
  n++;
  if (rnd() < 0.55) await check();
}
await check();
console.log(`seed ${seed0}: ${n} actions, ${checks} comparisons, ${wrong} wrong, ${late} late, ${missed} taps missed, ${problems.length ? 'PROBLEMS' : 'no errors'}`);
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(0);
