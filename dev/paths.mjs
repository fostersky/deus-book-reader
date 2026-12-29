import { start } from './kit.mjs';
const { b, p } = await start(process.argv[2] || 'top', 8204);
const titles = await p.evaluate(() => app.lib.books.map(b => `${b.meta.title} [${b.info.type}]${b.meta.locked ? ' locked' : ''}`)); console.log(titles);
await p.shot('p0');
// a locked PDF: wrong password, right password
const id = await p.evaluate(() => app.lib.books.find(b => /Locked/.test(b.info.name)).id);
p.evaluate(id => { app.open(app.lib.get(id), { fresh: true }); }, id);
await p.waitForSelector('#dialog input', { timeout: 15000 }); await p.waitForTimeout(300); await p.shot('p1');
await p.fill('#dialog input', 'wrong'); await p.keyboard.press('Enter');
await p.waitForFunction(() => /didn.t work/.test(document.querySelector('#dialog').textContent), null, { timeout: 15000 }); await p.waitForTimeout(200); await p.shot('p2');
await p.fill('#dialog input', 'candle'); await p.click('#dialog button:has-text("Open")');
await p.still(20000); await p.shot('p3');
console.log('open after password:', await p.evaluate(() => [app.reader.isOpen, app.reader.book.n]));
await p.evaluate(() => app.leave()); await p.waitForTimeout(400);
// cancel
p.evaluate(id => { app.open(app.lib.get(id)); }, id);
await p.waitForSelector('#dialog input', { timeout: 15000 }); await p.click('#dialog button:has-text("Cancel")'); await p.waitForTimeout(600);
console.log('after cancel: reading?', await p.evaluate(() => [document.body.classList.contains('reading'), app.reader.isOpen, document.querySelector('#dialog').hidden, document.querySelector('#toast').hidden]));
// owner password only: opens without asking
const id2 = await p.evaluate(() => app.lib.books.find(b => /Owner/.test(b.info.name)).id);
await p.evaluate(id => app.open(app.lib.get(id), { fresh: true }), id2); await p.still(20000);
console.log('owner-only opened:', await p.evaluate(() => app.reader.isOpen));
await b.close();
