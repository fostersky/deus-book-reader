const IDLE = 5 * 60;    // a page left lying open longer than this isn't being read
const BREAK = 30 * 60;  // back within this long, and it is still the same sitting

/** Counts the time spent with each book: only while it is open, on screen and in use. Times are in seconds. */
export class Clock {
  constructor(onMinute) {
    this.onMinute = onMinute;
    this.total = this.sitting = 0;
    this.from = this.until = 0;
    document.addEventListener('visibilitychange', () => document.hidden ? this.pause() : this.stir());
  }

  /** @param state what was saved with the book: {time, sitting, read} */
  open(state) {
    this.close();
    const s = state || {};
    this.total = s.time || 0;
    this.sitting = Date.now() - (s.read || 0) < BREAK * 1000 ? s.sitting || 0 : 0;
    this.seen = Date.now();
    this.on = true;
    this.from = performance.now();
    this.stir();
    this.said = this.face;
    this.timer = setInterval(() => this.tick(), 1000);
  }

  close() { this.count(); this.on = false; clearInterval(this.timer); }

  /** Somebody is here: a page turned, a button pressed, a finger on the glass. */
  stir() {
    if (!this.on || document.hidden) return;
    this.count();
    if (Date.now() - this.seen > BREAK * 1000) this.sitting = 0;
    this.seen = Date.now();
    this.until = performance.now() + IDLE * 1000;
    if (this.said && this.said !== this.face) this.tick();
  }

  pause() { this.count(); this.until = 0; }

  count() {
    const now = performance.now(), add = this.on ? Math.max(0, Math.min(now, this.until) - this.from) / 1000 : 0;
    this.total += add;
    this.sitting += add;
    this.from = now;
  }

  get running() { return !!this.on && performance.now() < this.until; }
  get face() { return `${Math.floor(this.total / 60)}|${Math.floor(this.sitting / 60)}|${this.running}`; }

  tick() {
    this.count();
    if (this.face === this.said) return;
    this.said = this.face;
    this.onMinute();
  }

  /** What to save with the book. */
  note() { this.count(); return { time: Math.round(this.total), sitting: Math.round(this.sitting) }; }
}

/** 40 → "Under a minute", 1500 → "25 min", 12120 → "3 h 22 min" */
export function spent(s) {
  const m = Math.floor((s || 0) / 60);
  if (m < 1) return 'Under a minute';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
