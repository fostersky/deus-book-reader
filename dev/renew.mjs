// A new version of the website takes over the second time Deus is opened, and the books stay.
//   node dev/site.mjs; node dev/renew.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pocket } from './pocket.mjs';
const root = path.resolve(import.meta.dirname, '..'), dir = fs.mkdtempSync('/tmp/renew-'), port = 8401; let right = 0, wrong = 0;
const check = (what, ok, more = '') => { if (ok) right++; else { wrong++; console.log('  WRONG', what, JSON.stringify(more)); } };
fs.cpSync(path.join(root, 'out/site'), dir, { recursive: true, filter: f => !/\/(voices|people)(\/|$)/.test(f) });
const server = spawn(process.execPath, [path.join(root, 'dev/web.mjs'), String(port), dir], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 600));
const { b, p } = await pocket('phone', { url: `http://127.0.0.1:${port}/deus-book-reader/` }); await p.bring(['/tmp/books/epub/se-orthodoxy.epub']);
const at = f => path.join(dir, f), kept = () => p.evaluate(async () => { const all = {}; for (const k of await caches.keys()) all[k] = (await (await caches.open(k)).keys()).length; return all; }), look = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--renewed').trim()), again = async () => { await p.reload(); await p.up(); };
await p.waitForTimeout(8000); const first = await kept(); check('everything it needs is kept', Object.values(first)[0] > 100, first); check('but not the big files of the voices a phone doesn\'t use', await p.evaluate(async () => !(await (await caches.open((await caches.keys())[0])).keys()).some(r => /vendor\/(ort|phonon)|app\/voice\//.test(r.url))));
// a new version: one file is another
const css = fs.readFileSync(at('app/style.css'), 'utf8'), sw = fs.readFileSync(at('sw.js'), 'utf8'), mark = /\["app\/style\.css","(\w+)"\]/.exec(sw)[1];
fs.writeFileSync(at('app/style.css'), `${css}\n:root{--renewed:yes}`); fs.writeFileSync(at('sw.js'), sw.replace(mark, 'fffffff0').replace(/"VERSION":"[^"]+"/, '"VERSION":"9.9.9 test"'));
await again(); check('while it is open the old one stays', await look() === '', await look()); await p.waitForTimeout(9000); await again(); await p.waitForTimeout(600); check('the next time the new one is there', await look() === 'yes', await look());
const then = await kept(); delete then['deus voices']; delete then['deus people']; check('and nothing is left of the old one', Object.keys(then).length === 1 && /9\.9\.9/.test(Object.keys(then)[0]), then); check('the books are still there', await p.evaluate(() => app.lib.books.length) === 2);
server.kill(); await p.waitForTimeout(300); await again(); check('it opens when the website can\'t be reached', await p.evaluate(() => app.lib.books.length) === 2 && await look() === 'yes');
const bad = p.problems.filter(x => !/ERR_CONNECTION_REFUSED|Failed to fetch|An unknown error occurred when fetching the script/.test(x)); check('no problems', !bad.length, bad.slice(0, 5));
console.log(`renewing: ${right} right, ${wrong} wrong`); await b.close(); fs.rmSync(dir, { recursive: true }); process.exit(wrong ? 1 : 0);
