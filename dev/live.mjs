// The device's own voice, which only an iPhone or a computer really has: here a stand-in that says as much as those do.
//   node dev/site.mjs; node dev/web.mjs & node dev/live.mjs [phone|desk|poor]      poor is a phone that Deus's voices were too much for
import { pocket } from './pocket.mjs';
import { chromium } from 'playwright';
const kind = process.argv[2] || 'phone'; let right = 0, wrong = 0;
const check = (what, ok, more = '') => { if (ok) right++; else { wrong++; console.log('  WRONG', what, JSON.stringify(more)); } };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), first = browser.newContext.bind(browser);
browser.newContext = async o => { const c = await first(o); if (kind === 'poor') await c.addInitScript(() => { try { localStorage.deusTooMuchLight = '2'; } catch { /* not a page */ } }); await c.addInitScript(() => {
  const V = (name, lang, uri, def) => ({ name, lang, voiceURI: uri || `com.apple.voice.compact.${lang}.${name}`, localService: true, default: !!def });
  const voices = [V('Albert', 'en-US'), V('Daniel', 'en-GB'), V('Samantha', 'en-US', '', true), V('Ava', 'en-US', 'com.apple.voice.premium.en-US.Ava'), V('Moira', 'en-IE'), V('Thomas', 'fr-FR'), V('Bells', 'en-US')];
  class U extends EventTarget { constructor(t) { super(); this.text = t; this.rate = 1; this.volume = 1; } }
  const s = window.fake = { said: [], word: '', voice: '', rate: 0, times: 1, quiet: false };
  let now = null;
  const synth = { speaking: false, pending: false, paused: false, getVoices: () => voices, addEventListener() {},
    speak(u) { if (now) { this.pending = true; setTimeout(() => { this.pending = false; this.speak(u); }, 20); return; } const me = now = { u }; this.speaking = true; s.said.push(u.text); s.voice = u.voice && u.voice.name; s.rate = u.rate;
      const fire = (k, more = {}) => { const e = Object.assign(new Event(k), { utterance: u, elapsedTime: 0 }, more); if (u['on' + k]) u['on' + k](e); };
      const words = [...u.text.matchAll(/\S+/g)]; let i = 0;
      setTimeout(() => { if (now !== me) return; fire('start'); const next = () => { if (now !== me) return; if (i >= words.length) { now = null; synth.speaking = false; fire('end'); return; } const w = words[i++]; s.word = w[0]; if (!s.quiet) fire('boundary', { charIndex: w.index, charLength: w[0].length, name: 'word' }); setTimeout(next, (60 + w[0].length * 55) / u.rate / s.times); }; next(); }, 40); },
    cancel() { const me = now; now = null; this.speaking = this.pending = false; if (me && me.u.onerror) setTimeout(() => me.u.onerror(Object.assign(new Event('error'), { error: 'interrupted' }))); }, pause() {}, resume() {} };
  Object.defineProperty(window, 'speechSynthesis', { value: synth }); window.SpeechSynthesisUtterance = U;
}); return c; };
const { b, p } = await pocket(kind === 'poor' ? 'phone' : kind, { browser }); await p.bring(['/tmp/books/epub/se-orthodoxy.epub']);
const lit = () => p.evaluate(() => { const c = app.listening.teller.clips[0], w = c && c.words[Math.max(0, c.k)]; return { state: app.listening.state, word: w ? c.text.slice(w.from, w.to) : '', said: fake.word, marks: app.reader.marks.length, page: app.reader.book.pageNumber(app.reader.cur.right || app.reader.cur.left) }; });
await p.evaluate(() => { app.settings.lower = false; app.settings.heardOf = true; app.open(app.lib.books.find(b => /Orthodoxy/.test(b.meta.title)), { fresh: true }); }); await p.still(60000); await p.evaluate(() => { app.skip.go(); }); await p.waitForTimeout(1500); await p.still();
await p.evaluate(() => { app.menu(true); }); await p.waitForTimeout(300); await p.click('#r-listen'); await p.waitForTimeout(400);
if (kind !== 'poor') { check('it offers to fetch Deus\'s voices first', await p.evaluate(() => /Get Deus/.test(document.querySelector('#dialog').textContent))); await p.shot('live-ask'); await p.click('#dialog button:has-text("Use this")'); }
await p.waitForFunction(() => app.listening.state === 'on', null, { timeout: 8000 }); await p.waitForTimeout(900);
check('the best voice for it', await p.evaluate(() => fake.voice) === 'Ava', await p.evaluate(() => fake.voice)); await p.shot('live-1');
let off = 0, seen = 0; const from = (await lit()).page; await p.evaluate(() => { fake.times = 2.5; });
for (let i = 0; i < 60; i++) { await p.waitForTimeout(130); const l = await lit(); if (l.state !== 'on') continue; seen++; if (l.word !== l.said && !l.said.includes(l.word)) { await p.waitForTimeout(40); const m = await lit(); if (m.word !== m.said && !m.said.includes(m.word)) off++; } if (!l.marks) off++; }
check('the word that lights up is the one being said', off <= seen * 0.06 && seen > 40, { off, seen });
await p.waitForFunction(from => app.reader.book.pageNumber(app.reader.cur.right || app.reader.cur.left) > from, from, { timeout: 60000 }).then(() => check('it turns the page', true), () => check('it turns the page', false)); await p.waitForTimeout(1500); check('and reads on', (await lit()).state === 'on' && (await lit()).marks > 0, await lit());
// pause, go on, faster, a sentence on, stop
await p.evaluate(() => { fake.times = 1; app.listening.toggle(); }); await p.waitForTimeout(500); const at = await lit(); await p.waitForTimeout(900); check('it pauses', at.state === 'paused' && (await lit()).said === at.said && !await p.evaluate(() => speechSynthesis.speaking), at); const n = await p.evaluate(() => fake.said.length);
await p.evaluate(() => { app.listening.toggle(); }); await p.waitForTimeout(500); check('it goes on from the same word', await p.evaluate(([n, w]) => fake.said.length > n && fake.said[n].startsWith(w), [n, at.word]), [at.word, await p.evaluate(n => (fake.said[n] || '').slice(0, 30), n)]);
await p.evaluate(() => { app.listening.pace(1.6); }); await p.waitForTimeout(900); check('it changes its speed', await p.evaluate(() => fake.rate) === 1.6 && (await lit()).state === 'on', await p.evaluate(() => fake.rate));
const c0 = await p.evaluate(() => { const c = app.listening.teller.clips[0]; return c.p.spots[0]; }); await p.evaluate(() => { app.listening.skip(1); }); await p.waitForTimeout(700); check('a sentence on', (await lit()).state === 'on', c0);
// a voice that never says where it is
await p.evaluate(() => { fake.quiet = true; app.listening.stop(); }); await p.waitForTimeout(300); check('it stops', (await lit()).state === 'off' && !await p.evaluate(() => speechSynthesis.speaking)); await p.evaluate(() => { app.listening.start(); }); await p.waitForTimeout(3500); const q = await p.evaluate(() => app.listening.teller.clips[0].k); check('with a voice that doesn\'t say where it is, the light moves on by itself', q > 2, q); await p.waitForTimeout(12000); check('and it gets to the next passage', await p.evaluate(() => app.listening.state) === 'on'); await p.evaluate(() => { fake.quiet = false; });
// the list of voices
await p.evaluate(() => { app.listening.sheet(); }); await p.waitForTimeout(500); await p.shot('live-2'); const names = await p.evaluate(() => [...document.querySelectorAll('.voices b')].map(x => x.textContent)); console.log('  voices:', names.join(', '));
if (kind === 'phone') check('Deus\'s voices are offered, and that of the phone', names.includes('Hadley') && names.includes('This iPhone\u2019s voice') && !names.includes('Daniel') && !names.includes('Heart'), names);
if (kind === 'poor') { check('the phone\'s voices are there to choose from, without the silly ones', names.includes('Daniel') && names.includes('Samantha') && !names.includes('Bells') && !names.includes('Heart'), names); await p.click('.voices button:has-text("Daniel")'); await p.waitForTimeout(1500); check('the chosen one reads', await p.evaluate(() => fake.voice) === 'Daniel', await p.evaluate(() => fake.voice)); check('and is named', await p.evaluate(() => app.listening.whoB.textContent.startsWith('Daniel')), await p.evaluate(() => app.listening.whoB.textContent)); check('nothing is said about the screen going off', !await p.evaluate(() => /screen goes off/.test(document.querySelector('.side, #panel, #sheet')?.textContent || document.body.innerText))); }
await p.evaluate(() => { app.leave(); }); await p.waitForTimeout(300); check('it stops with the book', !await p.evaluate(() => speechSynthesis.speaking)); check('no problems', !p.problems.length, p.problems.slice(0, 6));
console.log(`${kind}: ${right} right, ${wrong} wrong`); await b.close(); process.exit(wrong ? 1 : 0);
