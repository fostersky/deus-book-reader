// Random, impatient use. If the page ever stops answering, say where it is stuck.
import { start } from './kit.mjs';
const [,, screen = 'top', name = 'Strange Case of Dr\\. ', secs = 40, seed0 = 1] = process.argv;
const { b, p } = await start(screen, 8202);
const cdp = await p.context().newCDPSession(p);
await cdp.send('Debugger.enable');
let seed = +seed0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const beat = async (fn, arg) => {
  let t; const stuck = new Promise((_, r) => { t = setTimeout(() => r(new Error('STUCK')), 12000); });
  try { return await Promise.race([p.evaluate(fn, arg), stuck]); } finally { clearTimeout(t); }
};
const last = [];
try {
  const id = await beat(re => app.lib.books.find(b => new RegExp(re).test(b.meta.title)).id, name);
  await beat(id => { app.open(app.lib.get(id), { fresh: true }); }, id);
  await beat(() => { const r = app.reader, o = r.open.bind(r), c = r.close.bind(r); let n = 0; window.LOG = []; r.open = async (...a) => { const k = ++n; LOG.push(`open ${k}`); try { const v = await o(...a); LOG.push(`open ${k} -> ${v}`); return v; } catch (e) { LOG.push(`open ${k} threw ${e.message}`); throw e; } }; r.close = () => { LOG.push('close ' + (new Error().stack.split('\n').slice(2, 5).map(x => x.trim().replace(/http.*js./, '')).join(' < ')).slice(0, 200)); c(); }; });
  const end = Date.now() + secs * 1000; let n = 0;
  while (Date.now() < end) {
    const r = rnd(); let a;
    if (r < 0.45) a = ['key', 'r1']; else if (r < 0.62) a = ['key', 'l1']; else if (r < 0.68) a = ['key', rnd() < .5 ? 'r2' : 'l2'];
    else if (r < 0.76) a = ['jump', rnd()]; else if (r < 0.80) a = ['key', rnd() < .5 ? 'up' : 'down']; else if (r < 0.83) a = ['paper']; else if (r < 0.86) a = ['size']; else if (r < 0.92) a = ['drag', rnd() < .5 ? 1 : -1, rnd()]; else if (r < 0.94) a = ['reopen']; else if (r < 0.965) a = ['dbl', rnd(), rnd()]; else if (r < 0.98) a = ['step', rnd() < .5 ? 1 : -1]; else a = ['wait', rnd() * 900];
    last.push(a.join(' ')); if (last.length > 14) last.shift();
    if (a[0] === 'key') await beat(k => { deus.key(k, 0); }, a[1]);
    if (a[0] === 'jump') await beat(f => { const r = app.reader; if (r.isOpen) r.goTo(r.book.placeAt(f)); }, a[1]);
    if (a[0] === 'paper') await beat(() => { const k = ['cream', 'white', 'night', 'parchment']; app.settings.paper = k[(k.indexOf(app.settings.paper) + 1) % 4]; app.reader.relayout(); });
    if (a[0] === 'size') { const v = p.viewportSize(); await p.setViewportSize(v.width > 700 ? { width: 620, height: 540 } : { width: 960, height: 540 }); }
    if (a[0] === 'drag') { const v = p.viewportSize(), x0 = a[1] > 0 ? v.width * .9 : v.width * .1; await p.mouse.move(x0, v.height * a[2]); await p.mouse.down(); for (let i = 1; i < 7; i++) await p.mouse.move(x0 - a[1] * v.width * .1 * i, v.height * a[2]); await p.mouse.up(); }
    if (a[0] === 'reopen') await beat(id => { app.leave(); app.open(app.lib.get(id)); }, id);
    if (a[0] === 'dbl') { const v = p.viewportSize(); await p.mouse.dblclick(v.width * (.1 + .8 * a[1]), v.height * (.1 + .8 * a[2])); }
    if (a[0] === 'step') await beat(d => { deus.key(d > 0 ? 'down' : 'up', 0); }, a[1]);
    if (a[0] === 'wait') await p.waitForTimeout(a[1]);
    await p.waitForTimeout(rnd() * 120); n++;
    await beat(() => 1);
  }
  await p.waitForTimeout(1500);
  const t0 = Date.now();
  while (Date.now() - t0 < 12000 && !(await beat(() => { const r = app.reader; return r.isOpen && !r.leaves.length && !r.waiting && !r.queue.busy && [[r.cur.left, 0], [r.cur.right, 1]].every(([x, s]) => !x || r.stage.has(r.texKey(x, s, r.shown))); }))) await p.waitForTimeout(100);
  console.log('settled after', Date.now() - t0, 'ms');
  const s = await beat(() => { const r = app.reader; return { open: r.isOpen, leaves: r.leaves.length, list: r.list.length, at: r.at, waiting: r.waiting, same: r.isOpen && r.keyOf(r.list[r.at]) === r.keyOf(r.cur), bare: r.isOpen ? [[r.cur.left, 0], [r.cur.right, 1]].filter(([x, s]) => x && !r.stage.has(r.texKey(x, s, r.shown))).length : -1, tex: r.stage.tex.size, frames: document.querySelectorAll('#frames iframe').length, view: r.view && { ...r.view }, gen: r.gen, shown: r.shown, keys: r.isOpen ? [[r.cur.left, 0], [r.cur.right, 1]].filter(([x]) => x).map(([x, s]) => r.texKey(x, s, r.shown)) : [], have: [...r.stage.tex.keys()].slice(0, 12), busy: r.queue && r.queue.busy }; });
  console.log(screen, name, 'seed', seed0, `${n} actions`, JSON.stringify(s), p.problems.length ? 'PROBLEMS ' + p.problems.length : 'clean');
  await p.shot(`monkey-${screen}-${seed0}`); if (!s.open) console.log((await beat(() => LOG)).slice(-6), last.slice(-6));
} catch (e) {
  console.log('!!', e.message, 'after', last.join(' | '));
  if (e.message === 'STUCK') { const got = new Promise(r => cdp.once('Debugger.paused', r)); await cdp.send('Debugger.pause'); const ev = await Promise.race([got, new Promise(r => setTimeout(() => r(null), 5000))]);
    if (ev) for (const f of ev.callFrames.slice(0, 12)) console.log('   ', f.functionName || '(anon)', f.url.split('/').pop(), f.location.lineNumber + 1); else console.log('    not in script'); }
}
await Promise.race([b.close(), new Promise(r => setTimeout(r, 3000))]); process.exit(0);
