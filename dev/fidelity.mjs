// Compares each painted page with Chrome's own rendering of the same page.
import { chromium } from 'playwright';
import fs from 'fs';
const only = process.argv[2];
const b = await chromium.launch({ args: ['--force-color-profile=srgb'] });
const S = 2;
const p = await b.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: S });
p.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('  [console]', m.text().slice(0, 200)); });
p.on('pageerror', e => console.log('  [pageerror]', e.message, (e.stack || '').split('\n')[1]));
await p.goto('http://127.0.0.1:8202/app/lab.html');
await p.waitForFunction(() => window.lab && lab.ready);
const books = JSON.parse(await (await fetch('http://127.0.0.1:8202/dev/list')).text());
fs.mkdirSync('/tmp/fid', { recursive: true });
for (const bk of books.filter(b => b.type === 'epub')) {
  const name = JSON.parse(bk.info).name;
  if (only && !name.includes(only)) continue;
  try {
    const info = await p.evaluate(async id => {
      const e = window.E = new lab.Epub(id);
      await e.open();
      return { title: e.title, author: e.author, lang: e.lang, n: e.spine.length, toc: e.toc.length, cover: e.cover, fixed: e.fixed, sizes: e.spine.map(s => s.size) };
    }, bk.id);
    console.log(`\n${name}: "${info.title}" / ${info.author} / ${info.lang} / ${info.n} files / toc ${info.toc} / cover ${info.cover} / fixed ${info.fixed}`);
    const picks = [...new Set([0, 1, Math.floor(info.n / 3), info.sizes.indexOf(Math.max(...info.sizes)), info.n - 1])].filter(i => i < info.n);
    for (const i of picks) {
      const r = await p.evaluate(async i => {
        if (window.C) C.destroy();
        const t0 = performance.now();
        const C2 = window.C = await lab.Chapter.load(E, E.spine[i], { cw: 330, ch: 420, font: 'book', line: 0 }, document.getElementById('frames'));
        const t1 = performance.now();
        C2.ready();
        const t2 = performance.now();
        return { pages: C2.pages, load: Math.round(t1 - t0), index: Math.round(t2 - t1), texts: C2.painter ? C2.painter.texts.length : 0 };
      }, i);
      const line = [`  file ${i}: ${r.pages}p load ${r.load}ms index ${r.index}ms texts ${r.texts}`];
      for (const pg of [...new Set([0, 1, Math.floor(r.pages / 2)])].filter(x => x < r.pages)) {
        const out = await p.evaluate(async ({ pg, S }) => {
          const W = 370, H = 460, M = 20;
          const c = C.canvas(W * S, H * S);
          const x = c.getContext('2d', { alpha: false });
          x.fillStyle = '#fff'; x.fillRect(0, 0, W * S, H * S);
          const t = performance.now();
          C.paint(x, pg, S, M * S, M * S, lab.PLAIN);
          x.getImageData(0, 0, 1, 1);
          const ms = performance.now() - t;
          window.shot = document.createElement('canvas'); shot.width = W * S; shot.height = H * S; shot.getContext('2d').drawImage(c, 0, 0);
          const f = document.getElementById('frames');
          if (C.frame) {
            f.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;overflow:hidden;visibility:visible;background:#fff`;
            C.frame.style.left = M + 'px'; C.frame.style.top = M + 'px';
            C.win.scrollTo(C.painter.left(pg), 0);
          }
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          return ms;
        }, { pg, S });
        const real = await p.screenshot({ clip: { x: 0, y: 0, width: 370, height: 460 } });
        const cmp = await p.evaluate(async b64 => {
          const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
          const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
          const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
          const a = x.getImageData(0, 0, c.width, c.height).data;
          const d = shot.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          // compare at a coarse grain so that antialiasing doesn't count, only things missing or out of place
          const G = 6, gw = Math.floor(c.width / G), gh = Math.floor(c.height / G);
          let bad = 0, ink = 0;
          for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
            let s1 = 0, s2 = 0;
            for (let y = 0; y < G; y++) for (let xx = 0; xx < G; xx++) { const i = ((gy * G + y) * c.width + gx * G + xx) * 4; s1 += a[i] + a[i + 1] + a[i + 2]; s2 += d[i] + d[i + 1] + d[i + 2]; }
            s1 /= G * G * 3; s2 /= G * G * 3;
            if (s1 < 245) ink++;
            if (Math.abs(s1 - s2) > 34) bad++;
          }
          C.win && C.win.scrollTo(0, 0);
          document.getElementById('frames').style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden';
          return { bad: ink ? bad / ink : bad, ink, mine: shot.toDataURL('image/png') };
        }, real.toString('base64'));
        line.push(`p${pg} ${out.toFixed(0)}ms off ${(cmp.bad * 100).toFixed(1)}%`);
        if (cmp.bad > 0.03 || process.argv[3]) {
          const tag = `/tmp/fid/${name.replace(/\W+/g, '_').slice(0, 24)}-${i}-${pg}`;
          fs.writeFileSync(tag + '-real.png', real);
          fs.writeFileSync(tag + '-mine.png', Buffer.from(cmp.mine.split(',')[1], 'base64'));
        }
      }
      console.log(line.join(' | '));
    }
  } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 400)); }
}
await b.close();
