// Random, impatient use while a book is read out; now and then everything must fit together: chatter.mjs <screen> <secs> <seed> <port>
// The server needs DEUS=-Ddeus.quick=true.
import { start } from './kit.mjs';
const [,, screen = 'top', secs = 60, seed0 = 1, port = 8202] = process.argv;
const { b, p } = await start(screen, +port);
let seed = +seed0, n = 0, checks = 0, wrong = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)], did = [];
await p.evaluate(() => { app.settings.heardOf = true; });
const books = await p.evaluate(() => app.lib.books.filter(b => !/Start Here/.test(b.meta.title)).map(b => b.id)), V = p.viewportSize(), end = Date.now() + secs * 1000;
const say = (what, more) => { wrong++; console.log('  WRONG', what, JSON.stringify(more), 'after', did.slice(-12).join(' ')); };
while (Date.now() < end) {
  n++;
  const r = rnd(), reading = await p.evaluate(() => document.body.classList.contains('reading'));
  if (!reading) { did.push('open'); await p.evaluate(id => { app.open(app.lib.get(id)); }, pick(books)); await p.waitForTimeout(rnd() < 0.3 ? 50 : 1800); if (rnd() < 0.8) { did.push('l3'); await p.key('l3', 200); } continue; }
  if (r < 0.62) { const k = pick(['ok', 'left', 'right', 'right', 'right', 'up', 'down', 'r1', 'r1', 'l1', 'r2', 'l2', 'menu', 'y', 'x', 'l3', 'l3', 'back']); did.push(k); await p.key(k, rnd() < 0.5 ? 30 : rnd() * 900); }
  else if (r < 0.74) { const x = rnd() * V.width, y = rnd() * V.height; did.push(`tap ${x | 0},${y | 0}`); await p.touchscreen.tap(x, y); await p.waitForTimeout(rnd() * 500); }
  else if (r < 0.80) { const x = V.width * (0.1 + rnd() * 0.8), y = V.height * (0.2 + rnd() * 0.6); did.push('hold'); await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(620); await p.mouse.up(); await p.waitForTimeout(300); }
  else if (r < 0.85) { did.push('swipe'); await p.mouse.move(V.width * 0.8, V.height / 2); await p.mouse.down(); await p.mouse.move(V.width * 0.2, V.height / 2, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200); }
  else if (r < 0.90) { did.push('words'); await p.evaluate(w => { app.settings.words[app.reader.shape] = w; app.reader.relayout(); }, pick([0, 60, 120, 200])); await p.waitForTimeout(rnd() * 700); }
  else if (r < 0.93) { did.push('voice'); await p.evaluate(v => { const L = app.listening; if (L.teller.busy) L.teller.start(v); }, pick(['emma', 'heart', 'puck'])); }
  else await p.waitForTimeout(rnd() * 2500);
  if (n % 9 === 0) { // let it settle, then look
    await p.waitForTimeout(1500); await p.waitForFunction(() => !app.reader.leaves.length && !app.reader.waiting && app.listening.state !== 'loading' && !app.reader.working, null, { timeout: 15000 }).catch(() => say('never settles', did.slice(-3)));
    const s = await p.evaluate(async () => {
      const L = app.listening, T = L.teller, R = app.reader, c = T.clips[0], out = { state: L.state, reading: document.body.classList.contains('reading') };
      out.sounding = T.els.filter(a => !a.paused && !a.ended).length; out.lit = R.isOpen ? R.lit().length : 0; out.marks = R.marks.length; out.pill = document.querySelector('#reader').classList.contains('listening');
      if (L.state === 'on' && c && c.k >= 0 && R.isOpen) { out.sight = T.inSight(c, c.k); out.rects = c.spots ? c.spots[c.k].length : -1; out.word = c.p.text.slice(c.words[c.k].from, c.words[c.k].to); }
      return out;
    }).catch(e => ({ gone: e.message }));
    checks++;
    if (s.gone) { say('page is gone', s); break; }
    if (s.state === 'on' && s.sounding !== 1) { await p.waitForTimeout(250); const again = await p.evaluate(() => [app.listening.state, app.listening.teller.els.filter(a => !a.paused && !a.ended).length]); if (again[0] === 'on' && again[1] !== 1) say('reads without a sound, or with two', [s, again]); }
    if (s.state !== 'on' && s.sounding) say('still sounding', s);
    if (s.state === 'off' && s.marks) say('still lit', s);
    if (s.pill !== (s.state !== 'off')) say('player and voice disagree', s);
    if (s.state === 'on' && s.rects > 0 && !s.sight) { await p.waitForTimeout(1600); if (await p.evaluate(() => { const T = app.listening.teller, c = T.clips[0]; return T.state === 'on' && c && c.k >= 0 && !app.reader.leaves.length && c.spots && c.spots[c.k].length && !T.inSight(c, c.k); })) say('reads words that are not on the open pages', s); }
  }
}
await p.evaluate(() => { app.panels.hide(); if (document.body.classList.contains('reading')) app.leave(); }); await p.waitForTimeout(400);
const after = await p.evaluate(() => [app.listening.state, app.listening.teller.els.every(a => a.paused || a.ended), app.listening.teller.clips.length]); if (after[0] !== 'off' || !after[1] || after[2]) say('not quiet after leaving', after);
await p.evaluate(id => app.open(app.lib.get(id)), books[0]); await p.still(40000); await p.key('l3'); await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 20000 }).catch(() => say('does not read any more', []));
console.log(`${screen} seed ${seed0}: ${n} actions, ${checks} looks, ${wrong} wrong, problems: ${p.problems.filter(t => !/404/.test(t)).length}`, p.problems.filter(t => !/404/.test(t)).slice(0, 6));
await b.close();
