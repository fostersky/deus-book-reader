// The words of a PDF page in reading order. A PDF only says which letters stand where, so lines, words and
// paragraphs have to be worked out from that, and running heads and page numbers left aside.
import { hushVerses } from './verses.js';

const ENDS = /[.!?:;\u2026]["'\u201d\u2019)\]]*$/;
let pen = null;

export class PdfText {
  /** @param bible tells whether this is a book with verses */
  constructor(doc, bible = () => 0) { this.doc = doc; this.bible = bible; this.kept = new Map(); this.done = new Map(); }

  /** The lines on a page: {text, y, x, right, size, chars}, where chars[k] is the piece and letter behind the k-th character. */
  lines(p) {
    if (p < 0 || p >= this.doc.numPages) return Promise.resolve([]);
    if (!this.kept.has(p)) this.kept.set(p, this.read(p).catch(() => []));
    if (this.kept.size > 24) this.kept.delete(this.kept.keys().next().value);
    return this.kept.get(p);
  }

  async read(p) {
    const page = await this.doc.getPage(p + 1), [a, b, c, d, e, f] = page.getViewport({ scale: 1 }).transform, text = await page.getTextContent();
    const lines = [];
    let line = null, shut = true, space = false;
    for (const it of text.items) {
      if (it.str === undefined) continue;
      const [t0, t1, t2, t3, t4, t5] = it.transform;
      const x = a * t4 + c * t5 + e, y = b * t4 + d * t5 + f, dx = a * t0 + c * t1, dy = b * t0 + d * t1, size = Math.hypot(a * t2 + c * t3, b * t2 + d * t3) || it.height;
      if (!/\S/.test(it.str)) { space = true; if (it.hasEOL) shut = true; continue; }
      if (Math.abs(dy) > Math.abs(dx) * 0.2 || dx < 0) continue; // set sideways: a mark in the margin
      const goes = line && !shut && Math.abs(line.y - y) < Math.max(size, line.size) * 0.5 && x > line.right - size;
      if (!goes) { line = { text: '', chars: [], x, y, right: x, size: 0 }; lines.push(line); space = false; }
      if (line.text && !/\s$/.test(line.text) && !/^\s/.test(it.str) && (space || x - line.right > size * 0.16)) { line.text += ' '; line.chars.push(null); }
      const piece = { str: it.str, x, y, w: it.width, size, font: (text.styles[it.fontName] || {}).fontFamily || 'serif' };
      for (let i = 0; i < it.str.length; i++) {
        if (/\s/.test(it.str[i])) { if (line.text && !/\s$/.test(line.text)) { line.text += ' '; line.chars.push(null); } continue; }
        line.text += it.str[i]; line.chars.push([piece, i]);
      }
      if (size >= line.size) { line.size = size; line.y = y; }
      line.right = Math.max(line.right, x + it.width);
      space = false; shut = !!it.hasEOL;
    }
    const { width, height } = page.getViewport({ scale: 1 });
    for (const l of lines) { while (/\s$/.test(l.text)) { l.text = l.text.slice(0, -1); l.chars.pop(); } l.up = l.y / height; l.width = width; }
    return lines.filter(l => l.text);
  }

  /** Lines at the edge of a page that are not part of its text. */
  async margins(p) {
    const own = await this.lines(p), near = (await Promise.all([p - 2, p - 1, p + 1, p + 2].map(q => this.lines(q)))).flat();
    const bare = s => s.toLowerCase().replace(/[\d\s.\u2013\u2014|\-\u2022]+/g, ''), numeral = /^[\s\-\u2013\u2014|[\]().]*(\d{1,4}|[ivxlc]{1,7})[\s\-\u2013\u2014|[\]().]*$/i;
    const out = new Set();
    const edge = (list, i) => { const l = list[i]; return l.up < 0.13 ? 'top' : l.up > 0.87 ? 'foot' : ''; };
    for (const i of [0, 1, own.length - 2, own.length - 1]) {
      const l = own[i], where = l && edge(own, i);
      if (!where) continue;
      const next = where === 'top' ? own[i + 1] : own[i - 1];
      if (numeral.test(l.text) && (own.length < 3 || !next || Math.abs(next.y - l.y) > l.size * 1.2)) { out.add(l); continue; }
      const b = bare(l.text);
      if (b && near.some(m => Math.abs(m.y - l.y) < l.size && bare(m.text) === b)) out.add(l);
    }
    return out;
  }

  /** The page as paragraphs: [{text, at, head, open}]; at[k] counts letters from the start of the page, and open means that it goes on overleaf. */
  async spoken(p) {
    if (this.done.has(p)) return this.done.get(p).blocks;
    const aside = await this.margins(p), lines = (await this.lines(p)).filter(l => !aside.has(l)), chars = [], blocks = [];
    const mid = list => list.sort((a, b) => a - b)[list.length >> 1] || 0;
    const steps = [], sizes = lines.flatMap(l => new Array(Math.ceil(l.text.length / 8)).fill(l.size));
    for (let i = 1; i < lines.length; i++) if (lines[i].y > lines[i - 1].y) steps.push(lines[i].y - lines[i - 1].y);
    const step = mid(steps), usual = mid(sizes), long = lines.filter(l => l.text.length > 25), left = long.length ? mid(long.map(l => l.x)) : 0, right = long.length ? long.map(l => l.right).sort((a, b) => a - b)[Math.floor(long.length * 0.8)] : 0;
    let block = null;
    lines.forEach((l, i) => {
      const u = lines[i - 1], gap = u ? l.y - u.y : 0;
      const fresh = !block || Math.abs(l.size - u.size) > u.size * 0.14 || gap > step * 1.45 || gap < -u.size * 2 && ENDS.test(u.text) || (l.x > left + l.size * 0.7 && l.x > u.x + l.size * 0.7 && u.x < left + l.size * 0.7)
        || (u.right < right - u.size * 3 && ENDS.test(u.text)) || (u.right < right - u.size * 6 && /^["\u201c\u2018]?\p{Lu}/u.test(l.text) && Math.abs((u.x + u.right) / 2 - u.width / 2) < u.width * 0.04);
      if (fresh) { block = { text: '', at: [], head: l.size > usual * 1.15 && l.text.length < 90, open: false }; blocks.push(block); }
      let text = l.text;
      if (!fresh) {
        if (/[\p{L}][-\u2010\u00ad]$/u.test(block.text) && /^\p{Ll}/u.test(text)) { block.text = block.text.slice(0, -1); block.at.pop(); } else { block.text += ' '; block.at.push(chars.length); }
      }
      for (let k = 0; k < text.length; k++) { block.text += text[k]; block.at.push(chars.length); chars.push(l.chars[k]); }
    });
    // numbers smaller than the words they stand among may be those of verses
    for (const b of blocks) {
      const sizes = b.at.map(k => chars[k] ? chars[k][0].size : 0), most = mid(sizes.filter(Boolean));
      b.marks = [...b.text.matchAll(/\d{1,3}(?!\d)/g)].filter(m => sizes[m.index] && sizes[m.index] < most * 0.82).map(m => [m.index, m.index + m[0].length, 2]);
    }
    if (hushVerses(blocks, this.bible(), this.raised) > 4) this.raised = true;
    for (let i = blocks.length - 1; i >= 0; i--) if (!blocks[i].text) blocks.splice(i, 1);
    const end = blocks[blocks.length - 1];
    if (end && !end.head && !/[.!?\u2026]["'\u201d\u2019)\]]*$/.test(end.text)) end.open = true;
    this.done.set(p, { blocks, chars });
    if (this.done.size > 12) this.done.delete(this.done.keys().next().value);
    return blocks;
  }

  /** Where some letters of a page stand: [{x, y, w, h}], in the PDF's own units from the top left. */
  async spot(p, from, to) {
    if (!this.done.has(p)) await this.spoken(p);
    const got = this.done.get(p), out = [];
    pen = pen || document.createElement('canvas').getContext('2d');
    for (let k = from; k < Math.min(to, got.chars.length); k++) {
      const c = got.chars[k];
      if (!c) continue;
      const last = out[out.length - 1];
      if (last && last.piece === c[0] && last.b === c[1]) last.b++; else out.push({ piece: c[0], a: c[1], b: c[1] + 1 });
    }
    const rects = [];
    for (const { piece: q, a, b } of out) {
      pen.font = `100px ${q.font}`;
      const all = pen.measureText(q.str).width || 1, x = q.x + q.w * pen.measureText(q.str.slice(0, a)).width / all, w = q.w * pen.measureText(q.str.slice(a, b)).width / all;
      const last = rects[rects.length - 1], y = q.y - q.size * 0.8, h = q.size * 1.06;
      if (last && Math.abs(last.y - y) < h * 0.4 && x <= last.x + last.w + q.size * 0.4 && x >= last.x) last.w = x + w - last.x; else rects.push({ x, y, w, h });
    }
    return rects;
  }
}
