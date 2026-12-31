import { native } from './native.js';
import { English } from './say.js';
import { cardinal, roman } from './numbers.js';
import { plain, calm } from './plain.js';

const THOR = {
  heart: { name: 'Heart', land: 'us', who: 'American woman' },
  bella: { name: 'Bella', land: 'us', who: 'American woman' },
  sarah: { name: 'Sarah', land: 'us', who: 'American woman' },
  nicole: { name: 'Nicole', land: 'us', who: 'American woman, hushed' },
  michael: { name: 'Michael', land: 'us', who: 'American man' },
  fenrir: { name: 'Fenrir', land: 'us', who: 'American man' },
  puck: { name: 'Puck', land: 'us', who: 'American man' },
  onyx: { name: 'Onyx', land: 'us', who: 'American man, deep' },
  emma: { name: 'Emma', land: 'gb', who: 'British woman' },
  isabella: { name: 'Isabella', land: 'gb', who: 'British woman' },
  george: { name: 'George', land: 'gb', who: 'British man' },
  fable: { name: 'Fable', land: 'gb', who: 'British man' },
};
const PHONE = { // gain makes them equally loud
  hadley: { name: 'Hadley', land: 'us', who: 'American woman, calm', gain: 1.16 },
  everly: { name: 'Everly', land: 'us', who: 'American woman, soft', gain: 1.16 },
  harper: { name: 'Harper', land: 'us', who: 'American woman, brisk', gain: 1.05 },
  juniper: { name: 'Juniper', land: 'us', who: 'American woman, cheerful', gain: 1.1 },
  trevor: { name: 'Trevor', land: 'us', who: 'American man, clear', gain: 1.07 },
  preston: { name: 'Preston', land: 'us', who: 'American man, steady', gain: 1.01 },
  miles: { name: 'Miles', land: 'us', who: 'American man, lively', gain: 1.23 },
  imogen: { name: 'Imogen', land: 'gb', who: 'British woman, warm', gain: 0.92 },
  maeve: { name: 'Maeve', land: 'gb', who: 'British woman, bright', gain: 1.04 },
  hugh: { name: 'Hugh', land: 'gb', who: 'British man, soft', gain: 0.81 },
  reuben: { name: 'Reuben', land: 'gb', who: 'British man, deep', gain: 1.08 },
  spencer: { name: 'Spencer', land: 'gb', who: 'British man, patient', gain: 0.95 },
  aldric: { name: 'Aldric', land: 'gb', who: 'An old wizard', gain: 0.72 },
  mortlake: { name: 'Mortlake', land: 'gb', who: 'An old gravedigger', gain: 0.79 },
};
/** The voices that come with Deus, and the one that reads until another is chosen. */
export const VOICES = native.light ? PHONE : THOR, FIRST = native.light ? 'hadley' : 'heart';

// The sounds the network knows, each with its number.
const ID = Object.fromEntries('; 1 : 2 , 3 . 4 ! 5 ? 6 \u2014 9 \u2026 10 " 11 ( 12 ) 13 \u201c 14 \u201d 15 \u0303 17 \u02a3 18 \u02a5 19 \u02a6 20 \u02a8 21 \u1d5d 22 \uab67 23 A 24 I 25 O 31 Q 33 S 35 T 36 W 39 Y 41 \u1d4a 42 a 43 b 44 c 45 d 46 e 47 f 48 h 50 i 51 j 52 k 53 l 54 m 55 n 56 o 57 p 58 q 59 r 60 s 61 t 62 u 63 v 64 w 65 x 66 y 67 z 68 \u0251 69 \u0250 70 \u0252 71 \u00e6 72 \u03b2 75 \u0254 76 \u0255 77 \u00e7 78 \u0256 80 \u00f0 81 \u02a4 82 \u0259 83 \u025a 85 \u025b 86 \u025c 87 \u025f 90 \u0261 92 \u0265 99 \u0268 101 \u026a 102 \u029d 103 \u026f 110 \u0270 111 \u014b 112 \u0273 113 \u0272 114 \u0274 115 \u00f8 116 \u0278 118 \u03b8 119 \u0153 120 \u0279 123 \u027e 125 \u027b 126 \u0281 128 \u027d 129 \u0282 130 \u0283 131 \u0288 132 \u02a7 133 \u028a 135 \u028b 136 \u028c 138 \u0263 139 \u0264 140 \u03c7 142 \u028e 143 \u0292 147 \u0294 148 \u02c8 156 \u02cc 157 \u02d0 158 \u02b0 162 \u02b2 164 \u1d7b 177'.split(' ').reduce((all, x, i, a) => (i % 2 ? all.push([a[i - 1], +x]) : 0, all), []));
ID[' '] = 16;

const RATE = 24000, FRAME = 1 / 40, MOST = 500; // one step of the network's clock is a fortieth of a second
const TAIL = 2; // seconds
const PAUSE = { c: 0.06, s: 0.16, p: 0.42, h: 0.8 }; // after part of a sentence, a sentence, a paragraph, a heading

const lands = new Map();
/** How words are said, on one side of the ocean or the other. */
export function english(land) {
  if (!lands.has(land)) { const e = English.load(land); lands.set(land, e); e.catch(() => lands.delete(land)); }
  return lands.get(land);
}

/** Samples as a sound file the browser can play. */
export function wav(samples, rate, before = 0) {
  const n = samples.length + before, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), tag = (at, s) => { for (let i = 0; i < 4; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  tag(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, n * 2, true);
  new Int16Array(b, 44).set(samples, before);
  return new Blob([b], { type: 'audio/wav' });
}

let count = 0;
export class VoiceError extends Error {}

/** One of Deus's own voices. */
export class OwnVoice {
  constructor(id) { this.id = id; this.of = VOICES[id]; this.size = { ramp: [60, 90, 150], good: 230, most: 330 }; this.pace = 0; }
  prepare() { return english(this.of.land); }

  /** The words of a passage and how each is said. */
  units(how, p, text = p.text) {
    const units = how.say(text);
    if (p.end === 'h' || p.head) { // a chapter called "IV" is number four, not a word
      const m = /^\s*([IVXLC]+)(?=[.:]?(\s|$))/.exec(text), n = m && roman(m[1]), u = n && units.find(u => u.from !== undefined);
      if (u && text.slice(u.from, u.to) === m[1]) { u.as = cardinal(n); u.say = how.say(u.as).map(x => x.say).join(''); }
    }
    return units;
  }

  /**
   * @returns {blob, speed, length, words: [{from, to, t0, t1}]}: which part of the passage is said when, in seconds.
   *          Null when there turns out to be nothing to say.
   */
  async speak(p, speed) {
    const units = this.units(await english(this.of.land), p), ids = [], words = [];
    if (p.end !== 'c' && p.end !== 's' && !/[.!?\u2026]["'\u201d\u2019)]*\s*$/.test(p.text)) units.push({ say: '.' });
    for (const u of units) {
      const a = ids.length;
      for (const c of u.say) if (ID[c]) ids.push(ID[c]);
      if (u.from !== undefined) words.push({ from: u.from, to: u.to, a, b: ids.length });
    }
    if (!ids.length || !words.some(w => w.b > w.a)) return null;
    if (ids.length > MOST) ids.length = MOST; // far longer than any passage ought to be
    const s = Math.min(1.5, Math.max(0.7, speed)), id = `v${++count}`, got = await native.say({ id, voice: this.id, speed: s, sounds: ids.join(' ') });
    if (!got.ok) throw new VoiceError(got.reason);
    const buffer = await native.sound(id), n = new DataView(buffer).getInt32(0, true), frames = new Int16Array(buffer, 4, n), all = new Int16Array(buffer, 4 + n * 2);
    // the network surrounds each passage with silence; what belongs between two is decided here
    const sum = new Float32Array(n + 1);
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + frames[i];
    const first = Math.max(0, frames[0] - 2), last = sum[n] - Math.max(0, frames[n - 1] - 2), step = RATE * FRAME;
    const rest = Math.round((PAUSE[p.end] || 0.1) / s * RATE), pcm = new Int16Array(Math.round((last - first) * step) + rest);
    pcm.set(all.subarray(first * step, last * step));
    const time = k => Math.max(0, (sum[Math.min(n, k + 1)] - first) * FRAME);
    const length = pcm.length / RATE;
    this.pace = got.ms ? got.ms / 1000 / (sum[n] * FRAME) : 0; // seconds of work for a second of speech
    return { blob: wav(pcm, RATE), speed: s, length, words: words.filter(w => w.b > w.a).map(w => ({ from: w.from, to: w.to, t0: time(w.a), t1: time(w.b) })) };
  }
}

/** One of the light voices: it is given the text and gives back the sound, and when each word is said is found out by listening to it. */
class LightVoice extends OwnVoice {
  async speak(p) {
    const how = await english(this.of.land), text = calm(p.text, how), said = plain(text, this.units(how, p, text));
    if (!said.words.length) return null;
    if (p.end !== 'c' && !/[.!?]"?$/.test(said.text)) said.text = `${said.text.replace(/[,;:]?("?)$/, '.$1')}`;
    const id = `v${++count}`, got = await native.say({ id, voice: this.id, speed: 1, sounds: { text: said.text, gain: this.of.gain, words: said.words.map(({ say, pause }) => ({ say, pause })) } });
    if (!got.ok) throw new VoiceError(got.reason);
    const buffer = await native.sound(id), n = new DataView(buffer).getInt32(0, true), times = new Int16Array(buffer, 4, n * 2), sound = new Int16Array(buffer, 4 + n * 4);
    // the player makes it faster or slower, and the silences with it. Where a phone must never hear the end of a sound, more silence follows than belongs there.
    const rest = Math.round((PAUSE[p.end] || 0.1) * RATE), pcm = new Int16Array(sound.length + rest + (native.unending ? TAIL * RATE : 0)), length = (sound.length + rest) / RATE;
    pcm.set(sound);
    this.pace = got.ms ? got.ms / 1000 / (sound.length / RATE) : 0;
    return { blob: wav(pcm, RATE), speed: 1, length, tail: native.unending ? TAIL : 0, words: said.words.map((w, i) => ({ from: w.from, to: w.to, t0: times[i * 2] / 100, t1: times[i * 2 + 1] / 100 })) };
  }
}
/** The voice of that name. */
export const ownVoice = id => native.light ? new LightVoice(id) : new OwnVoice(id);

/** Android's own voice, for languages Deus's voices don't speak. Android tells which word it is at. */
export class DeviceVoice {
  constructor(lang) { this.lang = lang; this.of = { name: 'Android\u2019s voice' }; this.size = { ramp: [], good: 260, most: 700 }; this.pace = 0; }
  async prepare() { /* Android has it ready */ }
  async speak(p, speed) {
    const id = `d${++count}`, got = await native.sayPlain({ id, lang: this.lang, speed, text: p.text.replace(/[\u2018\u2019]/g, "'") });
    if (!got.ok) throw new VoiceError(got.reason);
    const buffer = await native.sound(id), s = readWav(buffer);
    if (!s || !s.pcm.length) return null;
    const rest = Math.round((PAUSE[p.end] || 0.1) / speed * s.rate), pcm = new Int16Array(s.pcm.length + rest), length = s.pcm.length / s.rate, words = [];
    pcm.set(s.pcm);
    const marks = (got.marks || []).filter(m => m[1] > m[0]);
    if (marks.length) marks.forEach(([from, to, frame], k) => words.push({ from, to, t0: frame / s.rate, t1: k + 1 < marks.length ? marks[k + 1][2] / s.rate : length }));
    else { // no word from the voice: share the time out by length
      const list = [...p.text.matchAll(/\S+/g)], total = list.reduce((n, m) => n + m[0].length + 2, 0);
      let at = 0;
      for (const m of list) { const w = (m[0].length + 2) / total * length; words.push({ from: m.index, to: m.index + m[0].length, t0: at, t1: at + w }); at += w; }
    }
    return { blob: wav(pcm, s.rate), speed, length: pcm.length / s.rate, words };
  }
}

/** The samples in a plain sound file, one channel in 16 bits. */
function readWav(buffer) {
  const v = new DataView(buffer), name = at => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));
  if (buffer.byteLength < 44 || name(0) !== 'RIFF') return null;
  let rate = 22050, channels = 1, bits = 16;
  for (let at = 12; at + 8 <= buffer.byteLength;) {
    const id = name(at), size = v.getUint32(at + 4, true);
    if (id === 'fmt ') { channels = v.getUint16(at + 10, true); rate = v.getUint32(at + 12, true); bits = v.getUint16(at + 22, true); }
    if (id === 'data') {
      if (bits !== 16) return null;
      const n = Math.floor(Math.min(size || Infinity, buffer.byteLength - at - 8) / 2 / channels), pcm = new Int16Array(n);
      for (let i = 0; i < n; i++) pcm[i] = v.getInt16(at + 8 + i * 2 * channels, true);
      return { rate, pcm };
    }
    at += 8 + size + (size & 1);
  }
  return null;
}
