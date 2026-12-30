// The program for computers: a window around the same pages that a browser shows. It brings the pages along, opens
// books that are clicked on, may fetch free ones by itself, and runs the voice without a browser in between.
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, protocol, screen, session, shell, Tray } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Voice } from './throat.mjs';

const HERE = import.meta.dirname, SITE = path.join(HERE, 'site'), HOME = 'deus://reader/', MAC = process.platform === 'darwin';
const FREE = ['https://www.gutenberg.org/*', 'https://gutenberg.org/*'], MAY = new Set(['fullscreen', 'screen-wake-lock', 'clipboard-sanitized-write', 'persistent-storage']);
let win = null, ready = false, waiting = [];
let heard = { title: '', going: false }, tray = null, away = false, leaving = false, tired = null; // what is being read aloud, and whether the window is out of sight meanwhile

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
const memory = () => { try { return JSON.parse(fs.readFileSync(kept(), 'utf8')) || {}; } catch { return {}; } };
const remember = more => { try { fs.writeFileSync(kept(), JSON.stringify({ ...memory(), ...more })); } catch { /* then it opens where windows usually do */ } };
/** Where the window was the last time, if that is still on a screen. */
function place() {
  try {
    const p = memory(), { workArea: a } = screen.getDisplayMatching(p);
    if (p.x < a.x + a.width - 80 && p.x + p.width > a.x + 80 && p.y >= a.y - 10 && p.y < a.y + a.height - 80) return p;
  } catch { /* the first time */ }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  return { width: Math.min(1400, Math.round(width * 0.86)), height: Math.min(920, Math.round(height * 0.9)) };
}

// ------------------------------------------------------------------ reading on when the window is closed

const PAUSED = 30 * 60 * 1000; // how long Deus waits out of sight while nothing is being read
const press = act => { if (win) win.webContents.send('press', act); };
function quit() { leaving = true; if (win) win.close(); else app.quit(); }

/** The window goes and the voice stays. On Windows there is an icon beside the clock then; a Mac has one in the Dock anyway. */
function putAway() {
  away = true;
  win.hide();
  if (MAC) return;
  tray = new Tray(process.platform === 'win32' ? path.join(HERE, 'icon.ico') : nativeImage.createFromPath(path.join(HERE, 'icon.png')).resize({ width: 32, height: 32, quality: 'best' }));
  tray.on('click', bringBack);
  label();
  if (process.platform !== 'win32' || memory().told) return;
  tray.displayBalloon({ title: 'Deus is still reading', content: 'The book beside the clock opens it again, or stops it.' });
  remember({ told: true });
}
function label() {
  clearTimeout(tired);
  if (!away) return;
  if (!heard.title) return void quit(); // the book is over, or was stopped
  if (!heard.going) tired = setTimeout(quit, PAUSED);
  if (!tray) return;
  tray.setToolTip(`Deus: ${heard.title}`.slice(0, 120));
  tray.setContextMenu(Menu.buildFromTemplate([{ label: heard.title.slice(0, 60), enabled: false }, { type: 'separator' }, { label: 'Open Deus', click: bringBack }, heard.going ? { label: 'Pause', click: () => press('pause') } : { label: 'Go on reading', click: () => press('play') }, { label: 'Stop and close', click: () => press('stop') }]));
}
function bringBack() {
  if (!win) return;
  away = false;
  clearTimeout(tired);
  if (tray) tray.destroy();
  tray = null;
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}

function open() {
  const { full, large, told, ...bounds } = place(), icon = path.join(HERE, 'icon.png');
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
  page.on('did-navigate', () => { ready = false; }); // until the new page says that it is there
  page.on('render-process-gone', (e, { reason }) => { if (win && reason !== 'clean-exit') page.reload(); });

  // the page writes down where the reader is before the window goes
  let going = false;
  win.on('close', e => {
    if (!away) remember({ ...win.getNormalBounds(), large: win.isMaximized(), full: win.isFullScreen() });
    if (going || !ready) return;
    e.preventDefault();
    if (heard.going && !leaving) return void putAway();
    going = true;
    const end = () => { if (win) win.destroy(); };
    ipcMain.once('kept', end); setTimeout(end, 2000);
    page.send('closing');
  });
  for (const end of ['query-session-end', 'session-end']) win.on(end, () => { leaving = true; }); // Windows is shutting down
  win.on('closed', () => { win = null; ready = away = false; heard = { title: '', going: false }; clearTimeout(tired); if (tray) tray.destroy(); tray = null; });
  win.loadURL(HOME);
}

// ------------------------------------------------------------------ all together

if (!app.requestSingleInstanceLock()) app.quit();
else {
  nativeTheme.themeSource = 'dark';
  app.on('second-instance', (e, args, dir) => { bringBack(); take(books(args.slice(1).map(a => path.resolve(dir, a)))); });
  app.on('open-file', (e, file) => { e.preventDefault(); take(books([file])); if (app.isReady() && !win) open(); });
  app.on('activate', bringBack); // its icon in the Dock
  app.on('before-quit', () => { leaving = true; });
  app.on('window-all-closed', () => app.quit());
  app.on('web-contents-created', (e, c) => c.on('will-attach-webview', ev => ev.preventDefault()));
  take(books(process.argv.slice(1).map(a => path.resolve(a))));

  app.whenReady().then(() => {
    const ses = session.defaultSession, voice = new Voice(path.join(HERE, 'voice.mjs'), path.join(SITE, 'voices'));
    protocol.handle('deus', serve);
    ses.setSpellCheckerLanguages([]); ses.setSpellCheckerEnabled(false); // it isn't needed, and would fetch its dictionaries
    ses.setPermissionRequestHandler((c, what, answer) => answer(MAY.has(what)));
    ses.setPermissionCheckHandler((c, what) => MAY.has(what));
    // Project Gutenberg's books are free to take; only web pages are kept from reading them without its leave
    ses.webRequest.onHeadersReceived({ urls: FREE }, ({ responseHeaders: h }, go) => { const out = {}; for (const k of Object.keys(h)) if (!/^(access-control-allow-origin|cross-origin-resource-policy)$/i.test(k)) out[k] = h[k]; go({ responseHeaders: { ...out, 'Access-Control-Allow-Origin': ['*'], 'Cross-Origin-Resource-Policy': ['cross-origin'] } }); });
    const mine = e => win && e.senderFrame === win.webContents.mainFrame;
    ipcMain.on('ready', e => { if (mine(e)) { ready = true; hand(); } });
    ipcMain.handle('say', (e, job) => mine(e) ? voice.say(job) : { reason: 'no' });
    ipcMain.on('playing', (e, title, going) => { if (!mine(e)) return; heard = { title, going: !!title && going }; label(); });
    ipcMain.on('warm', e => { if (mine(e)) voice.warm(); });
    ipcMain.on('hush', e => { if (mine(e)) voice.hush(); });
    Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([{ role: 'appMenu' }, { label: 'File', submenu: [{ label: 'Open\u2026', accelerator: 'Cmd+O', click: choose }, { type: 'separator' }, { role: 'close' }] }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'togglefullscreen' }] }, { role: 'windowMenu' }]) : null);
    open();
  });
}
