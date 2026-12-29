// The controls for how pages look. The reading menu and the Settings screen both use them.
import { el, clamp } from './util.js';
import { icon } from './ui.js';
import { PAGE, lookOf, changeLook, hasOwn, setOwn } from './settings.js';
import { PAPERS, css } from './tone.js';
import { FACES } from './chapter.js';
import { forShape } from './reader.js';

/**
 * What the controls work on:
 *   rec, shape    the book as the shelf knows it at that moment, and the kind of screen
 *   book          the open EPUB or PDF
 *   room(two)     the space a page has on this screen, with one or two of them side by side
 *   apply()       shows the change
 */

const neat = n => n < 200 ? Math.max(5, Math.round(n / 5) * 5) : Math.round(n / 10) * 10;
const flows = ctx => ctx.book.kind === 'epub' && !ctx.book.fixed;

/** Words on a page as the settings stand, and the least and most this screen allows. */
function reach(ctx) {
  const look = lookOf(ctx.rec), set = forShape(look, ctx.shape);
  return ctx.book.reach(ctx.room(set.pages === 2), set);
}

function setWords(ctx, n) { changeLook(ctx.rec, { words: { ...lookOf(ctx.rec).words, [ctx.shape]: n } }); }

/** One step towards more words (1) or bigger letters (-1). Returns the new number. */
export function stepWords(ctx, dir) {
  const { now, least, most } = reach(ctx), from = neat(now);
  let n = neat(from * (dir > 0 ? 1.1 : 1 / 1.1));
  if (n === from) n += dir * 5;
  n = clamp(n, Math.ceil(least / 5) * 5, Math.floor(most / 5) * 5);
  setWords(ctx, n);
  return n;
}

/** Any other change leaves the letters the size they are, so the number of words has to follow. */
function changeRest(ctx, patch) {
  const { rec, shape, book } = ctx, chosen = lookOf(rec).words[shape];
  const size = chosen && flows(ctx) ? book.scaleOf(ctx.room(lookOf(rec).pages[shape] === 2), forShape(lookOf(rec), shape)) : 0;
  changeLook(rec, patch);
  if (size) { const look = lookOf(rec); setWords(ctx, Math.round(book.wordsAt(size, ctx.room(look.pages[shape] === 2), forShape(look, shape)))); }
}

export const opt = (name, ...control) => el('div.opt', {}, el('p', {}, name), ...control);

/** Buttons of which one is on. */
export function choice(items, now, set, cls = 'div.row') {
  return el(cls, {}, items.map(([v, name, extra]) => el(`button${v === now ? '.on' : ''}`, {
    ...extra, 'aria-pressed': String(v === now),
    onclick: e => { for (const n of e.currentTarget.parentElement.children) { const on = n === e.currentTarget; n.classList.toggle('on', on); n.setAttribute('aria-pressed', String(on)); } set(v); },
  }, name)));
}

function wordsControl(ctx) {
  const { signs } = ctx.book.body, num = el('b', {}, ''), bar = el('input', { type: 'range', min: 0, max: 1000, step: 1, 'aria-label': 'Words on a page' });
  let r, soon = 0;
  const show = n => { num.textContent = `About ${neat(n)}`; };
  const read = () => { r = reach(ctx); const v = clamp(Math.log(r.now / r.least) / Math.log(r.most / r.least), 0, 1); bar.value = Math.round(v * 1000); bar.style.setProperty('--fill', `${v * 100}%`); show(r.now); };
  const go = () => { clearTimeout(soon); soon = 0; ctx.apply(); };
  bar.oninput = () => {
    const v = bar.value / 1000, n = neat(r.least * Math.pow(r.most / r.least, v));
    bar.style.setProperty('--fill', `${v * 100}%`);
    show(n);
    if (n === lookOf(ctx.rec).words[ctx.shape]) return;
    setWords(ctx, n);
    clearTimeout(soon); soon = setTimeout(go, 160); // the page follows as soon as the finger slows down
  };
  bar.onchange = () => { if (soon) go(); };
  // with the buttons, a press is a step worth seeing
  bar.nudge = dir => { stepWords(ctx, dir); read(); clearTimeout(soon); soon = setTimeout(go, 160); };
  const end = (dir, name, cls) => el(`button.${cls}`, { 'aria-label': name, onclick: () => { stepWords(ctx, dir); read(); go(); } }, 'A');
  read();
  const node = el('div.opt.words', {}, el('p', {}, signs ? 'Characters on a page' : 'Words on a page', num),
    el('div.scale', {}, end(-1, signs ? 'Fewer characters, larger' : 'Fewer words, larger letters', 'big'), bar, end(1, signs ? 'More characters, smaller' : 'More words, smaller letters', 'small')));
  return { node, read };
}

/** @returns the controls, as a list of nodes. again() is called when all of them have to be drawn afresh. */
export function pageControls(ctx, again) {
  const { shape, book } = ctx, look = lookOf(ctx.rec), text = flows(ctx), out = [];
  let words = null;
  const set = patch => { changeRest(ctx, patch); if (words) words.read(); ctx.apply(); };
  const one = (key, items, name, cls) => opt(name, choice(items, look[key], v => set({ [key]: v }), cls));

  out.push(opt('Use this look for', choice([[false, 'All books'], [true, 'Only this book']], hasOwn(ctx.rec), v => { setOwn(ctx.rec, v); ctx.apply(); again(); })));
  if (text) { words = wordsControl(ctx); out.push(words.node); }
  out.push(opt('Paper', choice(Object.entries(PAPERS).map(([k, p]) => [k, ['Aa', el('small', {}, p.name)], { style: `background:${css(p.paper)};color:${css(p.ink)}` }]), look.paper, v => set({ paper: v }), 'div.papers')));
  if (text) {
    out.push(one('font', Object.entries(FACES).map(([k, f]) => [k, f.name, { style: f.family ? `font-family:${f.family}` : '' }]), 'Typeface', 'div.faces'));
    out.push(one('line', [['tight', 'Tight'], ['book', 'Book\u2019s own'], ['open', 'Open'], ['wide', 'Wide']], 'Line spacing'));
    out.push(one('margin', [['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']], 'Margins'));
    out.push(one('align', [['auto', 'Automatic'], ['justify', 'Justified'], ['left', 'Left']], 'Alignment'));
    out.push(one('para', [['book', 'Book\u2019s own'], ['indent', 'Indented'], ['space', 'Spaced out']], 'Paragraphs'));
    const tick = (key, name) => {
      const b = el('button', { onclick: () => { const on = !lookOf(ctx.rec)[key]; draw(on); set({ [key]: on }); } });
      const draw = on => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.replaceChildren(on ? el('i', { html: icon.tick }) : '', name); };
      draw(look[key]);
      return b;
    };
    out.push(opt('Printed around the text', el('div.row', {}, tick('heads', 'Chapter name'), tick('nums', 'Page number'))));
  }
  out.push(opt('Pages on this screen', choice([[2, 'Two'], [1, 'One']], look.pages[shape], v => set({ pages: { ...lookOf(ctx.rec).pages, [shape]: v } }))));
  if (book.kind === 'pdf') {
    if (book.print) out.push(one('trim', [[true, 'Trimmed'], [false, 'As printed']], 'White margins'));
    out.push(opt('First page sits on the', choice([[false, 'Right'], [true, 'Left']], book.startLeft, v => { book.startLeft = v; ctx.startLeft(v); ctx.apply(); })));
  }
  if (!text) out.push(el('div.opt', {}, el('p.note', {}, `The words on ${book.kind === 'pdf' ? 'a PDF\u2019s' : 'this book\u2019s'} pages are fixed in place. To see them larger, show one page at a time, or tap a page twice while reading.`)));
  out.push(el('div.opt', {}, el('button.line', { onclick: () => { changeLook(ctx.rec, structuredClone(PAGE)); ctx.apply(); again(); } }, 'Back to the standard page')));
  return out;
}
