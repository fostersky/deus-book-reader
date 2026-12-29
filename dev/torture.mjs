import { start } from './kit.mjs';
const only = process.argv[2];
for (const s of [process.argv[3] || 'top']) {
  const { b, p } = await start(s, 8203);
  const books = await p.evaluate(() => app.lib.books.map(b => [b.id, b.meta.title, b.type]));
  console.log(`== ${s}, ${books.length} books`);
  for (const [id, title, type] of books) {
    if (only && !title.includes(only)) continue;
    p.problems.length = 0;
    const t0 = Date.now();
    try {
      await p.evaluate(id => app.open(app.lib.get(id), { fresh: true }), id);
      await p.still(15000);
      const opened = Date.now() - t0;
      const trail = [];
      const look = async () => trail.push(await p.evaluate(() => { const r = app.reader, B = r.book, f = x => !x ? '-' : x.k === 'page' ? (B.pageNumber(x) || `${x.i}/${x.p}`) : x.k; return [f(r.cur.left), f(r.cur.right)].join('|'); }));
      await look();
      for (let i = 0; i < 6; i++) { await p.evaluate(() => deus.key('r1', 0)); await p.waitForTimeout(30); await p.still(15000); await look(); }
      for (let i = 0; i < 2; i++) { await p.evaluate(() => deus.key('l1', 0)); await p.waitForTimeout(30); await p.still(15000); await look(); }
      for (const f of [0.5, 1, 0]) { await p.evaluate(f => app.reader.goTo(app.reader.book.placeAt(f)), f); await p.waitForTimeout(30); await p.still(15000); await look(); }
      const toc = await p.evaluate(() => app.reader.book.toc.length);
      if (toc) { await p.evaluate(() => { const b = app.reader.book; return app.reader.goTo(b.tocPlace(b.toc[b.toc.length >> 1])); }); await p.waitForTimeout(30); await p.still(15000); await look(); }
      // every texture that should be on show is there
      const bare = await p.evaluate(() => { const r = app.reader; return [[r.cur.left, 0], [r.cur.right, 1]].filter(([x, s]) => x && !r.stage.has(r.texKey(x, s, r.shown))).length; });
      const mem = await p.evaluate(() => [app.reader.stage.tex.size, document.querySelectorAll('#frames iframe').length]);
      console.log(` ${title.slice(0, 34).padEnd(34)} ${type} opened ${opened}ms  ${trail.join('  ')}${bare ? '  BARE ' + bare : ''}  [tex ${mem[0]}, frames ${mem[1]}]${p.problems.length ? '  PROBLEMS ' + p.problems.length : ''}`);
      await p.evaluate(() => app.leave());
    } catch (e) { console.log(` ${title.slice(0, 34).padEnd(34)} FAILED ${e.message.split('\n')[0].slice(0, 160)}`); await p.evaluate(() => app.leave()).catch(() => {}); }
  }
  await b.close();
}
