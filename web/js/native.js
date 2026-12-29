// The Android side, seen from the page. In a desktop browser the same calls go to the test server.
const N = window.DeusNative || null;

function dev(method, query = {}, body) {
  const q = Object.entries(query).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const x = new XMLHttpRequest();
  x.open(body === undefined ? 'GET' : 'POST', `/dev/${method}${q ? '?' + q : ''}`, false);
  x.send(body);
  return x.responseText;
}

const listeners = {};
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
