// The only bridge between the page and the system (context-isolated, sandboxed).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('bookApi', {
  platform: 'electron',
  getState: () => ipcRenderer.invoke('state:get'),
  upsertRecent: (book) => ipcRenderer.invoke('recent:upsert', book),
  setProgress: (id, page) => ipcRenderer.invoke('recent:progress', id, page),
  removeRecent: (id) => ipcRenderer.invoke('recent:remove', id),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  exists: (paths) => ipcRenderer.invoke('file:exists', paths),
  openDialog: () => ipcRenderer.invoke('dialog:open'),
  pathForFile: (file) => webUtils.getPathForFile(file),
  basename: (p) => String(p).split('/').pop(),
  toggleFullscreen: () => ipcRenderer.invoke('fullscreen:toggle'),
  setFullscreen: (on) => ipcRenderer.invoke('fullscreen:set', on),
  setTitle: (t) => ipcRenderer.send('title:set', t),
  onOpenFile: (cb) => ipcRenderer.on('open-file', (_e, p) => cb(p)),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd) => cb(cmd)),
  onFullscreen: (cb) => ipcRenderer.on('fullscreen', (_e, on) => cb(on)),
  ready: () => ipcRenderer.send('renderer:ready'),
});
