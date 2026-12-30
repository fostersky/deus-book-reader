import { $, $$, el } from './util.js';
import { native } from './native.js';
import { icon } from './icons.js';

export { icon };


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
    const d = $('#dialog'), before = document.activeElement, many = stack && actions.length > 4; // side by side then, or they'd be higher than the screen
    const end = v => {
      d.hidden = $('#veil').hidden = true;
      shut = null;
      if (input) native.typing(false);
      if (before && before.isConnected) before.focus({ preventScroll: true });
      done(v);
    };
    shut = end;
    const text = input && input !== true;
    const long = text && input.long;
    const field = long ? el('textarea', { value: input.value || '', 'aria-label': input.label, maxLength: 5000, rows: 4, spellcheck: false }) : input ? el('input', { type: text ? 'text' : 'password', value: text ? input.value || '' : '', 'aria-label': text ? input.label : null, maxLength: 300, autocomplete: 'off', spellcheck: false, enterkeyhint: 'done', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); end(field.value); } } }) : null; // or the same key press would go on to the button that gets the focus back
    d.replaceChildren(el('h2', {}, title), ...[].concat(words || []).map(t => el('p', {}, t)), field || '',
      el(`div.acts${stack ? '.stack' : ''}${many ? '.many' : ''}`, {}, actions.map(a => el(`button.${a.kind || 'line'}${a.on ? '.on' : ''}`, { 'aria-pressed': a.on === undefined ? null : String(a.on), onclick: () => end(a.value === undefined && field ? field.value : a.value) }, a.on ? el('i', { html: icon.tick }) : '', a.label))));
    d.classList.toggle('high', !!field); // leaves room for the on-screen keyboard
    d.classList.toggle('broad', !!many);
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
  const all = $$('button, input, textarea, [tabindex="0"]', layer).filter(usable);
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
