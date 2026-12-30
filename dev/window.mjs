// The program for computers, opened and used like a person would.
//   node dev/desk.mjs linux; xvfb-run -a -s "-screen 0 1600x1000x24" node dev/window.mjs <books…>
// GUTENBERG=127.0.0.1:8443 has it take free books from a stand-in there, see dev/gutenberg.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { _electron } from 'playwright';
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'out/desk/Deus Book Reader-linux-x64/deus-book-reader'), home = fs.mkdtempSync('/tmp/desk-home-'), files = process.argv.slice(2);
let right = 0, wrong = 0;
const check = (what, ok, more = '') => { if (ok) right++; else { wrong++; console.log('  WRONG', what, JSON.stringify(more)); } };
export async function open(...args) {
  const a = await _electron.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${home}`, ...(process.env.GUTENBERG ? ['--no-proxy-server', '--ignore-certificate-errors', `--host-resolver-rules=MAP www.gutenberg.org ${process.env.GUTENBERG}`] : []), ...args], env: { ...process.env, ELECTRON_ENABLE_LOGGING: '0' }, timeout: 60000 }), p = await a.firstWindow(), problems = p.problems = [];
  p.on('console', m => { if (/error|warning/.test(m.type()) && !/sandboxed|GL Driver|swiftshader|willReadFrequently|Security Warning/i.test(m.text())) problems.push(`${m.type()}: ${m.text()} ${m.location().url || ''}`); });
  p.on('pageerror', e => problems.push(`uncaught: ${e.stack || e.message}`));
  await p.waitForFunction(() => document.body.classList.contains('up') && window.app, null, { timeout: 60000 });
  p.still = (ms = 15000) => p.waitForFunction(() => app.reader.isOpen && !app.reader.leaves.length && !app.reader.queue.busy, null, { timeout: ms });
  p.shot = n => p.screenshot({ path: `/tmp/w/${n}.png` });
  return { a, p };
}
const shelf = p => p.evaluate(() => app.lib.books.map(b => b.meta.title));

let { a, p } = await open();
check('it says who it is', await p.evaluate(() => /Electron/.test(navigator.userAgent) && document.documentElement.classList.contains('program')));
check('it opens on the shelf with its guide', (await shelf(p)).length === 1, await shelf(p));
await p.waitForTimeout(1200); await p.shot('w-1');
check('several cores for the page', await p.evaluate(() => self.crossOriginIsolated));
// books, as if they had been clicked on in a folder
const more = spawnSync(exe, ['--no-sandbox', `--user-data-dir=${home}`, ...files], { timeout: 30000, encoding: 'utf8' });
check('a second one hands its books to the first and goes', more.status === 0, more.status);
await p.waitForFunction(n => app.lib.books.length === n + 1 && !app.lib.unprepared().length, files.length, { timeout: 90000 }).then(() => check('they are on the shelf', true), async () => check('they are on the shelf', false, await shelf(p)));
await p.waitForTimeout(1500); await p.shot('w-2');
const last = await p.evaluate(() => app.reader.isOpen ? app.reader.rec.meta.title : '');
if (files.length > 1) check('several don\'t open one by themselves', !last, last);
// free books, in one tap
if (process.env.GUTENBERG) {
  await p.evaluate(() => { app.free.open(); }); await p.waitForTimeout(2500); await p.shot('w-6');
  check('the covers of free books come', await p.evaluate(() => [...document.querySelectorAll('#free img')].some(i => i.complete && i.naturalWidth > 0)));
  const n = await p.evaluate(() => app.lib.books.length); await p.evaluate(() => { document.querySelector('#free [aria-label^="Add"], #free button.add').click(); });
  await p.waitForFunction(n => app.lib.books.length === n + 1 && !app.lib.unprepared().length, n, { timeout: 30000 }).then(() => check('a free book is added in one tap', true), async () => check('a free book is added in one tap', false, await p.evaluate(() => [document.querySelector('#dialog').textContent, document.querySelector('#toast').textContent])));
  await p.waitForTimeout(800); await p.shot('w-7'); files.push('free'); await p.evaluate(() => { app.free.close(); }); await p.waitForTimeout(500);
}
// a book is read, the window closed, and opened again
await p.evaluate(() => { app.settings.heardOf = true; app.open(app.lib.books.find(b => /Orthodoxy|Tale/.test(b.meta.title)) || app.lib.books[0], { fresh: true }); }); await p.still(60000);
for (let i = 0; i < 5; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(900); } await p.still(); await p.shot('w-3');
const at = await p.evaluate(() => app.reader.book.pageNumber(app.reader.cur.right || app.reader.cur.left));
// the voice, run by the computer itself
await p.evaluate(() => { app.listening.start(); }); await p.waitForFunction(() => app.listening.state === 'on' && app.listening.teller.clips[0] && app.listening.teller.tapes.some(t => t.currentTime > 0.6), null, { timeout: 60000 }).then(() => check('it reads aloud', true), async () => check('it reads aloud', false, await p.evaluate(() => [app.listening.state, app.listening.teller.voice && app.listening.teller.voice.of.name])));
await p.shot('w-4'); check('with Deus\'s own voice, and no browser in between', await p.evaluate(() => app.listening.teller.voice.of.name === 'Heart' && !DeusNative.speech.worker), await p.evaluate(() => !!DeusNative.speech.worker)); console.log('  pace of the voice:', await p.evaluate(() => app.listening.teller.voice.pace.toFixed(2)), 'seconds of work for one of speech');
await p.evaluate(() => { app.listening.stop(); }); await p.waitForTimeout(300);
const here = await p.evaluate(() => app.reader.book.pageNumber(app.reader.cur.right || app.reader.cur.left)), title = await p.evaluate(() => app.reader.rec.meta.title), was = p.problems;
await p.keyboard.press('ArrowRight'); await p.waitForTimeout(700); await p.still(); const then = await p.evaluate(() => app.reader.book.pageNumber(app.reader.cur.right || app.reader.cur.left)); check('the page turns', then > here && here >= at, [at, here, then]);
await a.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setBounds({ x: 40, y: 30, width: 1111, height: 777 }); }); await p.waitForTimeout(700); await p.still();
const gone = new Promise(ok => a.on('close', ok)); await a.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }).catch(() => {}); await gone;
({ a, p } = await open()); await p.still(60000); await p.waitForTimeout(500);
check('it opens again where it was', await p.evaluate(() => app.reader.rec.meta.title) === title, title);
const size = await a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds()); check('in a window of the same size', size.width === 1111 && size.height === 777, size); await p.shot('w-5');
check('no books are lost', (await shelf(p)).length === files.length + 1, await shelf(p));
check('it can\'t be led elsewhere', await p.evaluate(() => { const w = window.open('https://example.com'); location.href = 'https://example.com/'; return w === null; })); await p.waitForTimeout(800); check('and is still here', p.url().startsWith('deus://reader/'), p.url());
check('the page can\'t reach into the computer', await p.evaluate(() => typeof require === 'undefined' && typeof process === 'undefined' && Object.keys(DeusDesk).join() === 'onFiles,onClosing,say,playing,onPress,warm,hush'));
check('nor into other files of the program', await p.evaluate(async () => (await Promise.all(['../package.json', '%2e%2e/package.json', '..%2fmain.mjs', '/etc/passwd'].map(u => fetch(u).then(r => r.status, () => 0)))).every(s => s !== 200)));
// closed while it reads: the voice stays
const seen = () => a.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return w ? w.isVisible() : null; }), at2 = () => p.evaluate(() => { const T = app.listening.teller, c = T.clips[0]; return [app.listening.state, c ? c.p.spots[0].u * 1000 + c.p.spots[0].i + T.els[0].currentTime / 100 : -1]; });
await p.evaluate(() => { app.listening.start(); }); await p.waitForFunction(() => app.listening.state === 'on' && app.listening.teller.tapes.some(t => t.currentTime > 0.4), null, { timeout: 60000 }); await a.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }); await p.waitForTimeout(1200); check('closed while it reads: the window is gone', await seen() === false, await seen());
const [s1, x1] = await at2(); await p.waitForTimeout(12000); const [s2, x2] = await at2(); check('and it reads on', /on|loading/.test(s1) && /on|loading/.test(s2) && x2 > x1, [s1, x1, s2, x2]);
await p.evaluate(() => { app.listening.toggle(); }); await p.waitForTimeout(1500); check('paused, it waits out of sight', await seen() === false); await p.evaluate(() => { app.listening.toggle(); }); await p.waitForTimeout(500);
const again = spawnSync(exe, ['--no-sandbox', `--user-data-dir=${home}`], { timeout: 30000, encoding: 'utf8' }); await p.waitForTimeout(900); check('opened again: the window comes back, with the same page', again.status === 0 && await seen() === true && await p.evaluate(() => app.listening.busy), [again.status, await seen()]);
await a.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }); await p.waitForTimeout(900); const out = new Promise(ok => { a.on('close', () => ok(true)); setTimeout(() => ok(false), 15000); }), bad0 = [...p.problems]; await a.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].webContents.send('press', 'stop'); }); check('stopped out of sight: Deus closes for good', await out);
({ a, p } = await open()); await p.still(60000).catch(() => {}); check('and has kept the place', await p.evaluate(() => app.reader.isOpen)); await a.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); }); check('without anything being read, closing is closing', await new Promise(ok => { a.on('close', () => ok(true)); setTimeout(() => ok(false), 15000); }));
const bad = [...was, ...bad0, ...p.problems].filter(x => !/404.*(free\/cover|package\.json|main\.mjs|passwd)/.test(x)); check('no problems', !bad.length, bad.slice(0, 6));
await a.close().catch(() => {}); fs.rmSync(home, { recursive: true, force: true });
console.log(`the program: ${right} right, ${wrong} wrong`); process.exit(wrong ? 1 : 0);
