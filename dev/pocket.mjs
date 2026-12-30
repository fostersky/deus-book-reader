// The edition without Android in Chrome, dressed up as a phone or a computer. For tests.
import { chromium } from 'playwright';
export const SITE = 'http://127.0.0.1:8400/deus-book-reader/';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
export const KINDS = { phone: { viewport: { width: 390, height: 763 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: IPHONE }, side: { viewport: { width: 763, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: IPHONE }, small: { viewport: { width: 320, height: 548 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE },
  desk: { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 }, window: { viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 }, big: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 } };
/** @param how {here: false to see the page a phone gets before Deus is on its Home Screen} */
export async function pocket(kind, { url = SITE, here = true, voices, browser } = {}) {
  const b = browser || await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }), ctx = await b.newContext({ ...KINDS[kind], serviceWorkers: 'allow' });
  await ctx.addInitScript(here => { if (here) try { localStorage.deusHere = '1'; } catch { /* not a page */ } }, here);
  const p = await ctx.newPage(), problems = p.problems = [];
  p.on('console', m => { if (/error|warning/.test(m.type()) && !/sandboxed|can escape its sandboxing|GL Driver|swiftshader|willReadFrequently/i.test(m.text())) problems.push(`${m.type()}: ${m.text()} ${m.location().url || ''}`); });
  p.on('pageerror', e => problems.push(`uncaught: ${e.stack || e.message}`));
  await p.goto(url);
  p.up = () => p.waitForFunction(() => document.body.classList.contains('up'), null, { timeout: 60000 });
  await p.up();
  p.bring = async files => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => document.querySelector('#lib-add').click())]); const n = await p.evaluate(() => app.lib.books.length); await c.setFiles(files); await p.waitForFunction(() => !document.querySelector('#toast').textContent.startsWith('Copying') && !document.querySelector('#toast').textContent.startsWith('Reading') && !app.lib.unprepared().length, null, { timeout: 120000 }); await p.waitForTimeout(700); return (await p.evaluate(() => app.lib.books.length)) - n; };
  p.still = (ms = 15000) => p.waitForFunction(() => app.reader.isOpen && !app.reader.leaves.length && !app.reader.queue.busy, null, { timeout: ms });
  p.shot = n => p.screenshot({ path: `/tmp/w/${n}.png` });
  return { b, ctx, p };
}
