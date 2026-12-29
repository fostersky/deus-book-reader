// Every word in the book must be painted exactly once, on some page, inside that page's text area.
import { start } from './kit.mjs';
const look = JSON.parse(process.env.LOOK || '{}'); // how the pages look, such as {"words":40,"para":"space"}
for (const screen of ['top', 'bottom']) {
  const { b, p } = await start(screen, +(process.env.PORT || 8201));
  const books = await p.evaluate(only => app.lib.books.filter(b => b.type === 'epub' && new RegExp(only).test(b.meta.title)).map(b => [b.id, b.meta.title]), process.env.ONLY || '.');
  console.log(`== ${screen}: ${books.length} books`);
  for (const [id, title] of books) {
    const r = await p.evaluate(async ([id, look]) => {
      const { EpubBook } = await import('/app/js/epubbook.js');
      const { Painter } = await import('/app/js/painter.js');
      const { settings } = await import('/app/js/settings.js');
      const book = new EpubBook({ ...app.lib.get(id), state: {} }, document.getElementById('frames'));
      await book.open();
      const W = innerWidth * devicePixelRatio, H = innerHeight * devicePixelRatio;
      const S = Math.round(H * .012), B = Math.round(H * .007);
      book.configure({ w: Math.floor(W / 2) - S - B, h: H - 2 * B, two: true, short: Math.min(W, H) }, { ...settings, words: 0, size: 3, pages: 2, ...look });
      book.cw = book.pw + S + B; book.ch = book.ph + 2 * B;
      const norm = s => s.replace(/[\s\u00ad\u200b\u2060\ufeff]+/g, '');
      let words = 0, lost = [], pages = 0, out = 0, worst = 0;
      const orig = Painter.prototype.word;
      const files = book.n > 40 ? [0, 1, 2, 3, 10, 20, 30, book.n - 1] : [...Array(book.n).keys()];
      for (const i of files) {
        const c = await book.chapter(i);
        if (!c.doc || !c.pages) continue;
        const cap = Math.min(c.pages, 900);
        let got = '';
        const cv = c.canvas(60, 60), x = cv.getContext('2d');
        Painter.prototype.word = function (ctx, piece, s, tone) { if (s.hidden) return; got += piece.text; piece.y = 0;
          const l = piece.rect.left - this.left(this.now), r = l + piece.rect.width;
          if (l < -3 || r > this.cw + 6 || piece.rect.top < -3 || piece.rect.bottom > this.ch + 8) { out++; } };
        for (let pg = 0; pg < cap; pg++) { c.ready(); c.painter.now = pg; const t = performance.now(); c.paint(x, pg, .05, 0, 0, book.tone); worst = Math.max(worst, performance.now() - t); pages++; }
        // what the page should hold: every visible text node, in order
        let want = '';
        const w = c.doc.createTreeWalker(c.doc.body, 4); let n;
        while ((n = w.nextNode())) {
          const e = n.parentElement, cs = c.win.getComputedStyle(e);
          if (cs.visibility !== 'visible' || e.closest('svg,math,video,audio,script,style,noscript,select')) continue;
          const rg = c.doc.createRange(); rg.selectNodeContents(n); const rs = rg.getClientRects(); if (!rs.length) continue;
          if (cap < c.pages && c.painter.col(rs[rs.length - 1]) >= cap) continue;
          want += n.data;
        }
        const a = norm(want), g = norm(got).replace(/-/g, ''), a2 = a.replace(/-/g, '');
        words += (want.match(/\S+/g) || []).length;
        // order can differ round floats, so compare as bags of letters
        const bag = s => { const m = {}; for (const ch of s) m[ch] = (m[ch] || 0) + 1; return m; };
        const A = bag(a2), G = bag(g); let miss = 0, extra = 0;
        for (const k of new Set([...Object.keys(A), ...Object.keys(G)])) { const d = (A[k] || 0) - (G[k] || 0); if (d > 0) miss += d; else extra -= d; }
        const slack = cap < c.pages ? 900 : 0;
        if (miss > slack || extra > slack) lost.push(`file ${i}: ${miss} letters missing, ${extra} extra of ${a2.length}`);
      }
      Painter.prototype.word = orig;
      const fixed = !!book.fixed;
      book.close();
      return { words, pages, lost: lost.slice(0, 5), out, worst: Math.round(worst), fixed, em: book.em, lead: book.lead, layout: book.layout };
    }, [id, look]).catch(e => ({ error: e.message.slice(0, 300) }));
    console.log(` ${title.slice(0, 44).padEnd(44)}`, r.error || `${r.words} words, ${r.pages} pages, outside ${r.out}, slowest ${r.worst}ms, em ${r.em}/${r.lead}${r.fixed ? ', fixed' : ''}${r.lost.length ? '\n     LOST ' + r.lost.join('; ') : ''}`);
  }
  await b.close();
}
