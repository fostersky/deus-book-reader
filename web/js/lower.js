// The page on the bottom screen. It only shows what the app on the top screen tells it to.
import { $, el, clamp } from './util.js';
import { icon } from './icons.js';

const N = window.DeusLower || null;
const tab = !N && 'BroadcastChannel' in window ? new BroadcastChannel('deus') : null;
const tell = o => { const t = JSON.stringify({ type: 'lower', ...o }); if (N) N.tell(t); else if (tab) tab.postMessage({ tell: t }); };

const book = $('#book'), grid = $('#grid'), hide = $('#hide'), cover = $('#cover'), skip = $('#skip');
skip.append(el('i', { html: icon.skip }), 'Skip to chapter one');
skip.onclick = () => tell({ act: 'skip' });
cover.onload = () => cover.style.setProperty('--shape', clamp(cover.naturalWidth / cover.naturalHeight, 0.4, 2).toFixed(4));
let now = '', cards = '';

function put(node, text) { if (node.textContent !== text) node.textContent = text; }

function showBook(s) {
  if (now !== s.id) {
    cover.src = s.cover;
    book.style.animation = 'none'; void book.offsetWidth; book.style.animation = '';
  }
  now = s.id;
  put($('#title'), s.title);
  put($('#author'), s.author);
  book.classList.toggle('waiting', !s.facts);
  showListen(s.listen);
  if (s.facts) { skip.hidden = !s.skip; book.classList.toggle('early', !!s.skip); }
  for (const k of ['page', 'time', 'chapter']) {
    const f = s.facts && s.facts[k], n = $(`#${k}`);
    if (!s.facts) continue; // still opening: leave what is there, faded out
    n.style.visibility = f ? '' : 'hidden';
    if (!f) continue;
    put($('.big', n), f.big);
    put($('.small', n), f.small);
    if (k === 'page') { $('.thread i', n).style.width = `${clamp(f.part, 0, 1) * 100}%`; fit($('.big', n)); }
    if (k === 'time') fit($('.big', n));
  }
}

/** The buttons for listening: one to begin with, and then those of a player. */
let playing = '';
function showListen(l) {
  const key = JSON.stringify(l || null);
  if (key === playing) return;
  playing = key;
  const go = what => () => tell({ act: 'listen', do: what }), b = (cls, pic, name, what, text) => el(`button${cls}`, { 'aria-label': name, onclick: go(what) }, el('i', { html: icon[pic] }), text || '');
  $('#listen').classList.toggle('player', !!l && l.state !== 'off');
  $('#listen').replaceChildren(...(!l ? [] : l.state === 'off' ? [b('.quiet', 'listen', 'Listen', 'toggle', 'Listen')]
    : [b('.quiet', l.own ? 'back15' : 'sentenceBack', l.own ? 'Back 15 seconds' : 'Back a sentence', 'back'), b(l.state === 'loading' ? '.go.waiting' : '.go', l.state === 'paused' ? 'play' : 'pause', l.state === 'paused' ? 'Go on listening' : 'Pause', 'toggle'),
      b('.quiet', l.own ? 'on30' : 'sentenceOn', l.own ? 'On 30 seconds' : 'On a sentence', 'on'), el('button.who', { 'aria-label': 'Voice and speed', onclick: go('who') }, el('b', {}, l.name)), b('.quiet.near', 'minus', 'Slower', 'slower'), el('span', {}, l.rate), b('.quiet.near', 'add', 'Faster', 'faster'), b('.quiet', 'close', 'Stop listening', 'stop')]));
}

/** Long page numbers get a little smaller rather than run off the edge. */
function fit(n) {
  n.style.fontSize = '';
  const room = n.parentElement.clientWidth;
  if (room && n.scrollWidth > room) n.style.fontSize = `${parseFloat(getComputedStyle(n).fontSize) * room / n.scrollWidth * 0.98}px`;
}

function showShelf(s) {
  now = '';
  const key = JSON.stringify(s.books);
  if (key !== cards) {
    cards = key;
    grid.replaceChildren(...s.books.map(b => {
      const c = el('button.card', { onclick: () => tell({ act: 'open', id: b.id }) }, el('div', { style: 'width:100%' },
        el('div.pic', {}, el('img', { src: b.cover, alt: '', loading: 'lazy', draggable: false })), el('div.name', {}, b.title),
        b.part > 0 ? el('div.thread', {}, el('i', { style: `width:${Math.round(clamp(b.part, 0, 1) * 100)}%` })) : ''));
      c.dataset.id = b.id;
      return c;
    }));
  }
  for (const c of grid.children) {
    const on = c.dataset.id === s.at;
    if (on && !c.classList.contains('at')) c.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    c.classList.toggle('at', on);
  }
}

window.lower = {
  show(s) {
    const reading = s.view === 'book';
    document.body.classList.toggle('night', !!s.night);
    book.hidden = !reading;
    grid.hidden = reading || !s.books.length;
    $('#none').hidden = reading || !!s.books.length;
    hide.hidden = !reading;
    if (reading) showBook(s); else showShelf(s);
  },
};

// Hiding takes two taps, because thumbs rest near this corner.
hide.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg><span>Hide this</span>';
hide.setAttribute('aria-label', 'Hide this from the bottom screen');
let sure = 0;
hide.onclick = () => {
  if (hide.classList.contains('sure')) { hide.classList.remove('sure'); tell({ act: 'hide' }); return; }
  hide.classList.add('sure');
  clearTimeout(sure);
  sure = setTimeout(() => hide.classList.remove('sure'), 4000);
};

// These screens are OLED, and this page can stand still for hours: every minute it shifts by a hair.
const path = [[0, 0], [1, 1], [2, 0], [1, -1], [0, -2], [-1, -1], [-2, 0], [-1, 1]];
let at = 0;
setInterval(() => { at = (at + 1) % path.length; document.body.style.transform = `translate(${path[at][0]}px, ${path[at][1]}px)`; }, 60000);

addEventListener('resize', () => { for (const n of document.querySelectorAll('#page .big, #time .big')) fit(n); });
addEventListener('contextmenu', e => e.preventDefault());

if (tab) { tab.onmessage = e => { if (e.data.show) window.lower.show(JSON.parse(e.data.show)); }; tab.postMessage({ hello: 1 }); }
document.fonts.ready.then(() => { document.body.classList.add('up'); if (N) N.ready(); });
