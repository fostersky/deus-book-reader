// What the page may ask of the program, and nothing else.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('DeusDesk', {
  /** Books that were clicked on: [{name, data}] */
  onFiles(fn) { ipcRenderer.on('files', (e, list) => fn(list)); ipcRenderer.send('ready'); },
  /** Called before the window goes; it waits until this is done. */
  onClosing(fn) { ipcRenderer.on('closing', async () => { try { await fn(); } finally { ipcRenderer.send('kept'); } }); },
  say: job => ipcRenderer.invoke('say', job),
  /** What is being read aloud, so that it can go on when the window is closed; an empty title when nothing is. */
  playing: (title, going) => ipcRenderer.send('playing', String(title), !!going),
  /** Play, pause or stop, chosen from the icon beside the clock. */
  onPress(fn) { ipcRenderer.on('press', (e, act) => fn(act)); },
  warm: () => ipcRenderer.send('warm'),
  hush: () => ipcRenderer.send('hush'),
});
