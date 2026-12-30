// The reader's own audiobook: tape.mjs <screen> <port> <folder with sound files>
// The folder holds "Chapter 1.mp3", "Chapter 2.mp3" and "Chapter 10.mp3" of forty seconds each, "Broken.mp3", which is no
// sound, and "The Whole Book.m4b" and "With chapters.mp3", two minutes long with chapters at 0, 30 and 75 seconds.
import { start } from './kit.mjs';
const [screen, port, folder] = [process.argv[2] || 'top', process.argv[3] || 8202, process.argv[4]];
const { b, p } = await start(screen, port);
let right = 0, wrong = 0;
const check = (name, ok, more = '') => { if (ok) right++; else { wrong++; console.log(`  WRONG  ${name}`, more); } };
const id = await p.evaluate(() => { app.settings.heardOf = true; const r = app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)); app.open(r); return r.id; });
await p.still();
const ask = path => p.evaluate(path => { const x = new XMLHttpRequest(); x.open('GET', path, false); x.send(); return x.responseText; }, path);
/** What Android does when files have been picked. */
const pick = async names => {
  const tell = o => p.evaluate(o => deus.on({ type: 'audio', ...o }), { id, ...o });
  await tell({ stage: 'start', total: names.length });
  for (let i = 0; i < names.length; i++) { await tell({ stage: 'progress', index: i, part: 0.5 }); await ask(`/dev/addAudio?id=${id}&path=${encodeURIComponent(`${folder}/${names[i]}`)}`); }
  await tell({ stage: 'end', total: names.length });
};
const T = f => p.evaluate(`(() => { const T = app.listening.tape, L = app.listening, R = app.reader; return (${f}); })()`);
const on = () => p.waitForFunction(() => app.listening.tape.state === 'on', null, { timeout: 15000 });
const press = text => p.evaluate(text => [...document.querySelectorAll('#sheet button')].find(b => b.textContent === text).click(), text);

await pick(['Chapter 10.mp3', 'Chapter 2.mp3', 'Broken.mp3', 'Chapter 1.mp3']); await p.waitForTimeout(1200);
check('a file that is no sound is turned away', await p.evaluate(() => /Broken\.mp3/.test(document.querySelector('#dialog').textContent)), await p.evaluate(() => document.querySelector('#dialog').textContent)); await p.key('back', 200);
check('three files, in their order', await T('T.files.map(f => f.name).join()') === 'Chapter 1.mp3,Chapter 2.mp3,Chapter 10.mp3', await T('T.files.map(f => f.name).join()'));
check('their lengths are known', await T('Object.values(T.note().lens).every(n => Math.abs(n - 40) < 1)'), await T('JSON.stringify(T.note().lens)'));
await p.key('l3'); await on(); await p.waitForTimeout(1200);
check('plays the first', await T('T.label') === 'Chapter 1' && await T('T.at > 0.5'), await T('[T.label, T.at]')); await p.shot(`${screen}-tape1`);
await p.key('right', 700); check('right: half a minute on', await T('Math.abs(T.at - 31.7) < 2'), await T('T.at'));
await p.key('left', 700); check('left: a quarter back', await T('Math.abs(T.at - 17) < 2.5'), await T('T.at'));
await p.key('right', 1200); check('past the end: the next file', await T('T.label') === 'Chapter 2' && await T('T.at < 3'), await T('[T.label, T.at]'));
await p.key('left', 1200); check('before the beginning: the end of the one before', await T('T.label') === 'Chapter 1' && await T('T.at > 25'), await T('[T.label, T.at]'));
await p.key('ok', 300); check('A pauses', await T('T.state') === 'paused' && await T('T.a.paused')); const at = await T('T.at'); await p.key('ok', 700); check('A goes on', await T('T.state') === 'on' && await T('T.at') > at);
await p.key('up', 100); check('faster', await T('T.a.playbackRate') === 1.1); await p.key('down', 100);
await p.key('r1', 1200); check('pages can be turned while it plays', await T('T.state') === 'on');
await p.evaluate(() => app.listening.sheet()); await p.waitForTimeout(500); await p.shot(`${screen}-tape2`); await p.key('back', 200);
await p.key('back', 300); check('B stops', await T('L.state') === 'off'); const kept = await T('T.note().t');
await p.evaluate(() => app.leave()); await p.waitForTimeout(400);
await p.evaluate(id => { app.lib.load(id); return app.open(app.lib.get(id)); }, id); await p.still(); await p.key('l3'); await on(); await p.waitForTimeout(500);
check('goes on where it stopped, after closing the book', Math.abs(await T('T.at') - kept) < 2 && await T('T.label') === 'Chapter 1', [kept, await T('T.at'), await T('T.label')]);
await p.evaluate(() => { app.listening.tape.a.currentTime = 38.8; }); await p.waitForTimeout(2600); check('one file runs on into the next', await T('T.label') === 'Chapter 2' && await T('T.state') === 'on', await T('[T.label, T.at, T.state]'));
await p.evaluate(() => app.listening.sheet()); await press('AI voice'); await p.waitForTimeout(1500);
check('over to the AI voice', await p.evaluate(() => app.listening.teller.busy && !app.listening.tape.busy));
await press('Your audiobook'); await p.waitForTimeout(1000);
check('and back', await p.evaluate(() => !app.listening.teller.busy && app.listening.tape.busy), await p.evaluate(() => JSON.stringify([app.listening.teller.state, app.listening.tape.state, app.reader.rec.state.by, (app.reader.rec.audio || []).length, document.querySelector('#dialog').hidden ? '' : document.querySelector('#dialog').textContent, document.querySelector('#sheet').textContent.slice(0, 200)])));
await press('Remove'); await p.waitForTimeout(300); await p.evaluate(() => [...document.querySelectorAll('#dialog button')].find(b => b.textContent === 'Remove').click()); await p.waitForTimeout(400);
check('removed', JSON.parse(await ask('/dev/list')).find(b => b.id === id).audio.length === 0 && await T('L.state') === 'off'); await p.key('back', 200);

for (const f of ['The Whole Book.m4b', 'With chapters.mp3']) {
  await pick([f]); await p.waitForTimeout(1200);
  const c = await T('JSON.stringify(T.note().chapters)'); check(`${f}: chapters`, /\[0,"Opening"\],\[30(\.0\d*)?,"Chapter One: The Ünusual Door"\],\[75(\.0\d*)?,"Chapter Two"\]/.test(c), c);
  await p.key('l3'); await on(); await p.waitForTimeout(400); check(`${f}: named by chapter`, await T('T.label') === 'Opening', await T('T.label'));
  await p.evaluate(() => { app.listening.sheet(); [...document.querySelectorAll('.rows .entry')][1].click(); }); await p.waitForTimeout(700); check(`${f}: to a chapter`, await T('T.label') === 'Chapter One: The Ünusual Door' && await T('Math.abs(T.at - 30.6) < 1.5'), await T('[T.label, T.at]'));
  await p.shot(`${screen}-tape3`); await p.key('back', 200);
  if (f === 'With chapters.mp3') { await p.evaluate(() => { app.listening.tape.a.currentTime = 119; }); await p.waitForTimeout(2200); check('stops at the end', await T('L.state') === 'off', await T('L.state')); check('and would begin again', await T('T.note().t') < 1, await T('T.note().t')); }
  await p.evaluate(() => { app.listening.stop(); app.reader.rec.audio = []; delete app.reader.rec.state.audio; }); await ask(`/dev/removeAudio?id=${id}`);
}
console.log(`${right} right, ${wrong} wrong; problems:`, p.problems.filter(t => !/404|sample|DEMUXER/.test(t)).slice(0, 5));
await b.close();
