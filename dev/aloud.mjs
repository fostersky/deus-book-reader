// Has a chapter read out by the quick, silent voice and checks that no word is left out, that the light falls on the
// word being said, and that its page is open: aloud.mjs <screen> <port> <book> <chapter or page> [seconds]
// The server needs DEUS=-Ddeus.quick=true. O=6000 begins that many letters into the chapter.
import { start } from './kit.mjs';
const [screen, port, book, at, secs] = [process.argv[2] || 'top', process.argv[3] || 8201, process.argv[4] || 'Orthodoxy', +(process.argv[5] || 4), +(process.argv[6] || 60)];
const { b, p } = await start(screen, port);
await p.evaluate(async t => { const r = app.lib.books.find(b => new RegExp(t, 'i').test(b.meta.title)); await app.open(r); }, book);
await p.still(60000);
await p.evaluate(async ([at, o]) => { const k = app.reader.book.kind; await app.reader.goTo(k === 'pdf' ? { p: at } : { i: at, o }, { remember: false }); }, [at, +(process.env.O || 0)]);
await p.waitForTimeout(1200); await p.still(60000);
await p.evaluate(() => {
  const T = app.listening.teller, R = app.reader;
  window.said = []; window.wrong = []; window.turns = [];
  const show = T.show.bind(T), over = c => (c.p.over && c.words[c.k].from >= Math.max(0, c.p.over) ? 1 : 0);
  T.show = async (c, k) => {
    const w = c.words[k], u = c.p.u + over(c), o = c.p.at[w.from], text = c.p.text.slice(w.from, w.to), late = T.els[0].currentTime - w.t0;
    if (!said.length || said[said.length - 1].o !== o || said[said.length - 1].u !== u) said.push({ u, o, text, late });
    await show(c, k);
    if (T.clips[0] !== c || c.k !== k || R.leaves.length || R.waiting) return;
    // is it lit where it stands?
    const amber = R.lit().filter(m => m.tint[2] < 100 && m.tint[0] > 100);
    if (!amber.length) { if (c.spots && c.spots[k].length) wrong.push(['dark', text, u, o, JSON.stringify(c.spots[k][0].ref), JSON.stringify([R.cur.left && R.cur.left.p, R.cur.right && R.cur.right.p])]); return; }
    const m = amber[0], g = R.geo, side = (m.x0 + m.x1) / 2 >= 0 ? 1 : 0, x = (m.x0 + m.x1) / 2 + (side ? 0 : g.pw), y = g.ph / 2 - (m.y0 + m.y1) / 2;
    const hit = await R.book.wordUnder(side ? R.cur.right : R.cur.left, side, x, y);
    if (!hit || hit.u !== u || Math.abs(hit.at - o) > text.length + 2) wrong.push(['elsewhere', text, u, o, hit && hit.at]);
  };
  // the voice only ever turns on, one spread at a time
  const place = r => r && r.k === 'page' ? (r.i || 0) * 1e5 + r.p : null, sides = sp => [sp.left, sp.right].map(place).filter(n => n !== null);
  window.odd = []; let was = sides(R.cur);
  const moved = R.hooks.onMoved;
  R.hooks.onMoved = (to, by) => { const c = T.clips[0], is = sides(R.cur); if (is.length && was.length && !(is[0] > was[was.length - 1] && (is[0] - was[was.length - 1] === 1 || is[0] - was[was.length - 1] > 5e4))) odd.push([was, is, by]); if (is.length) was = is; turns.push([by, c ? +(c.length - T.els[0].currentTime).toFixed(2) : null, c && c.words[c.k] ? c.p.text.slice(c.words[c.k].from, c.words[c.k].to) : '']); return moved(to, by); };
  app.settings.pace = 2.5; app.settings.heardOf = true;
  app.listening.start();
});
await p.waitForTimeout(secs * 1000);
const r = await p.evaluate(async () => {
  const first = said[0], last = said[said.length - 1], want = [];
  for (let u = first.u; u <= last.u; u++) for (const s of await app.listening.teller.telling.of(u)) for (const m of s.text.matchAll(/\S+/g)) { const over = s.over && m.index >= s.over ? 1 : 0; want.push({ u: s.u + over, o: s.at[m.index], text: m[0] }); }
  const is = (w, f) => w.u === f.u && f.o >= w.o && f.o < w.o + w.text.length, from = want.findIndex(w => is(w, first)), to = want.findIndex(w => is(w, last));
  const list = want.slice(from, to < 0 ? undefined : to), got = said.map(s => `${s.u}:${s.o}`);
  // a hyphenated or quoted word may start a sign later than the space before it
  const near = w => got.some(g => { const [u, o] = g.split(':'); return +u === w.u && +o >= w.o && +o < w.o + w.text.length; });
  const missed = list.filter(w => /[\p{L}\p{N}]/u.test(w.text) && !near(w));
  let back = 0; for (let i = 1; i < said.length; i++) if (said[i].u < said[i - 1].u || (said[i].u === said[i - 1].u && said[i].o <= said[i - 1].o)) back++;
  const lates = said.map(s => s.late).sort((a, b) => a - b);
  return { state: app.listening.state, said: said.length, wanted: list.length, missed: missed.length, some: missed.slice(0, 12).map(m => `${m.u}:${m.o} ${m.text}`), back, odd, wrong: wrong.length, wrongs: wrong.slice(0, 12), turns: turns.length, late50: +lates[lates.length >> 1].toFixed(3), late95: +lates[Math.floor(lates.length * 0.95)].toFixed(3), t: turns.slice(0, 14) };
});
console.log(JSON.stringify(r, null, 1).replace(/\n\s+(?=[^"{}])/g, ' '));
console.log('problems', p.problems.length);
await b.close();
