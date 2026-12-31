// Speech with known times, to teach the ear by (voice/ear.py): the Thor's voices read sentences, and say when each sound begins.
//   node voice/ear.mjs sentences.json out/ear 130      sentences.json is a list of texts
import fs from 'node:fs';
import path from 'node:path';
import ort from 'onnxruntime-node';
const root = path.resolve(import.meta.dirname, '..');
globalThis.fetch = async u => { const b = fs.readFileSync(String(u).replace(/^.*\/app\//, `${root}/web/`)); return { ok: true, text: async () => b.toString('utf8'), json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
const { English } = await import('../web/js/say.js'), { Network } = await import('../alone/network.js'), [,, from, to, count = '130'] = process.argv;
const known = /fromEntries\('(; 1.*?)'\.split/.exec(fs.readFileSync(`${root}/web/js/voices.js`, 'utf8'))[1].replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).split(' '), ID = { ' ': 16 };
for (let i = 0; i < known.length; i += 2) ID[known[i]] = +known[i + 1];
const VOICES = Object.entries({ heart: 'us', george: 'gb', michael: 'us', emma: 'gb', bella: 'us', fable: 'gb', onyx: 'us', isabella: 'gb', sarah: 'us', puck: 'us', fenrir: 'us', nicole: 'us' }), how = { us: await English.load('us'), gb: await English.load('gb') };
const network = new Network(ort, await ort.InferenceSession.create(`${root}/out/voice/deus.onnx`, { extra: { session: { disable_quant_qdq: '1' } } }), async n => new Uint8Array(fs.readFileSync(`${root}/out/voice/${n}`)));
fs.mkdirSync(to, { recursive: true });
for (const [i, text] of JSON.parse(fs.readFileSync(from)).slice(0, +count).entries()) {
  const [voice, land] = VOICES[i % VOICES.length], signs = [], words = [];
  for (const u of how[land].say(text)) { const a = signs.length; signs.push(...[...u.say].filter(c => ID[c])); if (u.from !== undefined) words.push([u.from, u.to, a, signs.length]); }
  if (!signs.length || signs.length > 480) continue;
  const b = Buffer.from(await network.say({ voice, speed: [1, 0.9, 1.1][i % 3], sounds: signs.map(c => ID[c]).join(' ') })), n = b.readInt32LE(0);
  fs.writeFileSync(`${to}/${i}.pcm`, b.subarray(4 + n * 2));
  fs.writeFileSync(`${to}/${i}.json`, JSON.stringify({ text, signs, words, times: Array.from({ length: n }, (_, k) => b.readInt16LE(4 + k * 2)) }));
}
