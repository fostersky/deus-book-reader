// The launcher icon: an open book under a shaft of light, cream on black.
import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';
import { front, back, mono, whole } from './drawing.mjs';
const res = path.resolve(import.meta.dirname, '../android/res');
const b = await chromium.launch();
const shoot = async (src, size, file, clear = true) => {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>*{margin:0}body{background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${src}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await p.screenshot({ path: file, omitBackground: clear });
  await p.close();
};
for (const [d, s] of [['mdpi', 108], ['hdpi', 162], ['xhdpi', 216], ['xxhdpi', 324], ['xxxhdpi', 432]]) {
  await shoot(front, s, `${res}/mipmap-${d}/ic_front.png`);
  await shoot(back, s, `${res}/mipmap-${d}/ic_back.png`, false);
  await shoot(mono, s, `${res}/mipmap-${d}/ic_mono.png`);
}
await shoot(whole, 512, '/tmp/icon512.png', false);
// how launchers will show it
const crop = r => `<div style="width:180px;height:180px;border-radius:${r};overflow:hidden;position:relative;flex:none"><div style="position:absolute;left:-45px;top:-45px;width:270px;height:270px">${whole}</div></div>`;
const small = `<div style="width:56px;height:56px;border-radius:14px;overflow:hidden;position:relative;flex:none"><div style="position:absolute;left:-14px;top:-14px;width:84px;height:84px">${whole}</div></div>`;
const p = await b.newPage({ viewport: { width: 760, height: 240 }, deviceScaleFactor: 2 });
await p.setContent(`<style>body{margin:0;background:#3a4454;display:flex;gap:30px;padding:30px;align-items:center}svg{width:100%;height:100%;display:block}</style>${crop('50%')}${crop('40px')}${small}`);
await p.screenshot({ path: '/tmp/icon-preview.png' });
await b.close();
fs.writeFileSync(`${res}/mipmap-anydpi-v26/ic_launcher.xml`, `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_back" />
    <foreground android:drawable="@mipmap/ic_front" />
    <monochrome android:drawable="@mipmap/ic_mono" />
</adaptive-icon>
`);
