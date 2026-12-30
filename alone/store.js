// Where books are kept when there is no Android: in the browser's own database, on this device and nowhere else.
// Files are kept in pieces, so that a stretch of a large one can be read without the rest. The page and the
// service worker both use this.
export const PIECE = 1 << 20;

const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const whole = t => new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('given up')); });
const all = key => IDBKeyRange.bound([key, 0], [key, Infinity]);
const under = id => IDBKeyRange.bound(`${id}/`, `${id}/\uffff`);

let opening = null;
function db() {
  opening = opening || new Promise((ok, no) => {
    const r = indexedDB.open('deus', 1);
    r.onupgradeneeded = () => { for (const s of ['books', 'texts', 'pictures', 'pieces']) r.result.createObjectStore(s); };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); opening = null; }; d.onclose = () => { opening = null; }; ok(d); };
    r.onerror = () => { opening = null; no(r.error); };
  });
  return opening;
}

/** Runs work(stores...) in one go: all of it is kept, or none. A connection that the system has cut is made anew. */
async function go(names, mode, work) {
  for (let again = 0; ; again++) {
    let t;
    try { t = (await db()).transaction(names, mode); } catch (e) { if (again > 2) throw e; opening = null; continue; }
    const done = whole(t), got = work(...names.map(n => t.objectStore(n)));
    try { const v = await got; await done; return v; } catch (e) { done.catch(() => {}); if (again > 1 || !/InvalidState|Unknown|TransactionInactive/.test(e && e.name)) throw e; opening = null; }
  }
}

export const store = {
  /** Everything about every book but its pages and pictures: {books: [{id, type, name, size, added, audio, texts: {meta, state, notes, stamps}}], shared} */
  async everything() {
    return go(['books', 'texts'], 'readonly', async (books, texts) => {
      const [ids, list, keys, said] = await Promise.all([ask(books.getAllKeys()), ask(books.getAll()), ask(texts.getAllKeys()), ask(texts.getAll())]);
      const by = new Map(ids.map((id, i) => [id, { id, ...list[i], texts: {} }])), shared = {};
      keys.forEach((k, i) => { const [id, what] = k.split('/'); if (id === 'shared') shared[what] = said[i]; else if (by.has(id)) by.get(id).texts[what] = said[i]; });
      return { books: [...by.values()], shared };
    });
  },
  book: id => go(['books'], 'readonly', s => ask(s.get(id))),
  saveBook: (id, about) => go(['books'], 'readwrite', s => ask(s.put(about, id))),
  saveText: (key, text) => go(['texts'], 'readwrite', s => ask(s.put(text, key))),
  picture: key => go(['pictures'], 'readonly', s => ask(s.get(key))),
  /** @param some {cover: {at, data}, own: null for one that goes}; stamps say when each was made */
  savePictures: (id, some, stamps) => go(['pictures', 'texts'], 'readwrite', async (s, t) => { for (const [k, v] of Object.entries(some)) if (v) s.put(v, `${id}/${k}`); else s.delete(`${id}/${k}`); t.put(JSON.stringify(stamps), `${id}/stamps`); }),

  savePiece: (key, n, data) => go(['pieces'], 'readwrite', s => ask(s.put(data, [key, n]))),
  dropPieces: key => go(['pieces'], 'readwrite', s => ask(s.delete(all(key)))),
  /** A stretch of a file. */
  async stretch(key, size, from, n) {
    const to = Math.min(size, from + n), first = Math.floor(from / PIECE), last = Math.floor(Math.max(from, to - 1) / PIECE);
    if (from >= to) return new Uint8Array(0);
    const parts = await go(['pieces'], 'readonly', s => ask(s.getAll(IDBKeyRange.bound([key, first], [key, last])))), out = new Uint8Array(to - from);
    if (parts.length !== last - first + 1) throw new Error('part of the book is missing');
    parts.forEach((p, i) => { const at = (first + i) * PIECE, a = Math.max(from, at), b = Math.min(to, at + p.byteLength); if (b > a) out.set(new Uint8Array(p, a - at, b - a), a - from); });
    return out;
  },

  async remove(id) {
    await go(['books', 'texts', 'pictures'], 'readwrite', async (b, t, p) => { b.delete(id); t.delete(under(id)); p.delete(under(id)); });
    await go(['pieces'], 'readwrite', s => ask(s.delete(IDBKeyRange.bound([`${id}/`, 0], [`${id}/\uffff`, Infinity]))));
  },
  /** Pieces of books that never got finished, because the app was closed midway. */
  async sweep() {
    const ids = new Set(await go(['books'], 'readonly', s => ask(s.getAllKeys())));
    const left = await go(['pieces'], 'readonly', async s => { // from one file to the next, without reading any
      const names = [];
      for (let r = await ask(s.openKeyCursor()); r; r = await ask(s.openKeyCursor(IDBKeyRange.lowerBound([r.key[0], Infinity], true)))) names.push(r.key[0]);
      return names;
    });
    const gone = left.filter(k => !ids.has(k.split('/')[0]));
    for (const k of gone) await store.dropPieces(k);
    return gone.length;
  },
};
