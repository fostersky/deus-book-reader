// The process that Deus's own voice runs in; see voice/ for where the network comes from.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Network, why } from './network.js';

const files = process.argv[2], cores = os.cpus().length, threads = Math.min(cores, Math.max(2, Math.min(8, Math.ceil(cores / 2)))); // most have two for each real one
let turn = 0, line = Promise.resolve();

const begin = async () => {
  const { default: ort } = await import('onnxruntime-node');
  return new Network(ort, await ort.InferenceSession.create(path.join(files, 'deus.onnx'), { executionProviders: ['cpu'], graphOptimizationLevel: 'all', intraOpNumThreads: threads, interOpNumThreads: 1, enableCpuMemArena: false, enableMemPattern: false, logSeverityLevel: 3, extra: { session: { disable_quant_qdq: '1' } } }), async name => new Uint8Array(await fs.promises.readFile(path.join(files, name))));
};
const network = begin().catch(e => { console.error(e); process.exit(3); });

process.parentPort.on('message', ({ data: job }) => {
  if (job.hush) { turn++; return; }
  const mine = turn;
  line = line.then(async () => {
    if (mine !== turn) return; // the listener has moved on to another part of the book
    const from = performance.now();
    try { const sound = await (await network).say(job); if (mine === turn) process.parentPort.postMessage({ n: job.n, sound, ms: performance.now() - from }); } catch (e) { process.parentPort.postMessage({ n: job.n, reason: why(e) }); }
  });
});
