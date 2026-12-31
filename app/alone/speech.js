// Voices without Android: Deus's own, run by WebAssembly in a thread of its own, and those that the device has.
// There are two kinds of Deus's own. A computer has the same as the Thor. They take more memory than a phone lets a page
// have, so a phone gets lighter ones, with other names, because they are other voices.
import { LIGHT, PROGRAM } from './device.js';

let desk = window.DeusDesk; // the program for computers, which can run the network without a browser in between

const ROOT = new URL('../../', import.meta.url).pathname, FILES = `${ROOT}${LIGHT ? 'people' : 'voices'}/`, CACHE = LIGHT ? 'deus people' : 'deus voices', TRYING = LIGHT ? 'deusTryingLight' : 'deusTrying', TOO_MUCH = LIGHT ? 'deusTooMuchLight' : 'deusTooMuch', KEPT = 12, IDLE = 90000;
const note = { get: k => { try { return localStorage[k]; } catch { return undefined; } }, set: (k, v) => { try { if (v === undefined) delete localStorage[k]; else localStorage[k] = v; } catch { /* then it is asked again */ } } };

export class Speech {
  constructor(tell) {
    this.tell = tell; this.done = new Map(); this.turn = 0;
    // a page that the phone has closed for taking too much memory can't say so; the next one finds this
    // once can be an accident: somebody has swiped the app away
    if (note.get(TRYING)) { note.set(TRYING); note.set(TOO_MUCH, String((+note.get(TOO_MUCH) || 0) + 1)); }
    this.look = this.isHere();
  }

  get state() { return PROGRAM ? 'here' : typeof WebAssembly !== 'object' || note.get(TOO_MUCH) > 1 ? 'no' : this.here ? 'here' : 'away'; }
  async isHere() {
    if (PROGRAM) return (this.here = true);
    try { const c = await caches.open(CACHE), list = await (await c.match(`${FILES}list.json`) || new Response('null')).json(); this.here = !!list && (await Promise.all(list.files.map(f => c.match(FILES + f.name)))).every(Boolean); } catch { this.here = false; }
    return this.here;
  }

  /** Fetches the voices, once and for all. @param news (part) => ..: how much of them is here */
  async fetch(news = () => {}) {
    // how words are said, and what the voices run on, come with the app, but not before they are wanted
    const also = Promise.all([...(LIGHT ? ['vendor/phonon/phonon_tts.js', 'vendor/phonon/phonon_tts_simd_bg.wasm'] : []), 'voice/us.txt', 'voice/gb.txt', 'voice/tag.json', 'voice/guess.bin'].map(f => fetch(`${ROOT}app/${f}`).then(r => { if (!r.ok) throw new Error(f); return r.arrayBuffer(); })));
    also.catch(() => {});
    const c = await caches.open(CACHE), r = await fetch(`${FILES}list.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error('no voices here');
    const list = await r.json(), all = list.files.reduce((n, f) => n + f.size, 0);
    let had = 0;
    for (const f of list.files) { // in pieces, so that a line that breaks off costs only the piece it was at
      if (!await c.match(FILES + f.name)) {
        let last = null;
        for (let go = 0; go < 4; go++) {
          try {
            const r = await fetch(FILES + f.name, { cache: 'no-store' }), parts = [], from = r.body.getReader();
            if (!r.ok) throw new Error(`${r.status}`);
            let n = 0;
            for (;;) { const { done, value } = await from.read(); if (done) break; parts.push(value); n += value.length; news((had + n) / all); }
            if (n !== f.size) throw new Error('broken off');
            await c.put(FILES + f.name, new Response(new Blob(parts), { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(n) } }));
            last = null;
            break;
          } catch (e) { last = e; await new Promise(r => setTimeout(r, 800 * (go + 1))); }
        }
        if (last) throw last;
      }
      had += f.size; news(had / all);
    }
    await also;
    await c.put(`${FILES}list.json`, new Response(JSON.stringify(list)));
    this.here = true;
  }

  // ------------------------------------------------------------------ Deus's own

  work() {
    clearTimeout(this.rest);
    if (this.worker) return this.worker;
    note.set(TRYING, '1');
    const w = this.worker = LIGHT ? new Worker(new URL('./light.js', import.meta.url), { type: 'module' }) : new Worker(new URL('./voice.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => {
      if (data.ready) { note.set(TRYING); return; }
      const mine = this.waiting && this.waiting.get(data.id);
      if (!mine) return;
      this.waiting.delete(data.id);
      if (!data.reason) { this.done.set(data.id, data.sound); while (this.done.size > KEPT) this.done.delete(this.done.keys().next().value); note.set(TRYING); note.set(TOO_MUCH); }
      this.tell({ type: 'voice', id: data.id, ok: !data.reason, reason: data.reason || '', marks: [], ms: data.ms });
      this.later();
    };
    w.onerror = e => { e.preventDefault(); this.fail(e.message || 'the voice could not be started'); };
    const cores = navigator.hardwareConcurrency || 2;
    w.postMessage({ start: true, files: FILES, cache: CACHE, threads: self.crossOriginIsolated ? Math.max(1, Math.min(6, cores > 3 ? cores - 1 : cores)) : 1 });
    return w;
  }

  fail(reason) {
    console.warn('voice', reason);
    note.set(TRYING);
    if (this.worker) this.worker.terminate();
    this.worker = null;
    const all = [...(this.waiting || new Map()).keys()];
    this.waiting = new Map();
    for (const id of all) this.tell({ type: 'voice', id, ok: false, reason: `failed: ${reason}`, marks: [], ms: 0 });
  }

  /** The network leaves the memory again after a while without work. */
  later() { clearTimeout(this.rest); this.rest = setTimeout(() => { if (this.worker && !(this.waiting && this.waiting.size)) { this.worker.terminate(); this.worker = null; } }, IDLE); }

  warm() { if (desk) desk.warm(); else if (this.state === 'here') { this.work(); this.later(); } }
  /** @param sounds what to say: the sounds of it, or for a light voice {text, words} */
  say(id, voice, speed, sounds) {
    (this.waiting = this.waiting || new Map()).set(id, true);
    if (desk) return void desk.say({ id, voice, speed, sounds }).then(r => {
      if (!this.waiting.has(id)) return;
      if (r.reason === 'engine') { console.warn('voice', 'not without the browser'); desk = null; return this.say(id, voice, speed, sounds); }
      this.waiting.delete(id);
      if (r.sound) this.done.set(id, r.sound);
      this.tell({ type: 'voice', id, ok: !!r.sound, reason: r.reason || '', marks: [], ms: r.ms });
    });
    try { this.work().postMessage(LIGHT ? { id, voice, ...sounds } : { id, voice, speed, sounds }); } catch (e) { this.fail(String(e && e.message)); }
  }
  take(id) { const s = this.done.get(id); this.done.delete(id); return s; }
  hush() { this.waiting = new Map(); this.done.clear(); if (desk) desk.hush(); if (this.worker) { this.worker.postMessage({ hush: true }); this.later(); } }

  // ------------------------------------------------------------------ the device's

  async speaks(lang) { return !!window.speechSynthesis && !!await voiceFor(lang); }
}

const ODD = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;
let known = null;
const mine = (navigator.language || 'en-US').replace('_', '-'), landOf = v => v.lang.replace('_', '-'), full = v => `${v.name} ${v.voiceURI}`;
const worth = v => (/premium/i.test(full(v)) ? 40 : /enhanced|natural/i.test(full(v)) ? 30 : 0) + (landOf(v) === mine ? 12 : /^en-US/.test(landOf(v)) ? 4 : 0) + (v.default ? 6 : 0) + (v.localService ? 5 : 0) + (/^(samantha|ava|zoe|evan|daniel|allison|susan|tom)\b/i.test(v.name) ? 3 : 0) - (ODD.test(v.name) ? 100 : 0);
const voicesOf = lang => (window.speechSynthesis ? speechSynthesis.getVoices() : []).filter(v => landOf(v).toLowerCase().split('-')[0] === lang).sort((a, b) => worth(b) - worth(a));

/** What a voice of the device is called, without the maker's name and the rest that some put into it. */
export const plainName = v => v.name.replace(/^(Microsoft|Google|Apple) /, '').replace(/ Online \(Natural\)| \((Enhanced|Premium|Natural)\)/i, '').replace(/ - .*$/, '').trim();
const LANDS = { US: 'American', GB: 'British', AU: 'Australian', IE: 'Irish', ZA: 'South African', IN: 'Indian', CA: 'Canadian', NZ: 'New Zealand', SCOTLAND: 'Scottish' };
/** The device's voices for a language that are worth listening to: [{id, name, who}] */
export function deviceVoices(lang) {
  const seen = new Set(), out = [];
  for (const v of voicesOf(lang)) {
    const name = plainName(v), land = landOf(v).split('-').pop().toUpperCase();
    if (ODD.test(v.name) || seen.has(name + land)) continue;
    seen.add(name + land);
    let who = LANDS[land] || '';
    if (!who) try { who = new Intl.DisplayNames(['en'], { type: 'region' }).of(land); } catch { who = land; }
    out.push({ id: v.voiceURI, name, who: `${who}${/premium/i.test(full(v)) ? ', premium' : /enhanced/i.test(full(v)) ? ', enhanced' : ''}` });
  }
  return out.slice(0, 15);
}

/** The best voice the device has for a language, or the one that was chosen. Some browsers need a moment to say which there are. */
export async function voiceFor(lang, chosen) {
  const s = window.speechSynthesis;
  if (!s) return null;
  known = known || new Promise(done => {
    const go = () => { if (s.getVoices().length) done(); };
    s.addEventListener && s.addEventListener('voiceschanged', go);
    go(); setTimeout(done, 1800);
  });
  await known;
  const all = voicesOf(lang);
  return (chosen && all.find(v => v.voiceURI === chosen)) || all[0] || null;
}
