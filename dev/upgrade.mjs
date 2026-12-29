// A shelf from version 1.0, opened by this version.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { start } from './kit.mjs';
import { execSync } from 'node:child_process';
const root = path.resolve(import.meta.dirname, '..'), older = process.argv[2]; // a folder holding the web/ of the version to update from
const data = '/tmp/dev-up', port = 8206; execSync(`rm -rf ${data}; mkdir -p ${data}`);
const serve = async home => { const c = spawn('java', ['-cp', `${root}/out/dev`, 'DevServer', 'web', data, String(port)], { cwd: home, stdio: 'ignore' }); // the guide comes from that version's own folder
  for (let i = 0; i < 40; i++) { try { await fetch(`http://127.0.0.1:${port}/app/index.html`); break; } catch { await new Promise(r => setTimeout(r, 150)); } } return c; };
const shelf = p => p.evaluate(() => ({ books: app.lib.books.map(b => `${b.id.slice(0, 6)} ${b.meta.title}${b.state.page ? ` p${b.state.page}/${b.state.total}` : ''}${b.state.time ? ` ${b.state.time}s` : ''}`), light: app.lib.current.meta.title, plate: document.querySelector('#plate').innerText.replace(/\n+/g, ' | ') }));
let s = await serve(older);
for (const f of ['/tmp/books/epub/se-orthodoxy.epub', '/tmp/books/epub/moby-dick.epub']) await fetch(`http://127.0.0.1:${port}/dev/add?path=${encodeURIComponent(f)}`);
{ const { b, p } = await start('top', port); await p.evaluate(async () => { await app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)), { fresh: true }); await app.reader.goTo({ i: 6, o: 5000 }); }); await p.still(30000); await p.waitForFunction(() => app.reader.book.total && (app.reader.book.allMarked || app.reader.book.tocPages), null, { timeout: 90000 }); await p.still(30000); await p.waitForTimeout(400); await p.evaluate(() => app.leave()); console.log('1.0:', await shelf(p)); await b.close(); }
s.kill(); await new Promise(r => setTimeout(r, 500));
s = await serve(root);
{ const { b, p } = await start('top', port); console.log('1.1:', await shelf(p)); await p.key('ok'); await p.waitForFunction(() => app.reader.isOpen); await p.still(30000); console.log('opens at:', await p.evaluate(() => [app.reader.book.title, app.reader.book.label(app.reader.cur)])); await p.evaluate(() => { app.reader.clock.total = 754; app.leave(); }); console.log('after reading:', (await shelf(p)).plate); await b.close(); }
{ const { b, p } = await start('top', port); console.log('again:', (await shelf(p)).books); await b.close(); }
s.kill();
