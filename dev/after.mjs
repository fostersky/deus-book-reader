// From a version that is on somebody's phone already to this one: the voice they had was the phone's, and now they are asked.
//   git archive of the old website in /tmp/oldsite; node dev/site.mjs; node dev/after.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pocket } from './pocket.mjs';
const root = path.resolve(import.meta.dirname, '..'), dir = fs.mkdtempSync('/tmp/after-'), port = 8402; let right = 0, wrong = 0;
const check = (what, ok, more = '') => { if (ok) right++; else { wrong++; console.log('  WRONG', what, JSON.stringify(more)); } };
fs.cpSync('/tmp/oldsite', dir, { recursive: true });
const server = spawn(process.execPath, [path.join(root, 'dev/web.mjs'), String(port), dir], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 600));
const { b, p } = await pocket('phone', { url: `http://127.0.0.1:${port}/deus-book-reader/` }); await p.bring(['/tmp/books/epub/se-orthodoxy.epub']);
const again = async () => { await p.reload(); await p.up(); }, open = async () => { await p.evaluate(() => { app.settings.heardOf = true; app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)), { fresh: true }); }); await p.still(60000); };
check('the old version has only the phone\'s voice', await p.evaluate(() => DeusNative.voices) === 'no'); await open();
await p.evaluate(() => { const { rec } = app.reader; rec.state = rec.state || {}; rec.state.voice = 'android:com.apple.voice.compact.en-GB.Daniel'; DeusNative.save(rec.id, 'state', JSON.stringify(rec.state)); const s = JSON.parse(DeusNative.loadShared('settings') || '{}'); s.voice = 'android:com.apple.voice.compact.en-GB.Daniel'; DeusNative.saveShared('settings', JSON.stringify(s)); app.reader.turn && app.reader.turn(1); }); await p.waitForTimeout(1500);
const place = await p.evaluate(() => app.reader.rec.state.place || app.reader.rec.state.at || JSON.stringify(app.reader.rec.state).slice(0, 200)); await p.evaluate(() => app.leave()); await p.waitForTimeout(6500);
for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { recursive: true }); fs.cpSync(path.join(root, 'out/site'), dir, { recursive: true, filter: f => !/\/voices(\/|$)/.test(f) });
await again(); await p.waitForTimeout(12000); await again(); await p.waitForTimeout(1000);
check('the new version has taken over', await p.evaluate(() => DeusNative.voices) === 'away', await p.evaluate(() => DeusNative.voices)); check('the books are there', await p.evaluate(() => app.lib.books.length) === 2, await p.evaluate(() => app.lib.books.map(b => b.meta.title)));
await open(); await p.evaluate(() => { app.listening.start(); }); await p.waitForFunction(() => /Get Deus.s voices/.test(document.querySelector('#dialog').textContent), null, { timeout: 8000 }).then(() => check('it asks, though another voice had been chosen', true), () => check('it asks, though another voice had been chosen', false));
await p.click('#dialog button:has-text("Get the voices")'); await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 90000 }).then(() => check('and reads', true), () => check('and reads', false)); check('with Hadley', await p.evaluate(() => app.listening.teller.voice.of.name) === 'Hadley');
check('no problems', !p.problems.length, p.problems.slice(0, 5)); console.log(`${right} right, ${wrong} wrong`); server.kill(); await b.close(); fs.rmSync(dir, { recursive: true }); process.exit(wrong ? 1 : 0);
