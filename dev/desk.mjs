// The program for computers: a window (Electron) around the edition without Android.
//   node dev/desk.mjs win mac linux      which ones to make; into out/desk
// Windows gets an installer, made by NSIS (makensis). A Mac only starts programs that carry a signature; without an
// Apple developer account it is one without a name, made by rcodesign (RCODESIGN=/path/to/it).
// ELECTRON_ZIPS=/folder  where Electron's own zip files are, if they shouldn't be fetched
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { packager } from '@electron/packager';

const root = path.resolve(import.meta.dirname, '..'), out = path.join(root, 'out/desk'), version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, NAME = 'Deus Book Reader', ELECTRON = '45.8.3';
const KINDS = { win: ['win32', 'x64'], mac: ['darwin', 'arm64'], linux: ['linux', 'x64'] }, wanted = process.argv.slice(2).filter(k => KINDS[k]);
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'], cwd: root, maxBuffer: 1 << 28 }).toString();
const size = f => `${(fs.statSync(f).size / 1e6).toFixed(0)} MB`;

const app = path.join(out, 'app');
fs.rmSync(app, { recursive: true, force: true }); fs.mkdirSync(app, { recursive: true });
process.stdout.write(run(process.execPath, 'dev/site.mjs', path.join(app, 'site'), '--program'));
for (const f of ['main.mjs', 'throat.mjs', 'voice.mjs', 'preload.cjs', 'icon.png', 'icon.ico']) fs.copyFileSync(path.join(root, 'desk', f), path.join(app, f));
fs.copyFileSync(path.join(root, 'alone/network.js'), path.join(app, 'network.js'));
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'deus-book-reader', productName: NAME, version, type: 'module', main: 'main.mjs', author: 'Foster Krajewski', description: 'Reads EPUB and PDF books' }, null, 2));

/** The library that runs the voice, with only the files for this kind of computer. */
function throat(platform, arch) {
  const mods = path.join(app, 'node_modules'), from = path.join(root, 'node_modules'), bin = path.join('onnxruntime-node/bin/napi-v6', platform, arch);
  fs.rmSync(mods, { recursive: true, force: true });
  for (const m of ['onnxruntime-common/dist/cjs', 'onnxruntime-common/dist/esm', 'onnxruntime-node/dist']) fs.cpSync(path.join(from, m), path.join(mods, m), { recursive: true, filter: f => !/\.(map|d\.ts)$/.test(f) });
  for (const m of ['onnxruntime-common', 'onnxruntime-node']) for (const f of ['package.json', 'LICENSE', 'README.md']) if (fs.existsSync(path.join(from, m, f))) fs.copyFileSync(path.join(from, m, f), path.join(mods, m, f));
  fs.cpSync(path.join(from, bin), path.join(mods, bin), { recursive: true, filter: f => !/(DirectML|dxcompiler)\.dll$|libonnxruntime\.\d+\.\d+\.\d+\.dylib$/.test(f) }); // those are for graphics cards, or there twice
}

for (const kind of wanted) {
  const [platform, arch] = KINDS[kind];
  throat(platform, arch);
  const [dir] = await packager({
    dir: app, out, platform, arch, overwrite: true, asar: false, prune: false, quiet: true, electronVersion: ELECTRON, ...(process.env.ELECTRON_ZIPS ? { electronZipDir: process.env.ELECTRON_ZIPS } : {}),
    name: NAME, executableName: platform === 'linux' ? 'deus-book-reader' : NAME, appVersion: version, buildVersion: version, appCopyright: 'Copyright \u00a9 2026 Foster Krajewski', icon: path.join(root, 'desk', platform === 'darwin' ? 'icon.icns' : 'icon.ico'), appBundleId: 'app.deus.reader', appCategoryType: 'public.app-category.books',
    win32metadata: { CompanyName: 'Foster Krajewski', FileDescription: NAME, ProductName: NAME, InternalName: NAME, OriginalFilename: `${NAME}.exe` },
    extendInfo: { CFBundleDocumentTypes: [['EPUB book', 'org.idpf.epub-container', 'epub'], ['PDF document', 'com.adobe.pdf', 'pdf']].map(([n, uti, ext]) => ({ CFBundleTypeName: n, CFBundleTypeRole: 'Viewer', LSHandlerRank: 'Alternate', LSItemContentTypes: [uti], CFBundleTypeExtensions: [ext] })), NSHumanReadableCopyright: 'Copyright \u00a9 2026 Foster Krajewski' },
  });
  const locales = path.join(dir, 'locales');
  if (fs.existsSync(locales)) for (const f of fs.readdirSync(locales)) if (f !== 'en-US.pak') fs.rmSync(path.join(locales, f)); // Deus speaks English
  if (kind === 'win') {
    const file = path.join(out, `${NAME} for Windows.exe`);
    run('makensis', '-V2', '-INPUTCHARSET', 'UTF8', `-DFROM=${dir}`, `-DVERSION=${version}`, `-DOUT=${file}`, `-DICON=${path.join(root, 'desk/icon.ico')}`, `-DSIDE=${path.join(root, 'desk/side.bmp')}`, path.join(root, 'desk/setup.nsi'));
    console.log(file, size(file));
  } else if (kind === 'mac') {
    const bundle = path.join(dir, `${NAME}.app`), file = path.join(out, `${NAME} for Mac.zip`);
    run(process.env.RCODESIGN || 'rcodesign', 'sign', bundle);
    fs.rmSync(file, { force: true });
    execFileSync('zip', ['-qry9', file, `${NAME}.app`], { cwd: dir, stdio: 'inherit' });
    console.log(file, size(file));
  } else console.log(dir);
}
