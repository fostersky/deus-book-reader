// The thread Deus's own voice runs in; see voice/ for where the network comes from.
import * as ort from '../vendor/ort/ort.wasm.min.mjs';
import { Network, why } from './network.js';

let network = null, about = null, turn = 0, line = Promise.resolve();

async function file(name) {
  const c = self.caches ? await caches.open(about.cache).catch(() => null) : null, had = c && await c.match(about.files + name);
  const r = had || await fetch(about.files + name);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

async function begin() {
  const list = JSON.parse(new TextDecoder().decode(await file('list.json'))), model = new Uint8Array(list.model.reduce((n, f) => n + f.size, 0));
  let at = 0;
  for (const f of list.model) { model.set(await file(f.name), at); at += f.size; }
  ort.env.wasm.numThreads = about.threads; ort.env.wasm.proxy = false; ort.env.logLevel = 'error';
  ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href;
  return new Network(ort, await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, extra: { session: { disable_quant_qdq: '1' } } }), file);
}

self.onmessage = ({ data }) => {
  if (data.start) { about = data; line = line.then(async () => { network = await begin(); self.postMessage({ ready: true }); }).catch(e => { setTimeout(() => { throw e; }); }); return; }
  if (data.hush) { turn++; return; }
  const mine = turn;
  line = line.then(async () => {
    if (mine !== turn) return; // the listener has moved on to another part of the book
    const from = performance.now();
    try { const sound = await network.say(data); if (mine === turn) self.postMessage({ id: data.id, sound, ms: performance.now() - from }, [sound]); } catch (e) { self.postMessage({ id: data.id, reason: why(e) }); }
  });
};
