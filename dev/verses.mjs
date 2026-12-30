// Verse numbers: which numbers the voice leaves out. verses.mjs [an EPUB of a Bible with raised verse numbers]
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { chromium } from 'playwright'; import { start } from './kit.mjs';
const port = 8207, bible = process.argv[2]; let right = 0, wrong = 0;
const check = (what, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) right++; else { wrong++; console.log('  WRONG', what, '\n     got ', JSON.stringify(got), '\n     want', JSON.stringify(want)); } };
const dir = '/tmp/verses'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
const NT = ['Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', 'Galatians'];
/** A small book: chapters as [title, body] */
const make = (name, title, chapters, css = '') => { fs.writeFileSync(`${dir}/${name}.json`, JSON.stringify({ title, chapters, css })); execFileSync('python3', ['-I', '-c', `
import json,zipfile,sys
j=json.load(open(sys.argv[1])); X='application/xhtml+xml'; z=zipfile.ZipFile(sys.argv[2],'w'); n=len(j['chapters'])
z.writestr('mimetype','application/epub+zip'); z.writestr('META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="b.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
z.writestr('b.opf','<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>'+j['title']+'</dc:title><dc:language>en</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="'+X+'" properties="nav"/>'+''.join(f'<item id="c{i}" href="c{i}.xhtml" media-type="{X}"/>' for i in range(n))+'</manifest><spine>'+''.join(f'<itemref idref="c{i}"/>' for i in range(n))+'</spine></package>')
z.writestr('nav.xhtml','<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>n</title></head><body><nav epub:type="toc"><ol>'+''.join(f'<li><a href="c{i}.xhtml">{t}</a></li>' for i,(t,_) in enumerate(j['chapters']))+'</ol></nav></body></html>')
for i,(t,b) in enumerate(j['chapters']): z.writestr(f'c{i}.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><head><title>'+t+'</title><style>'+j['css']+'</style></head><body>'+b+'</body></html>')
`, `${dir}/${name}.json`, `${dir}/${name}.epub`]); return `${dir}/${name}.epub`; };
const long = 'and all of them went on from there to the other side of the water', rest = NT.slice(1).map(t => [t, '<p>Nothing here.</p>']);
const files = [
  make('raised', 'The New Testament', [[NT[0], '<h2>Chapter 1</h2><p><b>A title.</b> <sup>1</sup>In those days 40 men came. <sup>2</sup>He said, “<sup>3</sup>Go,” to the 12<a href="#n"><sup>7</sup></a>—<sup>4</sup>and they went. <sup>5</sup><a href="#n"><sup>a</sup></a> Then 144,000 more. <sup>6a</sup>One half, <sup>6b</sup>the other half. <sup>[8]</sup> The end.<sup>9</sup></p>'], ...rest]),
  make('plain', 'Holy Bible', [[NT[0], `<p>1 In the beginning ${long}.</p><p>2 And 3 men came, ${long}.</p><p>3 They were of the 4 cities, ${long}.</p><p>4 So they sat down, ${long}. 5 And he said, ${long}, 6 which is why ${long}.</p>`], ...rest]),
  make('pairs', 'The Holy Bible, Douay-Rheims', [[NT[0], `<h3>Genesis Chapter 1</h3><p>1:1. In the beginning ${long}.</p><p>1:2. And the earth was void, as in 3:16 of the other, ${long}.</p><p>1:3. And he said, ${long}.</p><h3>Genesis Chapter 2</h3><p>2:1. So the heavens ${long}.</p><p>2:2. And on the seventh day ${long}.</p>`], ...rest]),
  make('labeled', 'Words', [['One', '<p><span class="verse-num">1 </span>First words here. <b class="verse-num">2 </b>Second words here.</p>'], ['Two', '<p>x</p>']]),
  make('small', 'New Testament', [[NT[0], `<p><span class="q">1</span> First words ${long}. <span class="q">2</span> Second words with 7 in them ${long}. See <a href="#x"><span class="q">3:16</span></a>.</p><table><tr><td><span class="q">1.</span></td><td>light</td></tr></table>`], ...rest], '.q{font-size:.65em}'),
  make('bold', 'Bible', [[NT[0], `<p><b>1</b> First words ${long}. <b>2</b> Second words with 7 in them ${long}. <b>3</b> Third ${long}.</p>`], ...rest]),
  make('science', 'Physics for Everyone', [['One', '<p>E = mc<sup>2</sup> and 10<sup>3</sup> meters, x<sup>2</sup> + y<sup>2</sup>, <sup>14</sup>C and the 1<sup>st</sup> law. See the note.<sup>1</sup> And another.<sup>2</sup> Then a third.<sup>3</sup> Done.</p><p>1. First of all, read this page.</p><p>2. Then read the next one.</p><p>3. And then the last.</p>'], ['Two', '<p>In 3 days 4 men saw 5 ships and 6 boats.</p>']]),
  make('sermon', 'On Prayer', [['One', '<p>As it is written: “<sup>9</sup>Our Father, who art in heaven, <sup>10</sup>thy kingdom come, <sup>11</sup>give us this day.” So there are 7 parts.</p>'], ['Two', '<p>x</p>']]),
];
const pdf = `${dir}/Paper Bible.pdf`; { const c = await chromium.launch(), q = await c.newPage(); // the same on paper
  await q.setContent(`<title>A Bible on Paper</title><style>body{font:12pt serif}sup{font-size:7pt}</style><h1>The Gospel according to Mark</h1><p><sup>1</sup>The beginning of it ${long}. <sup>2</sup>As it is written, 40 days ${long}. <sup>3</sup>“A voice ${long}, <sup>4</sup>and so it was.” In 3 days ${long}.</p><p><sup>5</sup>And 12 of them ${long}. <sup>6</sup>Then all was done.</p>`); await q.pdf({ path: pdf, format: 'A5' });
  await q.setContent(`<title>Notes</title><style>body{font:12pt serif}sup{font-size:7pt}</style><p>The square of x is x<sup>2</sup> and this has a note.<sup>1</sup> And so on for 3 days, ${long}.</p>`); await q.pdf({ path: `${dir}/Plain.pdf`, format: 'A5' }); await c.close(); }
execFileSync('bash', ['dev/serve.sh', String(port), ...files, pdf, `${dir}/Plain.pdf`, ...(bible ? [bible] : [])], { stdio: 'inherit', env: { ...process.env, DEUS: '-Ddeus.quick=true' } });
const { b, p } = await start('top', port);
const say = async (title, u = 0) => p.evaluate(async ([title, u]) => { const rec = app.lib.books.find(b => b.meta.title === title), { EpubBook } = await import('/app/js/epubbook.js'), { forShape, roomFor } = await import('/app/js/reader.js'), { lookOf } = await import('/app/js/settings.js');
  const book = new EpubBook(rec, document.querySelector('#frames')); await book.open(); const look = forShape(lookOf(rec), 'wide'); book.configure(roomFor(1920, 1080, true, true).room, look);
  const bs = await book.strip(u); const bad = bs.filter(x => x.text.length !== x.at.length).length; const out = bs.map(x => x.text); book.close(); if (bad) out.push(`LENGTHS ${bad}`); return out; }, [title, u]);
const at = (s, t = '') => s.replace(new RegExp(long, 'g'), '~');
check('raised', await say('The New Testament'), ['Chapter 1', 'A title. In those days 40 men came. He said, “Go,” to the 12—and they went. Then 144,000 more. One half, the other half. The end.9']);
check('plain', (await say('Holy Bible')).map(x => at(x)), ['In the beginning ~.', 'And 3 men came, ~.', 'They were of the 4 cities, ~.', 'So they sat down, ~. And he said, ~, which is why ~.']);
check('chapter and verse', (await say('The Holy Bible, Douay-Rheims')).map(x => at(x)), ['Genesis Chapter 1', 'In the beginning ~.', 'And the earth was void, as in 3:16 of the other, ~.', 'And he said, ~.', 'Genesis Chapter 2', 'So the heavens ~.', 'And on the seventh day ~.']);
check('labeled', await say('Words'), ['First words here. Second words here.']);
check('small', (await say('New Testament')).map(x => at(x)), ['First words ~. Second words with 7 in them ~. See 3:16.', '1.', 'light']);
check('bold', (await say('Bible')).map(x => at(x)), ['First words ~. Second words with 7 in them ~. Third ~.']);
check('not a Bible', await say('Physics for Everyone'), ['E = mc2 and 103 meters, x2 + y2, 14C and the 1st law. See the note.1 And another.2 Then a third.3 Done.', '1. First of all, read this page.', '2. Then read the next one.', '3. And then the last.']);
check('not a Bible, other numbers', await say('Physics for Everyone', 1), ['In 3 days 4 men saw 5 ships and 6 boats.']);
check('a passage quoted elsewhere', await say('On Prayer'), ['As it is written: “Our Father, who art in heaven, thy kingdom come, give us this day.” So there are 7 parts.']);
const paper = async name => p.evaluate(async name => { const rec = app.lib.books.find(b => b.info.name === name), { PdfBook } = await import('/app/js/pdfbook.js'), book = new PdfBook(rec); await book.open(); const bs = await book.strip(0), bad = bs.some(b => b.text.length !== b.at.length); book.close(); return bs.map(b => b.text).join(' | ') + (bad ? ' LENGTHS' : ''); }, name);
check('on paper', at(await paper('Paper Bible.pdf')), 'The Gospel according to Mark | The beginning of it ~. As it is written, 40 days ~. “A voice ~, and so it was.” In 3 days ~. | And 12 of them ~. Then all was done.');
check('on paper, not verses', at(await paper('Plain.pdf')), 'The square of x is x2 and this has a note.1 And so on for 3 days, ~.');
if (bible) { // every chapter of a real one: of all that was read out without this rule, only the raised numbers that aren't links may be gone
  const r = await p.evaluate(async () => { const rec = app.lib.books.find(b => b.info.size > 3e6), { EpubBook } = await import('/app/js/epubbook.js'), { forShape, roomFor } = await import('/app/js/reader.js'), { lookOf } = await import('/app/js/settings.js');
    const book = new EpubBook(rec, document.querySelector('#frames')); await book.open(); book.configure(roomFor(1920, 1080, true, true).room, forShape(lookOf(rec), 'wide'));
    const out = { bible: book.epub.bible, verses: 0, left: [], lost: [], cut: 0, ms: 0, chapters: 0, twice: 0 }, said = bs => new Map(bs.flatMap(b => b.at.map((a, k) => [a, b.text[k]]).filter(x => /\S/.test(x[1]))));
    for (let u = 0; u < book.strips; u++) await book.using(u, c => { if (!c.doc) return; const keep = book.epub.bible, t0 = performance.now(), now = c.spoken(); out.ms += performance.now() - t0; out.chapters++; c.said = null; window.__hush = false; const before = said(c.spoken()); window.__hush = true; c.said = null; book.epub.bible = keep;
      const after = said(now), own = new Set(), map = c.textMap(); for (const b of now) if (/\s\s|^\s|\s$/.test(b.text)) out.twice++;
      for (const s of c.doc.querySelectorAll('sup')) if (/\d/.test(s.textContent) && !s.closest('a')) { out.verses++; for (const t of map) if (s.contains(t.node)) for (let k = 0; k < t.len; k++) { own.add(t.at + k); if (/\d/.test(before.get(t.at + k) || '') && after.has(t.at + k)) { const b = now.find(b => b.at.includes(t.at + k)), i = b.at.indexOf(t.at + k); out.left.push([u, s.textContent, b.text.slice(Math.max(0, i - 40), i + 30)]); } } }
      for (const [a, ch] of before) if (!after.has(a)) { out.cut++; if (!own.has(a) && /[\p{L}\p{N}]/u.test(ch)) { const m = map.filter(t => t.at <= a).pop(); out.lost.push([u, ch, m.node.data.slice(0, 40), m.node.parentElement.closest('p,td,blockquote').textContent.slice(0, 60)]); } } });
    book.close(); return out; });
  console.log(`  ${r.verses} verse numbers in ${r.chapters} files, ${r.left.length} still read out; ${r.cut} signs cut, ${r.lost.length} of them not from a verse number; double spaces ${r.twice}; bible ${r.bible}; ${Math.round(r.ms / r.chapters * 10) / 10} ms a file`);
  r.left = r.left.filter(x => !/P\d\d/.test(x[2])); // papyri are called that: P46
  if (r.left.length) console.log('   left:', JSON.stringify(r.left.slice(0, 12))); if (r.lost.length) console.log('   lost:', JSON.stringify(r.lost.slice(0, 12)));
  check('all verse numbers of the Bible', r.left.length, 0); check('nothing else of the Bible', r.lost.length, 0); check('spaces', r.twice, 0);
}
console.log(`${right} right, ${wrong} wrong; problems ${p.problems.length}`); await b.close(); process.exit(wrong ? 1 : 0);
