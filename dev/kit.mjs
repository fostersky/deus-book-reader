import { chromium } from 'playwright';
export const SCREENS = { top: { viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 }, bottom: { viewport: { width: 620, height: 540 }, deviceScaleFactor: 2 },
  top225: { viewport: { width: 853, height: 480 }, deviceScaleFactor: 2.25 }, bottom3: { viewport: { width: 413, height: 360 }, deviceScaleFactor: 3 } };
export async function start(screen = 'top', port = 8200, { query = '', gl = true } = {}) {
  const b = await chromium.launch({ args: gl ? ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--autoplay-policy=no-user-gesture-required', '--disable-gpu', '--disable-3d-apis'] });
  const ctx = await b.newContext({ ...SCREENS[screen], hasTouch: true });
  const p = await ctx.newPage();
  p.problems = [];
  p.on('console', m => { const t = m.text(); if (/ReadPixels|sandboxed/.test(t)) return; if (m.type() === 'error' || m.type() === 'warning') { p.problems.push(t); console.log(`  [${m.type()}]`, t.slice(0, 300)); } });
  p.on('pageerror', e => { p.problems.push(e.message); console.log('  [pageerror]', e.message, (e.stack || '').split('\n').slice(1, 3).join(' ')); });
  p.on('requestfailed', r => { if (!/blob:|data:/.test(r.url())) console.log('  [failed]', r.url(), r.failure()?.errorText); });
  p.on('response', r => { if (r.status() >= 400) console.log('  [http]', r.status(), r.url()); });
  await p.addInitScript(s => { window.__screen = s; }, JSON.stringify({ bottom: /bottom/.test(screen), others: 1 }));
  await p.goto(`http://127.0.0.1:${port}/app/index.html${query}`);
  await p.waitForFunction(() => document.body.classList.contains('up'), null, { timeout: 60000 });
  p.shot = async (name) => { await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: `/tmp/${name}.png` }); };
  p.key = async (n, wait = 60) => { await p.evaluate(n => deus.key(n, 0), n); await p.waitForTimeout(wait); };
  p.still = async (ms = 15000) => p.waitForFunction(() => { const r = app.reader; return r.isOpen && !r.leaves.length && !r.raf && !r.queue.busy && !r.waiting; }, null, { timeout: ms });
  return { b, p };
}
