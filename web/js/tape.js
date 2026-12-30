// An audiobook of the reader's own: one file or many, kept with the book, with a place and chapters of its own.
import { el, clamp } from './util.js';
import { native } from './native.js';
import { toast, hush, ask } from './ui.js';
import { opt } from './pagelook.js';
import { settings } from './settings.js';
import { chaptersOf } from './chapters.js';
import { TALK } from './words.js';
import { bookURL } from './where.js';

/** 75 → "1:15", 3675 → "1:01:15" */
export const clockTime = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, two = n => String(n).padStart(2, '0'); return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`; };
const url = (rec, f) => bookURL(rec.id, `audio/${f.n}`);
const bare = name => name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').trim() || name;
const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const inOrder = files => [...files].sort((a, b) => order.compare(a.name, b.name));
const why = { nospace: 'There isn\u2019t enough free storage.', denied: TALK.deniedAudio, damaged: 'It couldn\u2019t be copied.', empty: 'The file is empty.', format: 'It\u2019s copy-protected, or not a kind of sound file this device can play.' };

/** How long a sound file is, or null if it can't be played. */
function lengthOf(src) {
  return new Promise(done => {
    const a = new Audio(), end = v => { clearTimeout(late); a.removeAttribute('src'); a.load(); done(v); }, late = setTimeout(() => end(0), 15000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => { if (a.getAttribute('src')) end(null); };
    a.src = src;
  });
}

export class Tape {
  /** @param hooks {onState, onEnd, onTrouble} */
  constructor(reader, hooks) {
    this.reader = reader; this.hooks = hooks;
    this.state = 'off'; this.rate = 1;
    const a = this.a = new Audio();
    a.preload = 'auto';
    a.addEventListener('ended', () => { if (this.busy) this.nextFile(); });
    a.addEventListener('playing', () => { if (this.state === 'loading') this.set('on'); });
    a.addEventListener('waiting', () => { if (this.state === 'on') this.set('loading'); });
    a.addEventListener('timeupdate', () => this.tick());
    a.addEventListener('error', () => { if (this.busy && a.getAttribute('src')) { this.stop(); this.hooks.onTrouble('failed'); } });
  }

  get busy() { return this.state !== 'off'; }
  set(state) { if (this.state === state) return; this.state = state; this.hooks.onState(); }

  get rec() { return this.reader.rec; }
  /** What is remembered with the book: {n, t, lens: {n: seconds}, chapters: {n: [[start, title], ..]}} */
  note(rec = this.rec) { const st = rec.state = rec.state || {}; return (st.audio = st.audio || { t: 0, lens: {}, chapters: {} }); }
  get files() { return inOrder((this.rec && this.rec.audio) || []); }
  get file() { const { n } = this.note(); return this.files.find(f => f.n === n) || this.files[0]; }
  get at() { return this.busy && this.a.readyState ? this.a.currentTime : this.note().t; }
  /** The chapter being heard, or else the file. */
  get label() {
    const f = this.file;
    if (!f) return '';
    const c = (this.note().chapters[f.n] || []).filter(([t]) => t <= this.at + 0.5).pop();
    return c ? c[1] : bare(f.name);
  }

  start() { if (this.file) this.play(this.file, this.note().t); }

  play(f, t) {
    const a = this.a, note = this.note();
    if (note.n !== f.n) { note.n = f.n; note.t = t; }
    this.set('loading');
    // An iPhone lets go of the loudspeaker when a file has ended, and won't have it back while Deus is out of sight. So a file
    // that isn't the last one begins again there instead, and at that moment the next one takes over; see tick.
    this.was = 0; a.loop = native.unending && this.files.at(-1) !== f;
    const src = url(this.rec, f);
    if (a.getAttribute('src') !== src) { a.src = src; this.learn(f); }
    a.preservesPitch = true;
    a.defaultPlaybackRate = a.playbackRate = this.rate;
    const go = () => { if (Math.abs(a.currentTime - t) > 0.3) a.currentTime = Math.min(t, Math.max(0, (a.duration || Infinity) - 1)); };
    if (a.readyState) go(); else a.addEventListener('loadedmetadata', go, { once: true });
    a.play().catch(e => { if (this.busy && e.name === 'NotAllowedError') { this.stop(); this.hooks.onTrouble('sound'); } });
  }

  /** Chapters are only looked up once for each file. */
  async learn(f) {
    const { rec } = this, note = this.note();
    if (note.chapters[f.n]) return;
    const list = await chaptersOf(url(rec, f), f).catch(() => []);
    note.chapters[f.n] = list;
    native.save(rec.id, 'state', rec.state);
    if (this.rec === rec) this.hooks.onState();
  }

  nextFile(t = 0) {
    const { files } = this, i = files.indexOf(files.find(f => f.n === (this.file || {}).n));
    if (i + 1 < files.length) return this.play(files[i + 1], t);
    const note = this.note(); note.t = 0; note.n = files[0].n;
    this.stop(true);
    this.hooks.onEnd();
  }

  tick() {
    if (!this.busy || !this.a.readyState || this.a.seeking) return;
    const note = this.note(), t = this.a.currentTime, { was } = this;
    if (this.a.loop && was > this.a.duration - 2 && t < 2) return void this.nextFile();
    this.was = t; note.t = t;
    if (this.state !== 'on') return;
    this.reader.clock.stir();
    const now = `${this.label}|${Math.floor(t)}`;
    if (now !== this.told) { this.told = now; this.hooks.onState(); if (this.ontick) this.ontick(); }
    if (Math.abs(t - (this.saved || 0)) > 5) { this.saved = t; if (!settings.goesOn) this.reader.wake(); this.reader.saveSoon(); }
  }

  pause() { if (this.state === 'on' || this.state === 'loading') { this.set('paused'); this.a.pause(); this.reader.saveSoon(); } }
  resume() { if (this.state !== 'paused') return; this.set('loading'); this.a.play().catch(() => {}); }
  toggle() { if (this.state === 'paused') this.resume(); else this.pause(); }

  stop(kept) {
    if (!this.busy) return;
    if (!kept && this.a.readyState) this.note().t = this.a.currentTime;
    this.state = 'off';
    this.a.pause();
    this.a.removeAttribute('src'); this.a.load();
    if (this.rec) this.reader.saveSoon();
    this.hooks.onState();
  }

  pace(rate) { this.rate = rate; this.a.defaultPlaybackRate = this.a.playbackRate = rate; }

  /** A quarter of a minute back, or half a minute on. */
  skip(dir) { this.seek(this.at + (dir > 0 ? 30 : -15)); }

  seek(t) {
    const { files, a } = this, i = files.indexOf(this.file), lens = this.note().lens;
    if (t < 0 && i > 0) { const f = files[i - 1]; return this.go(f, Math.max(0, (lens[f.n] || 0) + t)); }
    if (a.duration && t >= a.duration) { if (i + 1 < files.length) return this.go(files[i + 1], 0); t = a.duration - 1; }
    a.currentTime = Math.max(0, t);
    this.was = 0;
    this.note().t = Math.max(0, t);
    this.hooks.onState();
  }

  go(f, t) {
    const was = this.state;
    this.play(f, t);
    this.a.currentTime = t;
    if (was === 'paused') { this.a.pause(); this.set('paused'); }
  }

  // ------------------------------------------------------------------ settings

  controls(rec, again, live) {
    const files = inOrder(rec.audio || []), note = this.note(rec), out = [];
    const jump = (f, t) => { note.n = f.n; note.t = t; if (live) this.go(f, t); native.save(rec.id, 'state', rec.state); again(); };
    if (live) {
      const f = this.file, len = () => this.a.duration || note.lens[f.n] || 0, num = el('b', {}, ''), bar = el('input', { type: 'range', min: 0, max: 1000, step: 1, 'aria-label': 'Place in the audiobook' });
      const show = t => { bar.style.setProperty('--fill', `${len() ? t / len() * 100 : 0}%`); num.textContent = `${clockTime(t)} of ${clockTime(len())}`; };
      const read = () => { if (!held) { bar.value = len() ? this.at / len() * 1000 : 0; show(this.at); } };
      let held = false;
      bar.oninput = () => { held = true; show(bar.value / 1000 * len()); };
      bar.onchange = () => { held = false; this.seek(bar.value / 1000 * len()); };
      bar.nudge = d => { this.skip(d); read(); };
      this.ontick = read;
      read();
      const o = opt(files.length > 1 ? 'Place in this file' : 'Place', bar); o.firstChild.append(num);
      out.push(o);
    }
    const now = files.find(f => f.n === note.n) || files[0], rows = [];
    for (const f of files) {
      const parts = note.chapters[f.n] || [], t = f === now ? (live ? this.at : note.t) : -1;
      if (parts.length > 1) parts.forEach(([from, title], k) => rows.push([title, clockTime(from), t >= from - 0.5 && !(k + 1 < parts.length && t >= parts[k + 1][0] - 0.5), () => jump(f, from)]));
      else rows.push([bare(f.name), note.lens[f.n] ? clockTime(note.lens[f.n]) : '', f === now, () => jump(f, 0)]);
    }
    out.push(el('div.opt.rows', {}, el('p', {}, files.length > 1 ? 'Files' : 'Chapters'), rows.map(([name, side, on, go]) => el(`button.entry${on ? '.here' : ''}`, { onclick: go }, el('span', {}, name), el('span', {}, side)))));
    out.push(el('div.opt', {}, el('div.row', {}, el('button', { onclick: () => native.pickAudio(rec.id) }, 'Add files'), el('button', {
      onclick: async () => {
        if (!await ask({ title: 'Remove this audiobook?', text: 'The book itself stays on your shelf. The sound files you added it from are not touched.', actions: [{ label: 'Keep it', value: false }, { label: 'Remove', kind: 'danger', value: true }] })) return;
        if (live) this.stop(true);
        native.removeAudio(rec.id, -1);
        rec.audio = []; delete rec.state.audio; rec.state.by = 'voice';
        native.save(rec.id, 'state', rec.state);
        again();
      },
    }, 'Remove'))));
    out.push(el('div.opt', {}, el('p.note', {}, `With an audiobook of your own, words don\u2019t light up: the file doesn\u2019t say which word is being read. ${TALK.reads === 'AI voice' ? 'The AI voice' : TALK.reads} does.`)));
    return out;
  }
}

let batch = null;
/** Follows audio files as they are copied in. Resolves with {ok, rec} once all of them are there, and with nothing before that. find(id) gives the book. */
export async function takeAudio(ev, find) {
  if (ev.stage === 'start' || !batch) batch = { total: ev.total || 1, bad: [] };
  const n = batch.total > 1 ? ` ${(ev.index || 0) + 1} of ${batch.total}` : '';
  if (ev.stage === 'start' || ev.stage === 'progress') toast(`Copying the audiobook${n}`, { ms: 0, progress: ((ev.index || 0) + (ev.part || 0)) / batch.total });
  if (ev.stage === 'failed') batch.bad.push({ name: ev.name, reason: ev.reason });
  if (ev.stage !== 'end') return null;
  const { bad } = batch;
  batch = null;
  toast('Looking through the audiobook', { ms: 0 });
  const got = native.list().find(b => b.id === ev.id), rec = find(ev.id);
  if (!got || !rec) { hush(); return null; }
  rec.state = rec.state || {};
  const note = rec.state.audio = rec.state.audio || { t: 0, lens: {}, chapters: {} }, good = []; // stays the same even when the rest is saved meanwhile
  for (const f of got.audio || []) {
    if (note.lens[f.n] === undefined) {
      const len = await lengthOf(url(rec, f));
      if (len === null) { bad.push({ name: f.name, reason: 'format' }); native.removeAudio(rec.id, f.n); continue; }
      note.lens[f.n] = len;
      note.chapters[f.n] = await chaptersOf(url(rec, f), f).catch(() => []);
    }
    good.push(f);
  }
  rec.audio = good;
  native.save(rec.id, 'state', rec.state);
  hush();
  if (bad.length) ask({ title: bad.length > 1 ? `${bad.length} files couldn\u2019t be added` : 'That file couldn\u2019t be added', text: bad.slice(0, 4).map(b => `${b.name}: ${why[b.reason] || why.damaged}`), actions: [{ label: 'OK', kind: 'solid', value: true }] });
  else if (good.length) toast(`Audiobook added to ${rec.meta.title}`, { ms: 3000 });
  return { ok: good.length > 0, rec };
}
