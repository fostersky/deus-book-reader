// The Android side, seen from the page. In a desktop browser the same calls go to the test server.
import { ROOT } from './where.js';

const N = window.DeusNative || null;

function dev(method, query = {}, body) {
  const q = Object.entries(query).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const x = new XMLHttpRequest();
  x.open(body === undefined ? 'GET' : 'POST', `/dev/${method}${q ? '?' + q : ''}`, false);
  x.send(body);
  return x.responseText;
}

const listeners = {};
const waiting = new Map(); // passages being spoken, and who is waiting for each
const waitFor = id => new Promise(done => waiting.set(id, done));
listeners.voice = [ev => { const go = waiting.get(ev.id); waiting.delete(ev.id); if (go) go(ev); }];
const devPost = (method, query, body, id) => fetch(`/dev/${method}?${new URLSearchParams(query)}`, { method: 'POST', body }).then(r => r.json(), e => ({ ok: false, reason: String(e) })).then(r => window.deus.on({ type: 'voice', id, ...r }));
// In a desktop browser the bottom screen is a second tab, and the two talk directly.
const tab = !N && 'BroadcastChannel' in window ? new BroadcastChannel('deus') : null;
let said = '';
if (tab) tab.onmessage = e => { if (e.data.hello) tab.postMessage({ show: said }); if (e.data.tell) window.deus.on(JSON.parse(e.data.tell)); };

export const native = {
  real: !!N,
  list: () => JSON.parse(N ? N.list() : dev('list')),
  pick: () => N ? N.pick() : document.dispatchEvent(new CustomEvent('dev-pick')),
  remove: id => N ? N.remove(id) : dev('remove', { id }),
  save: (id, name, obj) => { const t = JSON.stringify(obj); return N ? N.save(id, name, t) : dev('save', { id, name }, t); },
  saveCover: (id, b64) => N ? N.saveCover(id, b64) : dev('cover', { id }, b64),
  /** A cover of the reader's own making; without a picture the book gets its own one back. */
  dress: (id, b64) => N ? N.dress(id, b64) : dev('dress', { id }, b64),
  photo: id => N ? N.photo(id) : document.dispatchEvent(new CustomEvent('dev-photo', { detail: id })),
  loadShared: name => N ? N.loadShared(name) : dev('loadShared', { name }),
  saveShared: (name, obj) => { const t = JSON.stringify(obj); return N ? N.saveShared(name, t) : dev('saveShared', { name }, t); },
  /** {bottom, others} — which screen the app is on and whether there is another one to move to */
  screen: () => JSON.parse(N ? N.screen() : (window.__screen || '{"bottom":false,"others":1}')),
  /** What the bottom screen should show, as JSON; empty to leave that screen alone. */
  lower: json => { if (N) return N.lower(json); said = json; if (tab) tab.postMessage({ show: json }); },
  swapScreen: () => N ? N.swapScreen() : document.dispatchEvent(new CustomEvent('dev-swap')),
  keepOn: on => N && N.keepOn(!!on),
  reading: id => N && N.reading(id || ''),
  typing: on => N && N.typing(!!on),
  openUrl: url => N ? N.openUrl(url) : console.log('open', url),
  leave: () => N && N.leave(),
  /** Puts a book that ships inside the app on the shelf. */
  addBundled: name => N ? N.addBundled(name) : dev('add', { path: `web/${name}` }),
  /** Has the built-in voice say something: {id, voice, speed, sounds}, or for a light one {id, voice, sounds: {text, words}}. Resolves with {ok, reason, ms}; the sound itself is then at /voice/<id>. */
  say: job => {
    const r = waitFor(job.id);
    if (N) N.say(job.id, job.voice, job.speed, job.sounds); else devPost('say', { id: job.id, voice: job.voice, speed: job.speed }, job.sounds, job.id);
    return r;
  },
  /** The same with Android's voice for a language: {id, lang, speed, text}. Also resolves with marks: [from, to, sample] for each word. */
  sayPlain: job => {
    const r = waitFor(job.id);
    if (N) N.sayPlain(job.id, job.lang, job.speed, job.text); else devPost('plain', { id: job.id, speed: job.speed }, job.text, job.id);
    return r;
  },
  /** The sound of a passage that has been said, once. */
  sound: id => N && N.sound ? N.sound(id) : fetch(`${ROOT}voice/${id}`).then(r => r.arrayBuffer()),
  /** Lets go of everything that is still waiting to be said. */
  hush: () => { for (const [id, go] of [...waiting]) { waiting.delete(id); go({ ok: false, reason: 'hushed' }); } if (N) N.hush(); else dev('hush'); },
  /** Lets a book be read on with the screen off or Deus closed, as long as there is a title. */
  playing: (title, by, going) => N && N.playing(title, by, going),
  /** Gets the built-in voice ready before it is needed. */
  warm: () => N && N.warm(),
  /** Whether Android has a voice for a language. */
  speaks: lang => {
    const id = `speaks-${lang}`, r = waitFor(id);
    if (N) N.speaks(id, lang); else window.deus.on({ type: 'voice', id, ok: /^(en|es|de)$/.test(lang), reason: '' });
    return r.then(ev => ev.ok);
  },
  /** Fetches a free book by its number at Project Gutenberg. News of it comes in "free" events. */
  fetchFree: id => N ? N.fetchFree(id) : fetch(`/dev/free?id=${id}`, { method: 'POST' }).then(r => r.json()).then(r => window.deus.on({ type: 'free', id, ...r })),
  /** Lets audio files be chosen for a book. News of them comes in "audio" events. */
  pickAudio: id => N ? N.pickAudio(id) : document.dispatchEvent(new CustomEvent('dev-audio', { detail: id })),
  removeAudio: (id, n) => N ? N.removeAudio(id, n) : dev('removeAudio', { id, n }),
  /**
   * How the frame that a page of a book is laid out in is shut off. Nothing in it may run a script. Safari asks for the
   * pages behind the service worker's back if it is told so here, so there the pages say it themselves; see alone/answer.js.
   */
  frame: (N && N.frame) || 'allow-same-origin',
  /** Letters grow with the screen up to this height, in CSS pixels; on a computer they would become a poster otherwise. */
  tallest: (N && N.tallest) || Infinity,
  /** A computer, where a window that is out of sight goes on with what it is doing. */
  seated: !!(N && N.seated),
  /** An iPhone, where a sound file must not come to its end; see tape.js. */
  unending: !!(N && N.unending),
  /** Where Deus's own voices are: 'here', 'away' when they have to be fetched first, or 'no' when this device can't run them. */
  get voices() { return (N && N.voices) || 'here'; },
  fetchVoices: news => N.fetchVoices(news),
  /** A phone has other voices of Deus's than a Thor or a computer, which need less of it; see alone/light.js. */
  light: !!(N && N.light),
  voiceSize: (N && N.voiceSize) || 90,
  /** The device's own voice, where it speaks for itself and hands no sound over; see alone/live.js. */
  liveVoice: (lang, id) => N && N.liveVoice ? N.liveVoice(lang, id) : null,
  /** The device's voices to choose from, where Deus's own can't be had: [{id, name, who}] */
  deviceVoices: lang => N && N.deviceVoices ? N.deviceVoices(lang) : [],
  ready: () => N && N.ready(),
  on(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
};

/** Called from the Android side (and from tests). */
window.deus = {
  on(ev) { for (const fn of listeners[ev.type] || []) fn(ev); },
  key(name, repeat) { for (const fn of listeners.key || []) fn({ type: 'key', name, repeat: repeat || 0 }); },
  /** Back button: true when the page dealt with it. */
  back() { for (const fn of listeners.back || []) if (fn()) return true; return false; },
};
