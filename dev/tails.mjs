import { start } from './kit.mjs';
import { execFileSync } from 'node:child_process';
const shots = [];
for (const s of ['top', 'bottom']) {
  const { b, p } = await start(s, 8203);
  const clip = async (sel, n) => { const r = await p.locator(sel).first().boundingBox(); const f = `/tmp/t-${s}-${n}.png`; await p.screenshot({ path: f, clip: { x: Math.max(0, r.x - 12), y: Math.max(0, r.y - 8), width: Math.min(r.width + 24, 560), height: r.height + 16 } }); shots.push(f); };
  await p.evaluate(() => app.lib.load(app.lib.books.find(b => /Jekyll/.test(b.meta.title)).id)); await p.waitForTimeout(900); await clip('#plate h2', 'plate');
  await p.evaluate(() => app.lib.showAll(true)); await p.waitForTimeout(500);
  const i = await p.evaluate(() => [...document.querySelectorAll('.card .name')].findIndex(n => /Jekyll/.test(n.textContent))); await p.locator('.card').nth(i).scrollIntoViewIfNeeded(); await p.waitForTimeout(200);
  { const r = await p.locator('.card .name').nth(i).boundingBox(); const f = `/tmp/t-${s}-card.png`; await p.screenshot({ path: f, clip: { x: r.x - 8, y: r.y - 8, width: r.width + 16, height: r.height + 16 } }); shots.push(f); }
  await p.evaluate(() => app.lib.showAll(false));
  if (s === 'top') { await p.evaluate(async () => { await app.open(app.lib.books.find(b => /Jekyll/.test(b.meta.title)), { fresh: true }); }); await p.still(30000); await p.evaluate(() => app.menu(true)); await p.waitForTimeout(600); await clip('#r-title', 'bar'); }
  await b.close();
}
execFileSync('python3', ['-c', `
from PIL import Image
fs=${JSON.stringify(shots)}
ims=[Image.open(f).convert('RGB') for f in fs]
W=max(i.width for i in ims)+20;H=sum(i.height for i in ims)+14*len(ims)+10
o=Image.new('RGB',(W,H),(90,20,20));y=10
for i in ims:o.paste(i,(10,y));y+=i.height+14
o.save('/tmp/g.png');print(o.size)`], { stdio: 'inherit' });
