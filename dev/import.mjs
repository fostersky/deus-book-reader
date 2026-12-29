import { start } from './kit.mjs';
import fs from 'fs';
const { b, p } = await start('top', 8202);
await p.shot('i0');
const files = ['The Winter Road.epub', 'broken markup (old).epub', 'One big file.epub', 'locked.epub', 'cut short.epub', 'notes.txt.epub', 'kindle book.mobi', 'empty.pdf', 'bad.pdf'].map(f => '/tmp/books/odd/' + f).concat('/tmp/books/pdf/Jekyll_print_6x9.pdf');
// the same messages the Android side sends
export async function bring(p, files, open = false) {
  await p.evaluate(([n, o]) => deus.on({ type: 'import', stage: 'start', total: n, open: o }), [files.length, open]);
  let i = 0;
  for (const f of files) {
    const r = JSON.parse(await (await fetch(`http://127.0.0.1:8202/dev/add?path=${encodeURIComponent(f)}`)).text());
    await p.evaluate(e => deus.on(e), r.error ? { type: 'import', stage: 'failed', index: i, name: f.split('/').pop(), reason: r.error } : { type: 'import', stage: 'added', index: i, id: r.id, isNew: r.isNew });
    i++;
  }
  await p.evaluate(() => deus.on({ type: 'import', stage: 'end' }));
}
await bring(p, files);
await p.waitForTimeout(150); await p.shot('i1');
await p.waitForFunction(() => !document.querySelector('#dialog').hidden, null, { timeout: 30000 });
await p.shot('i2'); console.log(await p.evaluate(() => document.querySelector('#dialog').innerText));
await p.key('ok', 500); await p.shot('i3');
console.log(await p.evaluate(() => app.lib.books.map(b => [b.meta.title, b.meta.author, b.type, b.info.name])));
// add one again
await bring(p, files.slice(0, 1)); await p.waitForTimeout(600); console.log('again:', await p.evaluate(() => document.querySelector('#toast').innerText));
// open with
await bring(p, files.slice(0, 1), true); await p.waitForFunction(() => app.reader.isOpen); await p.still(); await p.shot('i4');
await p.key('r1'); await p.still(); await p.waitForTimeout(300); await p.shot('i5'); await p.key('r1'); await p.still(); await p.waitForTimeout(300); await p.shot('i6'); await p.key('r1'); await p.still(); await p.waitForTimeout(300); await p.shot('i7');
await b.close();
