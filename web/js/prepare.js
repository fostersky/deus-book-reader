import { native } from './native.js';
import { Epub } from './epub.js';
import { loadPdf } from './pdfbook.js';
import { letteredCover } from './paper.js';

const TALL = 900; // height of a saved cover, enough for the big one on the shelf

const plainName = n => n.replace(/\.(epub|pdf)$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Titles that word processors leave behind say less than the file's own name. */
const isJunk = t => !t || t.length < 2 || /^(untitled|unknown|microsoft word|document\d*|title|print)\b/i.test(t) || /\.(docx?|indd|pdf|rtf|odt|tex|pages|qxd|ai|epub)$/i.test(t);

async function saveCover(id, draw, w, h) {
  const s = Math.min(1.5, TALL / h), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  const x = c.getContext('2d', { alpha: false });
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high';
  await draw(x, c.width, c.height);
  native.saveCover(id, c.toDataURL('image/jpeg', 0.88).split(',')[1]);
}

/** Reads a new book's title, author and cover. Throws {code: 'drm' | 'damaged'} when it can't be opened. */
export async function prepare(rec) {
  const meta = { v: 1 };
  if (rec.type === 'epub') {
    const e = await new Epub(rec.id).open();
    meta.title = isJunk(e.title) ? plainName(rec.info.name) || e.title : e.title;
    meta.author = e.author;
    let done = false;
    if (e.cover) {
      const im = new Image();
      im.src = e.url(e.cover);
      done = await im.decode().then(() => saveCover(rec.id, (x, w, h) => x.drawImage(im, 0, 0, w, h), im.naturalWidth || 600, im.naturalHeight || 900)).then(() => true).catch(() => false);
    }
    if (!done) { meta.lettered = true; const c = await letteredCover(600, 900, meta.title, meta.author); await saveCover(rec.id, (x, w, h) => x.drawImage(c, 0, 0, w, h), 600, 900); }
  } else {
    let doc;
    try { doc = await loadPdf(rec.id, rec.info.size, undefined, () => { throw new Error('locked'); }); } catch (err) {
      if (err && /password/i.test(`${err.name} ${err.message}`) || /locked/.test(err && err.message)) {
        meta.title = plainName(rec.info.name); meta.author = ''; meta.locked = true; meta.lettered = true;
        const c = await letteredCover(600, 900, meta.title, '');
        await saveCover(rec.id, (x, w, h) => x.drawImage(c, 0, 0, w, h), 600, 900);
        native.save(rec.id, 'meta', meta);
        return meta;
      }
      throw Object.assign(new Error('cannot read'), { code: 'damaged' });
    }
    const info = (await doc.getMetadata().catch(() => ({}))).info || {};
    const t = String(info.Title || '').trim();
    meta.title = isJunk(t) ? plainName(rec.info.name) : t;
    meta.author = isJunk(String(info.Author || '').trim()) ? '' : String(info.Author).trim();
    const page = await doc.getPage(1), v = page.getViewport({ scale: 1 });
    await saveCover(rec.id, (x, w) => page.render({ canvasContext: x, viewport: page.getViewport({ scale: w / v.width }) }).promise, v.width, v.height);
    doc.loadingTask.destroy().catch(() => {});
  }
  native.save(rec.id, 'meta', meta);
  return meta;
}
