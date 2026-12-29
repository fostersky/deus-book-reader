// The page starts before the window has a size, straight into a book, as it can after a change of screen.
import { chromium } from 'playwright';
import { SCREENS } from './kit.mjs';
const list = JSON.parse(await (await fetch('http://127.0.0.1:8203/dev/list')).text());
const id = list.find(b => /Orthodoxy/.test(b.meta)).id;
for (const s of ['top', 'bottom']) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ ...SCREENS[s], hasTouch: true })).newPage();
  p.on('pageerror', e => console.log('  [pageerror]', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('  [error]', m.text().slice(0, 200)); });
  await p.addInitScript(() => { const t0 = Date.now(), w = Object.getOwnPropertyDescriptor(window, 'innerWidth'), h = Object.getOwnPropertyDescriptor(window, 'innerHeight'); const late = d => ({ configurable: true, get: () => Date.now() - t0 < 1200 ? 0 : d.get.call(window) }); Object.defineProperty(window, 'innerWidth', late(w)); Object.defineProperty(window, 'innerHeight', late(h)); });
  await p.goto(`http://127.0.0.1:8203/app/index.html?open=${id}`);
  await p.waitForFunction(() => window.app && app.reader.isOpen && !app.reader.leaves.length && !app.reader.queue.busy, null, { timeout: 40000 }); await p.waitForTimeout(600);
  console.log(s, await p.evaluate(() => ({ W: app.reader.W, H: app.reader.H, pw: app.reader.geo.pw, page: app.reader.book.label(app.reader.cur), bars: document.querySelector('#reader').classList.contains('menu') })));
  await p.screenshot({ path: `/tmp/late-${s}.png` }); await b.close();
}
