import { start } from './kit.mjs';
const screen = process.argv[2] || 'top';
const { b, p } = await start(screen, 8204);
const find = re => p.evaluate(re => app.lib.books.find(b => new RegExp(re).test(b.meta.title + b.info.name)).id, re);
const at = () => p.evaluate(() => { const r = app.reader; return [r.book.pageNumber(r.cur.left && r.cur.left.k === 'page' ? r.cur.left : r.cur.right), r.book.label(r.cur)].join(' | '); });
await p.evaluate(id => app.open(app.lib.get(id), { fresh: true }), await find('wasteland|Waste')); await p.still(30000);
// look through the first pages for a link inside the running text
let hit = null;
for (let n = 0; n < 40 && !hit; n++) {
  hit = await p.evaluate(async () => {
    const r = app.reader, g = r.geo, sp = r.cur;
    for (const [ref, side] of [[sp.left, 0], [sp.right, 1]]) {
      if (!ref || ref.k !== 'page') continue;
      for (let y = 10; y < g.ph; y += 9) for (let x = 10; x < g.pw; x += 9) {
        const h = await r.book.tap(ref, side, x, y).catch(() => null);
        if (h && h.place) return { side, x, y, place: h.place, screen: [((side ? x : x - g.pw) * (g.two ? 1 : 1) + (g.two ? 0 : -g.pw / 2) + r.W / 2) / r.dpr, (y - g.ph / 2 + r.H / 2) / r.dpr], label: r.book.label(sp) };
      }
    }
    return null;
  });
  if (!hit || /content|cover/i.test(hit.label || '')) { hit = null; await p.key('r1'); await p.still(30000); }
}
console.log('link found', JSON.stringify(hit), 'on', await at());
await p.shot('l0');
await p.touchscreen.tap(hit.screen[0], hit.screen[1]); await p.waitForTimeout(500); await p.still(30000); await p.waitForTimeout(200);
console.log('after tapping it:', await at(), '| way back offered:', await p.evaluate(() => !document.querySelector('#r-return').hidden)); await p.shot('l1');
await p.click('#r-return'); await p.waitForTimeout(500); await p.still(30000);
console.log('after going back:', await at(), '| still offered:', await p.evaluate(() => !document.querySelector('#r-return').hidden)); await p.shot('l2');
// the slider, by finger and by D-pad
const v = p.viewportSize();
await p.touchscreen.tap(v.width / 2, v.height / 2); await p.waitForTimeout(600); await p.shot('l3');
const box = await p.locator('#r-slider').boundingBox();
await p.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2); await p.mouse.down(); for (let i = 0; i <= 8; i++) { await p.mouse.move(box.x + box.width * (0.2 + 0.06 * i), box.y + box.height / 2); await p.waitForTimeout(16); }
console.log('while sliding:', await p.evaluate(() => [document.querySelector('#r-page').textContent, document.querySelector('#r-section').textContent].join(' | '))); await p.shot('l4');
await p.mouse.up(); await p.waitForTimeout(500); await p.still(30000);
console.log('after letting go:', await at(), await p.evaluate(() => [document.querySelector('#r-page').textContent, document.querySelector('#r-section').textContent, document.querySelector('#r-slider').value].join(' | '))); await p.shot('l5');
await b.close();
