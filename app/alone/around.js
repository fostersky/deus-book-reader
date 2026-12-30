// What a phone or a computer brings along that the Thor doesn't: a mouse with a wheel, files dropped on the window,
// books opened with a click, and a Home Screen to put Deus on.
import { APPLE, DEVICE, HELD, OWN_WINDOW, PROGRAM } from './device.js';
import { el, $ } from '../js/util.js';
import { ask, toast, asking } from '../js/ui.js';

const { app, DeusNative: home, DeusDesk: desk } = window, { body } = document, { reader } = app;
const reading = () => body.classList.contains('reading');
const kept = { get: k => { try { return localStorage[k]; } catch { return ''; } }, set: (k, v) => { try { localStorage[k] = v; } catch { /* then it is asked again */ } } };

// ------------------------------------------------------------------ files

const fits = f => /\.(epub|pdf)$/i.test(f.name) || /epub|pdf/.test(f.type);
if (!HELD) {
  const drop = el('div', { id: 'drop', hidden: true }, el('p', {}, 'Let go to add it to your shelf'));
  body.append(drop);
  let depth = 0;
  const over = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  addEventListener('dragenter', e => { if (!over(e)) return; e.preventDefault(); depth++; drop.hidden = false; });
  addEventListener('dragover', e => { if (over(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  addEventListener('dragleave', e => { if (over(e) && --depth <= 0) { depth = 0; drop.hidden = true; } });
  addEventListener('drop', e => { if (!over(e)) return; e.preventDefault(); depth = 0; drop.hidden = true; const files = [...e.dataTransfer.files]; if (files.length) home.bring(files.some(fits) ? files.filter(fits) : files); });
}
// a click on a book in a folder opens it here, once Deus is what the computer opens such files with
if (window.launchQueue) launchQueue.setConsumer(async p => { const files = await Promise.all((p.files || []).map(h => h.getFile())); if (files.length) home.bring(files, files.length === 1); });
if (desk) {
  desk.onFiles(list => home.bring(list.map(f => new File([f.data], f.name)), list.length === 1));
  desk.onPress(act => window.deus.on({ type: 'media', act }));
  desk.onClosing(async () => { document.dispatchEvent(new Event('deus-closing')); await home.line; });
}

// ------------------------------------------------------------------ mouse and keyboard

const { canvas } = reader;
let rolled = 0, rolledAt = 0, turnedAt = 0;
$('#reader').addEventListener('wheel', e => {
  if (e.target.closest('#sheet, #dialog') || !reader.isOpen) return;
  e.preventDefault();
  const now = performance.now(), step = e.deltaMode ? 30 : 1, dx = e.deltaX * step, dy = e.deltaY * step, at = reader.at2(e);
  if (e.ctrlKey || e.metaKey) return reader.zoomTo(reader.view.z * Math.exp(-dy * 0.01), at.x, at.y); // two fingers spread on a trackpad arrive like this as well
  if (reader.view.z > 1) { reader.stirred = now; const d = devicePixelRatio || 1; return reader.pan(-dx * d, dy * d); }
  if (now - rolledAt > 220) rolled = 0;
  rolledAt = now;
  if (now - turnedAt < 420) return;
  rolled += Math.abs(dx) > Math.abs(dy) ? dx : dy;
  if (Math.abs(rolled) > 45) { reader.turn(rolled > 0 ? 1 : -1); rolled = 0; turnedAt = now; }
}, { passive: false });

// the other mouse button chooses the word under it, as a long press does
$('#reader').addEventListener('contextmenu', e => {
  if (e.pointerType === 'touch' || e.target !== reader.canvas) return;
  const hit = reader.pageUnder(reader.at2(e));
  if (hit && reader.hooks.onHold(hit)) reader.hooks.onLift();
});
addEventListener('contextmenu', e => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault(); });

let still = 0;
if (!HELD) addEventListener('pointermove', () => { body.classList.remove('idle'); clearTimeout(still); still = setTimeout(() => { if (reading()) body.classList.add('idle'); }, 2600); });

const full = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
addEventListener('keydown', e => {
  if (/^(text|textarea|password)$/.test(e.target.type) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'f' && !PROGRAM) return void full();
  if (!reading() && !asking() && e.key === '/' && app.free.shown) { e.preventDefault(); $('#f-words').focus(); }
  const k = { '[': 'l2', ']': 'r2', Home: 'home', End: 'end' }[e.key];
  if (!k || !reading()) return;
  e.preventDefault();
  if (k === 'home') reader.goTo({ cover: true }); else if (k === 'end') reader.goTo(reader.book.placeAt(1)); else window.deus.key(k, e.repeat ? 1 : 0);
});

for (const g of ['gesturestart', 'gesturechange']) addEventListener(g, e => e.preventDefault(), { passive: false }); // Safari would enlarge the whole page

// ------------------------------------------------------------------ the Home Screen, the Dock, the desktop

const share = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 14.5V3.5M8.2 7 12 3.3 15.8 7M8 10H6.2A1.2 1.2 0 0 0 5 11.2v8.1a1.2 1.2 0 0 0 1.2 1.2h11.6a1.2 1.2 0 0 0 1.2-1.2v-8.1a1.2 1.2 0 0 0-1.2-1.2H16"/></svg>';
const plus = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="3.4"/><path d="M12 8.4v7.2M8.4 12h7.2"/></svg>';
const step = (words, small, pic) => el('li', {}, el('div', {}, words, small ? el('small', {}, small) : ''), pic ? el('i', { html: pic }) : '');

function onHomeScreen() {
  const page = el('section', { id: 'install', role: 'dialog', 'aria-label': 'Put Deus on your Home Screen' }, el('img', { src: new URL('./icon-180.png', import.meta.url).href, alt: '' }),
    el('h2', {}, 'Put Deus on your Home Screen'), el('p', {}, `Then it opens like any other app, fills the screen, and works without internet.`),
    el('ol', {}, step('Tap Share', 'If you don\u2019t see it, tap the three dots first', share), step('Tap Add to Home Screen', 'It\u2019s further down the list', plus), step('Tap Add, then open Deus from its icon')),
    el('p', {}, 'Add your books after that. The icon keeps a shelf of its own.'),
    el('button.quiet', { onclick: () => { page.remove(); kept.set('deusHere', '1'); } }, 'Use it here instead'));
  body.append(page);
}

if (APPLE && !OWN_WINDOW && !kept.get('deusHere')) onHomeScreen();
let offer = null;
const inTools = go => { if ($('#lib-install')) return; const b = el('button.line', { id: 'lib-install', onclick: go }, 'Install'); $('.tools').insertBefore(b, $('#lib-add')); };
addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); offer = e;
  inTools(async () => { offer.prompt(); const { outcome } = await offer.userChoice; if (outcome === 'accepted') $('#lib-install').remove(); });
});
addEventListener('appinstalled', () => { const b = $('#lib-install'); if (b) b.remove(); toast(`Deus is installed on this ${DEVICE === 'Mac' || DEVICE === 'computer' ? DEVICE : 'device'}`); });
if (DEVICE === 'Mac' && !OWN_WINDOW && /Safari\//.test(navigator.userAgent) && !/Chrom|Edg|Firefox/.test(navigator.userAgent) && !kept.get('deusHere')) {
  inTools(async () => { if (await ask({ title: 'Put Deus in your Dock', text: 'In the menu at the top of the screen, choose File, then Add to Dock. Deus then opens in a window of its own and works without internet.', actions: [{ label: 'OK', kind: 'solid', value: true }] })) { kept.set('deusHere', '1'); $('#lib-install').remove(); } });
}
