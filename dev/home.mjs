// "home" as Android sends it, the refused bottom screen, and a screen that comes and goes.
import { two } from './two.mjs';
const { b, p, q, problems } = await two(8203);
const state = async w => console.log(w.padEnd(34), await p.evaluate(() => [document.body.classList.contains('reading') ? 'reading' : 'shelf', 'says ' + (app.below.said ? JSON.parse(app.below.said).view : 'nothing')].join(', ')));
await p.evaluate(() => { app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)), { fresh: true }); }); await p.still(40000); await p.waitForTimeout(200); await state('a book is open');
await p.evaluate(() => deus.on({ type: 'home' })); await p.waitForTimeout(400); await state('opened from the icon below');
await p.evaluate(() => { app.open(app.lib.current); deus.on({ type: 'home' }); }); await p.waitForTimeout(2500); await state('the same while a book was opening');
await p.evaluate(() => { window.__screen = '{"bottom":false,"others":0}'; deus.on({ type: 'screens' }); }); await p.waitForTimeout(200); await state('bottom screen switched off'); console.log(' '.repeat(35) + 'button', await p.evaluate(() => document.querySelector('#lib-swap').hidden ? 'hidden' : 'shown'));
await p.evaluate(() => { window.__screen = '{"bottom":false,"others":1}'; deus.on({ type: 'screens' }); }); await p.waitForTimeout(200); await state('and on again');
await p.evaluate(() => deus.on({ type: 'nolower' })); await p.waitForTimeout(200); console.log('refused:', await p.evaluate(() => document.querySelector('#toast').textContent));
await b.close(); console.log(problems.length ? 'PROBLEMS' : 'clean');
