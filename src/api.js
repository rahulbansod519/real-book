// One interface for the app, backed by Electron (window.bookApi from the
// preload script) or, in a plain browser, by localStorage + in-memory files.
import { defaultState, sanitizeState, upsertRecent, setProgress, removeRecent, mergeSettings } from './store-core.js';

function webApi() {
  const KEY = 'realbook.state';
  const files = new Map(); // key -> File
  let state;
  try {
    state = sanitizeState(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    state = defaultState();
  }
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* storage full: keep running in memory */
    }
    return state;
  };
  const keyFor = (file) => {
    const k = `file:${file.name}:${file.size}:${file.lastModified}`;
    files.set(k, file);
    return k;
  };
  const listeners = { open: [], menu: [] };
  return {
    platform: 'web',
    getState: async () => state,
    upsertRecent: async (book) => ((state = upsertRecent(state, book)), save()),
    setProgress: async (id, page) => ((state = setProgress(state, id, page)), save()),
    removeRecent: async (id) => ((state = removeRecent(state, id)), save()),
    saveSettings: async (s) => ((state = { ...state, settings: mergeSettings(s) }), save()),
    readFile: async (key) => {
      if (files.has(key)) return new Uint8Array(await files.get(key).arrayBuffer());
      if (key.startsWith('url:')) {
        const res = await fetch(key.slice(4));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return new Uint8Array(await res.arrayBuffer());
      }
      throw new Error('File is no longer available');
    },
    exists: async (keys) => keys.map((k) => files.has(k) || k.startsWith('url:')),
    pathForFile: (file) => keyFor(file),
    basename: (key) => decodeURIComponent(key.startsWith('file:') ? key.split(':')[1] : key.split('/').pop()),
    openDialog: () =>
      new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/pdf,.pdf';
        input.onchange = () => resolve(input.files[0] ? keyFor(input.files[0]) : null);
        input.oncancel = () => resolve(null);
        input.click();
      }),
    setFullscreen: (on) => (on ? document.documentElement.requestFullscreen() : document.fullscreenElement && document.exitFullscreen()),
    toggleFullscreen: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()),
    onOpenFile: (cb) => listeners.open.push(cb),
    onMenu: (cb) => listeners.menu.push(cb),
    setTitle: (t) => (document.title = t),
  };
}

export const api = window.bookApi || webApi();
