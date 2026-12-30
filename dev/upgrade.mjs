// A shelf from an older version, opened by this one: upgrade.mjs <folder with the older web/> [name of it]
import path from 'node:path'; import fs from 'node:fs';
import { spawn, execSync } from 'node:child_process';
import { start } from './kit.mjs';
const [,, older, name = 'before'] = process.argv, root = path.resolve(import.meta.dirname, '..'), data = '/tmp/dev-up', port = 8206; execSync(`rm -rf ${data}; mkdir -p ${data}`);
const serve = async home => { const c = spawn('java', ['-cp', `${root}/out/dev:${root}/out/engine/classes`, `-Donnxruntime.native.path=${root}/out/engine-linux/lib`, 'DevServer', 'web', data, String(port)], { cwd: home, stdio: 'ignore' }); // the guide comes from that version's own folder
  for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${port}/app/index.html`); break; } catch { await new Promise(r => setTimeout(r, 150)); } } return c; };
const shelf = p => p.evaluate(() => ({ books: app.lib.books.map(b => `${b.id.slice(0, 6)} ${b.meta.title}${b.state.page ? ` p${b.state.page}/${b.state.total}` : ''}${b.state.time ? ` ${b.state.time}s` : ''}`), light: app.lib.current.meta.title }));
const here = p => p.evaluate(() => { const r = app.reader, n = x => x && x.k === 'page' ? r.book.pageNumber(x) : 0; return { pages: `${n(r.cur.left)}-${n(r.cur.right)} of ${r.book.total}`, chapter: r.book.label(r.cur), offset: r.anchor.o, paper: r.book.tone.key, layout: r.book.key }; });
let s = await serve(older);
for (const f of ['/tmp/books/epub/se-orthodoxy.epub', '/tmp/books/epub/moby-dick.epub']) await fetch(`http://127.0.0.1:${port}/dev/add?path=${encodeURIComponent(f)}`);
{ const { b, p } = await start('top', port);
  await p.evaluate(() => { const n = app.settings; n.paper = 'parchment'; n.size = { ...n.size, wide: 4 }; n.margin = 'wide'; });
  await p.evaluate(async () => { const m = await import('/app/js/settings.js'); m.change({}); await app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)), { fresh: true }); await app.reader.goTo({ i: 6, o: 5000 }); }); await p.still(30000);
  await p.waitForFunction(() => app.reader.book.total && (app.reader.book.allMarked || app.reader.book.tocPages), null, { timeout: 90000 }); await p.waitForTimeout(1200); await p.key('r1'); await p.still(30000); await p.waitForTimeout(600);
  console.log(`${name}:`, await here(p)); await p.evaluate(() => app.leave()); await p.waitForTimeout(500); console.log(await shelf(p)); await b.close(); }
s.kill(); await new Promise(r => setTimeout(r, 500));
s = await serve(root);
{ const { b, p } = await start('top', port); console.log('now:', await shelf(p)); await p.key('ok'); await p.waitForFunction(() => app.reader.isOpen); await p.still(30000); await p.waitForTimeout(600); console.log(await here(p)); await p.waitForFunction(() => app.reader.book.total, null, { timeout: 60000 }); await p.waitForTimeout(500);
  console.log('page numbers:', (await here(p)).pages); await p.evaluate(() => { app.menu(true); document.querySelector('#r-look').onclick(); }); await p.waitForTimeout(400); console.log('its words:', await p.locator('.words b').textContent()); console.log(p.problems.length ? p.problems : 'no errors'); await b.close(); }
{ const { b, p } = await start('top', port); console.log('again:', (await shelf(p)).books); await b.close(); }
s.kill(); process.exit(0);
