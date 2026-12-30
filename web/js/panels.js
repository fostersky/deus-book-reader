import { $, el } from './util.js';
import { icon } from './ui.js';
import { pageControls } from './pagelook.js';

const sheet = $('#sheet');
let onshut = null;

export function show(side, title, body, closed) {
  onshut = closed;
  sheet.className = side;
  sheet.parentElement.classList.toggle('looking', side === 'right'); // clears the bars away, so the whole page can be seen
  sheet.replaceChildren(el('div.sheet-head', {}, el('h2', {}, title), el('button.quiet', { html: icon.close, 'aria-label': 'Close', onclick: hide })), body);
  sheet.hidden = false;
}
export const shown = () => !sheet.hidden;
export function hide() { if (sheet.hidden) return false; sheet.hidden = true; sheet.parentElement.classList.remove('looking'); if (onshut) onshut(); return true; }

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

/** How pages look. Every change shows at once on the page behind. */
export const look = ctx => side('How pages look', draw => pageControls(ctx, draw));

/** Controls beside the page. make(draw) gives them as a list of nodes; draw() has them made afresh. */
export function side(title, make) {
  const body = el('div.scroll'), draw = () => {
    if (!body.isConnected && body.childNodes.length) return; // the sheet has been put away
    const on = body.contains(document.activeElement) ? document.activeElement : null, name = n => n.getAttribute('aria-label') || n.textContent, was = on && name(on), top = body.scrollTop;
    body.replaceChildren(...make(draw));
    body.scrollTop = top;
    if (was) { const n = [...body.querySelectorAll('button, input')].find(n => name(n) === was); if (n) n.focus({ preventScroll: true }); }
  };
  draw();
  show('right', title, body);
  if (document.body.classList.contains('pad')) { const n = $('.on', body); if (n) n.focus({ preventScroll: true }); }
}
