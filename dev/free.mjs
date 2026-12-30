// Looks through the free library and adds a few books: free.mjs <screen> <port>
import { start } from './kit.mjs';
const screen = process.argv[2] || 'top', port = process.argv[3] || 8203;
const { b, p } = await start(screen, port);
await p.shot(`${screen}-f0`);
let t = Date.now();
await p.evaluate(() => document.querySelector('#lib-free').click());
await p.waitForSelector('.pick'); console.log('list after', Date.now() - t, 'ms');
await p.waitForTimeout(1200); await p.shot(`${screen}-f1`);
const click = id => p.evaluate(id => document.querySelector(`.pick[data-id="${id}"] .get`).click(), id);
await click(1342); await click(2701); await p.waitForTimeout(250); await p.shot(`${screen}-f2`);
await p.waitForFunction(() => !app.free.coming.size, null, { timeout: 30000 }); await p.waitForTimeout(300); await p.shot(`${screen}-f3`);
console.log(await p.evaluate(() => [...document.querySelectorAll('.pick')].slice(0, 6).map(n => n.querySelector('b').textContent.slice(0, 30) + ': ' + n.querySelector('.get').textContent)));
for (const w of ['bronte', 'dostoevsky', 'war of worlds', 'chesterton orthodoxy', 'summa', 'zzzz']) { t = Date.now(); await p.fill('#f-words', w); await p.waitForTimeout(260); console.log(w, await p.evaluate(() => [app.free.found.length, [...document.querySelectorAll('.pick')].slice(0, 5).map(n => n.querySelector('b').textContent.slice(0, 40) + ' / ' + n.querySelector('small').textContent.slice(0, 40))])); }
await p.shot(`${screen}-f4`);
await p.fill('#f-words', 'horror'); await p.waitForTimeout(700); await p.shot(`${screen}-f5`);
await p.evaluate(() => app.free.pick(4)); await p.waitForTimeout(900); await p.shot(`${screen}-f6`);
console.log('problems', p.problems);
await b.close();
