// Does for the page what Android does on the Thor: keeps the books, fetches free ones, speaks, and lets files be
// chosen. The page asks for most of it as if it were at hand, so everything but the books themselves is held in
// memory, and written down behind the scenes.
import { store, PIECE } from './store.js';
import { Zip } from './zip.js';
import { Sha1 } from './sha1.js';
import { Speech, deviceVoices } from './speech.js';
import { LiveVoice } from './live.js';
import { talkFor, APPLE, DEVICE, HELD, LIGHT, WEBKIT } from './device.js';

const tell = ev => window.deus.on(ev);
const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer;
const BOOKS = '.epub,.pdf,application/epub+zip,application/pdf', SOUNDS = 'audio/*,.mp3,.m4a,.m4b,.aac,.ogg,.opus,.flac,.wav', SITE = 'https://www.gutenberg.org';
class Bad extends Error { constructor(reason) { super(reason); this.reason = reason; } }
const reasonOf = e => e instanceof Bad ? e.reason : /quota|space/i.test(`${e && e.name} ${e && e.message}`) ? 'nospace' : 'damaged';

/** Lets files be chosen. The field has to be part of the page, or some browsers forget about it meanwhile. */
function choose(accept, many, go) {
  const f = document.createElement('input');
  f.type = 'file'; f.accept = accept; f.multiple = many; f.hidden = true;
  f.addEventListener('change', () => { f.remove(); if (f.files.length) go([...f.files]); });
  f.addEventListener('cancel', () => f.remove());
  document.body.append(f);
  f.click();
}

export class Alone {
  static async open() {
    const n = new Alone(), { books, shared } = await store.everything();
    n.shared = shared;
    n.books = new Map(books.map(b => [b.id, { ...b, stamps: JSON.parse(b.texts.stamps || '{}') }]));
    n.guide = await fetch(new URL(HELD ? '../guide-phone.epub' : '../guide.epub', import.meta.url)).then(r => r.arrayBuffer()).catch(() => null);
    n.speech = new Speech(tell);
    n.line = Promise.resolve();
    n.talk = talkFor(n.speech.state !== 'no');
    fetch(new URL('./icon-512.png', import.meta.url)).then(r => r.blob()).then(b => { n.picture = URL.createObjectURL(b); }).catch(() => {}); // for the lock screen, which can't ask for it by itself
    store.sweep().catch(() => {});
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // books are not something to be tidied away
    return n;
  }

  /** Written down one after another, in the order in which it was said. */
  put(work) {
    this.line = this.line.then(work).catch(async e => { console.warn('not kept', e && e.name, e && e.message); if (reasonOf(e) === 'nospace' && !this.full) { this.full = true; const { toast } = await import('../js/ui.js'); toast('This device is out of storage, so Deus can\u2019t save anything more. Remove a book or free up some space.', { ms: 9000 }); } });
    return true;
  }

  // ------------------------------------------------------------------ the shelf

  list() {
    return JSON.stringify([...this.books.values()].map(b => ({ id: b.id, type: b.type, info: JSON.stringify({ name: b.name, type: b.type, size: b.size, added: b.added }), meta: b.texts.meta || '', state: b.texts.state || '', notes: b.texts.notes || '', cover: b.stamps.cover || 0, photo: b.stamps.photo || 0, audio: b.audio || [] })));
  }

  save(id, name, text) {
    const b = this.books.get(id);
    if (!b || !/^(meta|state|notes)$/.test(name)) return false;
    if (b.texts[name] === text) return true;
    b.texts[name] = text;
    // the place in a book changes with every page; only what it is in the end has to be written down
    const key = `${id}/${name}`, going = this.going = this.going || new Set();
    if (going.has(key)) return true;
    going.add(key);
    return this.put(() => { going.delete(key); if (this.books.get(id) === b) return store.saveText(key, b.texts[name]); });
  }

  loadShared(name) { return this.shared[name] || ''; }
  saveShared(name, text) { this.shared[name] = text; return this.put(() => store.saveText(`shared/${name}`, this.shared[name])); }

  /** The page tells a new picture from the one before it by when it was made. */
  stamp(b, which) { return (b.stamps[which] = Math.max(Date.now(), (b.stamps[which] || 0) + 1)); }

  saveCover(id, b64) { const b = this.books.get(id); if (!b) return false; const at = this.stamp(b, 'cover'), data = bytes(b64), s = { ...b.stamps }; return this.put(() => store.savePictures(id, { cover: { at, data } }, s)); }

  /** Puts a cover of the reader's own making on a book and keeps the one it came with; without a picture, the book gets that one back. */
  dress(id, b64) {
    const b = this.books.get(id);
    if (!b) return false;
    if (!b64) {
      if (!b.stamps.own) return true;
      const at = this.stamp(b, 'cover'); delete b.stamps.own;
      const s = { ...b.stamps };
      return this.put(async () => { const own = await store.picture(`${id}/own`); if (own) await store.savePictures(id, { cover: { at, data: own.data }, own: null }, s); });
    }
    const first = !b.stamps.own && b.stamps.cover, at = this.stamp(b, 'cover'), data = bytes(b64);
    if (first) b.stamps.own = at;
    const s = { ...b.stamps };
    return this.put(async () => { const was = first ? await store.picture(`${id}/cover`) : null; await store.savePictures(id, was ? { cover: { at, data }, own: was } : { cover: { at, data } }, s); });
  }

  /** Lets a picture be chosen for a book's cover, and keeps it whole, so that it can be moved about again later. */
  photo(id) {
    choose('image/*', false, async ([file]) => {
      const b = this.books.get(id), say = reason => tell({ type: 'photo', id, ok: !reason, reason });
      if (!b) return;
      try {
        const im = new Image(), url = URL.createObjectURL(file);
        im.src = url;
        await im.decode().catch(() => { throw new Bad('damaged'); });
        const s = Math.min(1, 2000 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * s)); c.height = Math.max(1, Math.round(im.naturalHeight * s));
        const x = c.getContext('2d', { alpha: false });
        x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const data = await (await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))).arrayBuffer(), at = this.stamp(b, 'photo');
        await store.savePictures(id, { photo: { at, data } }, b.stamps);
        say('');
      } catch (e) { say(reasonOf(e)); }
    });
  }

  remove(id) { const b = this.books.get(id); if (!b) return; this.books.delete(id); this.put(() => store.remove(id)); }

  // ------------------------------------------------------------------ adding books

  pick() { choose(BOOKS, true, files => this.bring(files)); }

  /** @param open whether to open it at once, as when somebody has clicked on the file itself */
  bring(files, open = false) {
    this.adding = (this.adding || Promise.resolve()).then(async () => {
      tell({ type: 'import', stage: 'start', total: files.length, open });
      for (const [index, file] of files.entries()) {
        try { const got = await this.add(file, file.name, part => tell({ type: 'import', stage: 'progress', index, part })); tell({ type: 'import', stage: 'added', index, id: got.id, isNew: got.isNew }); } catch (e) { console.warn('adding', file.name, e && e.message); tell({ type: 'import', stage: 'failed', index, name: file.name, reason: reasonOf(e) }); }
      }
      tell({ type: 'import', stage: 'end' });
    });
    return this.adding;
  }

  /** Goes by what is inside the file, not by its name: downloads are often misnamed. */
  async add(file, name, news = () => {}) {
    const { size } = file, piece = async (at, n) => new Uint8Array(await file.slice(at, at + n).arrayBuffer()), head = await piece(0, 1024).catch(() => { throw new Bad('denied'); }), start = String.fromCharCode(...head);
    if (!size) throw new Bad('empty');
    let type = '';
    if (start.includes('%PDF-')) type = 'pdf';
    else if (/^(BOOKMOBI|TEXtREAd)$/.test(start.slice(60, 68)) || start.includes('DRMION')) throw new Bad('kindle');
    else if (start.startsWith('PK')) { const z = await Zip.open({ size, read: piece }).catch(() => { throw new Bad('damaged'); }); if (z.find('META-INF/container.xml')) type = 'epub'; }
    if (!type) throw new Bad('unsupported');
    const sha = new Sha1();
    for (let at = 0; at < size; at += PIECE) { sha.add(await piece(at, PIECE)); if (size > 4 * PIECE) news(at / size * 0.4); }
    const id = sha.hex().slice(0, 16);
    if (this.books.has(id)) return { id, type, isNew: false };
    await this.line; // it may just have been removed
    try { for (let n = 0; n * PIECE < size; n++) { await store.savePiece(`${id}/book`, n, (await piece(n * PIECE, PIECE)).buffer); news(0.4 + (n * PIECE) / size * 0.6); } } catch (e) { await store.dropPieces(`${id}/book`).catch(() => {}); throw e; }
    const about = { type, name, size, added: Date.now(), audio: [] };
    await store.saveBook(id, about);
    this.books.set(id, { id, ...about, texts: {}, stamps: {} });
    return { id, type, isNew: true };
  }

  /** The book that explains the rest is there at once, and written down like the others. */
  addBundled() {
    const data = this.guide;
    if (!data) return '';
    const id = new Sha1().add(new Uint8Array(data)).hex().slice(0, 16), about = { type: 'epub', name: 'guide.epub', size: data.byteLength, added: Date.now(), audio: [] };
    if (this.books.has(id)) return id;
    this.books.set(id, { id, ...about, texts: {}, stamps: {} });
    this.put(async () => { await store.savePiece(`${id}/book`, 0, data); await store.saveBook(id, about); });
    return id;
  }

  // ------------------------------------------------------------------ the free library

  /** Fetches a free book. A website may not read files from another one unless that allows it; a program of its own may. */
  async fetchFree(id) {
    const say = more => tell({ type: 'free', id, ...more });
    try {
      let file = null, blocked = false;
      for (const kind of ['.epub3.images', '.epub.images', '.epub.noimages']) {
        const r = await fetch(`${SITE}/ebooks/${id}${kind}`, { credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => null);
        if (!r) { blocked = navigator.onLine; if (blocked) break; throw new Bad('offline'); }
        if (r.status === 404 || r.status === 410) continue;
        if (!r.ok || /^text\//.test(r.headers.get('content-type') || '')) throw new Bad('busy');
        const size = +r.headers.get('content-length') || 0, parts = [], from = r.body.getReader();
        let n = 0, told = 0;
        for (;;) { const { done, value } = await from.read().catch(() => { throw new Bad('offline'); }); if (done) break; parts.push(value); n += value.length; if (size && n / size - told > 0.02) { told = n / size; say({ stage: 'progress', part: told * 0.95 }); } }
        if (size && n < size) throw new Bad('damaged');
        file = new Blob(parts);
        break;
      }
      if (blocked) return this.byHand(id);
      if (!file) throw new Bad('gone');
      const got = await this.add(file, `pg${id}.epub`);
      say({ stage: 'added', book: got.id, isNew: got.isNew });
    } catch (e) { say({ stage: 'failed', reason: reasonOf(e) }); }
  }

  /** The browser won't hand it over, so it is downloaded like any other file, and chosen like one. */
  async byHand(id) {
    tell({ type: 'free', id, stage: 'aside' });
    const { ask } = await import('../js/ui.js');
    const v = await ask({ title: 'Two taps to add this one', text: ['A web app isn\u2019t allowed to fetch the book itself, so your browser downloads it.', '1. Tap Download, and let it finish.', '2. Come back, tap Choose the file, and pick it from your downloads.'], stack: true, actions: [{ label: 'Download', kind: 'solid', value: 'get' }, { label: 'Choose the file', value: 'pick' }, { label: 'Not now', kind: 'quiet', value: '' }] });
    if (v === 'get') { window.open(`${SITE}/ebooks/${id}.epub3.images`, '_blank', 'noopener'); return this.byHand(id); }
    if (v === 'pick') this.pick();
  }

  // ------------------------------------------------------------------ audiobooks

  pickAudio(id) {
    choose(SOUNDS, true, async files => {
      const b = this.books.get(id), say = more => tell({ type: 'audio', id, ...more });
      if (!b) return;
      say({ stage: 'start', total: files.length });
      for (const [index, file] of files.entries()) {
        const n = Math.max(-1, ...b.audio.map(f => f.n)) + 1, key = `${id}/audio/${n}`;
        try {
          if (!file.size) throw new Bad('empty');
          for (let k = 0; k * PIECE < file.size; k++) { await store.savePiece(key, k, await file.slice(k * PIECE, (k + 1) * PIECE).arrayBuffer()); say({ stage: 'progress', index, part: k * PIECE / file.size }); }
          b.audio = [...b.audio, { n, name: file.name, size: file.size }];
          await this.keepBook(b);
        } catch (e) { await store.dropPieces(key).catch(() => {}); say({ stage: 'failed', index, name: file.name, reason: reasonOf(e) }); }
      }
      say({ stage: 'end' });
    });
  }

  keepBook(b) { const { type, name, size, added, audio } = b; return store.saveBook(b.id, { type, name, size, added, audio }); }

  /** @param n the number of the file, or -1 for the whole audiobook */
  removeAudio(id, n) {
    const b = this.books.get(id);
    if (!b) return;
    const gone = b.audio.filter(f => n < 0 || f.n === n);
    b.audio = b.audio.filter(f => !gone.includes(f));
    this.put(async () => { await this.keepBook(b); for (const f of gone) await store.dropPieces(`${id}/audio/${f.n}`); });
  }

  // ------------------------------------------------------------------ voices

  say(id, voice, speed, sounds) { this.speech.say(id, voice, speed, sounds); }
  sound(id) { return this.speech.take(id); }
  hush() { this.speech.hush(); }
  warm() { this.speech.warm(); }
  speaks(id, lang) { this.speech.speaks(lang).then(ok => tell({ type: 'voice', id, ok, reason: '' })); }
  /** Whether Deus's own voices are the light ones, and how much there is to fetch, in millions of bytes. */
  get light() { return LIGHT; }
  get voiceSize() { return LIGHT ? 75 : 90; }
  /** Deus's own voices: 'here', 'away' when they have to be fetched first, 'no' when this device can't run them. */
  get voices() { return this.speech.state; }
  fetchVoices(news) { return this.speech.fetch(news); }

  liveVoice(lang, id) { return new LiveVoice(lang, id); }
  /** Where Deus's own voices can't be had, the device's are there to choose from. */
  deviceVoices(lang) { return this.voices === 'no' ? deviceVoices(lang) : []; }

  /** What is being listened to, for the buttons on headphones and the lock screen. */
  playing(title, by, going) {
    if (window.DeusDesk) window.DeusDesk.playing(title, going);
    // an iPhone then takes it for music: it plays on with Deus out of sight, and with the ringer switched off
    try { if (navigator.audioSession) navigator.audioSession.type = title ? 'playback' : 'auto'; } catch { /* then it goes by what it hears */ }
    const m = navigator.mediaSession;
    if (!m) return;
    try {
      m.metadata = title ? new MediaMetadata({ title, artist: by, artwork: this.picture ? [{ src: this.picture, sizes: '512x512', type: 'image/png' }] : [] }) : null;
      m.playbackState = !title ? 'none' : going ? 'playing' : 'paused';
      for (const [is, act] of [['play', 'play'], ['pause', 'pause'], ['previoustrack', 'back'], ['nexttrack', 'next'], ['stop', 'stop']]) m.setActionHandler(is, title ? () => tell({ type: 'media', act }) : null);
    } catch { /* not every browser knows every button */ }
  }

  // ------------------------------------------------------------------ the device

  screen() { return '{"bottom":false,"others":0}'; }
  lower() { /* there is only one screen */ }
  swapScreen() { /* there is only one screen */ }
  typing() { /* the browser minds the keyboard */ }
  leave() { /* closing is up to the reader */ }
  ready() { document.dispatchEvent(new Event('deus-ready')); }
  openUrl(url) { if (/^(https?|mailto):/i.test(url)) window.open(url, '_blank', 'noopener'); }

  /** Which book is open, so that it opens again if the phone closes the app in the background. */
  reading(id) { try { if (id) localStorage.deusOpen = id; else delete localStorage.deusOpen; } catch { /* then it opens on the shelf */ } }

  async keepOn(on) {
    this.lit = on;
    if (!navigator.wakeLock || document.hidden) return;
    if (!on) { if (this.lock) this.lock.release().catch(() => {}); this.lock = null; return; }
    if (this.lock && !this.lock.released) return;
    try { this.lock = await navigator.wakeLock.request('screen'); if (!this.lit) { this.lock.release(); this.lock = null; } } catch { this.lock = null; /* low on battery */ }
  }

  get device() { return DEVICE; }
  get seated() { return !HELD; }
  get unending() { return APPLE; }
  get tallest() { return 620; }
  get frame() { return WEBKIT ? 'allow-same-origin allow-scripts' : 'allow-same-origin'; }
}
document.addEventListener('visibilitychange', () => { const n = window.DeusNative; if (!document.hidden && n && n.lit) n.keepOn(true); });
