// Looks at the player, the listening sheet, Settings and the bottom screen while a book is read out: listen.mjs <screen> <port>
import { start, SCREENS } from './kit.mjs';
const screen = process.argv[2] || 'top', port = process.argv[3] || 8201;
const { b, p } = await start(screen, port);
let low = null;
if (screen === 'top') { low = await p.context().newPage(); await low.setViewportSize(SCREENS.bottom.viewport); await low.goto(`http://127.0.0.1:${port}/app/lower.html`); await low.waitForTimeout(500); await p.bringToFront(); }
const shot = async n => { await p.shot(`${screen}-${n}`); if (low) { await low.waitForTimeout(120); await low.screenshot({ path: `/tmp/low-${n}.png` }); } };
await p.evaluate(() => app.open(app.lib.books.find(b => /Orthodoxy|Jekyll/.test(b.meta.title))));
await p.still();
await p.evaluate(() => app.reader.goTo({ i: 4, o: 0 })); await p.waitForTimeout(1500); await p.still(); await p.waitForTimeout(500);
await p.key('menu', 400); await shot('0menu');
await p.evaluate(() => document.querySelector('#r-listen').click()); await p.waitForTimeout(700); await shot('1loading');
await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 90000 });
await p.waitForTimeout(900); await shot('2on');
await p.key('ok', 700); await shot('3paused');
await p.key('menu', 500); await shot('4menu');
await p.evaluate(() => document.querySelector('#p-who').click()); await p.waitForTimeout(500); await shot('5sheet');
await p.key('back', 300); await p.key('back', 300);
await p.key('back', 300); console.log('after stop', await p.evaluate(() => app.listening.state));
await p.evaluate(() => { app.leave(); app.studio.open(undefined, 'listen'); }); await p.waitForTimeout(900); await shot('6settings');
console.log('problems', p.problems);
await b.close();
