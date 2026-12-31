// The voice of an iPhone or a computer. It speaks for itself and hands no sound over, but it says which word it is at.
import { voiceFor, plainName } from './speech.js';
import { talkFor } from './device.js';

const PAUSE = { c: 0.05, s: 0.15, p: 0.4, h: 0.7 }, PER_SIGN = 0.062; // seconds; only a guess, put right with every word that is heard

let speaker = null; // the mouth that is speaking: a device has only one voice at a time, and the passage that comes next waits with a mouth of its own

export class LiveVoice {
  /** @param id 'android' or 'device' for the best there is, or 'android:' and the name of one; that is what the device's voices are called in the settings */
  constructor(lang, id = '') { this.lang = lang; this.chosen = id.replace(/^(android|device):?/, ''); this.of = { name: talkFor().voice }; this.size = { ramp: [], good: 190, most: 300 }; this.pace = 0; }
  async prepare() { this.with = await voiceFor(this.lang, this.chosen); if (this.with) this.of = { name: plainName(this.with) }; }
  mouth() { return new Mouth(this); }

  /** Nothing is said yet. This only works out roughly when each word would come. */
  async speak(p) {
    const words = [];
    let t = 0;
    for (const m of p.text.matchAll(/\S+/g)) {
      if (!/[\p{L}\p{N}]/u.test(m[0])) continue;
      const long = m[0].length * PER_SIGN + 0.09 + (/[.!?\u2026:;]\W*$/.test(m[0]) ? 0.3 : /,\W*$/.test(m[0]) ? 0.14 : 0);
      words.push({ from: m.index, to: m.index + m[0].length, t0: t, t1: t + long }); t += long;
    }
    return words.length ? { blob: null, text: p.text, voice: this.with, lang: this.lang, rest: PAUSE[p.end] || 0.1, speed: 1, length: t, words } : null;
  }
}

/** Says one passage after another. To whoever uses it, it looks like the sound player that Deus's own voices are played on. */
export class Mouth extends EventTarget {
  constructor() { super(); this.clip = null; this.k = 0; this.on = false; this.rate = 1; this.exact = false; }

  set src(_) { this.stop(); this.k = 0; this.exact = false; }
  get src() { return ''; }
  get playbackRate() { return this.rate; }
  /** A voice can't change its pace in the middle of a sentence, so it starts again from the word it is at. */
  set playbackRate(r) { if (r === this.rate) return; this.rate = r; if (this.on) { clearTimeout(this.soon); this.soon = setTimeout(() => { if (this.on) this.say(); }, 280); } }

  get currentTime() {
    const { clip: c } = this;
    if (!c) return 0;
    const w = c.words[this.k], t = w.t0 + (this.on && this.since ? (performance.now() - this.since) / 1000 * this.rate : 0), next = c.words[this.k + 1];
    return this.exact && next ? Math.min(t, next.t0 - 0.03) : Math.min(t, c.length); // it isn't at the next word before it says so
  }
  set currentTime(t) { const ws = this.clip.words; let k = 0; while (k + 1 < ws.length && ws[k + 1].t0 <= t + 0.03) k++; this.k = k; this.since = 0; if (this.on) this.say(); }

  play() { this.on = true; return this.say(); }
  pause() { if (!this.on) return; if (!this.exact && this.clip) this.k = this.at(); this.stop(); }
  at() { const t = this.currentTime, ws = this.clip.words; let k = 0; while (k + 1 < ws.length && ws[k + 1].t0 <= t) k++; return k; }
  stop() { this.on = false; clearTimeout(this.soon); clearTimeout(this.dead); this.mine = null; this.since = 0; if (speaker !== this) return; speaker = null; if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel(); }

  say() {
    const { clip: c } = this, s = speechSynthesis, mine = this.mine = {}, busy = s.speaking || s.pending, from = c.words[this.k].from;
    if (busy) s.cancel();
    speaker = this; this.since = 0;
    return new Promise((ok, no) => {
      const go = () => {
        if (mine !== this.mine) return ok();
        const u = this.u = new SpeechSynthesisUtterance(c.text.slice(from).replace(/[\u2018\u2019]/g, "'")); // held on to: some browsers forget one that nobody holds
        if (c.voice) { u.voice = c.voice; u.lang = c.voice.lang; } else u.lang = c.lang;
        u.rate = Math.max(0.5, Math.min(2, this.rate));
        u.onstart = () => { if (mine !== this.mine) return; clearTimeout(this.dead); this.since = performance.now(); ok(); this.tick(); };
        u.onboundary = e => {
          if (mine !== this.mine || (e.name && e.name !== 'word')) return;
          const at = from + e.charIndex, ws = c.words;
          let k = this.k;
          while (k + 1 < ws.length && ws[k + 1].from <= at) k++;
          this.exact = true; this.k = k; this.since = performance.now();
          this.tick();
        };
        u.onend = () => { if (mine !== this.mine) return; this.mine = null; this.soon = setTimeout(() => { if (this.on) { this.on = false; this.dispatchEvent(new Event('ended')); } }, c.rest / this.rate * 1000); };
        u.onerror = e => { if (mine !== this.mine || /interrupted|canceled/.test(e.error)) return; this.stop(); no(Object.assign(new Error(e.error || 'no voice'), { name: e.error === 'not-allowed' ? 'NotAllowedError' : 'Error' })); };
        this.dead = setTimeout(() => { if (mine === this.mine && !this.since) { this.stop(); no(new Error('the voice stayed silent')); } }, 6000);
        s.speak(u);
      };
      if (busy) setTimeout(go, 70); else go(); // it needs a breath after being cut off
    });
  }
  tick() { this.dispatchEvent(new Event('timeupdate')); }
}
