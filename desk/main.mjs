// The program for computers: a window around the same pages that a browser shows. It brings the pages along, opens
// books that are clicked on, may fetch free ones by itself, and runs the voice without a browser in between.
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, screen, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Voice } from './throat.mjs';

const HERE = import.meta.dirname, SITE = path.join(HERE, 'site'), HOME = 'deus://reader/', MAC = process.platform === 'darwin';
const FREE = ['https://www.gutenberg.org/*', 'https://gutenberg.org/*'], MAY = new Set(['fullscreen', 'screen-wake-lock', 'clipboard-sanitized-write', 'persistent-storage']);
let win = null, ready = false, waiting = [];

protocol.registerSchemesAsPrivileged([{ scheme: 'deus', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true, allowServiceWorkers: true } }]);

app.commandLine.appendSwitch('host-rules', 'MAP redirector.gvt1.com 127.0.0.1'); // Chromium would fetch a dictionary from Google the first time

// ------------------------------------------------------------------ the pages

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', wasm: 'application/wasm', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', woff2: 'font/woff2', epub: 'application/epub+zip', txt: 'text/plain; charset=utf-8' };
// with the first two, the page may use several processor cores at once
const HEADERS = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' };

async function serve(request) {
  const none = new Response('', { status: 404 }), u = new URL(request.url);
  if (u.host !== 'reader' || request.method !== 'GET') return none;
  const name = decodeURIComponent(u.pathname).slice(1) || 'index.html', file = path.join(SITE, name), headers = { ...HEADERS, 'Content-Type': TYPES[path.extname(name).slice(1)] || 'application/octet-stream' };
  if (!file.startsWith(SITE + path.sep)) return none;
  try {
    // a browser fetches the network in pieces; here it lies in one
    const part = /^voices\/deus-\w+\.(\d+)\.bin$/.exec(name);
    if (part) {
      const { PART } = await list(), h = await fs.promises.open(path.join(SITE, 'voices/deus.onnx')), from = part[1] * PART, { size } = await h.stat(), b = Buffer.alloc(Math.max(0, Math.min(PART, size - from)));
      try { await h.read(b, 0, b.length, from); } finally { await h.close(); }
      return new Response(b, { headers });
    }
    return new Response(await fs.promises.readFile(file), { headers });
  } catch { return none; }
}
const list = async () => { const l = JSON.parse(await fs.promises.readFile(path.join(SITE, 'voices/list.json'), 'utf8')); return { ...l, PART: l.model[0].size }; };

// ------------------------------------------------------------------ books that are clicked on

const books = args => args.filter(a => /\.(epub|pdf)$/i.test(a) && !a.startsWith('-') && fs.existsSync(a));
function take(files) { waiting.push(...files); hand(); }
async function hand() {
  if (!ready || !win || !waiting.length) return;
  const files = waiting, all = [];
  waiting = [];
  for (const f of files) try { all.push({ name: path.basename(f), data: await fs.promises.readFile(f) }); } catch (e) { console.warn('not read:', f, e.code); }
  if (all.length && win) win.webContents.send('files', all);
}
async function choose() {
  if (!win) return;
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Books', extensions: ['epub', 'pdf'] }] });
  if (!r.canceled) take(r.filePaths);
}

// ------------------------------------------------------------------ the window

const kept = () => path.join(app.getPath('userData'), 'window.json');
/** Where the window was the last time, if that is still on a screen. */
function place() {
  try {
    const p = JSON.parse(fs.readFileSync(kept(), 'utf8')), { workArea: a } = screen.getDisplayMatching(p);
    if (p.x < a.x + a.width - 80 && p.x + p.width > a.x + 80 && p.y >= a.y - 10 && p.y < a.y + a.height - 80) return p;
  } catch { /* the first time */ }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  return { width: Math.min(1400, Math.round(width * 0.86)), height: Math.min(920, Math.round(height * 0.9)) };
}

function open() {
  const { full, large, ...bounds } = place(), icon = path.join(HERE, 'icon.png');
  win = new BrowserWindow({
    ...bounds, minWidth: 420, minHeight: 480, show: false, backgroundColor: '#000000', title: 'Deus Book Reader', ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: { preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  const { webContents: page } = win, show = () => { if (win && !win.isVisible()) { if (large) win.maximize(); if (full) win.setFullScreen(true); win.show(); } };
  win.once('ready-to-show', show); setTimeout(show, 4000);
  win.on('page-title-updated', e => e.preventDefault());
  // links go to the browser, and nothing but Deus itself is ever shown in here
  page.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  page.on('will-navigate', (e, url) => { if (!url.startsWith(HOME)) e.preventDefault(); });
  page.on('before-input-event', (e, k) => { if (k.type !== 'keyDown') return; if (k.key === 'F11' && !MAC) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } else if (k.key.toLowerCase() === 'o' && (k.control || k.meta) && !MAC) { choose(); e.preventDefault(); } });
  page.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) ready = false; });
  page.on('render-process-gone', (e, { reason }) => { if (win && reason !== 'clean-exit') page.reload(); });

  // the page writes down where the reader is before the window goes
  let going = false;
  win.on('close', e => {
    try { const b = win.getNormalBounds(); fs.writeFileSync(kept(), JSON.stringify({ ...b, large: win.isMaximized(), full: win.isFullScreen() })); } catch { /* then it opens where windows usually do */ }
    if (going || !ready) return;
    e.preventDefault(); going = true;
    const end = () => { if (win) win.destroy(); };
    ipcMain.once('kept', end); setTimeout(end, 2000);
    page.send('closing');
  });
  win.on('closed', () => { win = null; ready = false; });
  win.loadURL(HOME);
}

// ------------------------------------------------------------------ all together

if (!app.requestSingleInstanceLock()) app.quit();
else {
  nativeTheme.themeSource = 'dark';
  app.on('second-instance', (e, args, dir) => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } take(books(args.slice(1).map(a => path.resolve(dir, a)))); });
  app.on('open-file', (e, file) => { e.preventDefault(); take(books([file])); if (app.isReady() && !win) open(); });
  app.on('window-all-closed', () => app.quit());
  app.on('web-contents-created', (e, c) => c.on('will-attach-webview', ev => ev.preventDefault()));
  take(books(process.argv.slice(1).map(a => path.resolve(a))));

  app.whenReady().then(() => {
    const ses = session.defaultSession, voice = new Voice(path.join(HERE, 'voice.mjs'), path.join(SITE, 'voices'));
    protocol.handle('deus', serve);
    ses.setSpellCheckerEnabled(false);
    ses.setPermissionRequestHandler((c, what, answer) => answer(MAY.has(what)));
    ses.setPermissionCheckHandler((c, what) => MAY.has(what));
    // Project Gutenberg's books are free to take; only web pages are kept from reading them without its leave
    ses.webRequest.onHeadersReceived({ urls: FREE }, ({ responseHeaders: h }, go) => { const out = {}; for (const k of Object.keys(h)) if (!/^(access-control-allow-origin|cross-origin-resource-policy)$/i.test(k)) out[k] = h[k]; go({ responseHeaders: { ...out, 'Access-Control-Allow-Origin': ['*'], 'Cross-Origin-Resource-Policy': ['cross-origin'] } }); });
    const mine = e => win && e.senderFrame === win.webContents.mainFrame;
    ipcMain.on('ready', e => { if (mine(e)) { ready = true; hand(); } });
    ipcMain.handle('say', (e, job) => mine(e) ? voice.say(job) : { reason: 'no' });
    ipcMain.on('warm', e => { if (mine(e)) voice.warm(); });
    ipcMain.on('hush', e => { if (mine(e)) voice.hush(); });
    Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([{ role: 'appMenu' }, { label: 'File', submenu: [{ label: 'Open\u2026', accelerator: 'Cmd+O', click: choose }, { type: 'separator' }, { role: 'close' }] }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'togglefullscreen' }] }, { role: 'windowMenu' }]) : null);
    open();
  });
}
