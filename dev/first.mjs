import { start } from './kit.mjs';
import fs from 'fs';
const names = [];
for (const s of ['top', 'bottom']) {
  const { b, p } = await start(s, 8204);
  const snap = async n => { await p.waitForTimeout(250); await p.screenshot({ path: `/tmp/f-${s}-${n}.png` }); names.push(`/tmp/f-${s}-${n}.png`); };
  await snap(0);
  await p.key('ok'); await p.waitForFunction(() => app.reader.isOpen); await p.still(); await snap(1);
  for (let i = 2; i < (s === "top" ? 7 : 9); i++) { await p.key('r1'); await p.still(); await snap(i); }
  await b.close();
}
fs.writeFileSync('/tmp/shots.txt', names.join('\n'));
