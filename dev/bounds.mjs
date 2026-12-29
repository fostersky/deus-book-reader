// Nothing may stick out of the screen, however long a title or an author is.
import { start, SCREENS } from './kit.mjs';
let bad = 0;
for (const s of ['top', 'bottom', 'top225', 'bottom3']) {
  const { b, p } = await start(s, 8203);
  const look = async where => { const r = await p.evaluate(() => { const out = []; for (const e of document.querySelectorAll('button, #plate *, .bar *, #dialog, #dialog *, #sheet, .mark, #r-title, #toast')) { if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') continue; const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || e.closest('#grid') || e.closest('.scroll')) continue; const q = e.getBoundingClientRect(); if (!q.width || !q.height) continue; if (q.left < -1 || q.right > innerWidth + 1 || q.top < -1 || q.bottom > innerHeight + 1) out.push(`${e.tagName}#${e.id}.${e.className} ${q.left.toFixed(0)}..${q.right.toFixed(0)} x ${q.top.toFixed(0)}..${q.bottom.toFixed(0)} "${e.textContent.slice(0, 24)}"`); } return out; }); if (r.length) { bad++; console.log(s, where, 'STICKS OUT', r.slice(0, 6)); } };
  await look('shelf');
  const long = 'The Extraordinarily Long and Winding Title of a Book That Would Not Stop, Being a Full Account of Everything';
  await p.evaluate(t => { const k = app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)); app.lib.load(k.id); const c = app.lib.books[app.lib.at]; c.meta.title = t; c.meta.author = 'An Author With a Great Many Names, and Another Author With Even More Names Than the First, and a Third'; app.lib.render(); }, long); await p.waitForTimeout(500);
  await look('long title'); await p.screenshot({ path: `/tmp/b-${s}-shelf.png` });
  await p.evaluate(() => { app.lib.options(app.lib.current); }); await p.waitForTimeout(300); await look('options'); await p.evaluate(() => { deus.back(); }); await p.waitForTimeout(200);
  await p.evaluate(() => { app.open(app.lib.current, { fresh: true }); }); await p.waitForFunction(() => app.reader.isOpen, null, { timeout: 30000 }); await p.still(30000); await p.evaluate(t => { app.reader.book.title = t; app.menu(true); }, long); await p.waitForTimeout(500); await look('reader menu'); await p.screenshot({ path: `/tmp/b-${s}-menu.png` });
  await p.evaluate(() => document.querySelector('#r-toc').onclick()); await p.waitForTimeout(400); await look('contents'); await p.evaluate(() => { deus.back(); }); await p.waitForTimeout(200);
  await p.evaluate(() => document.querySelector('#r-look').onclick()); await p.waitForTimeout(400); await look('text and paper');
  await b.close();
}
console.log(bad ? `${bad} views have something sticking out` : 'nothing sticks out on any screen');
