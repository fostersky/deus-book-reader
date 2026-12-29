// The reading clock, run through a simulated day.
let T = 1e6, WALL = 1.8e12; const timers = new Set(), on = {};
globalThis.document = { hidden: false, addEventListener: (t, f) => { (on[t] = on[t] || []).push(f); } };
Object.defineProperty(globalThis, 'performance', { value: { now: () => T }, configurable: true });
Date.now = () => WALL;
globalThis.setInterval = (f, ms) => { const t = { f, ms, next: T + ms }; timers.add(t); return t; };
globalThis.clearInterval = t => timers.delete(t);
const pass = (sec, each) => { for (let i = 0; i < sec; i++) { T += 1000; WALL += 1000; for (const t of [...timers]) if (T >= t.next) { t.next += t.ms; t.f(); } if (each && i % each === each - 1) c.stir(); } };
const sleepDevice = sec => { WALL += sec * 1000; }; // the machine sleeps: the wall clock moves, the other one doesn't
const hide = h => { document.hidden = h; for (const f of on.visibilitychange) f(); };
const { Clock, spent } = await import('../web/js/clock.js');
let minutes = 0; const c = new Clock(() => minutes++);
let bad = 0; const is = (what, got, want, give = 1) => { const ok = typeof want === 'number' ? Math.abs(got - want) <= give : got === want; if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', what, Math.round(got) || got, ok ? '' : `(wanted ${want})`); };
c.open({}); pass(600, 60); is('ten minutes, a page a minute', c.total, 600); is('  and it announced each minute', minutes, 10);
pass(1200); is('then twenty minutes untouched adds five', c.total, 900); is('  and says it is paused', c.running, false);
c.stir(); is('a page turned starts it again', c.running, true); pass(60); is('  one more minute', c.total, 960);
hide(true); pass(600); is('ten minutes with the screen off adds nothing', c.total, 960); hide(false); pass(30); is('back again', c.total, 990); is('  still the same sitting', c.sitting, 990);
hide(true); sleepDevice(3600 * 3); hide(false); pass(120); is('three hours asleep, then two minutes', c.total, 1110); is('  that is a new sitting', c.sitting, 120);
c.close(); const kept = { ...c.note(), read: WALL }; pass(300); is('closed: nothing more is counted', c.total, 1110);
sleepDevice(600); c.open(kept); pass(60); is('reopened ten minutes later', c.total, 1170); is('  same sitting', c.sitting, 180);
c.close(); const kept2 = { ...c.note(), read: WALL }; sleepDevice(86400); c.open(kept2); pass(60); is('reopened next day', c.total, 1230); is('  new sitting', c.sitting, 60);
c.close(); c.open({ time: 50 }); pass(5); is('another book keeps its own time', c.total, 55);
for (const [s, w] of [[0, 'Under a minute'], [59, 'Under a minute'], [60, '1 min'], [3599, '59 min'], [3600, '1 h'], [3660, '1 h 1 min'], [12120, '3 h 22 min'], [360000, '100 h']]) is(`${s} s reads`, spent(s), w);
console.log(bad ? `${bad} WRONG` : 'all right'); process.exit(0);
