// Serves out/site the way GitHub Pages would, in a folder and with nothing but plain files.   node dev/web.mjs [port] [folder]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const port = +process.argv[2] || 8400, root = path.resolve(process.argv[3] || 'out/site'), base = '/deus-book-reader/';
const types = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', mjs: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', wasm: 'application/wasm', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', gz: 'application/gzip', epub: 'application/epub+zip' };
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname);
  if (p === '/off') { r.end('bye'); process.exit(); }
  if (!p.startsWith(base)) { r.writeHead(404); return r.end(); }
  let f = path.join(root, p.slice(base.length));
  if (f.endsWith('/') || !p.slice(base.length)) f = path.join(root, p.slice(base.length), 'index.html');
  fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end('404'); } r.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'application/octet-stream', 'cache-control': 'max-age=600', 'content-length': b.length }); r.end(q.method === 'HEAD' ? undefined : b); });
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${base}`));
