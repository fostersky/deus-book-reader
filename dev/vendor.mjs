// Copies the third-party pieces the app ships with (PDF engine, typefaces, hyphenation) into web/.
import fs from 'fs';
import path from 'path';
const root = path.resolve(import.meta.dirname, '..');
const nm = path.join(root, 'node_modules');
const out = p => { const f = path.join(root, 'web', p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };
const wipe = p => fs.rmSync(path.join(root, 'web', p), { recursive: true, force: true });
wipe('vendor'); wipe('fonts');

// --- hyphenation: wrap the plain-script library as modules
const wrap = (src, name, as) => `const root = {};\n(function () {\n${src}\n}).call(root);\nexport const ${as} = root.${name};\n`;
fs.writeFileSync(out('vendor/hyphen/hyphen.js'), wrap(fs.readFileSync(`${nm}/hyphen/hyphen.js`, 'utf8'), 'createHyphenator', 'createHyphenator'));
for (const [file, lang] of [['en-us', 'en'], ['en-gb', 'en-gb'], ['es', 'es'], ['fr', 'fr'], ['de-1996', 'de'], ['it', 'it'], ['pt', 'pt'], ['pl', 'pl'], ['la', 'la'], ['nl', 'nl']]) {
  const src = fs.readFileSync(`${nm}/hyphen/patterns/${file}.js`, 'utf8');
  const global = src.match(/root\.(\w+) = exports/)[1];
  fs.writeFileSync(out(`vendor/hyphen/${lang}.js`), wrap(src, global, 'patterns'));
}
fs.copyFileSync(`${nm}/hyphen/LICENSE`, out('vendor/hyphen/LICENSE'));

// --- pdf.js
const pj = `${nm}/pdfjs-dist`;
fs.copyFileSync(`${pj}/legacy/build/pdf.min.mjs`, out('vendor/pdfjs/pdf.min.mjs'));
fs.copyFileSync(`${pj}/legacy/build/pdf.worker.min.mjs`, out('vendor/pdfjs/pdf.worker.min.mjs'));
fs.copyFileSync(`${pj}/LICENSE`, out('vendor/pdfjs/LICENSE'));
for (const d of ['cmaps', 'standard_fonts']) for (const f of fs.readdirSync(`${pj}/${d}`)) fs.copyFileSync(`${pj}/${d}/${f}`, out(`vendor/pdfjs/${d}/${f}`));

// --- typefaces
const F = `${nm}/@fontsource`;
let css = '';
function family(pkg, name, faces, { subsets = null, adjust = '' } = {}) {
  for (const [w, s] of faces) {
    const sheet = fs.readFileSync(`${F}/${pkg}/${w}${s === 'italic' ? '-italic' : ''}.css`, 'utf8');
    for (const m of sheet.matchAll(/@font-face \{([^}]*)\}/g)) {
      const file = m[1].match(/\.\/files\/([^)]+\.woff2)/)[1];
      const sub = file.slice(pkg.length + 1, file.lastIndexOf(`-${w}-${s}`));
      if (subsets && !subsets.includes(sub)) continue;
      let range = (m[1].match(/unicode-range:\s*([^;]+);/) || [])[1] || '';
      // the space belongs to the Latin file only, or every line would be stitched from two fonts
      if (sub !== 'latin') range = range.split(',').map(x => x.trim()).filter(x => !/^U\+(0|D|20|A0)$/i.test(x)).join(',');
      fs.copyFileSync(`${F}/${pkg}/files/${file}`, out(`fonts/${file}`));
      css += `@font-face{font-family:"${name}";font-style:${s};font-weight:${w};font-display:block;${adjust}src:url("/app/fonts/${file}") format("woff2");${range ? `unicode-range:${range};` : ''}}\n`;
    }
  }
  fs.copyFileSync(`${F}/${pkg}/LICENSE`, out(`fonts/LICENSE-${pkg}.txt`));
}
const text = [['400', 'normal'], ['400', 'italic'], ['700', 'normal'], ['700', 'italic']];
const wide = ['latin', 'latin-ext', 'greek', 'greek-ext', 'cyrillic', 'cyrillic-ext', 'vietnamese'];
family('eb-garamond', 'Deus Garamond', text, { subsets: wide, adjust: 'size-adjust:108%;' });
family('literata', 'Deus Literata', text, { subsets: wide, adjust: 'size-adjust:94%;' });
family('alegreya', 'Deus Alegreya', text, { subsets: wide, adjust: 'size-adjust:103%;' });
family('atkinson-hyperlegible', 'Deus Atkinson', text, { subsets: ['latin', 'latin-ext'], adjust: 'size-adjust:94%;' });
family('alegreya-sans', 'Deus UI', [['400', 'normal'], ['500', 'normal'], ['700', 'normal']], { subsets: ['latin', 'latin-ext', 'greek', 'cyrillic'] });
family('im-fell-double-pica', 'Deus Fell', [['400', 'normal'], ['400', 'italic']]);
fs.writeFileSync(out('fonts/fonts.css'), css);
