import { clamp } from './util.js';
import { sheet } from './stage.js';
import { css } from './tone.js';

const COLS = 44;

/** Stand-in for Stage on a device that can't give the page WebGL: same book, drawn in strips. */
export class FlatStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.x = canvas.getContext('2d', { alpha: false });
    this.tex = new Map();
    this.row = new Float32Array((COLS + 1) * 2);
  }
  resize(w, h) { this.W = w; this.H = h; if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } }
  has(k) { return this.tex.has(k); }
  put(k, source) {
    const c = document.createElement('canvas');
    c.width = source.width; c.height = source.height;
    c.getContext('2d', { alpha: false }).drawImage(source, 0, 0);
    this.tex.set(k, c);
  }
  drop(k) { this.tex.delete(k); }
  clear() { this.tex.clear(); }

  render(s) {
    const { x, W, H } = this;
    const v = s.view || { x: 0, y: 0, z: 1 };
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    x.setTransform(v.z, 0, 0, v.z, W / 2 + (s.shift + v.x) * v.z, H / 2 - v.y * v.z + (s.drop || 0) * v.z);
    if (s.board) { x.fillStyle = css(s.look.cover); x.fillRect(s.board.l, -s.board.h, s.board.r - s.board.l, s.board.h * 2); }
    x.fillStyle = css(s.look.edge);
    x.fillRect(-s.pw - s.stackL, -s.ph / 2 + 2, s.stackL, s.ph - 4);
    x.fillRect(s.pw, -s.ph / 2 + 2, s.stackR, s.ph - 4);
    for (const [ref, side] of [[s.left, -1], [s.right, 1]]) {
      if (!ref) continue;
      const w = ref.hard ? s.cw : s.pw, h = ref.hard ? s.ch : s.ph;
      this.flat(this.tex.get(ref.key), s, side > 0 ? 0 : -w, w, h);
      if (!ref.hard) this.fold(side, w, h);
    }
    if (s.marks && s.marks.length) {
      x.globalCompositeOperation = s.look.dark ? 'screen' : 'multiply';
      for (const m of s.marks) {
        const l = Math.min(m.x0, m.x1), t = -Math.max(m.y0, m.y1), w = Math.abs(m.x1 - m.x0), h = Math.abs(m.y1 - m.y0), r = Math.min(h * 0.17, w / 2);
        x.fillStyle = css(m.tint);
        x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath(); x.fill();
      }
      x.globalCompositeOperation = 'source-over';
    }
    for (let i = s.leaves.length - 1; i >= 0; i--) if (s.leaves[i].t < 0.5) this.leaf(s.leaves[i], s);
    for (const l of s.leaves) if (l.t >= 0.5) this.leaf(l, s);
  }
  flat(t, s, x0, w, h) {
    if (t) this.x.drawImage(t, x0, -h / 2, w, h);
    else { this.x.fillStyle = css(s.look.paper); this.x.fillRect(x0, -h / 2, w, h); }
  }
  fold(side, w, h) {
    const g = this.x.createLinearGradient(0, 0, side * w * 0.14, 0);
    g.addColorStop(0, 'rgba(30,18,8,.42)'); g.addColorStop(0.25, 'rgba(30,18,8,.14)'); g.addColorStop(1, 'rgba(30,18,8,0)');
    this.x.fillStyle = g; this.x.fillRect(side > 0 ? 0 : -w, -h / 2, w, h);
  }
  leaf(l, s) {
    const { x, row } = this, w = l.hard ? s.cw : s.pw, h = l.hard ? s.ch : s.ph, far = this.H * 4.4;
    sheet(clamp(l.t, 0, 1), w, l.hard, row);
    x.globalAlpha = l.fade ?? 1;
    for (let i = 0; i < COLS; i++) {
      const a = 1 / (1 - row[i * 2 + 1] / far), b = 1 / (1 - row[i * 2 + 3] / far);
      const xa = row[i * 2] * a, xb = row[i * 2 + 2] * b, back = xb < xa;
      const t = this.tex.get(back ? l.back : l.front);
      const hh = h * (a + b) / 2, x0 = Math.min(xa, xb), ww = Math.abs(xb - xa) + 0.8;
      if (t) x.drawImage(t, (back ? COLS - 1 - i : i) / COLS * t.width, 0, t.width / COLS, t.height, x0, -hh / 2, ww, hh);
      else { x.fillStyle = css(s.look.paper); x.fillRect(x0, -hh / 2, ww, hh); }
      const lean = (row[i * 2 + 3] - row[i * 2 + 1]) / (w / COLS);
      x.fillStyle = `rgba(30,18,8,${clamp(Math.abs(lean) * (back ? 0.42 : 0.22) + 0.3 * Math.exp(-i / COLS * 46), 0, 0.6)})`;
      x.fillRect(x0, -hh / 2, ww, hh);
    }
    x.globalAlpha = 1;
  }
}
