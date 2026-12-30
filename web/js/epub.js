import { parseXML } from './util.js';
import { bookURL } from './where.js';

const all = (node, name) => node ? [...node.getElementsByTagNameNS('*', name)] : [];
const one = (node, name) => all(node, name)[0];
const text = n => (n ? n.textContent : '').replace(/\s+/g, ' ').trim();
const unq = s => { try { return decodeURIComponent(s); } catch { return s; } };

export function resolve(from, href) {
  const [raw, frag] = href.split('#');
  const path = unq(raw.split('?')[0]);
  if (!path) return { path: from, frag: frag ? unq(frag) : '' };
  const out = path.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const p of path.split('/')) {
    if (p === '..') out.pop();
    else if (p && p !== '.') out.push(p);
  }
  return { path: out.join('/'), frag: frag ? unq(frag) : '' };
}

const FONT_ALGS = /idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc#RC/;

/** The package side of an EPUB: what is in it, in what order, and what it is called. */
export class Epub {
  constructor(id) {
    this.id = id;
    this.base = bookURL(id, 'z/');
  }

  url(path) { return this.base + path.split('/').map(encodeURIComponent).join('/'); }

  async text(path) {
    const r = await fetch(this.url(path));
    return r.ok ? r.text() : null;
  }

  async open() {
    this.sizes = await (await fetch(bookURL(this.id, 'index'))).json();
    this.names = new Map(Object.keys(this.sizes).map(n => [n.toLowerCase(), n]));
    await this.checkLocks();
    const box = parseXML(await this.text('META-INF/container.xml') || '');
    const root = all(box, 'rootfile').map(r => r.getAttribute('full-path')).find(Boolean);
    const opfPath = this.real(unq(root || '')) || Object.keys(this.sizes).find(n => /\.opf$/i.test(n));
    const src = opfPath && await this.text(opfPath);
    if (!src) throw Object.assign(new Error('no package file'), { code: 'damaged' });
    this.opfPath = opfPath;
    const opf = this.opf = parseXML(src);

    // --- what it is
    const refines = {};
    for (const m of all(opf, 'meta')) {
      const r = m.getAttribute('refines');
      if (r) (refines[r.slice(1)] = refines[r.slice(1)] || {})[m.getAttribute('property')] = text(m);
    }
    const titles = all(opf, 'title').filter(n => text(n));
    const main = titles.find(n => (refines[n.id] || {})['title-type'] === 'main') || titles[0];
    this.title = text(main) || 'Untitled';
    const people = all(opf, 'creator');
    const isAuthor = n => {
      const role = n.getAttribute('opf:role') || (refines[n.id] || {}).role;
      return !role || role === 'aut';
    };
    this.author = (people.filter(isAuthor).length ? people.filter(isAuthor) : people).map(text).filter(Boolean).join(', ');
    this.lang = (text(one(opf, 'language')) || 'en').toLowerCase();

    // --- what is in it
    this.items = new Map();
    for (const it of all(opf, 'item')) {
      const href = it.getAttribute('href');
      if (!href) continue;
      const { path } = resolve(opfPath, href);
      this.items.set(it.getAttribute('id'), {
        id: it.getAttribute('id'), path: this.real(path) || path,
        type: it.getAttribute('media-type') || '', props: ` ${it.getAttribute('properties') || ''} `,
      });
    }
    const meta = {};
    for (const m of all(opf, 'meta')) {
      const k = m.getAttribute('property') || m.getAttribute('name');
      if (k && !m.getAttribute('refines')) meta[k] = m.getAttribute('content') || text(m);
    }
    this.fixed = meta['rendition:layout'] === 'pre-paginated' || /true/i.test(meta['fixed-layout'] || '');
    const spine = one(opf, 'spine');
    this.rtl = !!spine && spine.getAttribute('page-progression-direction') === 'rtl';
    this.spine = [];
    for (const ref of all(spine, 'itemref')) {
      const it = this.items.get(ref.getAttribute('idref'));
      if (!it || (ref.getAttribute('linear') === 'no' && !/cover/i.test(it.id + it.path))) continue;
      if (!this.real(it.path)) continue;
      this.spine.push({ ...it, size: this.sizes[it.path] || 1, svg: /^image\//.test(it.type) }); // a page may be nothing but a picture
    }
    if (!this.spine.length) {
      // a package with no reading order: fall back to every page in it, by name
      for (const n of Object.keys(this.sizes)) if (/\.x?html?$/i.test(n)) this.spine.push({ id: n, path: n, size: this.sizes[n], props: ' ' });
    }
    if (!this.spine.length) throw Object.assign(new Error('nothing to read'), { code: 'damaged' });

    await this.findCover(meta);
    await this.readContents();
    return this;
  }

  /** The name as the zip spells it, or null. */
  real(path) { return path in this.sizes ? path : this.names.get(path.toLowerCase()) || null; }

  async checkLocks() {
    if (this.real('META-INF/encryption.xml')) {
      const x = parseXML(await this.text('META-INF/encryption.xml') || '');
      for (const d of all(x, 'EncryptedData')) {
        const alg = one(d, 'EncryptionMethod')?.getAttribute('Algorithm') || '';
        const uri = one(d, 'CipherReference')?.getAttribute('URI') || '';
        if (!FONT_ALGS.test(alg) && !/\.(otf|ttf|woff2?)$/i.test(uri)) {
          throw Object.assign(new Error('copy-protected'), { code: 'drm' });
        }
      }
    }
  }

  async findCover(meta) {
    const isImg = it => it && /^image\//.test(it.type);
    let cover = [...this.items.values()].find(it => it.props.includes(' cover-image '));
    if (!isImg(cover)) cover = this.items.get(meta.cover);
    if (!isImg(cover)) cover = [...this.items.values()].find(it => isImg(it) && /cover/i.test(it.id));
    if (!isImg(cover)) cover = [...this.items.values()].find(it => isImg(it) && /(^|\/)cover[^/]*$/i.test(it.path));
    this.cover = cover ? cover.path : null;
    if (this.fixed) return;
    // Many books open with a page that holds nothing but the cover. The app draws the cover itself.
    const first = this.spine[0];
    const guide = all(this.opf, 'reference').find(r => /cover/i.test(r.getAttribute('type') || ''));
    const named = /cover|titlepage/i.test(first.id + first.path) || (guide && resolve(this.opfPath, guide.getAttribute('href') || '').path === first.path);
    if (first.svg) { this.cover = first.path; return; }
    if (!(named || first.size < 3000)) return;
    const doc = parseXML(await this.text(first.path) || '');
    const body = one(doc, 'body');
    if (!body) return;
    for (const junk of [...all(body, 'style'), ...all(body, 'script')]) junk.remove();
    const pics = [...all(body, 'img'), ...all(body, 'image')];
    if (pics.length !== 1 || text(body).length > 12) return;
    const href = pics[0].getAttribute('src') || pics[0].getAttribute('href') || pics[0].getAttributeNS('http://www.w3.org/1999/xlink', 'href');
    const path = href && this.real(resolve(first.path, href).path);
    if (!path) return;
    if (!this.cover || /cover/i.test(first.id + first.path + path) || path === this.cover) {
      this.cover = this.cover || path;
      if (this.spine.length > 1) this.spine.shift();
    }
  }

  async readContents() {
    this.toc = [];
    const index = new Map(this.spine.map((s, i) => [s.path, i]));
    const add = (label, href, from, depth) => {
      if (!label) return;
      const t = href ? resolve(from, href) : { path: '', frag: '' };
      const path = this.real(t.path) || t.path;
      let item = index.has(path) ? index.get(path) : -1;
      if (item < 0 && depth === 0 && href && /cover/i.test(path)) return;
      this.toc.push({ label, depth, item, frag: t.frag });
    };
    const nav = [...this.items.values()].find(it => it.props.includes(' nav '));
    if (nav && this.real(nav.path)) {
      const doc = parseXML(await this.text(nav.path) || '');
      const navs = all(doc, 'nav');
      const kind = n => n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || n.getAttribute('role') || '';
      const toc = navs.find(n => /\btoc\b/.test(kind(n))) || navs[0];
      const walk = (ol, depth) => {
        for (const li of [...ol.children].filter(c => c.localName === 'li')) {
          const a = [...li.children].find(c => c.localName === 'a' || c.localName === 'span') || one(li, 'a');
          if (a) add(text(a), a.getAttribute('href'), nav.path, depth);
          const sub = [...li.children].find(c => c.localName === 'ol');
          if (sub) walk(sub, depth + 1);
        }
      };
      const ol = one(toc, 'ol');
      if (ol) walk(ol, 0);
    }
    if (!this.toc.length) {
      const spine = one(this.opf, 'spine');
      const ncx = this.items.get(spine && spine.getAttribute('toc')) || [...this.items.values()].find(it => /ncx/.test(it.type));
      if (ncx && this.real(ncx.path)) {
        const doc = parseXML(await this.text(ncx.path) || '');
        const walk = (node, depth) => {
          for (const p of [...node.children].filter(c => c.localName === 'navPoint')) {
            const label = [...p.children].find(c => c.localName === 'navLabel');
            const content = [...p.children].find(c => c.localName === 'content');
            add(text(label), content && content.getAttribute('src'), ncx.path, depth);
            walk(p, depth + 1);
          }
        };
        const map = one(doc, 'navMap');
        if (map) walk(map, 0);
      }
    }
    // headings that lead nowhere borrow the target of the first entry beneath them
    for (let i = this.toc.length - 2; i >= 0; i--) {
      const t = this.toc[i], n = this.toc[i + 1];
      if (t.item < 0 && n.depth > t.depth && n.item >= 0) { t.item = n.item; t.frag = n.frag; }
    }
    this.toc = this.toc.filter(t => t.item >= 0);
  }

  itemOf(path) { return this.spine.findIndex(s => s.path === path); }
}
