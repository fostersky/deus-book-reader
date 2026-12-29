import { $, el } from './util.js';
import { icon } from './ui.js';
import { settings, change } from './settings.js';
import { PAPERS, css } from './tone.js';
import { FACES } from './chapter.js';
import { SIZES } from './epubbook.js';

const sheet = $('#sheet');
let onshut = null;

function show(side, title, body, closed) {
  onshut = closed;
  sheet.className = side;
  sheet.replaceChildren(el('div.sheet-head', {}, el('h2', {}, title), el('button.quiet', { html: icon.close, 'aria-label': 'Close', onclick: hide })), body);
  sheet.hidden = false;
}
export const shown = () => !sheet.hidden;
export function hide() { if (sheet.hidden) return false; sheet.hidden = true; if (onshut) onshut(); return true; }

/** Contents: every section, with the page it starts on. */
export function contents(reader, pick) {
  const b = reader.book, { here } = reader;
  const list = el('div.scroll', {}, b.toc.length ? b.toc.map(t => {
    const n = b.tocNumber(t);
    return el(`button.entry${t === here ? '.here' : ''}`, { style: `padding-left:${1.4 + Math.min(4, t.depth) * 1.1}rem`, onclick: () => { hide(); pick(b.tocPlace(t)); } }, el('span', {}, t.label), el('span', {}, n ? String(n) : ''));
  }) : el('div.opt', {}, el('p', {}, 'This book has no table of contents. Use the slider to move through it.')));
  show('left', 'Contents', list);
  const cur = $('.here', list) || $('.entry', list);
  if (cur) { cur.scrollIntoView({ block: 'center' }); if (document.body.classList.contains('pad')) cur.focus({ preventScroll: true }); }
}

/** Paper, type and pages. Every change shows at once on the page behind. */
export function look(reader, apply) {
  const { book, shape } = reader, epub = book.kind === 'epub' && !book.fixed;
  const body = el('div.scroll');
  const pick = (items, now, set, cls = 'div.row') => el(cls, {}, items.map(([v, name, extra]) => el(`button${v === now() ? '.on' : ''}`, {
    ...extra, onclick: e => { set(v); for (const n of e.currentTarget.parentElement.children) n.classList.toggle('on', n === e.currentTarget); apply(); },
  }, name)));
  const opt = (name, control) => body.append(el('div.opt', {}, el('p', {}, name), control));

  opt('Paper', el('div.papers', {}, Object.entries(PAPERS).map(([k, p]) => el(`button${k === settings.paper ? '.on' : ''}`, {
    style: `background:${css(p.paper)};color:${css(p.ink)}`,
    onclick: e => { change({ paper: k }); for (const n of e.currentTarget.parentElement.children) n.classList.toggle('on', n === e.currentTarget); apply(); },
  }, 'Aa', el('small', {}, p.name)))));
  if (epub) {
    const say = el('span', {}, '');
    const put = d => { const n = Math.min(SIZES.length - 1, Math.max(0, settings.size[shape] + d)); change({ size: { ...settings.size, [shape]: n } }); say.textContent = `${Math.round(SIZES[n] * 100)}%`; if (d) apply(); };
    opt('Text size on this screen', el('div.size', {}, el('button', { 'aria-label': 'Smaller text', onclick: () => put(-1) }, 'A'), say, el('button', { 'aria-label': 'Larger text', onclick: () => put(1) }, 'A')));
    put(0);
    opt('Typeface', pick(Object.entries(FACES).map(([k, f]) => [k, f.name, { style: f.family ? `font-family:${f.family}` : '' }]), () => settings.font, v => change({ font: v }), 'div.faces'));
    opt('Line spacing', pick([['tight', 'Tight'], ['book', 'Book\u2019s own'], ['open', 'Open']], () => settings.line, v => change({ line: v })));
    opt('Margins', pick([['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']], () => settings.margin, v => change({ margin: v })));
  }
  opt('Pages on this screen', pick([[2, 'Two'], [1, 'One']], () => settings.pages[shape], v => change({ pages: { ...settings.pages, [shape]: v } })));
  if (book.kind === 'pdf') {
    if (book.print) opt('White margins', pick([[true, 'Trimmed'], [false, 'As printed']], () => settings.trim, v => change({ trim: v })));
    opt('First page sits on the', pick([[false, 'Right'], [true, 'Left']], () => book.startLeft, v => { book.startLeft = v; reader.rec.state = { ...(reader.rec.state || {}), startLeft: v }; reader.saveSoon(); }));
  }
  show('right', epub ? 'Text and paper' : 'Page', body);
  if (document.body.classList.contains('pad')) { const n = $('.on', body); if (n) n.focus({ preventScroll: true }); }
}
