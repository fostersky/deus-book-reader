// R2 and L2, pressed again and again, must visit every spread on which a chapter begins, and never get stuck.
import { two } from './two.mjs';
const { b, p } = await two(8203);
const size = process.argv[2] === 'bottom' ? [1240, 1080] : [1920, 1080];
const only = process.argv[3], books = (await p.evaluate(() => app.lib.books.map(b => b.meta.title))).filter(t => !only || new RegExp(only).test(t));
for (const t of books) {
  await p.evaluate(t => app.open(app.lib.books.find(b => b.meta.title === t), { fresh: true, quick: true }), t);
  await p.waitForFunction(() => app.reader.isOpen);
  await p.waitForFunction(() => app.reader.book.kind === 'pdf' || app.reader.book.allMarked, null, { timeout: 200000 }).catch(() => console.log('  not counted'));
  await p.waitForTimeout(800);
  const at = () => p.evaluate(() => { const r = app.reader, n = x => x && x.k === 'page' ? r.book.pageNumber(x) : 0; return [n(r.cur.left), n(r.cur.right)]; });
  const starts = await p.evaluate(() => { const B = app.reader.book; return B.toc.map(x => B.tocNumber(x)); });
  const run = async (key, limit) => { const seen = [await at()]; for (let i = 0; i < limit; i++) { await p.key(key, 20); await p.still(); await p.waitForTimeout(90); const n = await at(); if (String(n) === String(seen[seen.length - 1])) break; seen.push(n); } return seen; };
  const fwd = await run('r2', 260), back = await run('l2', 260);
  const missed = list => starts.filter((s, i) => starts.indexOf(s) === i && !list.some(([l, r]) => l === s || r === s));
  console.log(`${t.slice(0, 40).padEnd(40)} ${starts.length} entries; R2: ${fwd.length - 1} jumps, missed ${JSON.stringify(missed(fwd).slice(0, 8))}, ends at ${fwd[fwd.length - 1]}; L2: ${back.length - 1} jumps, missed ${JSON.stringify(missed(back).slice(0, 8))}, ends at ${back[back.length - 1]}`);
}
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(0);
