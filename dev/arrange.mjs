// Moving books about on the shelf: with real touches, with the D-pad, by tapping, and what stays of it afterwards.
//   DEUS=-Ddeus.quick=true bash dev/serve.sh 8205 <about twenty books>; node dev/arrange.mjs [another book to add]
import { two } from './two.mjs';
import { start } from './kit.mjs';
const port = 8205, more = process.argv[2];
let right = 0, wrong = 0;
const check = (what, ok, more = '') => { if (ok) right++; else { wrong++; console.log('  WRONG', what, typeof more === 'string' ? more : JSON.stringify(more)); } };
const same = (a, b) => a.join() === b.join();

async function finger(p) {
  const c = await p.context().newCDPSession(p), send = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  return {
    down: (x, y) => send('touchStart', x, y), up: () => send('touchEnd'),
    move: async (x0, y0, x1, y1, n = 14, ms = 16) => { for (let i = 1; i <= n; i++) { await send('touchMove', x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); await p.waitForTimeout(ms); } },
  };
}
const tools = p => ({
  ids: () => p.evaluate(() => app.lib.books.map(b => b.id)),
  names: () => p.evaluate(() => [...document.querySelectorAll('#grid .card .name')].map(n => n.textContent)),
  mid: i => p.evaluate(i => { const r = document.querySelectorAll('#grid .card')[i].querySelector('.pic').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, i),
  /** Everything that has to agree with everything else at rest */
  sound: () => p.evaluate(() => {
    const { lib } = app, cards = [...document.querySelectorAll('#grid .card')], bad = [];
    if (cards.length !== lib.books.length || lib.vols.length !== lib.books.length) bad.push('counts');
    lib.books.forEach((b, i) => { if (cards[i].book !== b) bad.push(`card ${i}`); if (+lib.vols[i].dataset.i !== i || lib.vols[i].getAttribute('aria-label') !== b.meta.title) bad.push(`book ${i}`); });
    if (document.querySelector('.ghost')) bad.push('a ghost'); if (document.querySelector('.gone')) bad.push('a gap');
    if (lib.at < 0 || lib.at >= lib.books.length) bad.push('at'); if (lib.arrange.held) bad.push('held');
    return bad;
  }),
  stored: () => p.evaluate(() => { const s = JSON.parse(DeusNative_load()); return [s.sort, s.order]; }).catch(() => p.evaluate(() => [app.settings.sort, app.settings.order])),
});

for (const screen of ['top', 'bottom']) {
  const { b, p } = await start(screen, port), t = tools(p), f = await finger(p), wide = screen === 'top';
  const fresh = async () => { await p.evaluate(() => { app.settings.sort = 'read'; app.settings.order = []; app.lib.load(); app.lib.showAll(true); document.querySelector('#grid').scrollTop = 0; document.body.classList.remove('pad'); }); await p.waitForTimeout(350); };
  await fresh();
  const n = (await t.ids()).length;
  await p.shot(`arr-${screen}-1`);
  const row = await p.evaluate(() => { const r = document.querySelector('#rank'), a = [...r.children].map(c => c.getBoundingClientRect()); return { over: r.scrollWidth - r.clientWidth, overlap: a.slice(1).some((q, i) => q.left < a[i].right - 0.5), high: Math.max(...a.map(q => q.height)), row: r.getBoundingClientRect().height }; });
  check(`${screen}: the row fits`, row.over <= 0 && !row.overlap && row.high <= row.row, row);

  // the ready-made orders
  const read = await t.ids();
  await p.click('#rank button:has-text("Title")'); await p.waitForTimeout(400);
  const titles = await t.names(), bare = titles.map(x => x.replace(/^["\u201c]/, '').replace(/^(the|an?)\s+/i, ''));
  check(`${screen}: by title`, same(bare, [...bare].sort(new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare)), bare); check(`${screen}: sound`, !(await t.sound()).length, await t.sound());
  await p.click('#rank button:has-text("Author")'); await p.waitForTimeout(400); if (wide) console.log('  by author:', (await p.evaluate(() => app.lib.books.map(b => b.meta.author || '-'))).join(' | '));
  await p.click('#rank button:has-text("Last read")'); await p.waitForTimeout(400); check(`${screen}: last read again`, same(await t.ids(), read));
  await p.evaluate(() => { app.lib.showAll(false); app.lib.showAll(true); }); check(`${screen}: the row says which`, await p.evaluate(() => document.querySelector('#rank .on').textContent) === 'Last read');

  // hold and drag: from the first place to the third
  let was = await t.ids(), [x, y] = await t.mid(0), [x2, y2] = await t.mid(2);
  await f.down(x, y); await p.waitForTimeout(480); check(`${screen}: it comes loose`, await p.evaluate(() => !!document.querySelector('.ghost')));
  await f.move(x, y, x2, y2); await p.waitForTimeout(120); await p.shot(`arr-${screen}-2`);
  check(`${screen}: the others make room`, same(await t.ids(), [was[1], was[2], was[0], ...was.slice(3)]));
  await f.up(); await p.waitForTimeout(500);
  check(`${screen}: it stays where it was put`, same(await t.ids(), [was[1], was[2], was[0], ...was.slice(3)])); check(`${screen}: sound after`, !(await t.sound()).length, await t.sound());
  check(`${screen}: kept`, same((await t.stored())[1], await t.ids()) && (await t.stored())[0] === 'mine'); check(`${screen}: nothing else happened`, await p.evaluate(() => !document.body.classList.contains('reading') && document.querySelector('#dialog').hidden && document.querySelector('#rank .on').textContent === 'My order'));

  // and back, passing over others on the way
  was = await t.ids(); [x, y] = await t.mid(2); [x2, y2] = await t.mid(0);
  await f.down(x, y); await p.waitForTimeout(480); await f.move(x, y, x2, y2, 24); await f.up(); await p.waitForTimeout(500);
  check(`${screen}: back to the front`, same(await t.ids(), [was[2], was[0], was[1], ...was.slice(3)]));

  // a hold without a move: the book's options, which stay up
  [x, y] = await t.mid(1); was = await t.ids();
  for (const ms of [420, 900]) {
    await f.down(x, y); await p.waitForTimeout(ms); await f.up(); await p.waitForTimeout(450);
    check(`${screen}: options after ${ms} ms`, await p.evaluate(() => !document.querySelector('#dialog').hidden && [...document.querySelectorAll('#dialog button')].some(b => b.textContent === 'Move it on the shelf')));
    if (ms > 500) await p.shot(`arr-${screen}-3`);
    await p.evaluate(() => deus.back()); await p.waitForTimeout(100);
  }
  check(`${screen}: nothing moved`, same(await t.ids(), was) && !(await t.sound()).length);
  // a short drag that ends where it began
  await f.down(x, y); await p.waitForTimeout(480); await f.move(x, y, x + 20, y + 6, 5); await f.move(x + 20, y + 6, x, y, 5); await f.up(); await p.waitForTimeout(450);
  check(`${screen}: put back in its place`, same(await t.ids(), was) && await p.evaluate(() => document.querySelector('#dialog').hidden && !document.body.classList.contains('reading')) && !(await t.sound()).length);

  // a swipe moves the list and nothing else
  [x, y] = await t.mid(1); await f.down(x, y); await f.move(x, y, x, y - 160, 10); await f.up(); await p.waitForTimeout(500);
  check(`${screen}: a swipe scrolls`, await p.evaluate(() => document.querySelector('#grid').scrollTop > 60 && !document.querySelector('.ghost'))); check(`${screen}: and moves no book`, same(await t.ids(), was));
  await p.evaluate(() => { document.querySelector('#grid').scrollTop = 0; });

  // held at the lower edge the list comes up, so a book gets to places that weren't in sight
  [x, y] = await t.mid(0); const foot = await p.evaluate(() => { const r = document.querySelector('#grid').getBoundingClientRect(); return r.bottom - 6; });
  await f.down(x, y); await p.waitForTimeout(480); await f.move(x, y, x, foot, 12);
  for (let i = 0; i < 80 && await p.evaluate(() => { const g = document.querySelector('#grid'); return g.scrollTop + g.clientHeight < g.scrollHeight - 2; }); i++) await p.waitForTimeout(60);
  const [lx, ly] = await t.mid(n - 1); await f.move(x, foot, lx, Math.min(ly, foot), 12); await p.waitForTimeout(200); await p.shot(`arr-${screen}-4`); await f.up(); await p.waitForTimeout(500);
  let now = await t.ids(); check(`${screen}: all the way to the end`, now.indexOf(was[0]) >= n - (wide ? 9 : 5) && now.length === n, now.indexOf(was[0])); check(`${screen}: sound at the end`, !(await t.sound()).length, await t.sound());
  // and up again
  const i0 = now.indexOf(was[0]); await p.evaluate(i => document.querySelectorAll('#grid .card')[i].scrollIntoView({ block: 'center' }), i0); await p.waitForTimeout(200); [x, y] = await t.mid(i0); const head = await p.evaluate(() => document.querySelector('#grid').getBoundingClientRect().top + 6);
  await f.down(x, y); await p.waitForTimeout(480); await f.move(x, y, x, head, 12);
  for (let i = 0; i < 80 && await p.evaluate(() => document.querySelector('#grid').scrollTop > 0); i++) await p.waitForTimeout(60);
  const [fx, fy] = await t.mid(0); await f.move(x, head, fx, fy, 12); await f.up(); await p.waitForTimeout(500); check(`${screen}: and back to the top`, (await t.ids())[0] === was[0], (await t.ids()).indexOf(was[0]));

  // by tapping: options, move, and then the place
  was = await t.ids(); [x, y] = await t.mid(1); await f.down(x, y); await p.waitForTimeout(600); await f.up(); await p.waitForTimeout(400); await p.click('#dialog button:has-text("Move it on the shelf")'); await p.waitForTimeout(300); await p.shot(`arr-${screen}-5`);
  check(`${screen}: it says what to do`, /^Tap the place/.test(await p.evaluate(() => document.querySelector('#rank').textContent)));
  [x, y] = await t.mid(3); await f.down(x, y); await p.waitForTimeout(40); await f.up(); await p.waitForTimeout(450);
  check(`${screen}: tapped into its place`, same(await t.ids(), [was[0], was[2], was[3], was[1], ...was.slice(4)]), (await t.ids()).slice(0, 5)); check(`${screen}: no book opened by it`, await p.evaluate(() => !document.body.classList.contains('reading') && !app.lib.arrange.carried)); check(`${screen}: kept too`, same((await t.stored())[1], await t.ids()));

  // with the D-pad
  was = await t.ids(); await p.evaluate(() => document.activeElement.blur()); await p.key('down'); await p.evaluate(() => document.querySelectorAll('#grid .card')[1].focus()); await p.key('y', 200); for (let i = 0; i < 5 && await p.evaluate(() => document.activeElement.textContent !== 'Move it on the shelf'); i++) await p.key('down'); await p.key('ok', 250);
  check(`${screen}: carried by the pad`, await p.evaluate(() => !!app.lib.arrange.carried) && /D-pad/.test(await p.evaluate(() => document.querySelector('#rank').textContent)));
  await p.evaluate(() => deus.key('ok', 3)); check(`${screen}: a key held too long doesn't put it down`, await p.evaluate(() => !!app.lib.arrange.carried));
  await p.key('right', 260); check(`${screen}: one to the right`, (await t.ids()).indexOf(was[1]) === 2); await p.shot(`arr-${screen}-6`);
  await p.key('down', 300); const across = await p.evaluate(() => { const c = [...document.querySelectorAll('#grid .card')], y = c[0].offsetTop; return c.filter(q => q.offsetTop === y).length; }); check(`${screen}: a row down`, (await t.ids()).indexOf(was[1]) === 2 + across, [(await t.ids()).indexOf(was[1]), across]);
  await p.key('up', 260); await p.key('left', 260); await p.key('left', 260); check(`${screen}: up and left`, (await t.ids()).indexOf(was[1]) === 0); await p.key('left'); check(`${screen}: no further than the first`, (await t.ids()).indexOf(was[1]) === 0);
  check(`${screen}: the focus stays with it`, await p.evaluate(() => document.activeElement.book === app.lib.arrange.carried)); await p.key('ok', 250);
  check(`${screen}: put down`, same(await t.ids(), [was[1], was[0], ...was.slice(2)]) && same((await t.stored())[1], await t.ids()) && await p.evaluate(() => !app.lib.arrange.carried && !document.body.classList.contains('reading')));
  // never mind
  was = await t.ids(); await p.evaluate(() => app.lib.arrange.carry(app.lib.books[2])); await p.key('r1', 260); check(`${screen}: to the very end`, (await t.ids())[n - 1] === was[2]); await p.key('back', 260); check(`${screen}: B puts everything back`, same(await t.ids(), was) && await p.evaluate(() => !app.lib.arrange.carried && document.querySelector('#library').classList.contains('all')));
  await p.evaluate(() => app.lib.arrange.carry(app.lib.books[2])); await p.key('l1', 260); check(`${screen}: Android's back does so too`, await p.evaluate(() => deus.back()) !== false && same(await t.ids(), was)); check(`${screen}: sound still`, !(await t.sound()).length, await t.sound());
  // going elsewhere with a book in hand
  await p.evaluate(() => app.lib.arrange.carry(app.lib.books[2])); await p.key('l1', 260); await p.click('#lib-view'); await p.waitForTimeout(200); check(`${screen}: leaving the list keeps the move`, (await t.stored())[1][0] === was[2] && await p.evaluate(() => !document.querySelector('#library').classList.contains('all') && document.querySelector('#rank').hidden));

  // the shelf itself is in that order, and a book can be moved from there
  const cur = await p.evaluate(() => app.lib.current.id); await p.evaluate(() => { app.lib.options(app.lib.current); }); await p.waitForTimeout(150); await p.click('#dialog button:has-text("Move it on the shelf")'); await p.waitForTimeout(300); check(`${screen}: from the shelf to the list`, await p.evaluate(() => document.querySelector('#library').classList.contains('all')) && await p.evaluate(() => app.lib.arrange.carried.id) === cur); await p.click('#rank button:has-text("Done")'); await p.waitForTimeout(150);

  // a tap still opens a book, and coming back the order is what it was
  was = await t.ids(); await p.evaluate(() => { document.querySelector('#grid').scrollTop = 0; }); [x, y] = await t.mid(2); await f.down(x, y); await p.waitForTimeout(50); await f.up(); await p.waitForFunction(() => document.body.classList.contains('reading'), null, { timeout: 5000 }).then(() => check(`${screen}: a tap opens the book`, true), () => check(`${screen}: a tap opens the book`, false));
  await p.still(60000).catch(() => {}); await p.waitForTimeout(300); check(`${screen}: the right one`, await p.evaluate(() => app.reader.rec && app.reader.rec.id) === was[2]); await p.evaluate(() => app.leave()); await p.waitForTimeout(300); check(`${screen}: reading changes nothing in my order`, same(await t.ids(), was));
  // after a restart
  await p.reload(); await p.waitForFunction(() => document.body.classList.contains('up'), null, { timeout: 60000 }); await p.waitForTimeout(300);
  check(`${screen}: the same after a restart`, same(await t.ids(), was)); check(`${screen}: the light falls on the book read last`, await p.evaluate(() => app.lib.current.id) === was[2]);
  // moves while something else goes on: the books are read in again in the middle of a drag
  await p.evaluate(() => app.lib.showAll(true)); await p.waitForTimeout(200); await p.evaluate(() => { document.querySelector('#grid').scrollTop = 0; }); [x, y] = await t.mid(0); await f.down(x, y); await p.waitForTimeout(480); await f.move(x, y, x + 60, y, 6); await p.evaluate(() => app.lib.load()); await f.move(x + 60, y, x + 90, y, 4); await f.up(); await p.waitForTimeout(400); check(`${screen}: sound after a reload in between`, !(await t.sound()).length, await t.sound());
  if (more && !wide) { // a new book goes in front, and one taken away leaves the rest alone
    was = await t.ids(); await fetch(`http://127.0.0.1:${port}/dev/add?path=${encodeURIComponent(more)}`); await p.reload(); await p.waitForFunction(() => document.body.classList.contains('up') && app.lib.books.length, null, { timeout: 60000 }); await p.waitForTimeout(1500);
    now = await t.ids(); check('a new book stands in front', now.length === n + 1 && same(now.slice(1), was), [now.length, now.slice(0, 3), was.slice(0, 2)]);
    await p.evaluate(() => { app.lib.showAll(true); app.lib.options(app.lib.books[3]); }); await p.waitForTimeout(150); await p.click('#dialog button:has-text("Remove from shelf")'); await p.waitForTimeout(150); await p.click('#dialog button.danger'); await p.waitForTimeout(400); const left = await t.ids(); check('one less, the rest as before', same(left, now.filter((_, i) => i !== 3)), left); check('sound after that', !(await t.sound()).length, await t.sound()); }
  check(`${screen}: no problems`, !p.problems.length, p.problems);
  await b.close();
}

// both screens: the one below shows them in the same order
const { b, p, q, problems } = await two(port), t = tools(p);
const below = () => q.evaluate(() => [...document.querySelectorAll('.card')].map(c => c.dataset.id));
await p.waitForTimeout(400); check('below: the same order', same(await below(), await t.ids()));
await p.evaluate(() => { app.lib.arrange.carry(app.lib.books[0]); }); await p.key('right', 200); await p.key('ok', 400); check('below: it follows a move', same(await below(), await t.ids()));
await p.click('#rank button:has-text("Title")'); await p.waitForTimeout(500); check('below: and a change of order', same(await below(), await t.ids())); await q.screenshot({ path: '/tmp/arr-below.png' });
check('both: no problems', !problems.length, problems); await b.close();
console.log(`${right} right, ${wrong} wrong`); process.exit(wrong ? 1 : 0);
