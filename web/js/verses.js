// Verse numbers. They are for finding a place, not for reading out, so the voice passes over them. What tells them from
// the numbers in a sentence: they are set small or raised, or the book itself calls them verses; they stand in front of
// words; and they count up, one after another. A number that fits none of this is read like any other word.

const NAMES = /\b(genesis|exodus|leviticus|deuteronomy|joshua|josue|judges|samuel|kings|chronicles|paralipomenon|nehemiah|esther|psalms?|proverbs|ecclesiastes|ecclesiasticus|sirach|isaiah|isaias|jeremiah|jeremias|baruch|ezekiel|ezechiel|daniel|hosea|osee|amos|obadiah|abdias|micah|micheas|nahum|habakkuk|habacuc|zephaniah|sophonias|haggai|aggeus|zechariah|zacharias|malachi|malachias|tobit|tobias|judith|maccabees|machabees|matthew|mark|luke|john|acts|romans|corinthians|galatians|ephesians|philippians|colossians|thessalonians|timothy|titus|philemon|hebrews|james|peter|jude|revelation|apocalypse)\b/i;
const TITLE = /\b(bible|biblia|bibel|testament|psalter|gospels|douay|vulgate|torah|tanakh|pentateuch|quran|qur.an|koran)\b/i;

/** Whether a book is one with verses in it: 2 when its contents list the books of the Bible, 1 when only its title suggests it. */
export function scripture(title, labels) {
  const found = new Set();
  for (const l of labels) { const m = NAMES.exec(l); if (m) found.add(m[1].toLowerCase()); }
  return found.size > 5 || (found.size > 3 && labels.length < 40) ? 2 : TITLE.test(title || '') ? 1 : 0;
}

/** A piece of text that is nothing but a verse number: 3, 3a, 3-4, 12, 13, 1:3, [21] */
export const NUMBER = /^[\s[({]*(?:(\d{1,3}):)?(\d{1,3})\s?([a-z]?)(?:\s?[-,\u2010-\u2015]\s?(\d{1,3})[a-z]?)?[\s\])}.:]*$/i;
const LABEL = /(^|[\s_-])(v|vn|vnum|vno|vers|verse|verses|versenum|versenumber|versiculo|verso)(num|number|nr|no)?([\s_-]|\d|$)/i;
const OPENS = /[\p{L}\p{N}"'\u201c\u201d\u201e\u00ab\u2018\u2019(\[{\u2014\u2013\-\u00bf\u00a1\u2026*\u2020\u2021]/u, WORD = /[\p{L}\p{N}]/u;

/** How a number stands in an EPUB: 3 when it is labeled as a verse, 2 when it is raised, 1 when it is small, 0 when it only has an element to itself, -1 when it is plain text or a link. */
export function kindOf(node, block, win) {
  let kind = -1, big = 0;
  const own = parseFloat(win.getComputedStyle(node.parentElement).fontSize);
  for (let e = node.parentElement; e; e = e.parentElement) {
    const alone = e !== block && e.textContent.trim() === node.data.trim(), cs = win.getComputedStyle(e);
    if (alone) {
      const says = [e.getAttribute('class'), e.getAttribute('epub:type'), e.getAttribute('role'), e.id].filter(Boolean).join(' ');
      if (LABEL.test(says)) return 3;
      kind = Math.max(kind, e.localName === 'sup' || /super|top/.test(cs.verticalAlign) || parseFloat(cs.verticalAlign) > 0 ? 2 : 0);
    }
    big = Math.max(big, parseFloat(cs.fontSize));
    if (e === block) break;
  }
  if (node.parentElement.closest('a[href]')) return -1; // "Gn 2:4" in a note
  return kind === 0 && own < big * 0.86 ? 1 : kind;
}

/**
 * Takes the verse numbers out of what is going to be read aloud, together with the places of their letters.
 * @param blocks [{text, at, head, marks}], where marks are the numbers that stand by themselves: [from, to, kind]
 * @param bible what scripture() said about the book
 * @param raised whether this book is known to raise its verse numbers, so that no others need looking for
 * @returns how many raised ones there were
 */
export function hushVerses(blocks, bible, raised) {
  if (window.__hush === false) return 0; // dev/verses.mjs looks at what this leaves out
  const found = []; // {b, from, to, c, v, z, part, kind, score, loose}
  const add = (b, from, to, m, kind) => {
    const { text } = b, before = from ? text[from - 1] : ' ', [, gap, next] = /^(\s*)(\S?)/.exec(text.slice(to)), alone = !from && !next;
    // in front of words: "3 And God", "earth. 3And"; not "the end.3 And", which is a mark for a note, nor x2
    const free = alone || (next ? OPENS.test(next) && !WORD.test(before) : /\s/.test(before)), leads = alone || (free && !!next && (/\s/.test(before) || !gap || /[\[({"'\u201c\u2018\u00ab]/.test(before)));
    if (!leads && kind < 3 && !(free && bible && kind > 1)) return;
    const score = !from ? 3 : /[.!?\u2026]["'\u201d\u2019)\]]*\s*$/.test(text.slice(0, from)) ? 2 : /[,;:\u2014\u2013]["'\u201d\u2019)\]]*\s*$/.test(text.slice(0, from)) ? 1 : 0;
    found.push({ b, from, to, c: +m[1] || 0, v: +m[2], z: +m[4] || +m[2], part: m[3], kind, score, loose: !leads && kind < 3 });
  };
  for (const b of blocks) {
    if (b.head) continue;
    const marks = tidy(b.text, b.marks || []);
    for (const [from, to, kind] of marks) { const m = NUMBER.exec(b.text.slice(from, to)); if (m) add(b, from, to, m, kind); }
    // numbers that look like the words around them count only in a Bible, or as chapter and verse
    for (const m of b.text.matchAll(/(?<![\p{L}\p{N}.,:$\u00a3\u20ac#])[[({]?(?:(\d{1,3}):)?(\d{1,3})()()[\])}.]?(?!(?:st|nd|rd|th|s)\b)(?=\s|\p{L}|["'\u201c\u2018(\[]|$)/gu)) {
      if (!(m[1] || bible) || marks.some(([x, y]) => m.index < y && m.index + m[0].length > x)) continue;
      add(b, m.index, m.index + m[0].length, m, -1);
    }
  }
  const gone = runs(found.filter(m => m.kind > 1)).filter(r => (bible && !r[0].c) || r.length > 2 || (r.length > 1 && r[0].v === 1) || r.some(m => m.kind === 3)).flat();
  // a Bible sets all of its verse numbers in the same way: if not raised, then perhaps small, or else like the words around them
  const high = gone.length;
  if (!high && !raised) for (const r of runs(found.filter(m => m.kind === 1))) if ((r.length > 2 || (r.length > 1 && r[0].v === 1)) && likeVerses(r, blocks)) gone.push(...r);
  if (!gone.length && !raised) for (const pairs of [true, false]) {
    if (gone.length || (!pairs && !bible)) break;
    const r = count(found.filter(m => m.kind < 1 && !!m.c === pairs)), few = r.length === 2 && r[0].v === 1 && r.every(m => m.score === 3);
    if ((r.length > (bible === 2 ? 2 : 7) || (bible === 2 && few)) && likeVerses(r, blocks)) gone.push(...r);
  }
  const at = new Map();
  for (const m of gone) { if (!at.has(m.b)) at.set(m.b, []); at.get(m.b).push(m); }
  for (const [b, list] of at) for (const m of list.sort((x, y) => y.from - x.from)) {
    let { from, to } = m;
    while (to < b.text.length && /\s/.test(b.text[to]) && (!from || /\s/.test(b.text[from - 1]))) to++; // not two spaces in a row
    b.text = b.text.slice(0, from) + b.text.slice(to);
    b.at.splice(from, to - from);
    while (/\s$/.test(b.text)) { b.text = b.text.slice(0, -1); b.at.pop(); }
  }
  return high;
}

/** Takes the brackets round a number along with it, and makes one of two that share a verse, as in "12, 13". */
function tidy(text, marks) {
  const out = [];
  for (let [from, to, kind] of marks) {
    if (/[[({]/.test(text[from - 1] || '') && /[\])}]/.test(text[to] || '')) { from--; to++; }
    const last = out[out.length - 1];
    if (last && kind > 0 && last[2] > 0 && /^\s*[,\-\u2010-\u2015]\s*$/.test(text.slice(last[1], from))) last[1] = to; else out.push([from, to, kind]);
  }
  return out;
}

/** Numbers that go on from one another: a verse may be missing here and there, and one may come in two parts. */
function runs(list) {
  const out = [];
  for (const m of list) {
    const r = out.slice(-3).reverse().find(r => { const l = r[r.length - 1]; return m.c === l.c ? (m.v > l.z && m.v <= l.z + 3) || (m.v === l.v && m.part) : m.c === l.c + 1 && m.v === 1; });
    if (r) r.push(m); else if (!m.loose) out.push([m]);
  }
  return out;
}

/**
 * Plain numbers have to count without a gap. When the next one is there twice, as in "11 ... the 12 tribes ... 12 ...",
 * the one that begins a sentence is it.
 */
function count(list) {
  const follows = (a, m, n = 1) => m.c === a.c ? m.v === a.z + n : n === 1 && m.c === a.c + 1 && m.v === 1;
  let best = [];
  for (let s = 0; s < list.length; s++) {
    if (list[s].v !== 1 && s) continue; // a file may begin in the middle of a chapter
    const run = [list[s]];
    for (let k = s + 1; k < list.length;) {
      const last = run[run.length - 1];
      let pick = -1;
      for (let j = k; j < list.length; j++) {
        const m = list[j];
        if (follows(last, m)) { if (pick < 0 || m.score > list[pick].score) pick = j; continue; }
        if (pick >= 0 && follows(list[pick], m)) break;
        // another chapter begins, or one verse is missing
        if (m.score > 1 && (m.v === 1 || follows(last, m, 2)) && list.slice(j + 1, j + 15).some(n => follows(m, n) && n.score > 1)) { if (pick < 0 || list[pick].score < 2) pick = j; break; }
      }
      if (pick < 0) break;
      run.push(list[pick]);
      k = pick + 1;
    }
    if (run.length > best.length) best = run;
    if (run.length > 2) break;
  }
  return best;
}

/** Verses have some length and begin where something else has ended; the numbers in a list or a table don't look like that. */
function likeVerses(run, blocks) {
  const start = new Map();
  let n = 0;
  for (const b of blocks) { start.set(b, n); n += b.text.length; }
  const gaps = run.slice(1).map((m, i) => start.get(m.b) + m.from - start.get(run[i].b) - run[i].from).sort((a, b) => a - b);
  return gaps[gaps.length >> 1] > 45 && n < run.length * 700 && run.filter(m => m.score).length >= run.length * 0.8;
}
