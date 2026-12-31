// Reads the open book out: keeps the next passages ready, lights up the words as they are said, and turns the pages.
import { clamp, pagesOf } from './util.js';
import { native } from './native.js';
import { Telling, Passages, stripOf, tongue } from './speech.js';
import { OwnVoice, ownVoice, DeviceVoice, VOICES, wav } from './voices.js';

const AHEAD = 40;    // seconds of speech to have ready
const EARLY = 0.3;   // a page starts to turn this long before its last word is over
const SETTLE = 600;  // after the reader has turned a page, how long until the voice goes on from there

/** The colors of the light on the words: multiplied onto light papers, added to dark ones. */
const GLOW = { light: { word: [255, 205, 88], line: [255, 240, 205] }, dark: { word: [122, 80, 20], line: [36, 27, 13] } };

export class Teller {
  /** @param hooks {onState, onEnd, onTrouble(why)} */
  constructor(reader, hooks) {
    this.reader = reader; this.hooks = hooks;
    this.state = 'off'; // off, loading, on, paused
    this.rate = 1;
    this.glow = 'both'; // both, word, none
    this.clips = [];    // the passage being said, and those that are ready
    this.els = this.tapes = [new Audio(), new Audio()].map(a => this.hear(a));
    // Once an iPhone falls silent out of sight, it can't be made to play again. So there every passage goes on with silence
    // while the next one begins, and when the next one is late, this plays nothing until it is there.
    if (native.unending) { this.hum = new Audio(URL.createObjectURL(wav(new Int16Array(40000), 8000))); this.hum.loop = true; }
  }

  /** What a passage is played on: two of them, so that the next one can be got ready. */
  hear(a) {
    a.preload = 'auto';
    a.addEventListener('ended', () => this.over(a));
    a.addEventListener('error', () => { if (a.clip) this.over(a); });
    a.addEventListener('timeupdate', () => this.follow());
    if (native.unending) { // a call comes in, or another app wants to be heard: the phone stops the voice by itself, and sometimes lets it go on by itself
      const now = () => a === this.els[0] && a.clip && a.clip === this.clips[0] && a.clip.begun;
      a.addEventListener('pause', () => setTimeout(() => { if (now() && this.state === 'on' && a.paused && !a.ended) this.pause(); }, 300));
      a.addEventListener('playing', () => { if (now() && this.state === 'paused' && !a.paused) { this.set('on'); this.follow(); } });
    }
    return a;
  }

  get busy() { return this.state !== 'off'; }
  set(state) {
    if (this.state === state) return;
    this.state = state;
    if (this.hum) { if (state === 'loading') this.hum.play().catch(() => {}); else if (state !== 'on') this.hum.pause(); }
    this.hooks.onState();
  }

  // ------------------------------------------------------------------ starting and stopping

  /** What the book is written in: judged by its own words, because what a file says about itself is often wrong. */
  async language(book) {
    if (this.tongueOf === book) return this.lang;
    let text = '';
    const first = pagesOf(this.reader.cur)[0], at = first ? (await book.begins(first)).u : 0;
    for (let n = 0; n < 12 && text.length < 1500; n++) {
      const u = (at + n) % book.strips;
      for (const b of await book.strip(u)) if (!b.head) text += `${b.text} `;
    }
    const said = ((book.epub && book.epub.lang) || '').toLowerCase().split(/[-_]/)[0];
    this.lang = tongue(text) || said || 'en';
    this.tongueOf = book;
    return this.lang;
  }

  /** The voice for this book: one of Deus's own for English, otherwise Android's for its language. */
  async pick(book, id) {
    const lang = await this.language(book);
    if (lang === 'en' && VOICES[id] && !this.ownBroken && native.voices === 'here') return ownVoice(id);
    return await native.speaks(lang) ? native.liveVoice(lang, id) || new DeviceVoice(lang) : null;
  }

  /** @param from {u, at}: a place in the book; without it, where the voice was last if that is in sight, or else the top of the page */
  async start(id, from) {
    const { reader } = this, { book } = reader;
    if (!reader.isOpen || !book) return;
    this.drop();
    const token = this.token = {}, ok = () => token === this.token;
    this.id = id;
    this.set('loading');
    try {
      if (!this.telling || this.telling.book !== book) this.telling = new Telling(book);
      const at = from || await this.here();
      if (!ok()) return;
      const spot = await this.telling.from(at.u, at.at);
      if (!ok()) return;
      if (!spot) return this.trouble(await this.telling.from(0, 0) ? 'end' : 'nothing');
      const voice = await this.pick(book, id);
      if (!ok()) return;
      if (!voice) return this.trouble('language');
      this.voice = voice;
      this.hooks.onState();
      await voice.prepare();
      if (ok()) this.from(spot);
    } catch (e) { if (ok()) { console.warn('reading out', e && e.message); this.trouble('failed'); } }
  }

  /** Goes on from a sentence. */
  from(spot) {
    this.drop();
    const token = this.token = {};
    this.aim = spot;
    this.last = false;
    this.els = this.voice.mouth ? (this.mouths = this.mouths || [this.voice.mouth(), this.voice.mouth()].map(a => this.hear(a))) : this.tapes;
    this.passages = new Passages(this.telling, this.voice.size);
    this.passages.start(spot);
    this.set('loading');
    this.fill(token);
  }

  /** Whatever was ready or being said is not wanted any more. */
  drop() {
    this.token = null;
    clearTimeout(this.next); clearTimeout(this.soon);
    for (const a of this.els) { a.clip = null; a.pause(); this.forget(a); }
    for (const c of this.clips) URL.revokeObjectURL(c.url);
    this.clips = [];
    this.aim = null; this.elsewhere = false;
    native.hush();
  }

  stop() {
    if (!this.busy) return;
    this.drop();
    this.reader.light([]);
    this.set('off');
  }

  trouble(why) { this.stop(); this.hooks.onTrouble(why); }

  /** Where to begin on the present pages. */
  async here() {
    const { reader } = this, { book } = reader, on = pagesOf(reader.cur), heard = (reader.rec.state || {}).heard;
    if (!on.length) return { u: 0, at: 0 };
    if (heard) {
      const sp = await book.spreadAt(book.placeOfStrip(heard.u, heard.at)).catch(() => null);
      if (sp && reader.keyOf(sp) === reader.keyOf(reader.cur)) return heard;
    }
    return book.begins(on[0]);
  }

  // ------------------------------------------------------------------ speaking ahead of the listener

  async fill(token) {
    const ok = () => token === this.token, { voice, passages } = this;
    while (ok()) {
      if (this.clips.length > 1 && this.clips.reduce((n, c) => n + c.length, 0) > AHEAD * Math.max(1, this.rate)) {
        await new Promise(r => { this.more = r; });
        continue;
      }
      let clip = null, p = null;
      try {
        p = await passages.take();
        if (!ok()) return;
        if (!p) { this.last = true; if (!this.clips.length) this.finish(); else this.arrived(); return; }
        clip = await voice.speak(p, this.rate);
      } catch (e) {
        if (!ok()) return;
        console.warn('voice', e && e.message);
        if (this.clips.length) { await new Promise(r => { this.dry = r; }); if (!ok()) return; } // finish what is there first
        return this.failed(p);
      }
      if (!ok()) return;
      if (!clip) continue;
      this.failures = 0;
      Object.assign(clip, { p, url: clip.blob ? URL.createObjectURL(clip.blob) : '', k: -1 });
      this.clips.push(clip);
      this.arrived();
    }
  }

  /** The built-in voice gave up: once more from the same words, then with one of the device's. */
  async failed(p) {
    this.failures = (this.failures || 0) + 1;
    const { spots } = p || {}, spot = spots ? { u: spots[0].u, i: spots[0].i, skip: spots[0].skip } : this.aim;
    if (this.failures < 2 && spot) return this.from(spot);
    if (this.voice instanceof OwnVoice) {
      this.ownBroken = true;
      const v = await this.pick(this.reader.book, this.id);
      this.failures = 0;
      if (v && spot && this.busy) { this.voice = v; this.hooks.onTrouble('instead'); return this.from(spot); }
    }
    this.trouble('failed');
  }

  arrived() {
    const [now, next] = this.clips;
    if (!now) return;
    if (!now.begun) {
      // a slow device needs a head start, or the voice would stop for breath in odd places
      const ready = this.clips.reduce((n, c) => n + c.length, 0) / this.rate, work = this.voice.pace * this.passages.length();
      if (this.state !== 'loading') return;
      clearTimeout(this.soon);
      // by the time these words are over, the next ones will be there
      if (this.last || this.clips.length > 3 || ready >= work) this.begin(); else this.soon = setTimeout(() => { if (this.state === 'loading' && this.clips[0] === now) this.begin(); }, (work - ready) * 1050);
    } else if (next) this.ahead();
  }

  // ------------------------------------------------------------------ playing

  load(a, c) {
    if (a.clip === c) return;
    a.clip = c;
    a.src = c.url;
    this.forget(a);
    a.preservesPitch = true;
    a.defaultPlaybackRate = a.playbackRate = this.rate / c.speed;
  }

  /** The sound of a passage that is over, once nothing plays it any more. */
  forget(a) { if (a.spent) URL.revokeObjectURL(a.spent); a.spent = ''; }

  /** Gets the next passage ready on the other player. If the passage before is still going on with its silence there, that has to wait until this one can be heard. */
  ahead() {
    const [c, next] = this.clips, [a, b] = this.els;
    if (next && b.clip !== next && (!b.spent || b.paused || a.currentTime > (c.from || 0) + 0.3)) this.load(b, next);
  }

  begin() {
    const [c] = this.clips;
    if (this.els[1].clip === c) this.els.reverse();
    const a = this.els[0];
    this.load(a, c);
    a.playbackRate = this.rate / c.speed;
    c.from = c.start || 0;
    if (c.start) { a.currentTime = c.start; c.start = 0; }
    c.begun = true;
    this.aim = null;
    this.set('on');
    this.reader.wake();
    a.play().then(() => { if (this.hum && this.state === 'on') this.hum.pause(); }).catch(e => { if (a.clip === c && this.state === 'on' && e.name !== 'AbortError') { console.warn('sound', e.message); this.trouble(this.voice.mouth && e.name !== 'NotAllowedError' ? 'failed' : 'sound'); } });
    this.ahead();
    this.follow();
  }

  /** A passage has been said. */
  over(a) {
    if (a !== this.els[0] || !this.clips.length || a.clip !== this.clips[0]) return;
    const done = this.clips.shift();
    a.clip = null;
    if (done.tail) a.spent = done.url; else URL.revokeObjectURL(done.url);
    if (this.more) { this.more(); this.more = null; }
    if (this.clips.length) return this.begin();
    if (this.last) return this.finish();
    if (this.dry) { this.dry(); this.dry = null; return; }
    this.set('loading'); // the voice can't keep up
    this.starved = (this.starved || 0) + 1;
    if (this.starved === 3 && this.voice.pace > 0.85) this.hooks.onTrouble('slow');
  }

  finish() {
    this.stop();
    const st = this.reader.rec && this.reader.rec.state;
    if (st) delete st.heard;
    this.hooks.onEnd();
  }

  pause() {
    if (this.state !== 'on' && this.state !== 'loading') return;
    clearTimeout(this.next); clearTimeout(this.soon);
    if (this.state === 'loading' && !this.clips.length) this.elsewhere = this.elsewhere || !this.aim;
    this.set('paused');
    for (const a of this.els) if (!a.paused) a.pause();
  }

  resume() {
    if (this.state !== 'paused') return;
    if (this.elsewhere) return void this.start(this.id);
    const [c] = this.clips;
    this.set('loading');
    if (!c) { if (this.last) this.finish(); return; }
    if (!c.begun) return this.arrived();
    this.set('on');
    this.reader.wake();
    this.els[0].play().catch(() => {});
    this.follow();
  }

  toggle() { if (this.state === 'paused') this.resume(); else this.pause(); }

  /** How fast to read; takes hold at once. */
  pace(rate) {
    this.rate = rate;
    for (const a of this.els) if (a.clip) a.defaultPlaybackRate = a.playbackRate = rate / a.clip.speed;
    this.follow();
  }

  /** One sentence on or back. Back starts the present sentence again if some of it has been said. */
  async skip(dir) {
    if (!this.busy || !this.telling) return;
    const token = this.token, c = this.clips[0];
    let s = this.aim;
    if (!s && c) {
      const w = c.words[Math.max(0, c.k)], at = c.p.spots.filter(q => q.from <= w.from).pop() || c.p.spots[0], first = c.words.find(q => q.from >= at.from) || w;
      s = { u: at.u, i: at.i };
      if (dir < 0 && (at.skip || this.els[0].currentTime - first.t0 > 1.5)) return this.go(s);
    }
    const to = s && (dir > 0 ? await this.telling.after(s) : await this.telling.before(s));
    if (to && token === this.token) this.go(to);
  }

  /** On to a sentence: at once if it is ready, otherwise as soon as it has been spoken. */
  go(to) {
    const was = this.state;
    for (let n = 0; n < this.clips.length; n++) {
      const c = this.clips[n], q = c.p.spots.find(q => q.u === to.u && q.i === to.i && !q.skip);
      if (!q) continue;
      const w = c.words.find(w => w.from >= q.from);
      if (!w) break;
      for (const d of this.clips.splice(0, n)) URL.revokeObjectURL(d.url);
      c.start = Math.max(0, w.t0 - 0.015); c.k = -1; c.begun = false;
      if (n) for (const a of this.els) if (a.clip !== c) { a.clip = null; a.pause(); }
      if (this.more) { this.more(); this.more = null; }
      if (was === 'paused') { this.show(c, c.words.indexOf(w)); this.aim = to; } else this.begin();
      return;
    }
    this.from(to);
    if (was === 'paused') { this.set('paused'); this.preview(to); }
  }

  /** Shows the sentence that will be read next, while nothing is being said. */
  async preview(to) {
    const token = this.token, s = await this.telling.get(to);
    if (s && token === this.token) this.show({ p: { u: to.u, at: s.at, over: s.over, spots: [{ ...to, from: 0 }] }, words: [{ from: 0, to: Math.max(1, (/^\S+/.exec(s.text) || [' '])[0].length) }] }, 0);
  }

  // ------------------------------------------------------------------ the words on the page

  /** Finds the word being said, and sees to it that its page is open. */
  follow() {
    clearTimeout(this.next);
    const c = this.clips[0], a = this.els[0], { reader } = this;
    if (this.state !== 'on' || !c || !c.begun || a.clip !== c) return;
    const t = a.currentTime, { words } = c;
    if (c.tail && t >= c.length - 0.02) return this.over(a); // what follows is only there so that it isn't silent
    this.ahead();
    let k = Math.max(0, c.k);
    while (k > 0 && words[k].t0 > t + 0.02) k--;
    while (k + 1 < words.length && words[k + 1].t0 <= t + 0.02) k++;
    if (k !== c.k || c.lay !== reader.lay || c.shown !== this.glow) { c.k = k; this.show(c, k); }
    // the next word may be on a page that isn't open yet
    const next = k + 1 < words.length ? [c, k + 1] : this.clips[1] ? [this.clips[1], 0] : null, turnAt = words[k].t1 - EARLY * a.playbackRate;
    let until = k + 1 < words.length ? words[k + 1].t0 : c.length;
    if (next && this.inSight(c, k) && !this.inSight(...next)) { if (t >= turnAt) this.open(...next); else until = Math.min(until, turnAt); }
    this.next = setTimeout(() => this.follow(), clamp((until - t) / a.playbackRate * 1000 - 4, 12, 500));
  }

  /** Where the words of a passage are on the pages, worked out once for every way those are laid out. */
  locate(c) {
    const { reader } = this, { book, lay } = reader;
    if (c.search && c.search.lay === lay) return c.search.job;
    const job = (async () => {
      const at = c.p.at, sides = [[], []], spots = c.words.map(() => []);
      c.words.forEach((w, k) => sides[stripOf(c.p, w.from) - c.p.u].push([k, at[w.from], at[w.to - 1] + 1]));
      for (const over of [0, 1]) if (sides[over].length) (await book.spots(c.p.u + over, sides[over].map(([, a, b]) => [a, b]))).forEach((rs, n) => { spots[sides[over][n][0]] = rs; });
      if (reader.lay !== lay || reader.book !== book) return null;
      c.lay = lay;
      return (c.spots = spots);
    })();
    c.search = { lay, job };
    job.then(found => { if (found) this.follow(); }, () => setTimeout(() => { c.search = null; }, 500));
    return job;
  }

  /** Whether a word is on the pages that lie open; when that isn't known yet it is found out. */
  inSight(c, k) {
    if (!c.spots || c.lay !== this.reader.lay) { this.locate(c).catch(() => {}); return true; }
    const parts = c.spots[k], { cur, book } = this.reader, open = [cur.left, cur.right].filter(r => r && r.k === 'page').map(r => book.keyOf(r));
    return !parts.length || parts.some(s => open.includes(book.keyOf(s.ref))); // a word can be broken over two pages
  }

  /** Turns to the page a word is on. */
  open(c, k) {
    const w = c.words[k], { reader } = this;
    if (this.opening || c.opened === k + 1) return;
    c.opened = k + 1; // once is enough, even if the page should not be where it was expected
    this.opening = reader.goTo(reader.book.placeOfStrip(stripOf(c.p, w.from), c.p.at[w.from]), { remember: false, by: 'voice' }).then(() => { this.opening = null; this.follow(); });
  }

  /** Lights up a word and the sentence it belongs to. */
  async show(c, k) {
    const { reader } = this, { book } = reader, w = c.words[k], q = c.p.spots.filter(s => s.from <= w.from).pop() || c.p.spots[0], mine = this.showing = {};
    c.shown = this.glow;
    let spots, line = [];
    try {
      spots = await this.locate(c);
      if (spots && this.glow === 'both') {
        if (c.line !== q || c.lineLay !== reader.lay) {
          const s = await this.telling.get(q), cut = s && s.over ? s.over : s ? s.at.length : 0, rects = [];
          if (s) rects.push(...(await book.spots(q.u, [[s.at[0], s.at[cut - 1] + 1]]))[0]);
          if (s && s.over) rects.push(...(await book.spots(q.u + 1, [[s.at[cut], s.at[s.at.length - 1] + 1]]))[0]);
          c.line = q; c.lineLay = reader.lay; c.lines = rects;
        }
        line = c.lines;
      }
    } catch { return; } // the book has been closed
    if (!spots || mine !== this.showing || !this.busy || reader.book !== book) return;
    const { word, line: faint } = GLOW[book.tone.dark ? 'dark' : 'light'], trim = r => ({ ...r, y: r.y + r.h * 0.05, h: r.h * 0.92, x: r.x - r.h * 0.07, w: r.w + r.h * 0.14 });
    reader.light(this.glow === 'none' ? [] : [...line.map(r => ({ ...trim(r), tint: faint })), ...spots[k].map(r => ({ ...trim(r), tint: word }))]);
    if (!this.inSight(c, k)) this.open(c, k);
    this.near(spots[k][0]);
    const st = reader.rec.state = reader.rec.state || {}, s = c.p.at[q.from];
    if (!st.heard || st.heard.u !== q.u || st.heard.at !== s) { st.heard = { u: q.u, at: s }; reader.wake(); reader.saveSoon(); }
  }

  /** With the page enlarged, moves it so that the word stays in view. */
  near(r) {
    const { reader } = this, v = reader.slide ? reader.slide.to : reader.view, g = reader.geo;
    if (!r || v.z <= 1.02 || reader.pointers.size || reader.leaves.length || !this.clips.length) return;
    const { cur, book } = reader, side = cur.right && cur.right.k === 'page' && book.keyOf(cur.right) === book.keyOf(r.ref) ? 1 : 0;
    const x = r.x + (r.inset ? book.insetOf(side) : 0) - (side ? 0 : g.pw) + r.w / 2 - (g.two ? 0 : g.pw / 2), y = g.ph / 2 - r.y - r.h / 2;
    const sx = (x + v.x) * v.z, sy = (y + v.y) * v.z;
    if (Math.abs(sx) < reader.W * 0.47 && sy < reader.H * 0.42 && sy > -reader.H * 0.36) return;
    const page = g.two ? (side ? -1 : 1) * g.pw / 2 : 0;
    reader.slideTo({ ...reader.held2d(page, reader.H * 0.3 / v.z - y, v.z), z: v.z }, 420);
  }

  // ------------------------------------------------------------------ what the reader does meanwhile

  /** The reader has turned to other pages: go on from there, once the turning is over. */
  moved(by) {
    if (by === 'voice' || !this.busy) return;
    this.reader.light([]);
    if (this.state === 'paused') { this.elsewhere = true; return; }
    const { id } = this;
    this.drop();
    this.set('loading');
    this.token = {}; // nobody else's
    this.soon = setTimeout(() => this.start(id), SETTLE);
  }

  /** The pages have been laid out afresh, or their paper is another one. */
  relaid() {
    const c = this.clips[0];
    if (this.state === 'on') this.follow(); else if (this.state === 'paused' && c && c.k >= 0) this.show(c, c.k);
  }
}
