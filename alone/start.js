// Opens the app where there is no Android: in a browser, on the Home Screen of a phone, or in a program for computers.
import { APPLE, DEVICE, HELD, LIGHT, OWN_WINDOW, PROGRAM, WEBKIT } from './device.js';

const ROOT = new URL('../../', import.meta.url).pathname, html = document.documentElement;
const field = document.createElement('i');
field.id = 'field'; document.body.append(field); // the part of the screen a page may use
html.classList.add('alone', HELD ? 'held' : 'desk', ...(APPLE ? ['apple'] : []), ...(PROGRAM ? ['program'] : []));
const say = (title, ...text) => { const n = document.createElement('div'); n.className = 'sorry'; const h = document.createElement('h2'); h.textContent = title; n.append(h, ...text.map(t => { const p = document.createElement('p'); p.textContent = t; return p; })); document.body.append(n); document.body.classList.add('up'); };

/** The service worker hands out what is inside the books, so nothing works before it is there. */
async function helper() {
  const sw = navigator.serviceWorker;
  if (!sw) return false;
  const reg = await sw.register(`${ROOT}sw.js`, { scope: ROOT, updateViaCache: 'none' });
  const ready = () => new Promise((ok, no) => { if (sw.controller) return ok(); sw.addEventListener('controllerchange', () => ok(), { once: true }); setTimeout(() => sw.controller ? ok() : no(new Error('no helper')), 25000); });
  // a new version that has been fetched since the last time takes over now, before anything of the old one is running
  if (sw.controller && reg.waiting && !sessionStorage.deusFresh) {
    sessionStorage.deusFresh = '1';
    const over = new Promise(ok => { sw.addEventListener('controllerchange', ok, { once: true }); setTimeout(ok, 3000); });
    reg.waiting.postMessage('now');
    await over;
    location.reload();
    return new Promise(() => {});
  }
  if (!sw.controller && reg.active && !sessionStorage.deusAgain) { // loaded past it, with the reload button held down
    await Promise.race([ready().catch(() => {}), new Promise(ok => setTimeout(ok, 1500))]);
    if (!sw.controller) { sessionStorage.deusAgain = '1'; location.reload(); return new Promise(() => {}); }
  }
  await ready();
  if (!self.crossOriginIsolated && !WEBKIT && !PROGRAM && !sessionStorage.deusShared) { sessionStorage.deusShared = '1'; location.reload(); return new Promise(() => {}); }
  delete sessionStorage.deusFresh; delete sessionStorage.deusAgain;
  const active = reg.active || sw.controller;
  // what a light voice needs comes with the voice, and is kept from then on
  const without = () => LIGHT ? `^app/(vendor/ort${window.DeusNative && window.DeusNative.voices === 'here' ? '' : '|voice|vendor/phonon'})/` : '^app/vendor/phonon/';
  setTimeout(() => { active.postMessage({ rest: true, without: without() }); if (navigator.onLine) reg.update().catch(() => {}); }, 6000);
  return true;
}

/** iPhones only let sound play that a finger has asked for, and remember which players it has asked. */
function unlock() {
  const silence = `data:audio/wav;base64,UklGRmQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAAAAA${'A'.repeat(85)}`;
  const go = () => {
    const { app } = window;
    if (!app) return;
    for (const a of [...app.listening.teller.tapes, app.listening.sampler]) if (!a.src) { a.src = silence; a.play().then(() => { if (a.src === silence) a.pause(); }).catch(() => {}); }
    const { hum } = app.listening.teller;
    if (hum && hum.paused) hum.play().then(() => { if (app.listening.teller.state !== 'loading') hum.pause(); }).catch(() => {});
    if (window.speechSynthesis && !speechSynthesis.speaking) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); }
    removeEventListener('click', go, true);
  };
  addEventListener('click', go, true);
}

(async () => {
  try {
    if (typeof DecompressionStream !== 'function' || !window.indexedDB) return say('This browser is too old for Deus', APPLE ? `Update your ${DEVICE} to iOS 16.4 or later: Settings, General, Software Update.` : 'Update it, or open this page in Chrome, Edge or Safari.');
    if (!await helper()) return say('Deus can\u2019t open here', 'This window doesn\u2019t let apps keep anything. Open the page in Safari, Chrome or Edge, and not in a private window.');
    const { Alone } = await import('./alone.js');
    window.DeusNative = await Alone.open();
    let open = '';
    try { open = localStorage.deusOpen || ''; } catch { /* then it opens on the shelf */ }
    if (open) history.replaceState(null, '', `?open=${open}`);
    document.addEventListener('deus-ready', () => { history.replaceState(null, '', location.pathname); import('./around.js'); }, { once: true });
    await import('../js/main.js');
    if (APPLE) unlock();
  } catch (e) {
    console.error('not started:', e);
    say('Deus didn\u2019t start', 'Close it and open it again. If that doesn\u2019t help, check that this device has some storage left.');
  }
})();
