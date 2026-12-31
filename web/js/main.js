import { $, el, sleep, safeJSON } from './util.js';
import { native } from './native.js';
import { Library } from './library.js';
import { Reader, roomFor } from './reader.js';
import { label, toast, hush, ask, asking, dismiss, step, press, nudge } from './ui.js';
import * as panels from './panels.js';
import { settings, change } from './settings.js';
import { stepWords } from './pagelook.js';
import { Below, whereabouts } from './below.js';
import { Studio } from './studio.js';
import { Listening } from './listen.js';
import { Free } from './free.js';
import { Notes, Album } from './notes.js';
import { spent } from './clock.js';
import { Skip } from './begin.js';

const OLD_GUIDES = ['21962e0f88cdf00e', '9be871195e435050', '76a6150e7ca866a4', '287d61a456f91655', '654f332d6a81d926', '47fb3e388f3ce81d', 'c5c819fd32fa8a02', '3fe1f74d76bb23d2', '4a2246502972636b']; // "Start Here" as it came with versions 1.0 to 1.5, and with 1.6 on phones
const body = document.body, view = $('#reader');
const lib = new Library($('#library'), open, b => studio.open(b.id, 'book'));
const reader = new Reader(view, {
  onChange: refresh,
  onTap: where => {
    if (where === 'any') { if (notes.cancel()) return true; if (panels.hide()) return true; if (menuUp()) { menu(false); return true; } return false; }
    menu(!menuUp());
    return true;
  },
  onEnd: (dir, chapter) => toast(chapter ? 'That\u2019s the last chapter' : dir > 0 ? 'That\u2019s the last page' : 'That\u2019s the first page', { ms: 1600 }),
  askPassword: async (again, wrong) => {
    const { token } = reader;
    const p = await ask({ title: wrong ? 'That password didn\u2019t work' : 'This PDF has a password', text: wrong ? 'Check it and try again.' : 'Type it to open the book. Deus doesn\u2019t store it.', input: true, actions: [{ label: 'Cancel', value: null }, { label: 'Open', kind: 'solid' }] });
    if (reader.token !== token) return; // that book has been left
    if (p === null) leave(); else again(p);
  },
  onJump: offerReturn,
  onMoved: (to, by) => { notes.cancel(); listening.teller.moved(by); },
  // a finger held on a word chooses it, and more words as it moves on
  onHold: hit => { if (menuUp()) return false; notes.hold(hit).catch(() => {}); return true; },
  onDrag: p => notes.drag(p),
  onLift: () => notes.lift(),
  onMark: hit => notes.tapped(hit),
  ink: (book, ref, side) => notes.ink(book, ref, side),
  onLink: async url => {
    if (await ask({ title: 'Open this link in your browser?', text: url, actions: [{ label: 'Stay here', value: false }, { label: 'Open link', kind: 'solid', value: true }] })) native.openUrl(url);
  },
});

const studio = new Studio(lib, () => { reader.measureScreen(); return reader; });
label($('#lib-set'), 'tune', 'Settings');
label($('#lib-free'), 'free', 'Free library');
label($('#lib-notes'), 'marker', 'Annotations');
$('#lib-notes').onclick = () => album.open();
$('#lib-set').onclick = () => studio.open();
$('#lib-free').onclick = () => free.open();
const free = new Free(lib, {
  open: id => { free.close(); lib.load(id); open(lib.get(id)); },
  arrived: async id => { const { bad } = await lib.take(lib.unprepared(), true); if (!isReading()) lib.load(free.shown ? undefined : id); return !bad.length && !!native.list().find(b => b.id === id); },
});
native.on('free', ev => free.news(ev));

const listening = studio.listening = new Listening(reader, view, { onState: () => below.update() });
const skip = new Skip(reader, view, () => below.update());
const below = new Below(lib, reader, listening, skip);
const notes = new Notes(reader, {
  pause: () => { const on = listening.state === 'on' || listening.state === 'loading'; if (on) listening.source.pause(); return on; },
  resume: () => { if (listening.state === 'paused') listening.source.toggle(); },
  listen: at => listening.start(at),
  changed: () => {},
});
const album = new Album(lib, async (rec, n) => { lib.load(rec.id); const b = lib.get(rec.id); await open(b, { quick: true }); if (reader.rec === b && reader.isOpen) reader.goTo(reader.book.placeOfStrip(n.u, n.a)); });
listening.draw(); // nothing is being read yet, whatever Android remembers
lib.onchange = () => below.update();

// -------------------------------------------------------------------- between shelf and book

async function open(rec, opts) {
  if (!rec) return;
  if (studio.busy) { await studio.busy; rec = lib.get(rec.id) || rec; } // its new cover is just being saved
  listening.stop();
  hush();
  back.hidden = true;
  view.hidden = false;
  body.classList.add('reading');
  menu(false);
  below.open = true;
  const slow = setTimeout(() => toast('Opening the book', { ms: 0 }), 900);
  try {
    const opening = reader.open(rec, opts);
    below.update();
    if (await opening) { hush(); skip.opened(); }
  } catch (e) {
    if (reader.rec !== rec) return; // already on to something else
    console.error('open failed', e && e.message);
    leave();
    if (!asking()) ask({ title: 'This book won\u2019t open', text: e && e.code === 'drm' ? 'It\u2019s copy-protected, so only the store\u2019s own app can open it.' : 'The file may be damaged. Remove it, then add it again from the original.', actions: [{ label: 'OK', kind: 'solid', value: true }] });
  } finally { clearTimeout(slow); }
}

function leave() {
  dismiss();
  notes.cancel();
  panels.hide();
  menu(false);
  const id = reader.rec && reader.rec.id;
  listening.stop();
  skip.forget();
  reader.close();
  body.classList.remove('reading');
  below.open = false;
  view.hidden = true;
  lib.load(id);
  if (body.classList.contains('pad')) lib.shelf.focus();
}

const isReading = () => body.classList.contains('reading');
const menuUp = () => view.classList.contains('menu');
function menu(on) {
  view.classList.toggle('menu', on);
  body.classList.toggle('menu-up', on);
  if (!on) { panels.hide(); if (view.contains(document.activeElement)) document.activeElement.blur(); } else { refresh(); if (settings.heardOf) native.warm(); }
}

// -------------------------------------------------------------------- the reader's bars

label($('#r-back'), 'back', 'Library');
label($('#r-toc'), 'toc', 'Contents');
label($('#r-listen'), 'listen', 'Listen');
label($('#r-look'), 'look', 'Pages');
label($('#r-notes'), 'marker', 'Annotations');
$('#r-notes').onclick = () => notes.sheet(n => { menu(false); reader.goTo(reader.book.placeOfStrip(n.u, n.a)); });
$('#r-back').onclick = leave;
$('#r-toc').onclick = () => panels.contents(reader, p => { menu(false); reader.goTo(p); });
$('#r-look').onclick = () => panels.look(onPage());
$('#r-listen').onclick = () => { if (listening.busy) return listening.sheet(); menu(false); listening.start(); };
/** The open book, for the controls that change how its pages look. */
const onPage = () => ({
  rec: reader.rec, shape: reader.shape, book: reader.book,
  room: two => roomFor(reader.W, reader.H, two, reader.book.boards).room,
  apply: () => reader.relayout(),
  startLeft: v => { reader.rec.state = { ...(reader.rec.state || {}), startLeft: v }; reader.saveSoon(); },
});

// After following a link or jumping, a way back is offered for a little while.
const back = $('#r-return');
let backTimer = 0;
back.textContent = 'Go back to where you were';
back.onclick = () => { back.hidden = true; reader.goBack(); };
function offerReturn() {
  clearTimeout(backTimer);
  back.hidden = false;
  backTimer = setTimeout(() => { back.hidden = true; }, 7000);
}

const slider = $('#r-slider');
let sliding = false;
slider.oninput = () => {
  sliding = true;
  const f = slider.value / 1000, b = reader.book, p = b.placeAt(f), s = b.sectionOf(p.cover ? { i: -1, p: 0 } : { i: p.i, p: p.p || 0 });
  slider.style.setProperty('--fill', `${f * 100}%`);
  $('#r-page').textContent = p.cover ? 'Cover' : p.page ? `Page ${p.page} of ${b.total}` : `${Math.round(f * 100)}%`;
  $('#r-section').textContent = s ? s.label : '';
};
slider.onchange = () => { sliding = false; reader.goTo(reader.book.placeAt(slider.value / 1000)); slider.blur(); };

let laid;
function refresh() {
  const b = reader.book;
  if (!b || !reader.cur) return;
  if (laid !== reader.lay) { laid = reader.lay; notes.cancel(); listening.teller.relaid(); }
  skip.look();
  below.update();
  if (!menuUp()) return;
  $('#r-title').textContent = b.title;
  if (sliding) return;
  const w = whereabouts(reader), f = w.through, of = w.total ? ` of ${w.total}` : '';
  slider.value = Math.round(f * 1000);
  slider.style.setProperty('--fill', `${f * 100}%`);
  $('#r-section').textContent = b.label(reader.cur) || b.title;
  $('#r-time').textContent = reader.clock.total >= 60 ? spent(reader.clock.total) : '';
  $('#r-page').textContent = !w.last ? (w.cover ? 'Cover' : `${Math.round(f * 100)}%`) : w.left && w.right ? `Pages ${w.left}\u2013${w.right}${of}` : `Page ${w.last}${of}`;
}

// -------------------------------------------------------------------- the two screens

function screens() {
  const s = native.screen();
  below.possible = !!s.others && !s.bottom; // there is a bottom screen, and Deus is on the top one
  for (const id of ['#lib-swap', '#r-swap']) {
    const b = $(id);
    b.hidden = !s.others;
    label(b, s.bottom ? 'up' : 'down', s.bottom ? 'Top screen' : 'Bottom screen');
    b.onclick = s.bottom ? swap : bottomScreen;
  }
  below.update();
}
native.on('screens', screens);

function swap() { if (!native.screen().others) return; reader.saveNow(); native.swapScreen(); }

/** What the bottom screen is for while Deus is on the top one. */
async function bottomScreen() {
  const v = await ask({
    title: 'Bottom screen', text: 'While you read up here, it can show the book\u2019s cover, your page, your reading time and the chapter. With no book open, it shows your books.', stack: true,
    actions: [{ label: 'Show books and reading details', on: settings.lower, value: 'on' }, { label: 'Leave it free for other apps', on: !settings.lower, value: 'off' }, { label: 'Move Deus to the bottom screen', kind: 'quiet', value: 'move' }],
  });
  if (v === 'move') return swap();
  if (!v || (v === 'on') === settings.lower) return;
  change({ lower: v === 'on' });
  below.update();
}

// Fingers on the bottom screen.
native.on('lower', ev => {
  if (ev.act === 'open') { const b = lib.get(ev.id); if (b && !isReading()) { dismiss(); studio.close(); free.close(); album.close(); lib.load(b.id); open(lib.get(b.id)); } }
  if (ev.act === 'listen' && isReading()) { if (ev.do === 'toggle') listening.toggle(); else if (ev.do === 'stop') listening.stop(); else if (ev.do === 'who') listening.sheet(); else if (ev.do === 'slower' || ev.do === 'faster') listening.pace(settings.pace + (ev.do === 'faster' ? 0.1 : -0.1)); else listening.skip(ev.do === 'back' ? -1 : 1); }
  if (ev.act === 'skip' && isReading()) skip.go();
  if (ev.act === 'hide') {
    change({ lower: false });
    below.update();
    toast(isReading() ? 'Bottom screen hidden. To bring it back, open the menu and choose Bottom screen.' : 'Bottom screen hidden. To bring it back, choose Bottom screen.', { ms: 5000 });
  }
});
native.on('lowered', ev => { below.up = ev.on; below.live(); });
native.on('media', ev => listening.media(ev.act));
native.on('audio', ev => listening.audio(ev, id => reader.rec && reader.rec.id === id ? reader.rec : lib.get(id)));
// Opened from its icon on the bottom screen: just the books.
native.on('home', () => { dismiss(); studio.close(); free.close(); album.close(); if (isReading()) leave(); });
native.on('photo', ev => { if (ev.ok && isReading()) leave(); studio.photo(ev); });
native.on('nolower', () => toast('Android didn\u2019t let Deus use the bottom screen', { ms: 5000 }));
native.on('noscreen', () => ask({ title: 'Android didn\u2019t move the app', text: 'Hold the Deus icon on your home screen, tap Screen Launch and choose the screen you want.', actions: [{ label: 'OK', kind: 'solid', value: true }] }));

// The canvas has to match the panel's real pixels exactly, or small type goes soft.
new ResizeObserver(list => {
  const e = list[0], d = window.devicePixelRatio || 1;
  const box = e.devicePixelContentBoxSize && e.devicePixelContentBoxSize[0];
  let w = Math.round(e.contentRect.width * d), h = Math.round(e.contentRect.height * d);
  if (box && Math.abs(box.inlineSize - w) < 3 && Math.abs(box.blockSize - h) < 3) { w = box.inlineSize; h = box.blockSize; } // settles rounding
  if (!w || !h || (reader.exact && reader.exact.w === w && reader.exact.h === h)) return;
  reader.exact = { w, h };
  if (reader.isOpen) reader.relayout();
}).observe(body);

// -------------------------------------------------------------------- buttons on the console

native.on('key', ({ name, repeat }) => {
  body.classList.add('pad');
  const layer = asking() ? $('#dialog') : panels.shown() ? $('#sheet') : null;
  if (layer) {
    if (name === 'back') return asking() ? dismiss() : panels.hide();
    if (name === 'ok') return press();
    if (document.activeElement && document.activeElement.type === 'textarea') return;
    if ((name === 'left' || name === 'right') && nudge(name === 'left' ? -1 : 1, repeat)) return;
    if (/^(up|down|left|right)$/.test(name)) step(layer, name);
    return;
  }
  if (studio.shown) return studio.key(name, repeat);
  if (free.shown) return free.key(name, repeat);
  if (album.shown) return album.key(name);
  if (notes.busy) return notes.key(name);
  if (isReading()) { if (reader.isOpen) reader.wake(); return readerKey(name, repeat); }
  libraryKey(name, repeat);
});

function readerKey(name, repeat) {
  const b = reader.book;
  if (!b) { if (name === 'back') leave(); return; }
  if (menuUp()) {
    if (name === 'ok') return document.activeElement === slider ? slider.onchange() : press();
    if (name === 'back' || name === 'menu') return menu(false);
    if (document.activeElement === slider && (name === 'left' || name === 'right')) { slider.value = +slider.value + (name === 'left' ? -1 : 1) * (repeat > 6 ? 25 : 8); return slider.oninput(); }
    if (/^(up|down|left|right)$/.test(name)) return step(view, name);
  }
  if (listening.key(name, repeat)) return;
  switch (name) {
    case 'r1': reader.turn(1); break;
    case 'l1': reader.turn(-1); break;
    case 'right': case 'left': {
      const d = name === 'right' ? 1 : -1, v = reader.view;
      if (v.z > 1 && reader.facing && (d > 0) === (v.x > 0)) reader.slideTo(reader.spot(d > 0 ? 1 : 0, v.y)); else reader.turn(d);
      break;
    }
    case 'r2': if (!repeat) reader.chapter(1); break;
    case 'l2': if (!repeat) reader.chapter(-1); break;
    case 'up': case 'down': {
      const d = name === 'up' ? 1 : -1;
      if (reader.view.z > 1) { reader.walk(-d); break; }
      if (repeat) break;
      if (b.kind === 'epub' && !b.fixed) {
        toast(`About ${stepWords(onPage(), -d)} ${b.body.signs ? 'characters' : 'words'} on a page`, { ms: 1200 });
        reader.relayout();
      } else reader.closer();
      break;
    }
    case 'ok': case 'menu': if (!repeat) { menu(true); $('#r-toc').focus(); } break;
    case 'x': $('#r-toc').onclick(); break;
    case 'y': $('#r-look').onclick(); break;
    case 'select': swap(); break;
    case 'back': if (reader.view.z > 1) reader.farther(); else leave(); break;
  }
}

function libraryKey(name, repeat) {
  if (lib.arrange.carried) return lib.arrange.key(name, repeat);
  const on = document.activeElement, all = $('#library').classList.contains('all');
  if (name === 'x') return native.pick();
  if (name === 'select') return swap();
  if (name === 'y') return lib.options(lib.current);
  if (name === 'back') return all ? lib.showAll(false) : native.leave();
  if (name === 'menu') return $('#lib-view').hidden || $('#lib-view').onclick();
  if (!all && (on === lib.shelf || on === body)) {
    if (on === body) lib.shelf.focus();
    if (name === 'left' || name === 'right') return lib.select(lib.at + (name === 'left' ? -1 : 1));
    if (name === 'l1' || name === 'r1') return lib.select(lib.at + (name === 'l1' ? -5 : 5));
    if (name === 'ok') return lib.current ? open(lib.current) : native.pick();
  }
  if (name === 'ok') return press();
  if (/^(up|down|left|right)$/.test(name)) step($('#library'), name);
}

native.on('back', () => {
  if (asking()) { dismiss(); return true; }
  if (panels.hide()) return true;
  if (studio.shown) { studio.key('back'); return true; }
  if (free.close() || album.close() || notes.cancel()) return true;
  if (isReading()) { if (menuUp()) menu(false); else if (listening.busy) listening.stop(); else if (reader.view.z > 1) reader.farther(); else leave(); return true; }
  if (lib.arrange.cancel()) return true;
  if ($('#library').classList.contains('all')) { lib.showAll(false); return true; }
  return false;
});

addEventListener('pointerdown', () => body.classList.remove('pad'), true);

// A keyboard works too.
addEventListener('keydown', e => {
  if (/^(password|text|textarea)$/.test(e.target.type)) { if (e.key === 'Escape') e.target.blur(); return; }
  const k = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'ok', ' ': isReading() && !menuUp() ? 'right' : 'ok', Escape: 'back', Backspace: 'back', PageDown: 'r1', PageUp: 'l1', m: 'menu', c: 'x', t: 'y', p: 'play' }[e.key];
  if (!k) return;
  e.preventDefault();
  window.deus.key(k, e.repeat ? 1 : 0);
});

// -------------------------------------------------------------------- books arriving

let batch = null;
native.on('import', async ev => {
  // the app can be moved to the other screen halfway through a copy, and pick up the news from there
  if (ev.stage === 'start' || !batch) batch = { fresh: [], bad: [], old: [], total: ev.total || 1, open: !!ev.open };
  if (ev.stage === 'start') { toast(ev.total > 1 ? `Copying ${ev.total} books` : 'Copying the book', { ms: 0, progress: 0.02 }); return; }
  if (ev.stage === 'progress') toast(batch.total > 1 ? `Copying ${ev.index + 1} of ${batch.total}` : 'Copying the book', { ms: 0, progress: (ev.index + (ev.part || 0)) / batch.total });
  if (ev.stage === 'added') (ev.isNew ? batch.fresh : batch.old).push(ev.id);
  if (ev.stage === 'failed') batch.bad.push({ name: ev.name, reason: ev.reason });
  if (ev.stage === 'end') { const b = batch; batch = null; await arrive(b); }
});

async function arrive(b) {
  const waiting = lib.unprepared();
  const { good, bad } = await lib.take(waiting);
  hush();
  const first = good.length ? (good.find(g => g.id === b.fresh[0]) || good[0]).id : b.old[0];
  if (isReading() && !b.open) { lib.load(first); return lib.report(good, [...b.bad, ...bad], b.old.length); }
  if (b.open && first && !b.bad.length && !bad.length) {
    if (isReading()) leave();
    dismiss();
    studio.close();
    free.close();
    album.close();
    lib.load(first);
    return open(lib.get(first));
  }
  lib.load(first);
  free.recount();
  lib.report(good, [...b.bad, ...bad], b.old.length);
}

// -------------------------------------------------------------------- starting up

addEventListener('visibilitychange', () => { if (document.hidden) { listening.away(); reader.saveNow(); studio.keep(); } });
document.addEventListener('deus-closing', () => { reader.saveNow(); studio.keep(); }); // the window of the program for computers
addEventListener('pagehide', () => reader.saveNow());

(async () => {
  await Promise.race([Promise.all([document.fonts.load('30px "Deus Fell"'), document.fonts.load('500 16px "Deus UI"'), document.fonts.load('700 16px "Deus UI"')]), sleep(1500)]);
  for (let n = 0; n < 150 && !(innerWidth && innerHeight); n++) await sleep(20); // Android may start the page before its window has a size
  screens();
  // The very first time, leave one short book that explains the rest. After an update, a copy that is still
  // on the shelf makes way for the new edition.
  const seeded = safeJSON(native.loadShared('seeded'), null);
  if (!seeded || seeded.v < 8) {
    const kept = seeded ? native.list().filter(b => OLD_GUIDES.includes(b.id)) : [];
    for (const b of kept) native.remove(b.id);
    if (kept.length || !seeded) native.addBundled('guide.epub');
    native.saveShared('seeded', { v: 8 });
  }
  const left = lib.unprepared();
  if (left.length) { await lib.take(left); hush(); }
  lib.load();
  const last = lib.books.reduce((a, b) => (b.state.read || 0) > (a ? a.state.read : 0) ? b : a, null);
  if (last) lib.load(last.id); // the light falls on the book you were reading, not on one that came in since
  body.classList.add('up');
  const again = new URLSearchParams(location.search).get('open');
  if (again && lib.get(again)) open(lib.get(again), { quick: true }); // carried over from the other screen
  native.ready();
})();

window.app = { skip, notes, album, free, studio, listening, lib, reader, settings, below, open, leave, menu, panels, el, safeJSON };
