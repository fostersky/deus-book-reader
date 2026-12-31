// The thread the light voice runs in: the one for phones, which needs a seventh of the memory of the other. It is given
// text, not sounds, and says nothing about when it is at which word, so that is found out afterwards; see ear.js.
import start, { Model } from '../vendor/phonon/phonon_tts.js';
import { Ear, soundsOf } from './ear.js';

const RATE = 24000, STEP = RATE / 100, SEEDS = [4242424242424242n, 7n, 20261230n];
let model = null, about = null, ear = null, turn = 0, line = Promise.resolve();
const voices = new Map();

async function file(name) {
  const c = self.caches ? await caches.open(about.cache).catch(() => null) : null, r = c && await c.match(about.files + name) || await fetch(about.files + name);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
async function begin() {
  await start({ module_or_path: new URL('../vendor/phonon/phonon_tts_simd_bg.wasm', import.meta.url) });
  const list = JSON.parse(new TextDecoder().decode(await file('list.json'))), weights = new Uint8Array(list.model.reduce((n, f) => n + f.size, 0));
  let at = 0;
  for (const f of list.model) { weights.set(await file(f.name), at); at += f.size; }
  ear = new Ear(await (await fetch(new URL('./ear.bin', import.meta.url))).arrayBuffer());
  model = await Model.load(weights, await file('tokenizer.json'), await file('config.json'), 'q8', 'en', 'none', [], 'cpu');
}

// other messages get their turn in between, so that it can be told to stop
const door = new MessageChannel(), waiting = [];
door.port1.onmessage = () => waiting.shift()();
const breath = () => new Promise(go => { waiting.push(go); door.port2.postMessage(0); });

/** The sound of a text, or null when it isn't wanted any more. */
async function sing(said, voice, seed, mine) {
  const parts = [];
  model.start_generation(voice, said, 0.3, seed);
  try {
    while (model.next_chunk() !== undefined) {
      for (let k = 0; ; k++) {
        const p = await model.generation_step();
        if (p === undefined) break;
        parts.push(p);
        if (k % 3 === 2) { await breath(); if (mine !== turn) return null; }
      }
    }
  } finally { model.stop_generation(); }
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

/** How many words there are, where each begins and ends in hundredths of a second, and then the sound itself in 16 bits. */
async function say({ voice, text: said, words, gain = 1 }, mine) {
  if (!voices.has(voice)) voices.set(voice, model.add_voice(await file(`${voice}.bin`)));
  const want = words.map(w => ({ sounds: soundsOf(w.say), pause: w.pause })), some = want.map((w, i) => i).filter(i => want[i].sounds.length), known = some.map((i, k) => ({ sounds: want[i].sounds, pause: want.slice(k ? some[k - 1] + 1 : 0, i + 1).some(w => w.pause) }));
  const long = known.reduce((n, w) => n + w.sounds.length * 0.075 + (w.pause ? 0.2 : 0), 0.3);
  let best = null;
  for (const seed of SEEDS) { // now and then a voice like this one loses its thread, and leaves something out or babbles on; another try goes well
    const pcm = await sing(said, voices.get(voice), seed, mine);
    if (!pcm) return null;
    const at = known.length ? ear.align(pcm, known) : null, off = Math.abs(Math.log(pcm.length / RATE / long)) + (at ? 0 : 2);
    if (!best || off < best.off) best = { pcm, at, off };
    if (off < 0.8) break;
  }
  const { pcm, at } = best, n = words.length;
  if (!at) throw new Error('it said something else');
  // the silence around it goes: what belongs between two passages is decided elsewhere
  let from = Math.max(0, at[0][0] - 3), to = at[at.length - 1][1];
  while (to < at.n && at.quiet(to) > -2.6) to++;
  to = Math.min(at.n, to + 4);
  const sound = pcm.subarray(from * STEP, to * STEP), out = new ArrayBuffer(4 + n * 4 + sound.length * 2), t = new Int16Array(out, 4, n * 2), p = new Int16Array(out, 4 + n * 4);
  new DataView(out).setInt32(0, n, true);
  let last = 0;
  for (let i = 0; i < n; i++) { const k = some.indexOf(i); if (k >= 0) { t[i * 2] = at[k][0] - from; last = t[i * 2 + 1] = at[k][1] - from; } else t[i * 2] = t[i * 2 + 1] = last; }
  for (let i = 0; i < sound.length; i++) { const x = sound[i] * gain, a = Math.abs(x); p[i] = (a < 0.9 ? x : Math.sign(x) * (0.9 + 0.1 * Math.tanh((a - 0.9) * 10))) * 32767; } // rounded off where it would be too loud
  for (let i = 0, k = Math.min(120, sound.length); i < k; i++) { p[i] = p[i] * i / k; p[sound.length - 1 - i] = p[sound.length - 1 - i] * i / k; } // no click at either end
  return out;
}

const why = e => /memory|alloc|unreachable|out of bounds/i.test(String(e && e.message)) ? 'memory' : String(e && e.message || e);
self.onmessage = ({ data }) => {
  if (data.start) { about = data; line = line.then(async () => { await begin(); self.postMessage({ ready: true }); }).catch(e => { setTimeout(() => { throw e; }); }); return; }
  if (data.hush) { turn++; return; }
  const mine = turn;
  line = line.then(async () => {
    if (mine !== turn) return; // the listener has moved on to another part of the book
    const from = performance.now();
    try { const sound = await say(data, mine); if (sound && mine === turn) self.postMessage({ id: data.id, sound, ms: performance.now() - from }, [sound]); } catch (e) { self.postMessage({ id: data.id, reason: why(e) }); }
  });
};
