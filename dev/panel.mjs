// Pictures of the page controls in the reading menu, scrolled to top and bottom, on either screen.
import { start } from './kit.mjs';
import fs from 'node:fs';
const [,, re = 'Orthodoxy', port = 8203] = process.argv, shots = [];
for (const s of ['top', 'bottom']) {
  const { b, p } = await start(s, +port);
  await p.evaluate(re => app.open(app.lib.books.find(b => new RegExp(re).test(b.meta.title)), { quick: true, fresh: true }), re); await p.waitForFunction(() => app.reader.isOpen); await p.still(30000);
  await p.evaluate(() => app.reader.goTo(app.reader.book.placeAt(0.3), { remember: false })); await p.still(30000);
  await p.evaluate(() => { app.menu(true); document.querySelector('#r-look').onclick(); }); await p.waitForTimeout(700);
  for (const at of [0, 0.5, 1]) { await p.evaluate(f => { const e = document.querySelector('#sheet .scroll'); e.scrollTop = (e.scrollHeight - e.clientHeight) * f; }, at); await p.waitForTimeout(250); const f = `/tmp/pl-${s}-${at}.png`; await p.screenshot({ path: f }); shots.push(f); }
  await b.close();
}
fs.writeFileSync('/tmp/shots.txt', shots.join('\n') + '\n');
