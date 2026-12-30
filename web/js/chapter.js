import { Painter } from './painter.js';
import { resolve } from './epub.js';
import { countWords, sleep } from './util.js';
import { NUMBER, kindOf, hushVerses } from './verses.js';
import { createHyphenator } from '../vendor/hyphen/hyphen.js';
import { ROOT } from './where.js';
import { native } from './native.js';

const XHTML = 'http://www.w3.org/1999/xhtml';
const SHY = '\u00AD';

export const FACES = {
  book: { name: 'Book\u2019s own', family: null },
  garamond: { name: 'Garamond', family: '"Deus Garamond"' },
  literata: { name: 'Literata', family: '"Deus Literata"' },
  alegreya: { name: 'Alegreya', family: '"Deus Alegreya"' },
  atkinson: { name: 'Atkinson', family: '"Deus Atkinson"' },
  fell: { name: 'Old Fell', family: '"Deus Fell"' },
};

let sheet = null;
async function faceRules(names) {
  sheet = sheet || (await (await fetch(`${ROOT}app/fonts/fonts.css`)).text()).replace(/url\("/g, `url("${ROOT}app/fonts/`).split('\n');
  return sheet.filter(l => names.some(n => l.includes(`font-family:${n}`))).join('\n');
}

const cutters = new Map();
const PATTERNS = ['en', 'es', 'fr', 'de', 'it', 'pt', 'pl', 'la', 'nl'];
async function cutterFor(lang) {
  const l = /^en-(gb|au|nz|ie|za)/.test(lang) ? 'en-gb' : lang.slice(0, 2);
  if (l !== 'en-gb' && !PATTERNS.includes(l)) return null;
  if (!cutters.has(l)) {
    cutters.set(l, import(`../vendor/hyphen/${l}.js`).then(m => createHyphenator(m.patterns, { hyphenChar: SHY, minWordLength: 6 })).catch(() => null));
  }
  return cutters.get(l);
}

const loaded = (node, ms = 15000) => new Promise(r => {
  const done = () => { clearTimeout(t); node.removeEventListener('load', done); node.removeEventListener('error', done); r(); };
  const t = setTimeout(done, ms);
  node.addEventListener('load', done);
  node.addEventListener('error', done);
});

const VERSE = ['verse', 'poem', 'song', 'hymn'].map(w => `[*|type~="z3998:${w}"]`).concat(['verse', 'poem', 'poetry', 'stanza', 'lyric', 'lyrics'].map(w => `[class~="${w}" i]`)).join(',');
/** Short lines broken by hand, such as verse and addresses. When one of them has to wrap, stretching it to full width looks wrong. */
function verse(e) {
  const breaks = e.getElementsByTagName('br').length;
  return (breaks > 0 && e.textContent.length / (breaks + 1) < 90) || !!e.closest(VERSE);
}

/** The element before this one in reading order, looking past plain wrappers on both sides. */
function before(e) {
  while (!e.previousElementSibling && e.parentElement && e.parentElement.localName === 'div') e = e.parentElement;
  let p = e.previousElementSibling;
  while (p && p.localName === 'div' && p.lastElementChild) p = p.lastElementChild;
  return p;
}
const APART = 'li,td,th,blockquote,figure,figcaption,caption,header,footer,nav,aside,dd';
const INDENT = '1.35em', GAP = '.75em';

const SIDES = ['margin-left', 'margin-right', 'padding-left', 'padding-right'];
/** True for text that has to wrap in the room its indents leave; centred boxes and picture frames keep theirs. */
function squeezed(e, room, size) {
  const n = e.textContent.trim().length;
  if (n * size * 0.45 <= room || (n < 300 && e.querySelector('img,svg'))) return false;
  const m = e.computedStyleMap && e.computedStyleMap();
  return !(m && ['margin-left', 'margin-right'].some(k => String(m.get(k)) === 'auto'));
}

// Not for reading out: things that aren't words, page numbers from the printed book, and what is said to be hidden.
const MUTE = new Set(['script', 'style', 'template', 'noscript', 'rt', 'rp', 'svg', 'math', 'canvas', 'video', 'audio', 'select', 'button']);
const ASIDES = '[aria-hidden="true"],[role~="doc-pagebreak"],[role~="doc-noteref"],[role~="doc-toc"],[*|type~="pagebreak"],[*|type~="noteref"],[*|type~="toc"],[*|type~="landmarks"],[*|type~="page-list"],.pg-boilerplate,#pg-header,#pg-footer,.pagenum,.pageno,.page-number,.x-ebookmaker-pageno';
/** A little number or star that leads to a note. */
function noteMark(e) {
  if (e.localName !== 'sup' && e.localName !== 'a') return false;
  const t = e.textContent.trim();
  if (!/^[\[(]?(\d{1,4}|[*\u2020\u2021\u00a7]{1,3}|[a-z])[\])]?$/i.test(t)) return false;
  if (e.localName === 'sup') return !!e.querySelector('a[href]') || !!e.closest('a[href]') || /^[\[(*\u2020\u2021]/.test(t);
  return !!e.closest('sup') || !!e.querySelector('sup') || (e.hasAttribute('href') && (/^\[.+\]$/.test(t) || /fn|noteref|footnote/i.test(e.className)));
}
const inside = a => !/^[a-z]+:/i.test(a.getAttribute('href')); // leads to another place in the book
/** Tables and lists of which nearly every row leads somewhere else: contents, pictures, an index. */
function listings(doc) {
  return new Set([...doc.querySelectorAll('table,ul,ol,dl')].filter(e => {
    const rows = [...e.querySelectorAll(e.localName === 'table' ? 'tr' : e.localName === 'dl' ? 'dt,dd' : 'li')].filter(r => /\S/.test(r.textContent));
    const led = rows.length > 4 ? rows.filter(r => [...r.querySelectorAll('a[href]')].some(a => inside(a) && !noteMark(a) && !a.closest('sup'))).length : 0;
    return led > 4 && led >= rows.length * 0.6;
  }));
}
const LISTING = /^((table of )?contents|(list of )?(illustrations|pictures|plates|maps|figures|tables))\W*$/i;

/** One file of the book, laid out into columns in a hidden frame: column n is page n. */
export class Chapter {
  /**
   * @param layout {cw, ch, font, line, lang} in layout pixels
   */
  static async load(epub, item, layout, host) {
    const c = new Chapter();
    c.epub = epub; c.item = item; c.layout = layout; c.host = host;
    c.gap = 80;
    c.stride = layout.cw + c.gap;
    if (item.svg) await c.loadPicture(); else await c.loadPage();
    return c;
  }

  makeFrame(own) {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', own ? 'allow-same-origin' : native.frame); // no scripts: a book is something to read, not to run
    f.setAttribute('tabindex', '-1');
    f.setAttribute('aria-hidden', 'true');
    f.style.cssText = `position:absolute;left:0;top:0;border:0;width:${this.layout.cw}px;height:${this.layout.ch}px`;
    this.frame = f;
    return f;
  }

  async loadPicture() {
    this.picture = new Image();
    this.picture.src = this.epub.url(this.item.path);
    await this.picture.decode().catch(() => {});
    this.pages = 1;
  }

  async loadPage() {
    const url = this.epub.url(this.item.path);
    const f = this.makeFrame();
    f.src = url;
    this.host.append(f);
    await loaded(f);
    let doc = f.contentDocument;
    const root = doc && doc.documentElement;
    if (!root || doc.querySelector('parsererror') || !/html/i.test(root.localName) || !doc.body) {
      doc = await this.loadBroken(url);
    }
    this.doc = doc;
    this.win = doc.defaultView;
    if (!doc.body) { this.pages = 0; return; }
    await this.dress();
    await this.settle();
    this.measure();
  }

  /** Markup the strict parser refused: mend the commonest slip and let the forgiving parser have it. */
  async loadBroken(url) {
    const old = this.frame;
    let t = await (await fetch(url + '?as=html')).text();
    t = t.replace(/^\s*<\?xml[^>]*\?>/, '').replace(/<(?!area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr|path|rect|circle|line|image|use|polygon|polyline|ellipse|stop)([a-z][\w:]*)((?:\s[^<>]*?)?)\/>/gi, '<$1$2></$1>');
    const base = `<base href="${new URL(url, location.href).href}">`;
    t = /<head[^>]*>/i.test(t) ? t.replace(/<head[^>]*>/i, m => m + base) : base + t;
    const f = this.makeFrame(true);
    f.srcdoc = t;
    this.host.append(f);
    await loaded(f);
    old.remove();
    return f.contentDocument;
  }

  /** Page geometry, the reader's own choices, and a little typographic care on top of the book's CSS. */
  async dress() {
    const { doc, win, layout } = this;
    const { cw, ch } = layout;
    for (const n of doc.querySelectorAll('script,iframe,object,embed,audio,meta[http-equiv]')) n.remove();
    for (const n of doc.querySelectorAll('img')) { n.loading = 'eager'; n.removeAttribute('srcset'); }
    if (layout.fixed) {
      const s = doc.createElementNS(XHTML, 'style');
      s.textContent = `html,body{margin:0;overflow:hidden!important}html{width:${cw}px;height:${ch}px}*{animation:none!important;transition:none!important}`;
      (doc.head || doc.documentElement).appendChild(s);
      return;
    }

    const face = FACES[layout.font] && FACES[layout.font].family;
    const head = doc.head || doc.documentElement.insertBefore(doc.createElementNS(XHTML, 'head'), doc.body);
    const style = (css, first) => {
      const s = doc.createElementNS(XHTML, 'style');
      s.textContent = css;
      if (first) head.insertBefore(s, head.firstChild); else head.appendChild(s);
    };
    const names = ['"Deus Garamond"'];
    if (face && !names.includes(face)) names.push(face);
    style(`${await faceRules(names)}
      :where(html){font-family:"Deus Garamond",serif;line-height:1.42}
      :where(h1,h2,h3,h4,h5,h6){line-height:1.2}`, true);

    const own = new Set();
    for (const f of doc.fonts) { const n = f.family.replace(/["']/g, ''); if (!n.startsWith('Deus ')) own.add(n.toLowerCase()); }

    // read first, write afterwards, so the browser lays the page out once and not once per element
    const lineLen = (size) => cw / (size * 0.44);
    const respace = layout.para === 'indent' || layout.para === 'space', flow = new Set();
    const edits = [];
    this.solid = [];
    const body = doc.body;
    const kids = body.getElementsByTagName('*');
    for (let i = -1; i < kids.length; i++) {
      const e = i < 0 ? body : kids[i];
      if (e.namespaceURI !== XHTML) continue;
      const cs = win.getComputedStyle(e);
      const set = [];
      const list = cs.fontFamily.split(',').map(s => s.trim().replace(/["']/g, '').toLowerCase());
      const mono = list.some(s => /mono|courier|consol|menlo/.test(s));
      if (!mono) {
        if (face) { if (list[0] !== face.replace(/"/g, '').toLowerCase()) set.push(['font-family', `${face},"Deus Garamond",serif`]); }
        else if (!own.has(list[0]) && !list[0].startsWith('deus ')) {
          if (!list.includes('sans-serif')) set.push(['font-family', '"Deus Garamond",serif']);
        }
      }
      const tag = e.localName;
      const size = parseFloat(cs.fontSize) || 16;
      if (tag === 'p' || tag === 'li' || tag === 'div' || tag === 'blockquote' || tag === 'dd') {
        const narrow = lineLen(size) < 34;
        const rag = layout.align === 'left' || (narrow && layout.align !== 'justify') || verse(e);
        if (cs.textAlign === 'justify' && rag) set.push(['text-align', 'start']);
        else if (cs.textAlign === 'start' && !rag && (tag === 'p' || tag === 'li')) set.push(['text-align', 'justify']);
      }
      // paragraphs told apart by an indent or by a gap, whichever the reader prefers; only the running text is touched
      if (respace && (tag === 'p' || (tag === 'div' && [...e.childNodes].some(n => n.nodeType === 3 && /\S/.test(n.data)))) && cs.display === 'block' && cs.float === 'none'
        && /^(start|justify|left)$/.test(cs.textAlign) && Math.abs(size / layout.em - 1) < 0.13 && parseFloat(cs.textIndent) >= 0 && /\S/.test(e.textContent) && !verse(e) && !e.closest(APART)) {
        const open = parseFloat(cs.marginTop) >= size * 1.6, shut = parseFloat(cs.marginBottom) >= size * 1.6; // a wide gap marks a change of scene, and stays
        const follows = flow.has(before(e)) && !open;
        flow.add(e);
        if (layout.para === 'indent') set.push(['text-indent', follows ? INDENT : '0'], ...(open ? [] : [['margin-top', '0']]), ...(shut ? [] : [['margin-bottom', '0']]));
        else set.push(['text-indent', '0'], ...(open ? [] : [['margin-top', '0']]), ...(shut ? [] : [['margin-bottom', GAP]]));
      }
      // indents drawn for a wide page would squeeze the words into a sliver on a small one
      if (e !== body && cs.float === 'none' && /^(block|flow-root|list-item)$/.test(cs.display)) {
        const px = SIDES.map(k => Math.max(0, parseFloat(cs.getPropertyValue(k)) || 0)), inset = px[0] + px[1] + px[2] + px[3];
        const most = cw * (cw / size < 18 ? 0.22 : 0.42);
        if (inset > most && squeezed(e, cw - inset, size)) {
          SIDES.forEach((k, j) => { if (px[j]) set.push([k, `${px[j] * most / inset}px`]); });
          const hang = parseFloat(cs.textIndent);
          if (hang < 0) set.push(['text-indent', `${hang * most / inset}px`]);
        }
      }
      if (/^(page|always|left|right|recto|verso)$/.test(cs.breakBefore)) set.push(['break-before', 'column']);
      if (/^(page|always|left|right|recto|verso)$/.test(cs.breakAfter)) set.push(['break-after', 'column']);
      if (cs.position === 'fixed' || cs.position === 'sticky') set.push(['position', 'static']);
      // boxes that scroll or clip can't be split between pages, so their overflow would be lost off the bottom
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
        set.push(['overflow', 'visible'], ['max-height', 'none']);
        if (cs.display === 'block') set.push(['display', 'flow-root']);
      }
      if (cs.display === 'inline-block' || cs.display === 'inline-flex' || cs.display === 'inline-table') this.solid.push(e);
      if (set.length) edits.push([e, set]);
    }
    for (const [e, set] of edits) for (const [p, v] of set) e.style.setProperty(p, v, 'important');

    const line = layout.line ? `body,p,li,div,section,article,blockquote,dd,dt,td,th,figcaption,aside{line-height:${layout.line}!important}` : '';
    style(`
      html{margin:0!important;padding:0!important;border:0!important;box-sizing:border-box!important;width:${cw}px!important;height:${ch}px!important;
        min-width:0!important;max-width:none!important;min-height:0!important;max-height:none!important;overflow:hidden!important;position:static!important;float:none!important;
        column-width:${cw}px!important;column-count:auto!important;column-gap:${this.gap}px!important;column-fill:auto!important;column-rule:none!important;
        writing-mode:horizontal-tb!important;background:none!important;text-size-adjust:100%!important;-webkit-text-size-adjust:100%!important;hyphens:manual!important;transform:none!important;zoom:1!important}
      html,body,body *{text-rendering:geometricPrecision!important}
      body{margin:0!important;padding:0!important;border:0!important;width:auto!important;min-width:0!important;max-width:none!important;height:auto!important;min-height:0!important;max-height:none!important;
        position:static!important;float:none!important;display:block!important;overflow:visible!important;columns:auto auto!important;background:none!important;writing-mode:horizontal-tb!important;hyphens:manual!important;transform:none!important}
      *{hyphens:manual!important;-webkit-hyphens:manual!important;animation:none!important;transition:none!important}
      p{orphans:2;widows:2}
      h1,h2,h3,h4,h5,h6{break-after:avoid;break-inside:avoid}
      img,svg,video,canvas{max-width:100%!important;max-height:${ch}px!important;break-inside:avoid}
      img{object-fit:contain}
      figure,tr{break-inside:avoid}
      table{max-width:100%!important}
      pre,code{white-space:pre-wrap!important;overflow-wrap:anywhere}
      a,p,li,td,span{overflow-wrap:break-word}
      [data-deus-tight],[data-deus-tight] *{overflow-wrap:anywhere!important;white-space:normal!important;min-width:0!important}
      [data-deus-tight] :is(td,th){width:auto!important;padding-left:.25em!important;padding-right:.25em!important}
      ${line}
      [data-deus-b]::before,[data-deus-a]::after{content:none!important;display:none!important}`);

    await this.hyphenate();
  }

  /** Soft hyphens from the TeX patterns, so narrow justified pages keep even word spacing. */
  async hyphenate() {
    const { doc } = this;
    const root = doc.documentElement;
    const lang = (root.getAttribute('lang') || root.getAttribute('xml:lang') || doc.body.getAttribute('lang') || doc.body.getAttribute('xml:lang') || this.epub.lang || 'en').toLowerCase();
    const cut = await cutterFor(lang);
    if (!cut) return;
    const foreign = new Set(doc.body.querySelectorAll('[lang],[*|lang]'));
    const w = doc.createTreeWalker(doc.body, 5, n => {
      if (n.nodeType === 3) return 1;
      if (/^(h[1-6]|pre|code|kbd|samp|tt|svg|math|a|style|title|script)$/.test(n.localName)) return 2;
      if (foreign.has(n)) {
        const l = (n.getAttribute('lang') || n.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'lang') || '').toLowerCase();
        if (l && l.slice(0, 2) !== lang.slice(0, 2)) return 2;
      }
      return 3;
    });
    const jobs = [];
    let n;
    while ((n = w.nextNode())) if (n.data.length > 24 || (n.previousSibling || n.nextSibling)) jobs.push(n);
    for (const t of jobs) {
      if (t.data.includes(SHY)) continue;
      const h = cut(t.data);
      if (h !== t.data) t.data = h;
    }
  }

  /** Waits for the typefaces and pictures, since both decide where lines break. */
  async settle() {
    const { doc } = this;
    void doc.body.offsetHeight;
    const pics = [...doc.images];
    const inner = [...doc.querySelectorAll('svg image')];
    this.painter = new Painter(doc, { cw: this.layout.cw, ch: this.layout.ch, gap: this.gap, stride: this.stride });
    const P = this.painter.pictures;
    const jobs = pics.map(i => i.decode ? i.decode().catch(() => {}) : null);
    for (const im of inner) {
      const href = im.getAttribute('href') || im.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
      if (!href) continue;
      const p = new Image();
      p.src = /^data:/.test(href) ? href : this.epub.url(resolve(this.item.path, href).path);
      jobs.push(p.decode().then(() => P.set(im, p)).catch(() => {}));
    }
    for (const node of doc.querySelectorAll('svg,math')) {
      if (node.parentElement.closest('svg,math') || node.querySelector('image')) continue;
      jobs.push(snapshot(node, this.win).then(p => p && P.set(node, p)).catch(() => {}));
    }
    this.painter.settlePseudo();
    jobs.push(doc.fonts.ready, doc.fonts.load('12px "Deus Garamond"'), doc.fonts.load('italic 12px "Deus Garamond"')); // the last two set the running heads
    await Promise.race([Promise.all(jobs), sleep(8000)]);
    void doc.body.offsetHeight;
    if (doc.fonts.status === 'loading') await Promise.race([doc.fonts.ready, sleep(4000)]);
    // the same goes for whole passages wrapped in an inline block
    const tall = (this.solid || []).filter(e => e.getBoundingClientRect().height > this.layout.ch * 0.8 && /\S/.test(e.textContent));
    for (const e of tall) e.style.setProperty('display', 'block', 'important');
    // tables wider than the page are set smaller, and only then allowed to break words
    const { cw } = this.layout;
    const across = t => Math.max(0, ...[...t.getClientRects()].map(r => r.width)); // piece by piece: a table may run on over several pages
    for (const t of doc.querySelectorAll('table')) {
      const w = across(t);
      if (w <= cw + 2) continue;
      t.style.setProperty('font-size', `${parseFloat(this.win.getComputedStyle(t).fontSize) * Math.max(0.7, cw / w * 0.97)}px`, 'important');
      if (across(t) > cw + 2) t.setAttribute('data-deus-tight', '');
    }
  }

  measure() {
    const { doc } = this;
    const wide = doc.documentElement.scrollWidth;
    this.pages = this.layout.fixed ? 1 : Math.max(1, Math.round((wide + this.gap) / this.stride));
    const empty = !/\S/.test(doc.body.textContent) && !doc.querySelector('img,svg,video,canvas,hr,math');
    if (empty && !this.layout.fixed) this.pages = 0;
    this.indexed = false;
    this.map = this.said = null;
  }

  ready() {
    if (!this.indexed && this.painter) { this.painter.index(); this.indexed = true; }
  }

  // ------------------------------------------------------------------ places in the text

  colOf(r) { return Math.max(0, Math.min(this.pages - 1, this.painter.col(r))); }

  /** Text nodes with running character counts; soft hyphens don't count, so places survive any change of size. */
  textMap() {
    if (this.map) return this.map;
    const w = this.doc.createTreeWalker(this.doc.body, 4);
    const map = [];
    let at = 0, n;
    while ((n = w.nextNode())) {
      if (!/\S/.test(n.data)) continue;
      const len = n.data.includes(SHY) ? n.data.split(SHY).join('').length : n.data.length;
      map.push({ node: n, at, len });
      at += len;
    }
    this.length = at;
    return (this.map = map);
  }

  rectAt(node, i) {
    const r = this.doc.createRange();
    r.setStart(node, i);
    r.setEnd(node, Math.min(node.data.length, i + 1));
    return r.getClientRects()[0] || null;
  }

  pageAt(offset) {
    if (!this.doc || this.pages < 2) return 0;
    const map = this.textMap();
    let lo = 0, hi = map.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (map[m].at <= offset) lo = m; else hi = m - 1; }
    const t = map[lo];
    if (!t) return 0;
    let left = offset - t.at;
    const d = t.node.data;
    let i = 0;
    for (; i < d.length - 1 && (left > 0 || d[i] === SHY || /\s/.test(d[i])); i++) if (d[i] !== SHY) left--;
    for (; i < d.length; i++) { const r = this.rectAt(t.node, i); if (r && r.height) return this.colOf(r); }
    return 0;
  }

  offsetAt(page) {
    if (!this.doc || page <= 0) return 0;
    const map = this.textMap();
    const range = this.doc.createRange();
    for (const t of map) {
      range.selectNodeContents(t.node);
      const rs = range.getClientRects();
      if (!rs.length || this.colOf(rs[rs.length - 1]) < page) continue;
      const d = t.node.data;
      const words = [...d.matchAll(/\S+/g)].map(m => m.index);
      let lo = 0, hi = words.length - 1;
      const colAt = i => { const r = this.rectAt(t.node, words[i]); return r ? this.colOf(r) : 0; };
      while (lo < hi) { const m = (lo + hi) >> 1; if (colAt(m) >= page) hi = m; else lo = m + 1; }
      return t.at + d.slice(0, words[lo] || 0).split(SHY).join('').length;
    }
    return this.length || 0;
  }

  /** Words on an ordinary page: the count over all pages but the first and the last, which are seldom full. */
  wordsAPage() {
    if (!this.doc || this.pages < 3) return 0;
    const a = this.offsetAt(1), b = this.offsetAt(this.pages - 1);
    let n = 0;
    for (const t of this.textMap()) {
      if (t.at + t.len <= a || t.at >= b) continue;
      const d = t.node.data.split(SHY).join('');
      n += countWords(d.slice(Math.max(0, a - t.at), b - t.at)).words;
    }
    return n / (this.pages - 2);
  }

  pageOfId(id) {
    if (!id || !this.doc) return 0;
    const e = this.doc.getElementById(id) || this.doc.querySelector(`[name="${CSS.escape(id)}"]`);
    if (!e) return 0;
    let r = e.getClientRects()[0];
    if (!r || (!r.width && !r.height)) {
      this.range = this.range || this.doc.createRange();
      let n = e;
      for (let i = 0; i < 6 && n && (!r || (!r.width && !r.height)); i++) {
        n = n.nextElementSibling || n.parentElement;
        r = n && n.getClientRects()[0];
      }
    }
    return r ? this.colOf(r) : 0;
  }

  /** What was tapped, in layout pixels from the top left of the page's text area. */
  linkAt(page, x, y, slop) {
    if (!this.doc) return null;
    let best = null, near = slop;
    const X = x + this.painter.left(page);
    for (const a of this.doc.querySelectorAll('a[href]')) {
      for (const r of a.getClientRects()) {
        const dx = Math.max(r.left - X, 0, X - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
        const d = Math.hypot(dx, dy);
        if (d < near) { near = d; best = a; }
      }
    }
    return best ? best.getAttribute('href') : null;
  }

  // ------------------------------------------------------------------ reading aloud

  /**
   * The text as somebody would read it out, paragraph by paragraph: [{text, at, head}]. at[k] is the place in the
   * chapter of the k-th character of text. Page numbers, note marks, verse numbers and whatever is hidden are left out.
   */
  spoken() {
    if (!this.doc) return [];
    if (this.said) return this.said;
    const { doc, win } = this, map = new Map(this.textMap().map(t => [t.node, t.at])), out = [], shown = new Map();
    const inline = e => {
      if (!shown.has(e)) { const cs = win.getComputedStyle(e); shown.set(e, cs.display === 'none' || cs.visibility === 'hidden' ? 0 : /^(inline|contents|ruby)/.test(cs.display) ? 1 : 2); }
      return shown.get(e);
    };
    let block = null, last = null;
    const lists = listings(doc), left = n => { if (lists.has(n) && out.length) out[out.length - 1].before = true; return 2; };
    const w = doc.createTreeWalker(doc.body, 5, n => n.nodeType === 3 ? 1 : lists.has(n) ? left(n) : MUTE.has(n.localName) || n.matches(ASIDES) || !inline(n) || noteMark(n) ? 2 : 1);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.nodeType === 1) { if (n.localName === 'br') last = last && ' '; else if (inline(n) === 2) block = null; continue; }
      let e = n.parentElement;
      while (e !== doc.body && inline(e) === 1) e = e.parentElement;
      if (!block || block.e !== e) {
        if (!/\S/.test(n.data)) continue;
        block = { e, text: '', at: [], linked: 0, head: /^h[1-6]$/.test(e.localName) || !!e.closest('h1,h2,h3,h4,h5,h6,hgroup') };
        out.push(block);
        last = null;
      }
      let at = map.get(n);
      if (at === undefined) { last = last && ' '; continue; } // nothing but space
      const link = n.parentElement.closest('a[href]'), had = block.text.length, number = NUMBER.test(n.data) ? kindOf(n, e, win) : -1;
      for (const c of n.data) {
        if (c === SHY) continue;
        const step = c.length;
        if (/\s/.test(c)) last = last && ' '; else if (!/[\u200b-\u200d\u2060\ufeff]/.test(c)) {
          if (last === ' ') { block.text += ' '; block.at.push(at); }
          block.text += c;
          for (let k = 0; k < step; k++) block.at.push(at + k);
          last = c;
        }
        at += step;
      }
      if (link && inside(link)) block.linked += block.text.length - had;
      if (number >= 0) (block.marks = block.marks || []).push([had + (block.text[had] === ' ' ? 1 : 0), block.text.length, number]);
    }
    if (hushVerses(out, this.epub.bible, this.epub.raised) > 4) this.epub.raised = true;
    // a run of lines that are nothing but links is a table of contents: to look at, not to listen to
    const listed = b => b.linked > b.text.length * 0.6, contents = out.filter(listed).length > 4, words = out.filter(b => /[\p{L}\p{N}]/u.test(b.text));
    // and neither is the heading over one
    const mute = (b, i) => (contents && listed(b)) || (LISTING.test(b.text) && (b.before || (contents && words[i + 1] && listed(words[i + 1]))));
    return (this.said = words.filter((b, i) => !mute(b, i)).map(({ text, at, head }) => ({ text, at, head })));
  }

  /** Where the text between two places in the chapter stands: [{page, x, y, w, h}], in layout pixels from the top left of the page's text. */
  spot(from, to) {
    if (!this.doc) return [];
    const map = this.textMap(), out = [];
    let lo = 0, hi = map.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (map[m].at <= from) lo = m; else hi = m - 1; }
    const range = this.doc.createRange();
    for (let k = lo; k < map.length && map[k].at < to; k++) {
      const t = map[k], d = t.node.data, index = o => { let i = 0; for (let n = o - t.at; i < d.length && (n > 0 || d[i] === SHY); i++) if (d[i] !== SHY) n--; return i; };
      const a = index(Math.max(from, t.at)), b = to >= t.at + t.len ? d.length : index(to);
      if (b <= a) continue;
      range.setStart(t.node, a); range.setEnd(t.node, b);
      for (const r of range.getClientRects()) {
        if (r.width < 0.5 || !r.height) continue;
        const page = this.colOf(r), x = r.left - this.painter.left(page), last = out[out.length - 1];
        if (x < -this.layout.cw || x > this.layout.cw * 1.5) continue; // moved out of sight by the book
        if (last && last.page === page && Math.abs(last.y - r.top) < r.height * 0.4 && x <= last.x + last.w + 1.5 && x >= last.x) { last.w = Math.max(last.w, x + r.width - last.x); continue; } // the same line goes on
        out.push({ page, x, y: r.top, w: r.width, h: r.height });
      }
    }
    return out;
  }

  /** The place in the chapter of the word under a finger, or -1. */
  wordAt(page, x, y) {
    if (!this.doc) return -1;
    const near = r => r && r.left - 3 <= x + this.painter.left(page) && r.right + 3 >= x + this.painter.left(page) && r.top - 4 <= y && r.bottom + 4 >= y;
    for (const b of this.spoken()) {
      // paragraphs that don't touch the spot are ruled out by their first and last line
      const box = this.spot(b.at[0], b.at[b.at.length - 1] + 1).filter(r => r.page === page);
      if (!box.length || y < box[0].y - 4 || y > box[box.length - 1].y + box[box.length - 1].h + 4) continue;
      for (const m of b.text.matchAll(/\S+/g)) {
        const from = b.at[m.index], to = b.at[m.index + m[0].length - 1] + 1;
        if (this.spot(from, to).some(r => r.page === page && near({ left: r.x + this.painter.left(page), right: r.x + r.w + this.painter.left(page), top: r.y, bottom: r.y + r.h }))) return from;
      }
    }
    return -1;
  }

  // ------------------------------------------------------------------ drawing

  canvas(w, h) {
    const c = this.doc ? this.doc.createElementNS(XHTML, 'canvas') : document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  /** Draws a page over whatever is already on ctx (the paper). ctx must come from this.canvas(), for the fonts. */
  paint(ctx, page, k, ox, oy, tone) {
    if (this.picture) {
      const { cw, ch } = this.layout, p = this.picture;
      const iw = p.naturalWidth || cw, ih = p.naturalHeight || ch, s = Math.min(cw / iw, ch / ih) * k;
      ctx.save();
      if (!tone.dark) ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(p, ox + (cw * k - iw * s) / 2, oy + (ch * k - ih * s) / 2, iw * s, ih * s);
      ctx.restore();
      return;
    }
    this.ready();
    this.painter.paint(ctx, page, k, ox, oy, tone);
  }

  destroy() {
    if (this.painter) this.painter.dispose();
    if (this.frame) this.frame.remove();
    this.frame = this.doc = this.win = this.painter = this.map = this.said = null;
    this.gone = true;
  }
}

/** Inline drawings and formulas are self-contained, so the browser can hand them over as pictures. */
async function snapshot(node, win) {
  const r = node.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const scale = 3;
  const copy = node.cloneNode(true);
  const cs = win.getComputedStyle(node);
  const junk = n => { for (const a of [...n.attributes]) if (/^on|:/.test(a.name) && !/^xlink:href$|^xml/.test(a.name)) n.removeAttribute(a.name); for (const c of n.children) junk(c); };
  junk(copy);
  let xml;
  if (node.localName === 'svg') {
    copy.setAttribute('width', r.width * scale);
    copy.setAttribute('height', r.height * scale);
    if (!copy.hasAttribute('viewBox')) copy.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
    copy.style.color = cs.color;
    copy.style.fill = cs.fill;
    xml = new XMLSerializer().serializeToString(copy);
  } else {
    copy.style.display = 'block math';
    copy.style.margin = '0';
    const inner = new XMLSerializer().serializeToString(copy);
    xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${r.width * scale}" height="${r.height * scale}" viewBox="0 0 ${r.width} ${r.height}"><foreignObject width="100%" height="100%"><div xmlns="${XHTML}" style="font-size:${cs.fontSize};color:${cs.color};line-height:1;white-space:nowrap">${inner}</div></foreignObject></svg>`;
  }
  const p = new Image();
  p.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  await p.decode();
  return p;
}
