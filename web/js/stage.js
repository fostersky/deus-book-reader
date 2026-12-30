import { clamp } from './util.js';

const COLS = 44, ROWS = 14;       // the sheet's mesh
const LAG = 0.46;                 // how far the free edge runs ahead of the spine: more is softer paper
const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

/**
 * Where a turning sheet is. s runs 0..1 from the spine to the free edge, t is how far it has turned.
 * Each bit of paper leans at its own angle; adding those leanings up along s gives the curve.
 */
export function sheet(t, width, hard, out) {
  const n = COLS;
  let x = 0, z = 0;
  out[0] = 0; out[1] = 0;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n;
    const a = Math.PI * (hard ? t : smooth(t * (1 + LAG) - LAG * (1 - s)));
    x += Math.cos(a) * width / n;
    z += Math.sin(a) * width / n;
    out[(i + 1) * 2] = x; out[(i + 1) * 2 + 1] = z;
  }
  return out;
}
const probe = new Float32Array((COLS + 1) * 2);
/** The free edge's distance from the spine, as a share of the page width (1 = lying right, -1 = lying left). */
export function edgeAt(t, hard) { sheet(t, 1, hard, probe); return probe[COLS * 2]; }
/** The turn that puts the free edge there: this is what makes the paper follow a finger. */
export function turnFor(x, hard) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (edgeAt(m, hard) > x) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

// How far over a sheet *looks*, 0..1, judged by the swing of its free edge. Timing a turn by this
// rather than by t makes the paper answer at once and settle gently, with no dead time at either end.
const STEPS = 240, leans = new Float32Array(STEPS + 1);
for (let i = 0; i <= STEPS; i++) { sheet(i / STEPS, 1, false, probe); leans[i] = 0.84 * Math.atan2(probe[COLS * 2 + 1], probe[COLS * 2]) / Math.PI + 0.16 * i / STEPS; }
leans[STEPS] = 1;
export function leanOf(t, hard) {
  if (hard) return t;
  const f = clamp(t, 0, 1) * STEPS, i = Math.min(STEPS - 1, Math.floor(f));
  return leans[i] + (leans[i + 1] - leans[i]) * (f - i);
}
export function turnAt(lean, hard) {
  if (hard || lean <= 0 || lean >= 1) return clamp(lean, 0, 1);
  let lo = 0, hi = STEPS;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (leans[m] <= lean) lo = m; else hi = m; }
  return (lo + (lean - leans[lo]) / Math.max(1e-6, leans[hi] - leans[lo])) / STEPS;
}

const VS = `
attribute vec3 aPos; attribute vec3 aNormal; attribute vec2 aUv;
uniform vec2 uRes; uniform float uFar; uniform vec4 uView; // x, y, zoom, -
varying vec2 vUv; varying vec3 vN; varying vec2 vAt;
void main(){
  vec3 p = vec3((aPos.xy + uView.xy) * uView.z, aPos.z * uView.z);
  float w = 1.0 - p.z / uFar;
  gl_Position = vec4(p.x * 2.0 / uRes.x, p.y * 2.0 / uRes.y, -p.z / uFar * 0.5, 1.0);
  gl_Position.w = w;
  gl_Position.z *= w;
  vUv = aUv; vN = aNormal; vAt = aPos.xy;
}`;

const COMMON = `
precision highp float;
varying vec2 vUv; varying vec3 vN; varying vec2 vAt;
uniform float uDark;
float hash(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
// how the light falls off into the fold; d is the distance from the spine in page widths
float fold(float d){
  float k = mix(1.0, 0.75, uDark);
  return 1.0 - k * (0.32 * exp(-d * 50.0) + 0.15 * exp(-d * 12.0)) + 0.014 * smoothstep(0.06, 0.22, d) * (1.0 - smoothstep(0.3, 0.7, d));
}
// shadow on paper is brown, not grey
vec3 warm(float l){ return l >= 1.0 ? vec3(l) : pow(vec3(max(l, 0.0)), vec3(0.88, 1.0, 1.16)); }`;

// The flat pages carry, row by row, where each turning sheet is above them.
const PAGE_VS = `
attribute vec2 aPos; attribute vec2 aUv; attribute vec4 aS0; attribute vec4 aS1; attribute vec4 aS2;
uniform vec2 uRes; uniform vec4 uView;
varying vec2 vUv; varying vec2 vAt; varying vec4 vS0; varying vec4 vS1; varying vec4 vS2; varying vec3 vN;
void main(){
  vec2 p = (aPos + uView.xy) * uView.z;
  gl_Position = vec4(p.x * 2.0 / uRes.x, p.y * 2.0 / uRes.y, 0.0, 1.0);
  vUv = aUv; vAt = aPos; vS0 = aS0; vS1 = aS1; vS2 = aS2; vN = vec3(0.0, 0.0, 1.0);
}`;

const PAGE_FS = COMMON + `
varying vec4 vS0; varying vec4 vS1; varying vec4 vS2; // edge right, edge left, height right, height left
uniform sampler2D uTex; uniform float uSide; uniform float uHasTex; uniform vec3 uPaper; uniform float uFlat; uniform float uW;
float thrown(vec4 s){
  if (uSide > 0.0) {
    // the sheet's own shadow, falling to the right of it: crisp near the paper, soft from high up
    float h = s.z / uW, soft = uW * (0.025 + 0.30 * h);
    float a = 0.50 * smoothstep(0.0, 0.10, h) * (1.0 - 0.42 * h);
    return a * (1.0 - smoothstep(s.x - soft * 0.6, s.x + soft, vAt.x));
  }
  // the page about to be covered darkens just ahead of the sheet
  float h = s.w / uW, soft = uW * (0.03 + 0.22 * h);
  float a = 0.44 * smoothstep(0.0, 0.10, h) * (1.0 - 0.5 * h) * smoothstep(0.0, 0.30, -s.y / uW);
  return a * exp(-max(0.0, s.y - vAt.x) / soft);
}
void main(){
  vec3 c = uHasTex > 0.5 ? texture2D(uTex, vUv).rgb : uPaper;
  float d = uSide > 0.0 ? vUv.x : 1.0 - vUv.x;
  float k = mix(1.0, 1.3, uDark);
  float light = mix(fold(d), 1.0, uFlat);
  light *= (1.0 - min(0.8, k * thrown(vS0))) * (1.0 - min(0.8, k * thrown(vS1))) * (1.0 - min(0.8, k * thrown(vS2)));
  gl_FragColor = vec4(c * warm(light), 1.0);
}`;

const LEAF_FS = COMMON + `
uniform sampler2D uTex; uniform float uHasTex; uniform vec3 uPaper; uniform float uBack; uniform float uHard; uniform float uLift; uniform float uPx; uniform float uFade;
void main(){
  float s = vUv.x; // from the spine out
  vec2 uv = vec2(uBack > 0.5 ? 1.0 - s : s, vUv.y);
  vec3 c = uHasTex > 0.5 ? texture2D(uTex, uv).rgb : uPaper;
  vec3 n = normalize(vN) * (uBack > 0.5 ? -1.0 : 1.0);
  vec3 L = normalize(vec3(-0.34, 0.30, 1.0));
  float lit = dot(n, L) / L.z;
  float shade = mix(1.0, clamp(0.40 + 0.60 * lit, 0.24, 1.10), smoothstep(0.0, 0.06, uLift));
  // light coming through the sheet when it stands up
  shade += (1.0 - uHard) * 0.10 * (1.0 - abs(n.z)) * uLift;
  float edge = (1.0 - smoothstep(0.0, 1.6 * uPx, 1.0 - s)) * uLift * 0.22;
  float light = mix(fold(s), 1.0, uHard) * shade - edge;
  vec3 col = c * warm(light);
  // a dark page needs a glint, or the bend disappears
  col += uDark * uLift * vec3(0.150, 0.124, 0.088) * (0.25 + 0.75 * pow(clamp(lit, 0.0, 1.15), 2.0)) * (1.0 - n.z * n.z) ;
  col += uDark * uLift * vec3(0.16, 0.13, 0.09) * (1.0 - smoothstep(0.0, 2.2 * uPx, 1.0 - s));
  gl_FragColor = vec4(col * uFade, uFade);
}`;

const TABLE_FS = `
precision highp float;
varying vec2 vUv; varying vec3 vN; varying vec2 vAt;
uniform vec2 uRes; uniform float uDark;
uniform vec4 uBoard;  // left, right, half height, corner
uniform vec4 uStack;  // page width, left stack, right stack, half page height
uniform vec3 uBoardC; uniform vec3 uEdgeC; uniform vec4 uView; uniform float uGlow;
float hash(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float box(vec2 p, vec2 a, vec2 b, float r){ vec2 c = (a + b) * 0.5, h = (b - a) * 0.5 - r; vec2 q = abs(p - c) - h; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  vec2 scr = (vUv - 0.5) * uRes;            // screen pixels, centre origin
  vec2 p = scr / uView.z - uView.xy;        // book pixels, spine origin
  // the table: black, with a little warm light from above
  vec2 g = scr / uRes.y - vec2(0.0, 0.62);
  float glow = exp(-dot(g * vec2(0.85, 1.25), g * vec2(0.85, 1.25)) * 1.9) * uGlow;
  vec3 col = vec3(0.105, 0.078, 0.050) * glow;
  if (uBoard.y > uBoard.x) {
    float d = box(p, vec2(uBoard.x, -uBoard.z), vec2(uBoard.y, uBoard.z), uBoard.w);
    float under = box(p + vec2(0.0, 5.0), vec2(uBoard.x, -uBoard.z), vec2(uBoard.y, uBoard.z), uBoard.w);
    col *= mix(0.25, 1.0, smoothstep(0.0, 60.0, under));
    float a = clamp(0.5 - d, 0.0, 1.0);
    float rim = smoothstep(-3.0, 0.0, d) * 0.5 + 0.8;
    float grain = 0.94 + 0.12 * hash(floor(p * 0.8));
    col = mix(col, uBoardC * rim * grain, a);
  }
  float h = uStack.w;
  float inL = step(0.5, uStack.y) * step(-uStack.x - uStack.y, p.x) * step(p.x, -uStack.x + 1.0);
  float inR = step(0.5, uStack.z) * step(uStack.x - 1.0, p.x) * step(p.x, uStack.x + uStack.z);
  if (inL + inR > 0.0) {
    float out_ = p.x > 0.0 ? p.x - uStack.x : -uStack.x - p.x;   // distance out from the page
    float hh = h - 1.0 - out_ * 0.16;
    float a = clamp(hh - abs(p.y) + 0.5, 0.0, 1.0);
    float line = hash(vec2(floor(out_ * 0.75 + 0.5), 7.0 + step(0.0, p.x)));
    float w = p.x > 0.0 ? uStack.z : uStack.y;
    float shade = 0.60 + 0.30 * line - 0.22 * (1.0 - smoothstep(0.0, 4.0, out_)) - 0.18 * smoothstep(w * 0.5, w, out_);
    col = mix(col, uEdgeC * shade, a);
  }
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0; // keeps the dark gradient from banding
  gl_FragColor = vec4(col, 1.0);
}`;

// A stretch of words lit up on a flat page, as if by a highlighter: laid over the print without hiding it.
const MARK_VS = `
attribute vec2 aPos; attribute vec2 aAt; attribute vec2 aHalf;
uniform vec2 uRes; uniform vec4 uView;
varying vec2 vAt; varying vec2 vHalf;
void main(){ vec2 p = (aPos + uView.xy) * uView.z; gl_Position = vec4(p.x * 2.0 / uRes.x, p.y * 2.0 / uRes.y, 0.0, 1.0); vAt = aAt; vHalf = aHalf; }`;
const MARK_FS = `
precision highp float;
varying vec2 vAt; varying vec2 vHalf; uniform vec3 uTint; uniform float uDark; uniform float uZoom;
void main(){
  float r = min(vHalf.y * 0.34, vHalf.x);
  vec2 q = abs(vAt) - vHalf + r;
  float a = clamp(0.5 - (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r) * uZoom, 0.0, 1.0);
  gl_FragColor = vec4(uDark > 0.5 ? uTint * a : mix(vec3(1.0), uTint, a), 1.0);
}`;

/**
 * The open book: table, covers, page edges, the two pages, and any sheets in the air.
 * Units are device pixels with the origin at the middle of the spine, y up.
 */
export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const opt = { alpha: false, antialias: true, depth: true, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' };
    this.gl = canvas.getContext('webgl2', opt) || canvas.getContext('webgl', opt);
    if (!this.gl) throw new Error('no webgl');
    this.two = typeof WebGL2RenderingContext !== 'undefined' && this.gl instanceof WebGL2RenderingContext;
    this.tex = new Map();
    this.lost = false;
    this.onrestore = null;
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.tex.clear(); this.build(); if (this.onrestore) this.onrestore(); });
    this.build();
  }

  build() {
    const gl = this.gl;
    const prog = (vs, fs, attrs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      attrs.forEach((n, i) => gl.bindAttribLocation(p, i, n));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, name); }
      return { p, u };
    };
    const solid = ['aPos', 'aNormal', 'aUv'];
    this.pageP = prog(PAGE_VS, PAGE_FS, ['aPos', 'aUv', 'aS0', 'aS1', 'aS2']);
    this.leafP = prog(VS, LEAF_FS, solid); this.tableP = prog(VS, TABLE_FS, solid);
    this.markP = prog(MARK_VS, MARK_FS, ['aPos', 'aAt', 'aHalf']);
    this.quad = gl.createBuffer();
    this.strip = new Float32Array((ROWS + 1) * 2 * 16);
    this.mesh = gl.createBuffer();
    this.verts = new Float32Array((COLS + 1) * (ROWS + 1) * 8);
    const idx = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const a = r * (COLS + 1) + c, b = a + 1, d = a + COLS + 1, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    this.count = idx.length;
    this.index = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  }

  resize(w, h) {
    this.W = w; this.H = h;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  // ------------------------------------------------------------------ pages as textures

  has(key) { return this.tex.has(key); }

  put(key, source) {
    const gl = this.gl;
    if (this.lost) return;
    this.drop(key);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (this.two) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.tex.set(key, t);
  }

  drop(key) {
    const t = this.tex.get(key);
    if (t) { this.gl.deleteTexture(t); this.tex.delete(key); }
  }

  clear() { for (const k of [...this.tex.keys()]) this.drop(k); }

  // ------------------------------------------------------------------ drawing

  /**
   * @param s {
   *   pw, ph           page size
   *   left, right      what lies flat: a texture key, 'blank', or null for nothing
   *   leaves           [{front, back, t, twist, hard}], in reading order
   *   stackL, stackR   thickness of the pages on each side
   *   board            {l, r, h} cover edges showing round the pages, or null
   *   shift, drop      how far the whole book sits off centre
   *   view             {x, y, z}
   *   cw, ch           size of the cover boards
   *   look             {paper, edge, dark, cover}
   *   marks            [{x0, y0, x1, y1, tint}], words lit up on the flat pages
   * }
   */
  render(s) {
    const gl = this.gl;
    if (this.lost || gl.isContextLost()) return;
    const { W, H } = this;
    const far = H * 4.4;
    const view = [s.shift + (s.view ? s.view.x : 0), (s.view ? s.view.y : 0) - (s.drop || 0), s.view ? s.view.z : 1, 0];
    const rgb = c => [c[0] / 255, c[1] / 255, c[2] / 255];
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // the table and everything that never moves
    gl.useProgram(this.tableP.p);
    let u = this.tableP.u;
    gl.uniform2f(u.uRes, W, H);
    gl.uniform1f(u.uFar, far);
    gl.uniform1f(u.uDark, s.look.dark ? 1 : 0);
    gl.uniform1f(u.uGlow, s.look.glow ?? 1);
    const b = s.board;
    gl.uniform4f(u.uBoard, b ? b.l : 1, b ? b.r : 0, b ? b.h : 0, 7);
    gl.uniform4f(u.uStack, s.pw, s.stackL, s.stackR, s.ph / 2);
    gl.uniform3fv(u.uBoardC, rgb(s.look.cover));
    gl.uniform3fv(u.uEdgeC, rgb(s.look.edge));
    gl.uniform4fv(u.uView, view);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    const zx = W / 2 / view[2], zy = H / 2 / view[2]; // covers the screen wherever the book has been moved to
    this.plane(-zx - view[0], -zy - view[1], zx - view[0], zy - view[1], 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    // the two pages lying flat
    const leaves = s.leaves.map((l, i) => this.pose(l, s, i, s.leaves.length));
    gl.useProgram(this.pageP.p);
    u = this.pageP.u;
    gl.uniform2f(u.uRes, W, H);
    gl.uniform4fv(u.uView, view);
    gl.uniform1f(u.uDark, s.look.dark ? 1 : 0);
    gl.uniform3fv(u.uPaper, rgb(s.look.paper));
    gl.uniform1i(u.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
    for (const [ref, side] of [[s.left, -1], [s.right, 1]]) {
      if (!ref) continue;
      const w = ref.hard ? s.cw : s.pw, h = ref.hard ? s.ch : s.ph;
      const t = this.tex.get(ref.key);
      gl.uniform1f(u.uSide, side);
      gl.uniform1f(u.uW, w);
      gl.uniform1f(u.uFlat, ref.hard ? 0.55 : 0);
      gl.uniform1f(u.uHasTex, t ? 1 : 0);
      gl.bindTexture(gl.TEXTURE_2D, t || null);
      this.sheetBelow(side > 0 ? 0 : -w, side > 0 ? w : 0, h, leaves);
    }

    if (s.marks && s.marks.length) this.light(s, view);
    if (!leaves.length) return;
    gl.useProgram(this.leafP.p);
    u = this.leafP.u;
    gl.uniform2f(u.uRes, W, H);
    gl.uniform1f(u.uFar, far);
    gl.uniform4fv(u.uView, view);
    gl.uniform1f(u.uDark, s.look.dark ? 1 : 0);
    gl.uniform3fv(u.uPaper, rgb(s.look.paper));
    gl.uniform1i(u.uTex, 0);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.attributes(3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index);
    for (const l of leaves) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh);
      gl.bufferData(gl.ARRAY_BUFFER, l.verts, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      gl.uniform1f(u.uHard, l.hard ? 1 : 0);
      gl.uniform1f(u.uLift, l.lift);
      gl.uniform1f(u.uPx, 1 / l.w);
      gl.uniform1f(u.uFade, l.fade);
      for (const back of [0, 1]) {
        const t = this.tex.get(back ? l.back : l.front);
        gl.cullFace(back ? gl.FRONT : gl.BACK);
        gl.uniform1f(u.uBack, back);
        gl.uniform1f(u.uHasTex, t ? 1 : 0);
        gl.bindTexture(gl.TEXTURE_2D, t || null);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
  }

  light(s, view) {
    const gl = this.gl, { u } = this.markP;
    gl.useProgram(this.markP.p);
    gl.uniform2f(u.uRes, this.W, this.H);
    gl.uniform4fv(u.uView, view);
    gl.uniform1f(u.uZoom, view[2]);
    gl.uniform1f(u.uDark, s.look.dark ? 1 : 0);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    if (s.look.dark) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); else gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    this.attributes(3);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    for (const m of s.marks) {
      const cx = (m.x0 + m.x1) / 2, cy = (m.y0 + m.y1) / 2, hx = Math.abs(m.x1 - m.x0) / 2, hy = Math.abs(m.y1 - m.y0) / 2, v = [];
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) v.push(cx + a * (hx + 1), cy + b * (hy + 1), a * (hx + 1), b * (hy + 1), hx, hy);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
      for (let i = 0; i < 3; i++) gl.vertexAttribPointer(i, 2, gl.FLOAT, false, 24, i * 8);
      gl.uniform3f(u.uTint, m.tint[0] / 255, m.tint[1] / 255, m.tint[2] / 255);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }

  attributes(n) { for (let i = 0; i < 5; i++) if (i < n) this.gl.enableVertexAttribArray(i); else this.gl.disableVertexAttribArray(i); }

  sheetBelow(x0, x1, h, leaves) {
    const gl = this.gl, v = this.strip;
    let i = 0;
    for (let r = 0; r <= ROWS; r++) {
      const q = r / ROWS;
      for (const x of [x0, x1]) {
        v[i++] = x; v[i++] = h / 2 - q * h; v[i++] = x === x0 ? 0 : 1; v[i++] = 1 - q;
        for (let l = 0; l < 3; l++) {
          const f = leaves[l] && leaves[l].over;
          for (let c = 0; c < 4; c++) v[i++] = f ? f[r * 4 + c] : 0;
        }
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW);
    this.attributes(5);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 64, 0);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 64, 8);
    for (let l = 0; l < 3; l++) gl.vertexAttribPointer(2 + l, 4, gl.FLOAT, false, 64, 16 + l * 16);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, (ROWS + 1) * 2);
  }

  plane(x0, y0, x1, y1, z) {
    const gl = this.gl;
    this.attributes(3);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      x0, y0, z, 0, 0, 1, 0, 0, x1, y0, z, 0, 0, 1, 1, 0, x0, y1, z, 0, 0, 1, 0, 1, x1, y1, z, 0, 0, 1, 1, 1]), gl.DYNAMIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  }

  /** Bends one sheet: fills its mesh and works out the shadows it throws. */
  pose(l, s, order, total) {
    const hard = !!l.hard, w = hard ? s.cw : s.pw, h = hard ? s.ch : s.ph;
    const v = l.verts = l.verts || new Float32Array((COLS + 1) * (ROWS + 1) * 8);
    const row = this.row = this.row || new Float32Array((COLS + 1) * 2);
    const n1 = COLS + 1;
    const t = l.t, swing = Math.sin(Math.PI * t);
    // sheets lie on one another in the right order on both sides
    const rest = 0.5 + (1 - t) * (total - 1 - order) * 0.6 + t * order * 0.6;
    const over = l.over = l.over || new Float32Array((ROWS + 1) * 4);
    for (let r = 0; r <= ROWS; r++) {
      const q = r / ROWS; // 0 at the top
      const tt = clamp(t + (l.twist || 0) * (q - 0.5) * swing, 0, 1);
      sheet(tt, w, hard, row);
      let hiX = -1e9, loX = 1e9, hz = 0, lz = 0;
      for (let c = 0; c <= COLS; c++) {
        const i = (r * n1 + c) * 8, x = row[c * 2], z = row[c * 2 + 1];
        v[i] = x; v[i + 1] = h / 2 - q * h; v[i + 2] = z + rest;
        v[i + 6] = c / COLS; v[i + 7] = 1 - q;
        const sx = x + z * 0.30;            // light comes from the upper left
        if (sx > hiX) { hiX = sx; hz = z; }
        const px = x / (1 - z / (this.H * 4.4));
        if (px < loX) { loX = px; lz = z; }
      }
      let top = 0;
      for (let c = 0; c <= COLS; c++) if (row[c * 2 + 1] > top) top = row[c * 2 + 1];
      over[r * 4] = hiX; over[r * 4 + 1] = loX;
      over[r * 4 + 2] = Math.max(hz, top * 0.55); over[r * 4 + 3] = Math.max(lz, top * 0.4);
    }
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
      const at = (rr, cc) => (clamp(rr, 0, ROWS) * n1 + clamp(cc, 0, COLS)) * 8;
      const a = at(r, c + 1), b = at(r, c - 1), d = at(r - 1, c), e = at(r + 1, c);
      const ux = v[a] - v[b], uy = v[a + 1] - v[b + 1], uz = v[a + 2] - v[b + 2];
      const wx = v[d] - v[e], wy = v[d + 1] - v[e + 1], wz = v[d + 2] - v[e + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, k = 1 / (Math.hypot(nx, ny, nz) || 1);
      const i = (r * n1 + c) * 8;
      v[i + 3] = nx * k; v[i + 4] = ny * k; v[i + 5] = nz * k;
    }
    l.verts = v;
    return { front: l.front, back: l.back, verts: v, over, hard, w, lift: Math.min(1, swing * 1.6), fade: l.fade ?? 1 };
  }
}
