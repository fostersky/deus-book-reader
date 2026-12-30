import { css, rgba, mix } from './tone.js';
import { ordinal } from './util.js';

const SHY = '\u00AD';
const IDEOGRAPHS = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;
const px = s => parseFloat(s) || 0;

/**
 * Draws one page of a laid-out chapter onto a canvas.
 *
 * The browser has already done the typesetting (line breaks, floats, drop caps, tables): the chapter
 * sits in a hidden frame, one column per page. This reads back where every word, picture and rule
 * landed and draws it there, so a page becomes a sheet of paper that can bend while it turns.
 */
export class Painter {
  constructor(doc, { cw, ch, gap, stride }) {
    this.doc = doc;
    this.win = doc.defaultView;
    this.cw = cw; this.ch = ch; this.gap = gap; this.stride = stride;
    this.styles = new Map();
    this.range = doc.createRange();
    this.pictures = new Map(); // element -> prepared image for inline SVG and formulas
    this.rtl = this.win.getComputedStyle(doc.documentElement).direction === 'rtl';
  }

  /** Which page a box fell on, and where that page starts. Right-to-left chapters run leftwards. */
  col(r) { return Math.floor(((this.rtl ? this.cw - r.right : r.left) + this.gap / 2) / this.stride); }
  left(page) { return (this.rtl ? -page : page) * this.stride; }

  // ------------------------------------------------------------------ reading the layout

  /** Things that need asking before the layout is final: pseudo-elements become real ones. */
  settlePseudo() {
    const { doc, win } = this;
    const before = new Set(), after = new Set();
    this.letterEls = new Set(); this.lineEls = new Set();
    const into = { before, after, 'first-letter': this.letterEls, 'first-line': this.lineEls };
    const visit = rules => {
      for (const r of rules) {
        if (r.cssRules && !r.selectorText) { visit(r.cssRules); continue; }
        if (!r.selectorText || !/:(before|after|first-l)/.test(r.selectorText)) continue;
        for (const sel of splitSelectors(r.selectorText)) {
          const m = /^(.*?)::?(before|after|first-letter|first-line)$/.exec(sel.trim());
          if (!m) continue;
          let base = m[1].trim();
          if (!base || /[\s>+~]$/.test(m[1])) base += '*';
          try { for (const e of doc.querySelectorAll(base)) into[m[2]].add(e); } catch { /* not a selector we can ask about */ }
        }
      }
    };
    for (const s of doc.styleSheets) { try { visit(s.cssRules); } catch { /* unreadable sheet */ } }
    const copy = ['font-family', 'font-size', 'font-style', 'font-weight', 'font-variant-caps', 'letter-spacing', 'text-transform',
      'color', 'background-color', 'display', 'float', 'position', 'left', 'right', 'top', 'bottom', 'width', 'height', 'text-align', 'line-height',
      'vertical-align', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
      'border-top', 'border-right', 'border-bottom', 'border-left', 'white-space', 'text-indent', 'opacity', 'clear'];
    const made = [];
    for (const [set, where] of [[before, '::before'], [after, '::after']]) {
      for (const e of set) {
        const cs = win.getComputedStyle(e, where);
        const t = contentText(cs.content, e);
        if (t == null || cs.display === 'none') continue;
        const style = copy.map(p => `${p}:${cs.getPropertyValue(p)}!important`).join(';');
        made.push([e, where, t, style]);
      }
    }
    for (const [e, where, t, style] of made) {
      const s = doc.createElementNS('http://www.w3.org/1999/xhtml', 'span');
      s.setAttribute('style', style);
      s.setAttribute('data-deus', 'pseudo');
      s.textContent = t;
      e.setAttribute(where === '::before' ? 'data-deus-b' : 'data-deus-a', '');
      if (where === '::before') e.insertBefore(s, e.firstChild); else e.appendChild(s);
    }
  }

  /** Where every piece landed. Runs once per layout. */
  index() {
    const { doc, win, range } = this;
    this.texts = []; this.boxes = []; this.images = []; this.markers = [];
    this.styles.clear();
    const seenLetter = new Set();
    const walk = (node) => {
      for (let n = node.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) {
          if (!/\S/.test(n.data)) continue;
          range.selectNodeContents(n);
          const rs = range.getClientRects();
          if (!rs.length) continue;
          let a = Infinity, b = -Infinity;
          const f = this.col(rs[0]), l = this.col(rs[rs.length - 1]);
          a = Math.min(f, l); b = Math.max(f, l);
          this.texts.push({ node: n, a, b });
          continue;
        }
        if (n.nodeType !== 1) continue;
        const name = n.localName;
        if (name === 'script' || name === 'style' || name === 'template' || name === 'head') continue;
        const cs = win.getComputedStyle(n);
        if (cs.display === 'none') continue;
        const drawsBox = rgba(cs.backgroundColor)[3] > 0.02 || cs.backgroundImage !== 'none'
          || px(cs.borderTopWidth) || px(cs.borderBottomWidth) || px(cs.borderLeftWidth) || px(cs.borderRightWidth);
        if (drawsBox && n !== doc.body) this.boxes.push(this.readBox(n, cs));
        if (cs.display === 'list-item' && cs.listStyleType !== 'none') this.markers.push(n);
        if (name === 'img' || name === 'video' || name === 'canvas' || this.pictures.has(n)) {
          const rects = [...n.getClientRects()];
          if (rects.length) this.images.push({ el: n, cs: readImage(cs), rects });
          continue;
        }
        if (name === 'svg') {
          for (const im of n.querySelectorAll('image')) {
            const r = im.getBoundingClientRect();
            if (r.width) this.images.push({ el: im, svg: true, cs: { fit: /slice/.test(im.getAttribute('preserveAspectRatio')) ? 'cover' : 'contain', opacity: 1 }, rects: [r] });
          }
          continue;
        }
        if (this.letterEls.has(n)) seenLetter.add(n);
        walk(n);
      }
    };
    walk(doc.body);
    this.letters = new Map();
    for (const e of seenLetter) this.readFirstLetter(e);
    this.lines = new Map();
    for (const e of this.lineEls) this.readFirstLine(e);
  }

  readBox(el, cs) {
    const side = s => ({ w: px(cs[`border${s}Width`]), style: cs[`border${s}Style`], c: rgba(cs[`border${s}Color`]) });
    return {
      rects: [...el.getClientRects()], bg: rgba(cs.backgroundColor),
      image: cs.backgroundImage !== 'none' ? this.pictures.get(cs.backgroundImage) : null,
      size: cs.backgroundSize, repeat: cs.backgroundRepeat, pos: cs.backgroundPosition,
      t: side('Top'), r: side('Right'), b: side('Bottom'), l: side('Left'),
      radius: Math.min(px(cs.borderTopLeftRadius), 200), hr: el.localName === 'hr',
    };
  }

  /** Style as the text needs it. Backgrounds and fading are inherited by hand, since CSS doesn't. */
  styleOf(el) {
    let s = this.styles.get(el);
    if (s) return s;
    const up = el.parentElement && el !== this.doc.body ? this.styleOf(el.parentElement) : null;
    const cs = this.win.getComputedStyle(el);
    const own = rgba(cs.backgroundColor);
    s = this.readStyle(cs);
    s.bg = own[3] > 0.5 && el !== this.doc.body && el !== this.doc.documentElement ? own : up ? up.bg : null;
    s.opacity = (up ? up.opacity : 1) * px(cs.opacity);
    s.link = (up && up.link) || (el.localName === 'a' && el.hasAttribute('href'));
    const deco = cs.textDecorationLine || '';
    s.under = deco.includes('underline') || !!(up && up.under && cs.display !== 'inline-block');
    s.strike = deco.includes('line-through') || !!(up && up.strike);
    this.styles.set(el, s);
    return s;
  }

  readStyle(cs) {
    const caps = cs.fontVariantCaps || 'normal';
    const small = /small-caps|petite/.test(caps);
    return {
      font: `${cs.fontStyle} ${small ? 'small-caps ' : ''}${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
      size: px(cs.fontSize), allSmall: /^all-/.test(caps),
      color: rgba(cs.color), spacing: cs.letterSpacing === 'normal' ? 0 : px(cs.letterSpacing),
      rtl: cs.direction === 'rtl', transform: cs.textTransform, hidden: cs.visibility !== 'visible', under: false, strike: false, opacity: 1, bg: null,
      shadow: cs.textShadow !== 'none' ? cs.textShadow : null,
    };
  }

  readFirstLetter(el) {
    const cs = this.win.getComputedStyle(el, '::first-letter');
    const base = this.win.getComputedStyle(el);
    if (cs.fontSize === base.fontSize && cs.color === base.color && cs.fontFamily === base.fontFamily && cs.fontWeight === base.fontWeight
      && cs.fontStyle === base.fontStyle && cs.fontVariantCaps === base.fontVariantCaps && cs.textTransform === base.textTransform) return;
    const w = this.doc.createTreeWalker(el, 4);
    let n;
    while ((n = w.nextNode())) if (/\S/.test(n.data)) break;
    if (!n || this.letters.has(n)) return;
    const m = /^\s*[\p{Ps}\p{Pe}\p{Pi}\p{Pf}\p{Po}]*[^\s\p{P}]\p{M}*[\p{Ps}\p{Pe}\p{Pi}\p{Pf}\p{Po}]*/u.exec(n.data);
    if (!m) return;
    const inner = this.styleOf(n.parentElement);
    this.letters.set(n, { end: m[0].length, style: { ...this.readStyle(cs), bg: inner.bg, opacity: inner.opacity, link: inner.link } });
  }

  readFirstLine(el) {
    const cs = this.win.getComputedStyle(el, '::first-line');
    const base = this.win.getComputedStyle(el);
    if (cs.fontVariantCaps === base.fontVariantCaps && cs.textTransform === base.textTransform && cs.fontWeight === base.fontWeight
      && cs.fontStyle === base.fontStyle && cs.color === base.color && cs.fontSize === base.fontSize && cs.letterSpacing === base.letterSpacing) return;
    this.range.selectNodeContents(el);
    let rs = [...this.range.getClientRects()].filter(r => r.width > 0);
    if (!rs.length) return;
    const col = this.col(rs[0]);
    rs = rs.filter(r => this.col(r) === col);
    const usual = rs.map(r => r.height).sort((x, y) => x - y)[rs.length >> 1];
    let top = Infinity, bottom = 0;
    for (const r of rs) if (r.height < usual * 1.5 && r.top < top - 1) { top = r.top; bottom = r.bottom; } // a drop cap spans lines and says nothing about the first
    this.lines.set(el, { col, bottom: bottom - 1, style: this.readStyle(cs) });
  }

  // ------------------------------------------------------------------ drawing

  /** @param k device pixels per layout pixel; the page's text area starts at (ox, oy) in device pixels */
  paint(ctx, page, k, ox, oy, tone) {
    const x0 = this.left(page);
    this.snap = y => (Math.round(y * k + oy) - oy) / k; // baselines sit on whole pixels, which keeps small type sharp
    ctx.save();
    ctx.setTransform(k, 0, 0, k, ox - x0 * k, oy);
    ctx.beginPath();
    ctx.rect(x0 - this.gap / 2, -this.ch * 0.06, this.cw + this.gap, this.ch * 1.12);
    ctx.clip();
    for (const b of this.boxes) this.paintBox(ctx, b, page, tone, k);
    for (const im of this.images) for (const r of im.rects) if (this.col(r) === page) this.paintImage(ctx, im, r, tone);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    if ('textRendering' in ctx) ctx.textRendering = 'geometricPrecision'; // true letter spacing at any scale, as in the layout
    if ('fontKerning' in ctx) ctx.fontKerning = 'normal';
    this.set = null;
    for (const t of this.texts) if (t.a <= page && t.b >= page) this.paintText(ctx, t, page, tone);
    for (const li of this.markers) this.paintMarker(ctx, li, page, tone);
    ctx.restore();
  }

  paintBox(ctx, b, page, tone, k) {
    const n = b.rects.length;
    for (let i = 0; i < n; i++) {
      const r = b.rects[i];
      if (this.col(r) !== page || (!r.width && !r.height)) continue;
      const bg = tone.fill(b.bg);
      const round = b.radius > 0 && n === 1 && ctx.roundRect;
      if (bg) {
        ctx.fillStyle = css(bg, bg[3] ?? 1);
        ctx.beginPath();
        if (round) ctx.roundRect(r.left, r.top, r.width, r.height, Math.min(b.radius, r.width / 2, r.height / 2));
        else ctx.rect(r.left, r.top, r.width, r.height);
        ctx.fill();
      }
      if (b.image && n === 1) this.paintBackdrop(ctx, b, r, tone);
      const even = b.t.w && b.t.w === b.r.w && b.t.w === b.b.w && b.t.w === b.l.w && b.t.style === b.b.style && b.t.style === b.l.style;
      if (round && even && b.t.style !== 'none') {
        ctx.strokeStyle = css(tone.line(b.t.c), b.t.c[3]);
        ctx.lineWidth = b.t.w;
        ctx.setLineDash(dash(b.t));
        ctx.beginPath();
        ctx.roundRect(r.left + b.t.w / 2, r.top + b.t.w / 2, r.width - b.t.w, r.height - b.t.w, Math.max(0, Math.min(b.radius, r.width / 2, r.height / 2) - b.t.w / 2));
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }
      const thin = 1 / k; // never thinner than one real pixel
      if (i === 0) rule(ctx, tone, b.t, r.left, r.top + b.t.w / 2, r.right, r.top + b.t.w / 2, thin);
      if (i === n - 1 && !(b.hr && r.height <= b.t.w + 0.5)) rule(ctx, tone, b.b, r.left, r.bottom - b.b.w / 2, r.right, r.bottom - b.b.w / 2, thin);
      if (!b.hr) {
        rule(ctx, tone, b.l, r.left + b.l.w / 2, r.top, r.left + b.l.w / 2, r.bottom, thin);
        rule(ctx, tone, b.r, r.right - b.r.w / 2, r.top, r.right - b.r.w / 2, r.bottom, thin);
      }
    }
  }

  paintBackdrop(ctx, b, r, tone) {
    const im = b.image, iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    if (!iw || !ih) return;
    ctx.save();
    ctx.beginPath(); ctx.rect(r.left, r.top, r.width, r.height); ctx.clip();
    if (!tone.dark) ctx.globalCompositeOperation = 'multiply';
    const s = b.size === 'cover' ? Math.max(r.width / iw, r.height / ih) : b.size === 'contain' ? Math.min(r.width / iw, r.height / ih) : 1;
    const w = iw * s, h = ih * s;
    const [pxs, pys] = b.pos.split(' ');
    const at = (p, room) => /%$/.test(p) ? room * parseFloat(p) / 100 : px(p);
    const x = r.left + at(pxs, r.width - w), y = r.top + at(pys || '0%', r.height - h);
    if (/no-repeat/.test(b.repeat) || s !== 1) ctx.drawImage(im, x, y, w, h);
    else for (let yy = y; yy < r.bottom; yy += h) for (let xx = x; xx < r.right; xx += w) ctx.drawImage(im, xx, yy, w, h);
    ctx.restore();
  }

  paintImage(ctx, im, r, tone) {
    let src = im.svg ? this.pictures.get(im.el) : this.pictures.get(im.el) || im.el;
    if (!src) return;
    const iw = src.naturalWidth || src.videoWidth || src.width, ih = src.naturalHeight || src.videoHeight || src.height;
    if (!iw || !ih) return;
    const c = im.cs;
    const x = r.left + (c.pl || 0), y = r.top + (c.pt || 0), w = r.width - (c.pl || 0) - (c.pr || 0), h = r.height - (c.pt || 0) - (c.pb || 0);
    if (w <= 0 || h <= 0) return;
    let dw = w, dh = h;
    if (c.fit === 'contain' || c.fit === 'scale-down') { const s = Math.min(w / iw, h / ih); dw = iw * s; dh = ih * s; }
    if (c.fit === 'cover') { const s = Math.max(w / iw, h / ih); dw = iw * s; dh = ih * s; }
    const kind = tone.key === 'plain' ? '' : look(src);
    ctx.save();
    ctx.globalAlpha = c.opacity;
    if (c.fit === 'cover') { ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); }
    if (tone.dark) {
      if (kind === 'lineart') { if ('filter' in ctx) ctx.filter = 'invert(1) sepia(.35) brightness(.86)'; else src = negative(src, iw, ih); } else ctx.globalAlpha *= 0.88;
    } else if (tone.key !== 'plain') ctx.globalCompositeOperation = 'multiply'; // printed on the paper rather than pasted over it
    try { ctx.drawImage(src, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); } catch { /* a picture that would not decode */ }
    ctx.restore();
  }

  use(ctx, s, color) {
    if (this.set !== s) {
      this.set = s;
      ctx.font = s.font;
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${s.spacing}px`;
      ctx.direction = s.rtl ? 'rtl' : 'ltr';
      if (s.ascent === undefined) {
        s.ascent = Math.round(ctx.measureText('x').fontBoundingBoxAscent ?? s.size * 0.9);
      }
    }
    ctx.fillStyle = color;
    ctx.globalAlpha = s.opacity;
  }

  paintText(ctx, t, page, tone) {
    const { node } = t;
    const base = this.styleOf(node.parentElement);
    if (base.hidden || base.opacity < 0.02) return;
    const data = node.data;
    const letter = this.letters.get(node);
    const firstLine = this.lines.size ? this.lineFor(node.parentElement) : null;
    const word = /\S+/g;
    let m, run = null;
    const flush = () => { if (run) this.decorate(ctx, run, tone); run = null; };
    while ((m = word.exec(data))) {
      let i = m.index, w = m[0];
      if (letter && i < letter.end) {
        const cut = letter.end - i;
        for (const piece of this.pieces(node, i, w.slice(0, cut))) if (this.col(piece.rect) === page) this.word(ctx, piece, letter.style, tone);
        if (cut >= w.length) continue;
        i += cut; w = w.slice(cut);
      }
      for (const piece of this.pieces(node, i, w)) {
        const c = this.col(piece.rect);
        if (c !== page) continue;
        let s = base;
        if (firstLine && c === firstLine.col && piece.rect.top < firstLine.bottom) {
          s = firstLine.merged = firstLine.merged || { ...firstLine.style, bg: base.bg, opacity: base.opacity, link: base.link };
        }
        this.word(ctx, piece, s, tone);
        if (s.under || s.strike || (s.link && tone.link)) {
          if (run && Math.abs(run.y - piece.y) < 1 && run.s === s) run.x2 = piece.rect.right;
          else { flush(); run = { s, x1: piece.rect.left, x2: piece.rect.right, y: piece.y }; }
        }
      }
    }
    flush();
  }

  lineFor(el) {
    for (let e = el; e && e !== this.doc.body; e = e.parentElement) if (this.lines.has(e)) return this.lines.get(e);
    return null;
  }

  /** A word, or its parts when it breaks across two lines. */
  pieces(node, i, w) {
    const { range } = this;
    range.setStart(node, i);
    range.setEnd(node, i + w.length);
    const rs = range.getClientRects();
    if (!rs.length) return [];
    const ideographs = IDEOGRAPHS.test(w); // justified letter by letter, so drawn letter by letter
    if (rs.length === 1 && !(ideographs && w.length > 1)) return [{ text: w, rect: rs[0] }];
    const out = [];
    let cur = null;
    for (let j = 0; j < w.length;) {
      const n = w.codePointAt(j) > 0xffff ? 2 : 1;
      if (w[j] === SHY) { if (cur) cur.shy = true; j++; continue; }
      range.setStart(node, i + j);
      range.setEnd(node, i + j + n);
      // the first letter of a line also reports a box at the end of the line before it (the hyphen's)
      const boxes = range.getClientRects();
      const r = cur && cur.shy ? boxes[boxes.length - 1] : widest(boxes);
      if (r) {
        if (cur && !ideographs && Math.abs(cur.rect.top - r.top) < 2 && Math.abs(cur.rect.left - r.left) < this.cw) {
          cur.text += w.substr(j, n);
          const x = Math.min(cur.rect.left, r.left);
          cur.rect = new DOMRect(x, cur.rect.top, Math.max(cur.rect.right, r.right) - x, cur.rect.height);
          cur.shy = false;
        } else {
          if (cur && cur.shy) cur.text += '-';
          cur = { text: w.substr(j, n), rect: r };
          out.push(cur);
        }
      }
      j += n;
    }
    return out;
  }

  word(ctx, piece, s, tone) {
    let t = piece.text;
    if (t.includes(SHY)) t = t.split(SHY).join('');
    if (s.transform === 'uppercase') t = t.toUpperCase();
    else if (s.transform === 'lowercase') t = t.toLowerCase();
    else if (s.transform === 'capitalize') t = t.replace(/^(\P{L}*)(\p{L})/u, (_, a, b) => a + b.toUpperCase());
    if (s.allSmall) t = t.toLowerCase();
    if (s.hidden) return;
    const c = s.link && tone.link && isDefaultLink(s.color) ? tone.link : tone.text(s.color, s.bg && tone.fill(s.bg));
    this.use(ctx, s, css(c, s.color[3]));
    piece.y = this.snap(piece.rect.top + s.ascent);
    if (s.spacing && !('letterSpacing' in ctx)) {
      let x = piece.rect.left;
      for (const ch of t) { ctx.fillText(ch, x, piece.y); x += ctx.measureText(ch).width + s.spacing; }
    } else ctx.fillText(t, piece.rect.left, piece.y);
  }

  decorate(ctx, run, tone) {
    const { s } = run;
    const c = s.link && tone.link && isDefaultLink(s.color) ? tone.link : tone.text(s.color, s.bg && tone.fill(s.bg));
    const h = Math.max(s.size / 18, 0.6);
    ctx.globalAlpha = s.opacity * (s.link && tone.link ? 0.45 : 1);
    ctx.fillStyle = css(c, s.color[3]);
    if (s.under || (s.link && tone.link)) ctx.fillRect(run.x1, run.y + s.size * 0.11, run.x2 - run.x1, h);
    if (s.strike) ctx.fillRect(run.x1, run.y - s.size * 0.27, run.x2 - run.x1, h);
    ctx.globalAlpha = 1;
  }

  paintMarker(ctx, li, page, tone) {
    const cs = this.win.getComputedStyle(li);
    const box = li.getClientRects()[0];
    if (!box || cs.listStylePosition === 'inside') return;
    const w = this.doc.createTreeWalker(li, 4);
    let n, r = null;
    while ((n = w.nextNode())) {
      if (!/\S/.test(n.data)) continue;
      this.range.selectNodeContents(n);
      r = [...this.range.getClientRects()].find(x => x.width > 0);
      if (r) break;
    }
    if (!r || this.col(r) !== page) return;
    const s = { ...this.styleOf(li) };
    if (s.hidden) return;
    this.use(ctx, s, css(tone.text(s.color, null)));
    const inner = this.styleOf(n.parentElement);
    this.use(ctx, inner, ctx.fillStyle);
    const y = this.snap(r.top + inner.ascent);
    this.use(ctx, s, ctx.fillStyle);
    if (this.styleOf(li).rtl) return;
    const left = box.left + (this.col(r) - this.col(box)) * this.stride;
    const type = cs.listStyleType;
    if (type === 'disc' || type === 'circle' || type === 'square') {
      const a = s.ascent, d = Math.floor((a * 2 / 3 + 1) / 2), x = left - a * 2 / 3 - 8, top = y - a + 3 * (a - a * 2 / 3) / 2;
      ctx.beginPath();
      if (type === 'square') ctx.rect(x, top, d, d); else ctx.arc(x + d / 2, top + d / 2, d / 2, 0, 7);
      if (type === 'circle') { ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.stroke(); } else ctx.fill();
      return;
    }
    const quoted = /^"(.*)"$/.exec(type);
    const label = quoted ? quoted[1] : `${ordinal(numberOf(li), type)}. `;
    ctx.fillText(label, left - ctx.measureText(label).width, y);
  }

  dispose() { this.styles.clear(); this.pictures.clear(); this.texts = this.boxes = this.images = this.markers = []; }
}

// -------------------------------------------------------------------- helpers

function splitSelectors(s) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(' || s[i] === '[') depth++;
    else if (s[i] === ')' || s[i] === ']') depth--;
    else if (s[i] === ',' && !depth) { out.push(s.slice(from, i)); from = i + 1; }
  }
  out.push(s.slice(from));
  return out;
}

function contentText(c, el) {
  if (!c || c === 'none' || c === 'normal') return null;
  let out = '';
  for (const m of c.matchAll(/"((?:[^"\\]|\\.)*)"|attr\(([\w-]+)\)|open-quote|close-quote/g)) {
    if (m[1] !== undefined) out += m[1].replace(/\\([0-9a-f]{1,6}) ?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1');
    else if (m[2]) out += el.getAttribute(m[2]) || '';
    else out += m[0] === 'open-quote' ? '\u201C' : '\u201D';
  }
  return out;
}

function readImage(cs) {
  return { fit: cs.objectFit, opacity: px(cs.opacity), pl: px(cs.paddingLeft) + px(cs.borderLeftWidth), pr: px(cs.paddingRight) + px(cs.borderRightWidth),
    pt: px(cs.paddingTop) + px(cs.borderTopWidth), pb: px(cs.paddingBottom) + px(cs.borderBottomWidth) };
}

function widest(rs) {
  let best = null;
  for (const r of rs) if (!best || r.width > best.width || (r.width === best.width && r.top > best.top)) best = r;
  return best;
}

const isDefaultLink = c => c[2] > 200 && c[0] < 90 && c[1] < 60;

function dash(b) {
  return b.style === 'dashed' ? [b.w * 3, b.w * 2] : b.style === 'dotted' ? [b.w, b.w] : [];
}

function rule(ctx, tone, b, x1, y1, x2, y2, thin) {
  if (!b.w || b.style === 'none' || b.style === 'hidden' || b.c[3] < 0.02) return;
  ctx.strokeStyle = css(tone.line(b.c), b.c[3]);
  const w = Math.max(b.w, thin);
  if (b.style === 'double' && b.w >= 3) {
    const o = b.w / 3, v = x1 === x2;
    ctx.lineWidth = o;
    for (const d of [-o, o]) { ctx.beginPath(); ctx.moveTo(x1 + (v ? d : 0), y1 + (v ? 0 : d)); ctx.lineTo(x2 + (v ? d : 0), y2 + (v ? 0 : d)); ctx.stroke(); }
    return;
  }
  ctx.lineWidth = w;
  ctx.setLineDash(dash(b));
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.setLineDash([]);
}

function numberOf(li) {
  if (li.hasAttribute('value')) return parseInt(li.getAttribute('value'), 10) || 0;
  const list = li.parentElement;
  const kids = [...list.children].filter(c => c.localName === 'li');
  const back = list.hasAttribute('reversed');
  let n = list.hasAttribute('start') ? parseInt(list.getAttribute('start'), 10) : back ? kids.length : 1;
  for (const k of kids) {
    if (k.hasAttribute('value')) n = parseInt(k.getAttribute('value'), 10) || n;
    if (k === li) return n;
    n += back ? -1 : 1;
  }
  return n;
}

const looks = new WeakMap();
const negatives = new WeakMap();
/** A drawing with light and dark the other way round, for browsers that can't do that while they draw. */
function negative(src, w, h) {
  if (negatives.has(src)) return negatives.get(src);
  const s = Math.min(1, 1600 / Math.max(w, h)), c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  const all = (how, fill) => { x.globalCompositeOperation = how; if (fill) { x.fillStyle = fill; x.fillRect(0, 0, c.width, c.height); } else x.drawImage(src, 0, 0, c.width, c.height); };
  all('source-over'); all('difference', '#fff'); all('multiply', '#dbcfb4'); all('destination-in');
  negatives.set(src, c);
  return c;
}

/** 'lineart' for black-on-clear or black-on-white drawings, which a dark page has to turn round. */
export function look(img) {
  if (looks.has(img)) return looks.get(img);
  let kind = 'photo';
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 32, 32);
    const d = x.getImageData(0, 0, 32, 32).data;
    let seen = 0, ends = 0, colour = 0, dark = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 40) continue;
      seen++;
      const l = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
      if (l > 0.86 || l < 0.2) ends++;
      if (l < 0.45) dark++;
      colour += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    }
    if (seen) {
      const clear = seen < 1024 * 0.9;
      if (colour / seen < 16 && ((clear && dark / seen > 0.5) || (!clear && ends / seen > 0.72 && dark / seen < 0.5))) kind = 'lineart';
    }
  } catch { /* unreadable pixels: treat as a photograph */ }
  looks.set(img, kind);
  return kind;
}

export { mix };
