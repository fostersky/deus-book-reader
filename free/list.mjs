// Makes the list of free books that comes with the app, web/free/list.gz, from Project Gutenberg's catalog:
//
//   node free/list.mjs [catalog.csv]
//
// The catalog is in the public domain. Project Gutenberg asks that programs use it instead of going through its
// pages. Without a file, the copy that DataHub keeps on GitHub is taken; it is brought up to date every week.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { SHELVES } from '../web/js/catalog.js';

const FROM = 'https://raw.githubusercontent.com/datasets/gutenberg-catalogue/main/data/catalogue.csv';
const text = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : await (await fetch(FROM)).text();

// What people have read most in the last thirty days: gutenberg.org/browse/scores/top, December 2026.
const TOP = `1342 11 2701 84 1661 46 100 18637 2600 1184 345 98 145 1260 174 135 55 28054 205 2680 2554 1400 1513 64317 45 36 1232 5200 37106 1399
  2641 35 74 120 7256 996 8492 768 76 10 4300 3207 6593 1727 43 829 67979 2148 16389 3300 25344 158 394 514 1259 1952 1497 236 1257 164 2160 2591
  10007 4085 6761 5197 1228 1998 34122 583 132 2147 41 110 155 204 1080 175 5230 844 16 20203 203 3296 34901 161 57333 3600 105 541 2413 18857 159
  23 4276 36034 2852 146 113 139`.trim().split(/\s+/).map(Number);

/** Rows of a CSV file, whose fields may hold commas, quotation marks and line breaks. */
function* rows(s) {
  let row = [], at = 0;
  while (at < s.length) {
    let v = '';
    if (s[at] === '"') {
      for (at++; ;) { const q = s.indexOf('"', at); v += s.slice(at, q < 0 ? s.length : q); at = q < 0 ? s.length : q + 1; if (s[at] !== '"') break; v += '"'; at++; }
    } else { let e = at; while (e < s.length && s[e] !== ',' && s[e] !== '\n' && s[e] !== '\r') e++; v = s.slice(at, e); at = e; }
    row.push(v);
    if (s[at] === ',') { at++; if (at >= s.length) row.push(''); continue; }
    while (s[at] === '\r' || s[at] === '\n') at++;
    yield row;
    row = [];
  }
}

const TITLED = /^(Saint|Sir|Lady|Pope|King|Queen|Dr\.|Mrs\.|Rev\.|Mme\.|Madame)$/, AFTER = /^(Jr\.|Sr\.|I{2,3}|IV)$/;
/** "Wells, H. G. (Herbert George), 1866-1946" is H. G. Wells. */
function person(s) {
  const parts = s.replace(/\([^)]*\)/g, '').split(/,\s+/).map(p => p.trim()).filter(p => p && !/\d/.test(p)), [last, first, ...rest] = parts;
  if (!first) return last || '';
  if (TITLED.test(first)) return `${first} ${last}`;
  if (rest.includes('Saint')) return `Saint ${last} ${first}`;
  if (/^(Emperor|Empress|King|Queen|Pope|Duke|Duchess|Prince|Princess|Earl|Count|Baron|Lord|Sultan|Czar|Bishop|Archbishop)\b/.test(first)) return last;
  if (/^\p{Ll}/u.test(first)) return `${last} ${first}`;
  const name = first.split(' ').includes(last) || first.endsWith(last) ? first : `${first} ${last}`;
  return name + (rest.find(r => AFTER.test(r)) ? ` ${rest.find(r => AFTER.test(r))}` : '');
}

/** Whoever made the book, without the translators, illustrators and the like; and the translator. */
function people(s) {
  const all = s.split(/;\s*/).filter(Boolean).map(p => { const m = /^(.*?)\s*\[([^\]]+)\]$/.exec(p); return { name: person(m ? m[1] : p), role: m ? m[2] : '' }; }).filter(p => p.name);
  const by = all.filter(p => !p.role || /^(Author|Attributed name|Dubious author|Creator|Composer)$/i.test(p.role)), or = by.length ? by : all.filter(p => /^(Editor|Compiler|Contributor)$/i.test(p.role));
  const names = [...new Set(or.map(p => p.name))];
  return { by: names.length > 3 ? `${names[0]} and others` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '', tr: (all.find(p => /^Translator$/i.test(p.role)) || {}).name || '', first: names[0] || '' };
}

const it = rows(text), head = it.next().value.map(h => h.trim().toLowerCase()), col = (...names) => head.findIndex(h => names.includes(h));
const [ID, TYPE, TITLE, LANG, BY, ABOUT, SHELF] = [col('id', 'text#'), col('type'), col('title'), col('language'), col('authors'), col('subjects'), col('bookshelves')];
if ([ID, TYPE, TITLE, LANG, BY, ABOUT, SHELF].includes(-1)) throw new Error(`these are not the columns of the catalog: ${head}`);
const books = [];
for (const r of it) {
  if (r[TYPE] !== 'Text' || !+r[ID]) continue;
  let title = r[TITLE].replace(/\s+/g, ' ').trim();
  if (!title || /^(Index of|Index for) /i.test(title) && /Project Gutenberg/i.test(title)) continue;
  title = title.replace(/\s*:\s*\$b\s*/g, ': ').replace(/\s*\$[a-z]\s*/g, ' ');
  if (title.length > 160) title = `${title.slice(0, title.lastIndexOf(' ', 155))}\u2026`;
  const about = r[ABOUT], shelf = r[SHELF];
  let bits = 0;
  SHELVES.forEach((s, i) => { if (s.on && s.on(shelf, about)) bits |= 1 << i; });
  books.push({ id: +r[ID], title, lang: r[LANG].split(/;\s*/)[0], ...people(r[BY]), bits, shelf });
}

// Which come first? There is no telling how often every single book is read, so it goes by the list above, by the
// shelves that people have put the best-known books on, and by how much else of the same writer stands there.
const rank = new Map(TOP.map((id, i) => [id, i])), fame = new Map(), works = new Map();
const best = b => (/Best Books Ever/.test(b.shelf) ? 3 : 0) + (/Harvard Classics/.test(b.shelf) ? 1.5 : 0) + (/Banned Books|Movie Books|Nobel Prizes/.test(b.shelf) ? 1 : 0) + (/Classics of Literature/.test(b.shelf) ? 2 : 0) + (/Bestsellers/.test(b.shelf) ? 0.7 : 0);
for (const b of books) { fame.set(b.first, (fame.get(b.first) || 0) + (rank.has(b.id) ? 4 : 0) + best(b) * 0.5); works.set(b.first, (works.get(b.first) || 0) + 1); }
// Writers whom readers of these shelves look for, though none of their books made that list.
for (const w of `H. P. Lovecraft|M. R. James|Algernon Blackwood|Arthur Machen|William Hope Hodgson|Ambrose Bierce|Edgar Rice Burroughs|Agatha Christie|P. G. Wodehouse|Jack London|H. Rider Haggard|Zane Grey|Max Brand|B. M. Bower|Owen Wister|Bret Harte|Andy Adams
  Philip K. Dick|Robert E. Howard|Abraham Merritt|Lord Dunsany|George MacDonald|William Morris|Beatrix Potter|E. Nesbit|A. A. Milne|Kenneth Grahame|Elizabeth Von Arnim|Georgette Heyer|Edith Wharton|Willa Cather|F. Scott Fitzgerald|Ernest Hemingway|James Joyce|Virginia Woolf|Joseph Conrad
  Thomas à Kempis|Saint Thomas Aquinas|G. K. Chesterton|Hilaire Belloc|John Henry Newman|Blaise Pascal|Saint Augustine of Hippo|Saint Teresa of Avila|Saint John of the Cross|John Bunyan|Søren Kierkegaard|René Descartes|David Hume|Immanuel Kant|Benedictus de Spinoza|Aristotle|Bertrand Russell|Arthur Schopenhauer|William James|Epictetus|Lucius Annaeus Seneca
  Marco Polo|Ernest Henry Shackleton|Ulysses S. Grant|Booker T. Washington|T. E. Lawrence|Edward Gibbon|Theodore Roosevelt|Emily Dickinson|William Blake|John Keats|Percy Bysshe Shelley|T. S. Eliot|Rainer Maria Rilke|Kahlil Gibran|Charles Baudelaire|Thomas Hardy|Leonardo da Vinci|John Ruskin|Giorgio Vasari|Albert Einstein|John Muir`.split(/[|\n]\s*/)) fame.set(w, (fame.get(w) || 0) + 4);
for (const w of ['Various', 'Anonymous', 'Unknown', '']) fame.set(w, 0);
const part = /\b(vol(ume|\.)|part|book|chapters?|index|fascicle|no\.|number|section) *([ivxlc\d]+|one|two|three|four|five)\b|\b(volume|vol\.)/i;
for (const b of books) {
  const r = rank.get(b.id), known = b.by ? Math.min(10, fame.get(b.first)) : 0;
  b.score = (r === undefined ? 0 : 40 + (100 - r) * 0.6) + best(b) * 3 + known * 1.1 + (known ? Math.log10(works.get(b.first)) : 0) + 4 * (1 - Math.log(b.id) / Math.log(90000)) - (r === undefined && part.test(b.title) ? 7 : 0) - (/[:;,]/.test(b.title) && b.title.length > 90 ? 1 : 0);
  if (r !== undefined) b.bits |= 1;
}
books.sort((a, b) => b.score - a.score || a.id - b.id);

// The same book put in twice is listed once; two translations of one book tell whose they are.
const plain = s => s.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), seen = new Set(), count = new Map(), list = [];
for (const b of books) { const k = `${plain(b.title)}|${b.by}|${b.lang}|${b.tr}`; if (seen.has(k)) continue; seen.add(k); list.push(b); const t = `${plain(b.title)}|${b.by}|${b.lang}`; count.set(t, (count.get(t) || 0) + 1); }
const lines = list.map(b => [b.id, b.lang, b.bits.toString(36), b.title, b.by, b.tr && (count.get(`${plain(b.title)}|${b.by}|${b.lang}`) > 1 || /Homer|Dante|Virgil/.test(b.by)) ? b.tr : ''].join('\t').replace(/\t+$/, ''));
const out = `${lines.join('\n')}\n`, gz = zlib.gzipSync(out, { level: 9 });
fs.mkdirSync('web/free', { recursive: true });
fs.writeFileSync('web/free/list.gz', gz);
console.log(`${list.length} books, ${(out.length / 1e6).toFixed(1)} MB, ${(gz.length / 1e6).toFixed(1)} MB packed`);
if (process.env.LOOK) SHELVES.forEach((s, i) => console.log(`${s.name} (${list.filter(b => b.bits & 1 << i && b.lang === 'en').length}):\n   ${list.filter(b => b.bits & 1 << i && b.lang === 'en').slice(0, 14).map(b => `${b.title.slice(0, 44)} / ${b.by}${b.tr ? ` (${b.tr})` : ''}`).join('\n   ')}`));
