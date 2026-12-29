// Both screens at once: the app on the top one, its companion page on the bottom one.
import { chromium } from 'playwright';
export async function two(port = 8203, { top = [960, 540], bottom = [620, 540], dpr = 2 } = {}) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: top[0], height: top[1] }, deviceScaleFactor: dpr, hasTouch: true });
  const problems = [];
  const watch = (p, name) => {
    p.on('console', m => { const t = m.text(); if (/ReadPixels|sandboxed/.test(t)) return; if (m.type() === 'error' || m.type() === 'warning') { problems.push(t); console.log(`  [${name} ${m.type()}]`, t.slice(0, 300)); } });
    p.on('pageerror', e => { problems.push(e.message); console.log(`  [${name} pageerror]`, e.message, (e.stack || '').split('\n').slice(1, 3).join(' ')); });
    p.on('response', r => { if (r.status() >= 400) { problems.push(r.url()); console.log(`  [${name} http]`, r.status(), r.url()); } });
  };
  const p = await ctx.newPage(); watch(p, 'top');
  await p.addInitScript(() => { window.__screen = window.__screen || '{"bottom":false,"others":1}'; });
  await p.goto(`http://127.0.0.1:${port}/app/index.html`);
  await p.waitForFunction(() => document.body.classList.contains('up'), null, { timeout: 60000 });
  const q = await ctx.newPage(); watch(q, 'bottom');
  await q.setViewportSize({ width: bottom[0], height: bottom[1] });
  await q.goto(`http://127.0.0.1:${port}/app/lower.html`);
  await q.waitForFunction(() => document.body.classList.contains('up'), null, { timeout: 60000 });
  await q.waitForTimeout(500);
  p.still = async (ms = 20000) => p.waitForFunction(() => { const r = app.reader; return r.isOpen && !r.leaves.length && !r.raf && !r.queue.busy && !r.waiting; }, null, { timeout: ms });
  p.key = async (n, wait = 60) => { await p.evaluate(n => deus.key(n, 0), n); await p.waitForTimeout(wait); };
  q.says = () => q.evaluate(() => { const t = s => { const n = document.querySelector(s); return n && n.offsetParent !== null && getComputedStyle(n).visibility !== 'hidden' ? n.textContent : null; }; return document.querySelector('#book').hidden ? { view: 'shelf', books: [...document.querySelectorAll('.card .name')].map(n => n.textContent), at: (document.querySelector('.card.at .name') || {}).textContent } : { view: 'book', title: t('#title'), author: t('#author'), page: [t('#page .big'), t('#page .small')], time: [t('#time .big'), t('#time .small')], chapter: [t('#chapter .big'), t('#chapter .small')] }; });
  return { b, p, q, problems };
}
