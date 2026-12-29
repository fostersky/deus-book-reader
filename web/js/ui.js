import { $, $$, el } from './util.js';
import { native } from './native.js';

const S = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const icon = {
  back: S('<path d="M14.5 5 7.5 12l7 7"/>'),
  close: S('<path d="M6 6l12 12M18 6 6 18"/>'),
  add: S('<path d="M12 5v14M5 12h14"/>'),
  toc: S('<path d="M8.5 6H20M8.5 12H20M8.5 18H20M4 6h.01M4 12h.01M4 18h.01"/>'),
  look: S('<path d="M3 18.5 8 6l5 12.5M4.7 14.3h6.6M21 18.5v-7M21 15a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"/>'),
  down: S('<rect x="3.5" y="3.5" width="17" height="8" rx="1"/><path d="M7 15.5h10M12 15v5.5M9.5 18.2l2.5 2.5 2.5-2.5"/>'),
  up: S('<rect x="6" y="13" width="12" height="7.5" rx="1"/><path d="M12 10V3.5M9.5 5.8 12 3.3l2.5 2.5"/>'),
  grid: S('<rect x="4" y="4" width="6" height="7" rx=".6"/><rect x="14" y="4" width="6" height="7" rx=".6"/><rect x="4" y="14" width="6" height="6" rx=".6"/><rect x="14" y="14" width="6" height="6" rx=".6"/>'),
  shelf: S('<rect x="8.5" y="4" width="7" height="13" rx=".8"/><path d="M5 6.5v8.5M19 6.5v8.5M4 20.5h16"/>'),
  more: S('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="2.6"/>'),
  tick: S('<path d="M5 12.5 10 17.5 19.5 7"/>'),
  tune: S('<path d="M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9"/><circle cx="15.2" cy="7.5" r="2.2"/><circle cx="8.8" cy="16.5" r="2.2"/>'),
  pen: S('<path d="M4.5 19.5 5.6 15 16.3 4.3a1.6 1.6 0 0 1 2.3 0l1.1 1.1a1.6 1.6 0 0 1 0 2.3L9 18.4z"/>'),
  photo: S('<rect x="3.5" y="5" width="17" height="14" rx="1.2"/><circle cx="9" cy="10" r="1.7"/><path d="m4 17 5-4 3.5 2.8L16 12l4.2 4"/>'),
  prev: S('<path d="M14.5 5 7.5 12l7 7"/>'),
  next: S('<path d="m9.5 5 7 7-7 7"/>'),
};

export function label(b, ic, text) { b.innerHTML = icon[ic]; b.append(el('span', {}, text)); b.setAttribute('aria-label', text); }

// -------------------------------------------------------------------- toast

let gone = 0;
export function toast(message, { ms = 3200, progress } = {}) {
  const t = $('#toast');
  clearTimeout(gone);
  t.replaceChildren(message);
  if (progress !== undefined) t.append(el('div.thread', {}, el('i', { style: `width:${Math.round(progress * 100)}%` })));
  t.hidden = false;
  if (ms) gone = setTimeout(() => { t.hidden = true; }, ms);
}
export function hush() { clearTimeout(gone); $('#toast').hidden = true; }

// -------------------------------------------------------------------- dialog

let shut = null;
/**
 * Resolves with the chosen action's value, or null when dismissed.
 * @param input true for a password, or {value, label} for a line of text; an action without a value then returns what was typed
 */
export function ask({ title, text: words, actions, stack, input }) {
  if (shut) shut(null);
  return new Promise(done => {
    const d = $('#dialog'), before = document.activeElement;
    const end = v => {
      d.hidden = $('#veil').hidden = true;
      shut = null;
      if (input) native.typing(false);
      if (before && before.isConnected) before.focus({ preventScroll: true });
      done(v);
    };
    shut = end;
    const text = input && input !== true;
    const field = input ? el('input', { type: text ? 'text' : 'password', value: text ? input.value || '' : '', 'aria-label': text ? input.label : null, maxLength: 300, autocomplete: 'off', spellcheck: false, enterkeyhint: 'done', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); end(field.value); } } }) : null; // or the same key press would go on to the button that gets the focus back
    d.replaceChildren(el('h2', {}, title), ...[].concat(words || []).map(t => el('p', {}, t)), field || '',
      el(`div.acts${stack ? '.stack' : ''}`, {}, actions.map(a => el(`button.${a.kind || 'line'}${a.on ? '.on' : ''}`, { 'aria-pressed': a.on === undefined ? null : String(a.on), onclick: () => end(a.value === undefined && field ? field.value : a.value) }, a.on ? el('i', { html: icon.tick }) : '', a.label))));
    d.classList.toggle('high', !!field); // leaves room for the on-screen keyboard
    d.hidden = $('#veil').hidden = false;
    if (field) { field.spellcheck = false; native.typing(true); field.focus(); if (text) field.setSelectionRange(field.value.length, field.value.length); } else ($('button.on', d) || $('button', d)).focus({ preventScroll: true });
  });
}
export const asking = () => !!shut;
export const dismiss = () => { if (shut) shut(null); };
$('#veil').addEventListener('click', dismiss);

// -------------------------------------------------------------------- moving about with the D-pad

const usable = n => !n.disabled && n.offsetParent !== null && getComputedStyle(n).visibility !== 'hidden';

/** Moves the focus to the nearest control that way, within the frontmost layer. */
export function step(layer, dir) {
  const all = $$('button, input, [tabindex="0"]', layer).filter(usable);
  if (!all.length) return false;
  const cur = document.activeElement;
  if (!layer.contains(cur) || !all.includes(cur)) { all[0].focus(); return true; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, least = Infinity;
  for (const n of all) {
    if (n === cur) continue;
    const r = n.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const ahead = dir === 'left' ? a.left - r.right : dir === 'right' ? r.left - a.right : dir === 'up' ? a.top - r.bottom : r.top - a.bottom;
    if (ahead < -4) continue;
    const side = dir === 'left' || dir === 'right' ? Math.max(0, Math.max(r.top - a.bottom, a.top - r.bottom)) * 3 + Math.abs(y - ay) * 0.4 : Math.max(0, Math.max(r.left - a.right, a.left - r.right)) * 2 + Math.abs(x - ax) * 0.3;
    const cost = Math.max(0, ahead) + side;
    if (cost < least) { least = cost; best = n; }
  }
  if (!best) return false;
  best.focus({ preventScroll: true });
  best.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return true;
}

/** Left and right on a slider move it. Returns false when the focus is on anything else. */
export function nudge(dir, repeat = 0) {
  const n = document.activeElement;
  if (!n || n.type !== 'range') return false;
  if (n.nudge) { n.nudge(dir); return true; }
  const reach = n.max - n.min, by = Math.max(+n.step || 1, reach / (repeat > 6 ? 16 : 40));
  n.value = +n.value + dir * by;
  n.dispatchEvent(new Event('input'));
  n.dispatchEvent(new Event('change'));
  return true;
}

export function press() {
  const n = document.activeElement;
  if (n && n.click && n !== document.body) n.click();
}
