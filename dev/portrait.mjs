// The picture of the phone and the computer for the README, made from the running app: node dev/portrait.mjs <folder with EPUBs, Orthodoxy among them>
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { pocket, KINDS } from './pocket.mjs';
const dir = process.argv[2], files = fs.readdirSync(dir).filter(f => f.endsWith('.epub')).map(f => path.join(dir, f)).slice(0, 9), shots = {};
KINDS.phone = { ...KINDS.phone, viewport: { width: 390, height: 797 } }; KINDS.desk = { ...KINDS.desk, viewport: { width: 1280, height: 780 }, deviceScaleFactor: 2 };
const take = async (p, name) => { await p.evaluate(() => { for (const n of document.querySelectorAll('button, #toast')) if (n.id === 'toast' || /^Go back to/.test(n.textContent)) n.style.visibility = 'hidden'; }); await p.waitForTimeout(200); shots[name] = (await p.screenshot()).toString('base64'); };
for (const kind of ['phone', 'desk']) {
  const { b, p } = await pocket(kind); await p.bring(files); await p.waitForTimeout(1500);
  const read = async at => { await p.evaluate(() => { app.settings.heardOf = true; app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)), { fresh: true }); }); await p.still(60000); await p.evaluate(at => { app.reader.goTo(app.reader.book.placeAt(at)); }, at); await p.waitForTimeout(2500); await p.still(); };
  await p.evaluate(() => { app.lib.load(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)).id); }); await p.waitForTimeout(1200); await take(p, `${kind}-shelf`);
  await read(0.31); await take(p, `${kind}-page`);
  if (kind === 'phone') { await p.evaluate(() => { app.leave(); app.lib.showAll(true); }); await p.waitForTimeout(1500); await take(p, 'phone-all'); }
  await b.close();
}
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1600, height: 860 }, deviceScaleFactor: 1.5 }), im = (n, css) => `<img src="data:image/png;base64,${shots[n]}" style="position:absolute;${css}">`;
await p.setContent(`<style>*{margin:0;box-sizing:border-box}body{background:radial-gradient(900px 620px at 50% 42%,#2b2016,#0b0806 78%);width:1600px;height:860px;position:relative;overflow:hidden}img{border:1px solid #4b3d2c;box-shadow:0 24px 60px #000a}</style>
${im('desk-page', 'left:56px;top:118px;width:1010px;border-radius:12px')}${im('phone-shelf', 'left:950px;top:128px;width:290px;border-radius:38px;border:7px solid #1b1510;outline:1px solid #54452f')}${im('phone-page', 'left:1262px;top:128px;width:290px;border-radius:38px;border:7px solid #1b1510;outline:1px solid #54452f')}`);
await p.waitForTimeout(300); fs.mkdirSync('docs', { recursive: true }); await p.screenshot({ path: 'docs/everywhere.jpg', type: 'jpeg', quality: 88 }); await b.close(); console.log(fs.statSync('docs/everywhere.jpg').size);
