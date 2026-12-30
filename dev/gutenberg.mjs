// Stands in for www.gutenberg.org in tests: gutenberg.mjs <port> <folder with EPUBs>
// Numbers ending in 7 only have the older kind of EPUB, those ending in 8 none at all, those ending in 9 break off halfway,
// and 13 gets the page that asks people to come back later. Covers from number 90000 on take three seconds, and with SLOW=<ms>
// all of them take that long. The server is started with -Ddeus.gutenberg=http://127.0.0.1:<port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const [port, folder] = [+process.argv[2] || 8300, process.argv[3]];
const books = fs.readdirSync(folder).filter(f => f.endsWith('.epub')).sort(), covers = fs.existsSync('/tmp/pg/covers') ? fs.readdirSync('/tmp/pg/covers') : [];
const asked = [];
let now = 0, most = 0; // covers being fetched at the same time
http.createServer((q, r) => {
  asked.push(q.url);
  if (q.url === '/asked') return r.end(JSON.stringify(asked));
  if (q.url === '/most') return r.end(String(most));
  let m = /^\/ebooks\/(\d+)\.(epub3|epub)\.(images|noimages)$/.exec(q.url);
  if (m) {
    const id = +m[1];
    if (id === 13) { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end('<h1>Slow down</h1>'); }
    if (id % 10 === 8 || (id % 10 === 7 && m[2] === 'epub3')) { r.writeHead(404); return r.end(); }
    r.writeHead(302, { Location: `/cache/epub/${id}/pg${id}-${m[2]}.epub` });
    return r.end();
  }
  m = /^\/cache\/epub\/(\d+)\/pg\d+-epub3?\.epub$/.exec(q.url);
  if (m) {
    // a comment at the end of the archive makes every number a file of its own
    const b = fs.readFileSync(path.join(folder, books[+m[1] % books.length])), note = Buffer.from(`pg${m[1]}`), all = Buffer.concat([b, note]);
    all.writeUInt16LE(note.length, b.length - 2);
    r.writeHead(200, { 'Content-Type': 'application/epub+zip', 'Content-Length': all.length });
    let at = 0;
    const end = +m[1] % 10 === 9 ? all.length / 2 : all.length, go = () => { if (at >= end) return end < all.length ? r.destroy() : r.end(); r.write(all.subarray(at, at + (1 << 16))); at += 1 << 16; setTimeout(go, 30); };
    return go();
  }
  m = /^\/cache\/epub\/(\d+)\/pg\d+\.cover\.medium\.jpg$/.exec(q.url);
  if (m) {
    const n = +m[1], late = +process.env.SLOW || (n >= 90000 ? 3000 : 0);
    now++; most = Math.max(most, now);
    return setTimeout(() => {
      now--;
      if (!covers.length || n % 7 === 0) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'Content-Type': 'image/jpeg' }); r.end(fs.readFileSync(`/tmp/pg/covers/${covers[n % covers.length]}`));
    }, late);
  }
  r.writeHead(404); r.end();
}).listen(port, '127.0.0.1', () => console.log(`stand-in for Gutenberg on ${port}, ${books.length} books`));
