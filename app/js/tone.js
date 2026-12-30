// The papers, and how a book's own colours are carried onto them.
export const PAPERS = {
  cream: { name: 'Cream', paper: [243, 234, 214], ink: [38, 29, 20], link: [122, 66, 28], edge: [214, 200, 172], dark: false },
  white: { name: 'White', paper: [250, 249, 245], ink: [24, 23, 22], link: [36, 72, 128], edge: [218, 215, 206], dark: false },
  parchment: { name: 'Parchment', paper: [226, 204, 162], ink: [51, 33, 16], link: [116, 48, 18], edge: [191, 166, 122], dark: false },
  grey: { name: 'Gray', paper: [214, 212, 206], ink: [30, 30, 30], link: [38, 66, 116], edge: [184, 182, 176], dark: false },
  sage: { name: 'Sage', paper: [217, 226, 203], ink: [28, 36, 24], link: [36, 84, 60], edge: [188, 199, 171], dark: false },
  rose: { name: 'Rose', paper: [240, 218, 209], ink: [50, 27, 26], link: [132, 42, 50], edge: [213, 188, 179], dark: false },
  night: { name: 'Night', paper: [20, 18, 15], ink: [208, 196, 170], link: [222, 176, 104], edge: [44, 39, 32], dark: true },
  black: { name: 'Black', paper: [0, 0, 0], ink: [190, 182, 165], link: [214, 169, 100], edge: [34, 31, 26], dark: true },
};

export const css = (c, a = 1) => a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const contrast = (a, b) => { const x = lum(a) + 0.05, y = lum(b) + 0.05; return x > y ? x / y : y / x; };

const seen = new Map();
/** "rgb(1, 2, 3)" -> [1, 2, 3, alpha] */
export function rgba(s) {
  let c = seen.get(s);
  if (c) return c;
  let m = /^rgba?\(([^)]+)\)/.exec(s);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    c = [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  } else if ((m = /^color\(srgb ([^)]+)\)/.exec(s))) {
    const p = m[1].split(/[\s/]+/).filter(Boolean).map(parseFloat);
    c = [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1];
  } else c = [0, 0, 0, s === 'transparent' ? 0 : 1];
  seen.set(s, c);
  return c;
}

const spread = c => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);

function lighten(c) { // keep the hue, lift it until it reads on a dark page
  let t = 0, out = c;
  while (t < 1 && lum(out) < 0.32) { t += 0.08; out = mix(c, [255, 244, 224], t); }
  return out;
}

export function makeTone(key) {
  const p = PAPERS[key] || PAPERS.cream;
  return {
    ...p, key,
    /** text colour on a given background (the paper, or a box the book has coloured) */
    text(c, bg) {
      const on = bg || p.paper;
      if (p.dark && !bg) {
        if (spread(c) < 42) return mix(p.paper, p.ink, Math.max(0.5, Math.min(1, 1.12 - Math.sqrt(lum(c)))));
        return lum(c) < 0.32 ? lighten(c) : c;
      }
      if (!bg && lum(c) < 0.045 && spread(c) < 42) return p.ink;
      if (contrast(c, on) < 2.1) return lum(on) > 0.3 ? p.ink : [240, 230, 210];
      return c;
    },
    /** a box colour, or null when it would only repeat the paper */
    fill(c) {
      if (c[3] < 0.02) return null;
      if (!p.dark) return lum(c) > 0.93 ? null : c;
      if (spread(c) < 42 && lum(c) > 0.75) return null;
      const d = mix(p.paper, c, 0.22 + 0.2 * (1 - lum(c)));
      return [d[0], d[1], d[2], c[3]];
    },
    line(c) {
      if (p.dark) return spread(c) < 42 ? mix(p.paper, p.ink, 0.45) : lighten(c);
      return lum(c) < 0.045 && spread(c) < 42 ? p.ink : c;
    },
  };
}

/** Used by the tests: paints a page exactly as the book specifies it, black on white. */
export const PLAIN = {
  key: 'plain', paper: [255, 255, 255], ink: [0, 0, 0], link: null, dark: false,
  text: c => c, fill: c => c[3] < 0.02 ? null : c, line: c => c,
};
