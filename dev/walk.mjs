import { start } from './kit.mjs';
import fs from 'fs';
const names = [];
for (const s of ['top', 'bottom']) {
  const { b, p } = await start(s, 8205);
  const id = await p.evaluate(() => app.lib.books.find(b => b.meta.title.includes('Dr Jekyll and Mr')).id);
  await p.evaluate(id => app.open(app.lib.get(id), { fresh: true }), id); await p.still();
  await p.evaluate(() => app.reader.goTo({ p: 11 })); await p.still(); await p.waitForTimeout(7300);
  const say = () => p.evaluate(() => { const r = app.reader, f = x => x ? x.p + 1 : '-'; return `${f(r.cur.left)}|${f(r.cur.right)} x${r.view.x.toFixed(0)} y${r.view.y.toFixed(0)} z${r.view.z.toFixed(2)} play ${r.play(r.view.z).toFixed(0)}`; });
  const steps = ['up', 'down', 'down', 'down', 'down', 'down', 'down', 'up', 'right', 'back'];
  for (const k of steps) { await p.key(k); await p.still(); await p.waitForTimeout(700); console.log(s, k.padEnd(5), await say()); if (names.filter(n => n.includes(s)).length < 4) { const n = `/tmp/w-${s}-${names.length}.png`; await p.screenshot({ path: n }); names.push(n); } }
  await b.close();
}
fs.writeFileSync('/tmp/shots.txt', names.join('\n'));
