// Listening to a book: the small player over the page, everything that can be set about it, and who reads,
// one of Deus's voices or an audiobook of the reader's own.
import { $, el, clamp } from './util.js';
import { native } from './native.js';
import { icon, toast, hush, ask } from './ui.js';
import * as panels from './panels.js';
import { opt, choice } from './pagelook.js';
import { settings, change } from './settings.js';
import { Teller } from './teller.js';
import { Tape, clockTime, takeAudio } from './tape.js';
import { VOICES, FIRST, ownVoice, DeviceVoice } from './voices.js';
import { TALK } from './words.js';

export const SLOW = 0.6, FAST = 2.5;
const PLAIN = native.light ? 'device' : 'android'; // the device's own voice. On a phone "android" is from the time when it had no other choice.
const times = r => `${String(Math.round(r * 100) / 100)}\u00d7`;
const keep = rec => native.save(rec.id, 'state', rec.state);
const TELL = {
  nothing: ['There are no words to read here', 'The pages of this book are pictures, so a voice has nothing to go by. You can still add an audiobook of your own.'],
  end: ['Nothing more to read from here', 'Go back a few pages and start again.'],
  language: ['No voice for this language yet', TALK.noLanguage],
  failed: ['The voice stopped working', 'Close Deus, open it again and press Listen once more.'],
  sound: ['No sound', TALK.noSound],
};

export class Listening {
  /** @param hooks {onState} */
  constructor(reader, view, hooks) {
    this.reader = reader; this.view = view; this.hooks = hooks;
    const onState = () => this.draw();
    this.teller = new Teller(reader, { onState, onEnd: () => toast('That\u2019s the end of the book', { ms: 2600 }), onTrouble: why => this.trouble(why) });
    this.tape = new Tape(reader, { onState, onEnd: () => toast('That\u2019s the end of the audiobook', { ms: 2600 }), onTrouble: why => this.trouble(why) });
    this.bar = $('#player');
    const b = (id, go) => { const n = $(id); n.onclick = go; return n; };
    this.playB = b('#p-play', () => this.toggle());
    this.backB = b('#p-back', () => this.skip(-1));
    this.onB = b('#p-on', () => this.skip(1));
    this.whoB = b('#p-who', () => this.sheet());
    this.stopB = b('#p-stop', () => this.stop());
    this.stopB.innerHTML = icon.close;
    this.stopB.setAttribute('aria-label', 'Stop listening');
    this.sampler = new Audio();
  }

  // ------------------------------------------------------------------ what is going on

  /** Whoever is reading, or would be. */
  get source() { return this.teller.busy ? this.teller : this.tape.busy ? this.tape : null; }
  get busy() { return !!this.source; }
  get state() { return this.source ? this.source.state : 'off'; }
  /** Whether a book is read from its audiobook. */
  own(rec) { return !!(rec && rec.audio && rec.audio.length && (rec.state || {}).by !== 'voice'); }
  voiceOf(rec) { const v = (rec && rec.state && rec.state.voice) || settings.voice; if (native.voices === 'no') return /^android/.test(v) ? v : 'android'; return VOICES[v] || v === PLAIN ? v : FIRST; }

  start(from, sure) {
    const { rec } = this.reader;
    if (!rec || !this.reader.isOpen) return;
    this.hushSample();
    const own = this.own(rec) && !from;
    if (!own && !sure && native.voices === 'away' && VOICES[this.voiceOf(rec)]) return void this.wanted(this.voiceOf(rec), true).then(ok => { if (ok && this.reader.rec === rec && !this.busy) this.start(from, true); });
    (own ? this.teller : this.tape).stop();
    this.teller.rate = this.tape.rate = settings.pace;
    this.teller.glow = settings.glow;
    this.linger();
    if (own) this.tape.start(); else this.teller.start(this.voiceOf(rec), from);
    if (!settings.heardOf) { change({ heardOf: true }); toast('Tap the voice\u2019s name to choose another voice or use your own audiobook', { ms: 6000 }); }
  }
  /**
   * On a website Deus's own voices have to be fetched before the first of them can speak.
   * @returns whether there is a voice now, that one or the device's
   */
  async wanted(id, reading) {
    if (native.voices !== 'away' || !VOICES[id]) return true;
    if (reading && await this.teller.language(this.reader.book) !== 'en') return true;
    if (this.coming) { toast('The voices are still on their way', { ms: 2000 }); return false; }
    const v = await ask({ title: 'Get Deus\u2019s voices?', text: `They sound like people reading${native.light ? ', and they go on when you leave Deus' : ''}. It\u2019s one download of ${native.voiceSize} MB, and after that they need no internet.`, stack: true, actions: [{ label: 'Get the voices', kind: 'solid', value: 'get' }, { label: TALK.use, value: 'device' }, { label: 'Not now', kind: 'quiet', value: '' }] });
    if (v === 'device') { change({ voice: PLAIN }); const { rec } = this.reader; if (rec && rec.state && rec.state.voice) { rec.state.voice = PLAIN; keep(rec); } return true; }
    if (v !== 'get') return false;
    const show = part => toast(`Getting the voices, ${Math.round(part * 100)}%`, { ms: 0, progress: part });
    show(0);
    this.coming = native.fetchVoices(show).then(() => { hush(); return true; }, e => { console.warn('voices', e && e.message); toast('The voices didn\u2019t arrive. Check the connection and try again; what is here already is kept.', { ms: 6000 }); return false; });
    const ok = await this.coming;
    this.coming = null;
    if (ok && this.again && panels.shown()) this.again();
    return ok;
  }

  stop() { this.teller.stop(); this.tape.stop(); }
  toggle() { if (this.source) { this.linger(); this.source.toggle(); } else this.start(); }
  skip(dir) { if (this.source) { this.linger(); this.source.skip(dir); } }

  pace(rate) {
    rate = clamp(Math.round(rate * 20) / 20, SLOW, FAST);
    change({ pace: rate });
    this.teller.pace(rate); this.tape.pace(rate);
    this.draw();
    return rate;
  }

  trouble(why) {
    if (why === 'instead') return toast(TALK.instead, { ms: 5000 });
    if (why === 'slow') return toast(TALK.slow, { ms: 7000 });
    const [title, text] = TELL[why] || TELL.failed;
    ask({ title, text, actions: [{ label: 'OK', kind: 'solid', value: true }] });
  }

  // ------------------------------------------------------------------ the player over the page

  /** The player shows for a moment, and then leaves the page to itself until it is wanted again. */
  linger(ms = 3500) {
    clearTimeout(this.dim);
    this.bar.classList.add('up');
    this.dim = setTimeout(() => this.bar.classList.remove('up'), ms);
  }

  draw() {
    const s = this.source, { state } = this, own = s === this.tape;
    if (state === 'on' && this.was !== 'on') this.linger();
    this.was = state;
    this.view.classList.toggle('listening', !!s);
    document.body.classList.toggle('hearing', !!s); // messages keep clear of the player
    this.bar.classList.toggle('still', state === 'paused');
    this.bar.classList.toggle('waiting', state === 'loading');
    if (s) {
      const going = state !== 'paused';
      this.playB.innerHTML = going ? icon.pause : icon.play;
      this.playB.setAttribute('aria-label', going ? 'Pause' : 'Go on listening');
      this.backB.innerHTML = own ? icon.back15 : icon.sentenceBack; this.onB.innerHTML = own ? icon.on30 : icon.sentenceOn;
      this.backB.setAttribute('aria-label', own ? 'Back 15 seconds' : 'Back a sentence'); this.onB.setAttribute('aria-label', own ? 'On 30 seconds' : 'On a sentence');
      const name = own ? this.tape.label : s.voice ? s.voice.of.name : (VOICES[this.voiceOf(this.reader.rec)] || { name: '' }).name;
      this.whoB.replaceChildren(el('span.name', {}, name), el('span', {}, own ? `${clockTime(this.tape.at)}  ${times(settings.pace)}` : times(settings.pace)));
      this.whoB.setAttribute('aria-label', 'Voice and speed');
    }
    // for as long as it is meant to go on out of sight, Android has to know what is going on
    const m = (s && this.reader.rec && this.reader.rec.meta) || {}, told = s && (settings.goesOn || native.seated) ? [m.title || 'Book', m.author || '', state !== 'paused'] : ['', '', false];
    if (String(told) !== this.told) { this.told = String(told); native.playing(...told); }
    this.hooks.onState();
  }

  /** What the bottom screen needs to know. */
  get scene() { const s = this.source, own = s === this.tape; return { state: this.state, own, name: s ? (own ? this.tape.label : s.voice ? s.voice.of.name : '') : '', rate: times(settings.pace) }; }

  // ------------------------------------------------------------------ buttons on the console

  key(name, repeat) {
    if (/^(l3|r3|play)$/.test(name)) { if (!repeat) this.toggle(); return true; }
    if (!this.busy) return false;
    switch (name) {
      case 'ok': if (!repeat) this.toggle(); return true;
      case 'back': if (!repeat) this.stop(); return true;
      case 'left': case 'right': this.skip(name === 'left' ? -1 : 1); return true;
      case 'up': case 'down': toast(`Speed ${times(this.pace(settings.pace + (name === 'up' ? 0.1 : -0.1)))}`, { ms: 1200 }); return true;
      default: return false;
    }
  }

  // ------------------------------------------------------------------ settings

  /** Opens them beside the page. */
  sheet() { panels.side('Listening', draw => this.controls({ rec: this.reader.rec }, draw)); }

  /**
   * @param ctx {rec}: the book they are for
   * @param again called when all of them have to be drawn afresh
   */
  controls(ctx, again) {
    // what is kept with the book is replaced by a copy whenever it is saved, so it is looked up afresh each time
    const { rec } = ctx, out = [], note = patch => { Object.assign(rec.state = rec.state || {}, patch); keep(rec); }, own = this.own(rec), files = rec.audio || [], here = this.reader.rec === rec && this.reader.isOpen, live = here && this.busy;
    this.again = again;
    out.push(opt('Who reads this book', choice([['voice', TALK.reads], ['own', 'Your audiobook']], own ? 'own' : 'voice', v => {
      if (v === 'own' && !files.length) { native.pickAudio(rec.id); return again(); }
      note({ by: v });
      if (live) { this.stop(); this.start(); }
      again();
    })));
    if (own) out.push(...this.tape.controls(rec, again, live));
    else {
      const now = this.voiceOf(rec), set = async id => { note({ voice: id }); change({ voice: id }); if (!await this.wanted(id)) return; if (live && this.busy) this.teller.start(this.voiceOf(rec), rec.state.heard && { ...rec.state.heard }); else this.sample(this.voiceOf(rec)); };
      out.push(opt('Voice', choice([...Object.entries(native.voices === 'no' ? {} : VOICES).map(([id, v]) => [id, [el('b', {}, v.name), el('small', {}, v.who)], { 'aria-label': `${v.name}, ${v.who}` }]), [native.voices === 'no' ? 'android' : PLAIN, [el('b', {}, TALK.voice), el('small', {}, TALK.voiceNote)], { 'aria-label': TALK.voice }], ...native.deviceVoices(here && this.teller.lang || 'en').map(v => [`android:${v.id}`, [el('b', {}, v.name), el('small', {}, v.who)], { 'aria-label': `${v.name}, ${v.who}` }])], now, set, 'div.voices')));
    }
    const num = el('b', {}, times(settings.pace)), bar = el('input', { type: 'range', min: SLOW * 20, max: FAST * 20, step: 1, 'aria-label': 'Speed' });
    const show = () => { bar.style.setProperty('--fill', `${(bar.value - bar.min) / (bar.max - bar.min) * 100}%`); num.textContent = times(bar.value / 20); };
    bar.value = settings.pace * 20; show();
    bar.oninput = () => { show(); this.pace(bar.value / 20); };
    bar.nudge = d => { bar.value = +bar.value + d; bar.oninput(); };
    const speed = opt('Speed', bar); speed.firstChild.append(num);
    out.push(speed);
    // on a computer it always goes on, and an iPhone's own voice falls silent as soon as the phone is put away
    if (!native.seated && (own || (native.voices !== 'no' && (!native.light || VOICES[this.voiceOf(rec)])))) out.push(opt('With Deus closed or the screen off', choice([[true, own ? 'Keep playing' : 'Keep reading'], [false, 'Pause']], settings.goesOn, v => { change({ goesOn: v }); this.draw(); })));
    if (!own) {
      out.push(opt('Light up', choice([['both', 'Word and sentence'], ['word', 'Word'], ['none', 'Nothing']], settings.glow, v => { change({ glow: v }); this.teller.glow = v; this.teller.relaid(); })));
      out.push(el('div.opt', {}, el('p.note', {}, TALK.howVoice)));
      if (!files.length) out.push(el('div.opt', {}, el('button.line.wide', { onclick: () => native.pickAudio(rec.id) }, 'Add your own audiobook')));
    }
    return out;
  }

  /** A few words to judge a voice by. */
  async sample(id) {
    const mine = this.sampling = {}, v = VOICES[id] ? ownVoice(id) : native.liveVoice('en', id) || new DeviceVoice('en');
    this.sampler.pause();
    if (this.mouth) this.mouth.pause();
    native.hush();
    try {
      await v.prepare();
      const c = await v.speak({ text: `Hello${VOICES[id] ? `, I\u2019m ${v.of.name}` : ''}. Shall we begin?`, end: 's' }, settings.pace);
      if (mine !== this.sampling || !c) return;
      if (v.mouth) { if (!await native.speaks('en')) throw new Error('no voice'); this.mouth = v.mouth(); this.mouth.clip = c; this.mouth.playbackRate = settings.pace; await this.mouth.play(); return; }
      if (this.sampler.src) URL.revokeObjectURL(this.sampler.src);
      this.sampler.src = URL.createObjectURL(c.blob);
      this.sampler.playbackRate = settings.pace / c.speed;
      await this.sampler.play();
    } catch (e) {
      if (mine !== this.sampling || e.name === 'AbortError') return;
      console.warn('sample', e && e.message);
      toast(VOICES[id] ? 'That voice didn\u2019t start. Try again in a moment.' : TALK.noVoice, { ms: 5000 });
    }
  }
  /** The app is out of sight. */
  away() { if (native.seated) return; this.hushSample(); if (this.source && this.state !== 'paused' && !(settings.goesOn && !(this.source === this.teller && this.teller.voice && this.teller.voice.mouth))) this.source.pause(); }
  /** Buttons on headphones and in Android's own player. */
  media(act) {
    if (!this.source) return;
    if (act === 'stop') this.stop(); else if (act === 'next') this.skip(1); else if (act === 'back') this.skip(-1); else if ((act === 'play') === (this.state === 'paused')) this.toggle();
  }
  hushSample() { this.sampling = null; this.sampler.pause(); if (this.mouth) this.mouth.pause(); }

  /** News about audio files being copied in. */
  async audio(ev, find) {
    const r = await takeAudio(ev, find);
    if (!r) return;
    if (r.ok) { r.rec.state.by = 'own'; keep(r.rec); if (this.reader.rec === r.rec) this.teller.stop(); }
    if (this.again && (panels.shown() || document.body.classList.contains('dressing'))) this.again();
  }
}
