// Puts together the edition of Deus that runs without Android: a website that can be added to a phone's Home Screen
// or installed on a computer. With --program, the same as a part of the program for computers.   node dev/site.mjs [folder] [--program]
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';

const args = process.argv.slice(2), program = args.includes('--program'); // the program has every file at hand and needs none of them kept
const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(args.find(a => !a.startsWith('--')) || path.join(root, 'out/site')), at = (...p) => path.join(out, ...p);
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, sha = b => createHash('sha1').update(b).digest('hex');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(at('app'), { recursive: true });
fs.cpSync(path.join(root, 'web'), at('app'), { recursive: true, filter: f => !/\/(lower\.(html|css)|lab\.html|js\/lower\.js|guide\.epub)$/.test(f) });
fs.cpSync(path.join(root, 'alone'), at('app/alone'), { recursive: true, filter: f => !/\/(sw|answer)\.js$/.test(f) });
for (const f of ['guide.epub', 'guide-phone.epub']) fs.renameSync(at('app/alone', f), at('app', f));
fs.mkdirSync(at('app/vendor/ort'));
for (const f of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) fs.copyFileSync(path.join(root, 'node_modules/onnxruntime-web/dist', f), at('app/vendor/ort', f));

if (!program) { // the light voices' engine
  fs.mkdirSync(at('app/vendor/phonon'));
  for (const f of ['wasm/phonon_tts.js', 'wasm/phonon_tts_simd_bg.wasm', 'LICENSE-MIT', 'LICENSE-APACHE', 'THIRD_PARTY_LICENSES.md']) fs.copyFileSync(path.join(root, 'node_modules/phonon-tts', f), at('app/vendor/phonon', path.basename(f)));
}

// the page: one folder further up, with its own way of starting, and allowed to fetch free books
let page = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
const swap = (a, b) => { if (page.split(a).length !== 2) throw new Error(`index.html: ${a}`); page = page.replace(a, b); };
swap('connect-src \'self\' blob: data:;', 'connect-src \'self\' blob: data: https://www.gutenberg.org;');
swap('img-src \'self\' blob: data:;', 'img-src \'self\' blob: data: https://www.gutenberg.org;'); // their covers
swap('<link rel="stylesheet" href="fonts/fonts.css">\n<link rel="stylesheet" href="style.css">', `<meta name="theme-color" content="#000000">
<meta name="color-scheme" content="dark">
<meta name="description" content="Read EPUB and PDF books on paper that turns. Your books stay on your own device.">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="app/alone/icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="app/alone/icon-180.png">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<meta name="apple-mobile-web-app-title" content="Deus">
<!--startup-->
<link rel="stylesheet" href="app/fonts/fonts.css">
<link rel="stylesheet" href="app/style.css">
<link rel="stylesheet" href="app/alone/alone.css">`);
swap('<script type="module" src="js/main.js"></script>', '<script type="module" src="app/alone/start.js"></script>');
if (program) fs.rmSync(at('app/alone/launch'), { recursive: true, force: true });
const shots = fs.existsSync(at('app/alone/launch')) ? fs.readdirSync(at('app/alone/launch')).filter(f => f.endsWith('.png')) : [];
page = page.replace('<!--startup-->\n', shots.map(f => { const [w, h, d] = f.match(/\d+/g).map(Number); return `<link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)" href="app/alone/launch/${f}">\n`; }).join(''));
fs.writeFileSync(at('index.html'), page);
if (!program) fs.writeFileSync(at('404.html'), '<!doctype html><meta charset="utf-8"><title>Deus Book Reader</title><meta http-equiv="refresh" content="0; url=/deus-book-reader/">');
if (!program) fs.writeFileSync(at('.nojekyll'), '');
fs.writeFileSync(at('manifest.webmanifest'), JSON.stringify({
  name: 'Deus Book Reader', short_name: 'Deus', id: './', start_url: './', scope: './', display: 'standalone', background_color: '#000000', theme_color: '#000000', categories: ['books'],
  description: 'Read EPUB and PDF books on paper that turns.',
  icons: [{ src: 'app/alone/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'app/alone/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'app/alone/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  file_handlers: [{ action: './', accept: { 'application/epub+zip': ['.epub'], 'application/pdf': ['.pdf'] } }], launch_handler: { client_mode: 'focus-existing' },
}, null, 1));

// Deus's own voices, in pieces that can be fetched one by one: in "voices" the ones for computers, in "people" the light ones for phones
const PART = 12 << 20;
for (const [is, network, to] of [['out/voice', 'deus.onnx', 'voices'], ...(program ? [] : [['out/people', 'model.gguf', 'people']])]) {
  const from = path.join(root, is);
  if (!fs.existsSync(path.join(from, network))) { console.log(`without ${to}: ${is} isn't there`); continue; }
  fs.mkdirSync(at(to));
  const model = fs.readFileSync(path.join(from, network)), list = { model: [], files: [] };
  for (let n = 0; n * PART < model.length; n++) { const b = model.subarray(n * PART, (n + 1) * PART), name = `deus-${sha(b).slice(0, 8)}.${n}.bin`; if (!program) fs.writeFileSync(at(to, name), b); list.model.push({ name, size: b.length }); }
  for (const f of fs.readdirSync(from).filter(f => /\.(bin|json)$/.test(f)).sort()) { fs.copyFileSync(path.join(from, f), at(to, f)); list.files.push({ name: f, size: fs.statSync(path.join(from, f)).size }); }
  list.files.unshift(...list.model);
  if (program) fs.copyFileSync(path.join(from, network), at(to, network)); // the pieces are cut out of it, see desk/main.mjs
  fs.writeFileSync(at(to, 'list.json'), JSON.stringify(list));
  if (to === 'people') { fs.copyFileSync(path.join(root, 'alone/SOURCES.txt'), at(to, 'SOURCES.txt')); fs.copyFileSync(path.join(root, 'node_modules/phonon-tts/LICENSE-APACHE'), at(to, 'LICENSE.txt')); }
}

// the service worker, with the name of every file and a mark that changes when the file does
const files = [];
(function walk(dir) { for (const e of fs.readdirSync(at(dir), { withFileTypes: true })) { const p = dir ? `${dir}/${e.name}` : e.name; if (e.isDirectory()) { if (!/^(voices|people)$/.test(p)) walk(p); } else if (!/^(404\.html|\.nojekyll)$/.test(p) && !/\/launch\/|\.map$|NOTICES|LICENSE|alone\/SOURCES/.test(p)) files.push([p, sha(fs.readFileSync(at(p))).slice(0, 8)]); } })('');
files.sort((a, b) => a[0] < b[0] ? -1 : 1);
const later = p => /^app\/(voice|vendor\/(ort|phonon|hyphen|pdfjs\/(cmaps|standard_fonts))|free)\//.test(p) || (/^app\/fonts\//.test(p) && !/(latin-(400|500|700)-normal|fonts\.css)/.test(p)), first = files.filter(([p]) => !later(p)), rest = files.filter(([p]) => later(p));
const mark = sha(JSON.stringify(files)).slice(0, 8), packed = await build({ entryPoints: [path.join(root, 'alone/sw.js')], bundle: true, write: false, format: 'iife', minify: true, target: 'es2022', legalComments: 'none' });
fs.writeFileSync(at('sw.js'), `self.DEUS = ${JSON.stringify({ VERSION: `${version} ${mark}`, FIRST: program ? [] : first, LATER: program ? [] : rest })};\n${packed.outputFiles[0].text}`);
const size = l => (l.reduce((n, [p]) => n + fs.statSync(at(p)).size, 0) / 1e6).toFixed(1);
console.log(`${out}: version ${version} ${mark}, ${first.length} files (${size(first)} MB) to open, ${rest.length} (${size(rest)} MB) later${['voices', 'people'].filter(f => fs.existsSync(at(f))).map(f => `, ${f}: ${(fs.readdirSync(at(f)).reduce((n, p) => n + fs.statSync(at(f, p)).size, 0) / 1e6).toFixed(1)} MB`).join('')}`);
