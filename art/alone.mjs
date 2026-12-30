// Icons and opening pictures for the edition without Android, into alone/, and icons for the programs, into desk/.   node art/alone.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { whole, svg } from './drawing.mjs';
const to = path.resolve(import.meta.dirname, '../alone'), fell = fs.readFileSync(path.resolve(import.meta.dirname, '../web/fonts', fs.readdirSync(path.resolve(import.meta.dirname, '../web/fonts')).find(f => /^im-fell.*latin-400-normal/.test(f)))).toString('base64');
const b = await chromium.launch();
const shoot = async (w, h, d, body, file, clear = false) => { const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d }); await p.setContent(`<style>@font-face{font-family:Fell;src:url(data:font/woff2;base64,${fell})}*{margin:0;box-sizing:border-box}body{background:${clear ? 'transparent' : '#000'};overflow:hidden}</style>${body}`); await p.evaluate(() => document.fonts.load('30px Fell')); await p.waitForTimeout(60); await p.screenshot({ path: file, omitBackground: clear }); await p.close(); };
// a launcher crops the drawing; here it is cropped to the same middle part. in: how much of the 108 units is left
const icon = (size, within) => `<div style="width:${size}px;height:${size}px;overflow:hidden;position:relative"><div style="position:absolute;inset:${-(108 / within - 1) * size / 2}px">${whole}</div></div>`;
await shoot(180, 180, 1, icon(180, 72), `${to}/icon-180.png`);
await shoot(192, 192, 1, icon(192, 78), `${to}/icon-192.png`);
await shoot(512, 512, 1, icon(512, 78), `${to}/icon-512.png`);
// for a program: its own rounded shape on a clear ground. Macs want more room around it
const desk = path.resolve(to, '../desk'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'icon-'));
const round = async (s, edge) => { const f = path.join(dir, `${s}-${edge}.png`), w = s * (1 - 2 * edge); await shoot(s, s, 1, `<div style="padding:${s * edge}px"><div style="border-radius:${w * 0.224}px;overflow:hidden;width:${w}px;height:${w}px">${icon(w, s < 40 ? 62 : 72)}</div></div>`, f, true); return fs.readFileSync(f); };
const u16 = (...v) => { const x = Buffer.alloc(v.length * 2); v.forEach((n, i) => x.writeUInt16LE(n, i * 2)); return x; }, u32 = (...v) => { const x = Buffer.alloc(v.length * 4); v.forEach((n, i) => x.writeUInt32LE(n, i * 4)); return x; };
{
  // Windows: the small ones as plain pixels, which everything there can read
  const p = await b.newPage(), all = [];
  for (const s of [16, 20, 24, 32, 40, 48, 64, 256]) {
    const png = await round(s, 0.045);
    if (s === 256) { all.push([0, png]); continue; }
    const px = Buffer.from(await p.evaluate(async ([src, s]) => { const im = new Image(); im.src = src; await im.decode(); const c = Object.assign(document.createElement('canvas'), { width: s, height: s }), x = c.getContext('2d'); x.drawImage(im, 0, 0); return [...x.getImageData(0, 0, s, s).data]; }, [`data:image/png;base64,${png.toString('base64')}`, s])), out = Buffer.alloc(s * s * 4), mask = Buffer.alloc(Math.ceil(s / 32) * 4 * s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = (y * s + x) * 4, o = ((s - 1 - y) * s + x) * 4; out[o] = px[i + 2]; out[o + 1] = px[i + 1]; out[o + 2] = px[i]; out[o + 3] = px[i + 3]; if (px[i + 3] < 128) mask[(s - 1 - y) * Math.ceil(s / 32) * 4 + (x >> 3)] |= 128 >> (x & 7); }
    all.push([s, Buffer.concat([u32(40, s, s * 2), u16(1, 32), u32(0, out.length + mask.length, 0, 0, 0, 0), out, mask])]);
  }
  let at = 6 + 16 * all.length;
  fs.writeFileSync(path.join(desk, 'icon.ico'), Buffer.concat([u16(0, 1, all.length), ...all.map(([s, d]) => { const e = Buffer.concat([Buffer.from([s, s, 0, 0]), u16(1, 32), u32(d.length, at)]); at += d.length; return e; }), ...all.map(a => a[1])]));
  const parts = [];
  for (const [kind, s] of [['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]]) { const d = await round(s, 0.098), h = Buffer.alloc(8); h.write(kind, 'latin1'); h.writeUInt32BE(d.length + 8, 4); parts.push(h, d); }
  // the picture beside the installer's words
  const side = path.join(dir, 'side.png'); await shoot(164, 314, 1, `<div style="position:absolute;left:0;right:0;top:0;height:314px;background:radial-gradient(90px 90px at 50% 58%,#2a1a0b,#0b0704 75%)"></div><div style="position:absolute;left:7px;top:62px;width:150px;height:150px;overflow:hidden;mask:radial-gradient(closest-side,#000 78%,transparent)">${icon(150, 72)}</div>`, side);
  const px = await p.evaluate(async src => { const im = new Image(); im.src = src; await im.decode(); const c = Object.assign(document.createElement('canvas'), { width: 164, height: 314 }), x = c.getContext('2d'); x.drawImage(im, 0, 0); return [...x.getImageData(0, 0, 164, 314).data]; }, `data:image/png;base64,${fs.readFileSync(side).toString('base64')}`), bmp = Buffer.alloc(492 * 314);
  for (let y = 0; y < 314; y++) for (let x = 0; x < 164; x++) { const i = (y * 164 + x) * 4, o = (313 - y) * 492 + x * 3; bmp[o] = px[i + 2]; bmp[o + 1] = px[i + 1]; bmp[o + 2] = px[i]; }
  fs.writeFileSync(path.join(desk, 'side.bmp'), Buffer.concat([Buffer.from('BM'), u32(54 + bmp.length, 0, 54, 40, 164, 314), u16(1, 24), u32(0, bmp.length, 2835, 2835, 0, 0), bmp]));
  const head = Buffer.alloc(8); head.write('icns', 'latin1'); head.writeUInt32BE(8 + parts.reduce((n, x) => n + x.length, 0), 4);
  fs.writeFileSync(path.join(desk, 'icon.icns'), Buffer.concat([head, ...parts]));
  fs.writeFileSync(path.join(desk, 'icon.png'), await round(256, 0.045));
  fs.rmSync(dir, { recursive: true });
}
// what an iPhone shows while the app is opening: its name, where the app itself will have it
fs.mkdirSync(`${to}/launch`, { recursive: true });
for (const [w, h, d] of [[440, 956, 3], [430, 932, 3], [420, 912, 3], [402, 874, 3], [393, 852, 3], [390, 844, 3], [428, 926, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [375, 667, 2], [320, 568, 2]])
  await shoot(w, h, d, `<div style="position:absolute;left:0;right:0;top:44%;text-align:center;color:#eadfc6;font:400 ${w * 0.115}px/1 Fell;letter-spacing:.42em;text-indent:.42em">DEUS</div>`, `${to}/launch/${w}x${h}-${d}.png`);
await b.close();
console.log(fs.readdirSync(to).join(' '), fs.readdirSync(`${to}/launch`).length, 'opening pictures');
