// App entry: bookshelf <-> reader, settings, files, menus.
import { api } from './api.js';
import { Doc } from './pdf/doc.js';
import { Reader } from './reader.js';
import { Shelf } from './shelf.js';
import { Controls } from './controls.js';
import { makeWood } from './desk.js';
import { promptModal, toast } from './ui.js';

const $ = (s) => document.querySelector(s);
let state = await api.getState();
let current = null; // { doc, id, title }
let opening = false;
const settings = () => state.settings;

document.body.dataset.platform = api.platform;
$('#desk').style.backgroundImage = `url(${makeWood()})`;

// ---------- comfort overlays ----------
function applyComfort() {
  const s = settings();
  $('#tint').style.opacity = (s.warmth * 0.34).toFixed(3);
  $('#dim').style.opacity = ((1 - s.brightness) * 0.85).toFixed(3);
  document.body.dataset.tone = s.tone;
}

async function saveSettings(patch) {
  state = await api.saveSettings({ ...state.settings, ...patch });
  applyComfort();
  controls.update({ settings: settings() });
}

// ---------- views ----------
const reader = new Reader($('#reader'), {
  getSettings: settings,
  onPageChange: (page) => {
    controls.update({ page, label: reader.labelFor(page) });
    saveProgress(page);
  },
});

if (api.platform === 'web') window.__reader = reader; // for inspection in the browser version

let progressTimer = 0;
function saveProgress(page) {
  clearTimeout(progressTimer);
  const id = current?.id;
  progressTimer = setTimeout(async () => {
    if (id) state = await api.setProgress(id, page);
  }, 400);
}

const controls = new Controls($('#reader'), {
  onShelf: () => showShelf(),
  onFullscreen: () => api.toggleFullscreen(),
  onSound: () => saveSettings({ sound: !settings().sound }),
  onTone: (tone) => saveSettings({ tone }).then(() => reader.setTone()),
  onSetting: (k, v) => saveSettings({ [k]: v }),
  onScrub: (p) => reader.goTo(p),
  labelFor: (p) => reader.labelFor(p),
});

const shelf = new Shelf($('#shelf'), {
  onOpen: (rec) => openPath(rec.path),
  onOpenDialog: () => openDialog(),
  onRemove: async (rec) => {
    state = await api.removeRecent(rec.id);
    renderShelf();
  },
  onFind: () => openDialog(),
});

async function renderShelf() {
  const ex = await api.exists(state.recents.map((r) => r.path));
  shelf.render(state.recents, new Set(state.recents.filter((_, i) => !ex[i]).map((r) => r.id)));
}

function closeDoc(doc) {
  try {
    doc.destroy();
  } catch (e) {
    console.warn('closing document', e);
  }
}

function setView(v) {
  document.body.dataset.view = v;
}

async function showShelf() {
  if (current) {
    clearTimeout(progressTimer);
    state = await api.setProgress(current.id, reader.page);
    reader.close();
    closeDoc(current.doc);
    current = null;
  }
  controls.deactivate();
  api.setTitle('Real Book');
  setView('shelf');
  renderShelf();
}

// ---------- opening books ----------
async function openDialog() {
  const p = await api.openDialog();
  if (p) openPath(p);
}

const baseName = (p) => api.basename(p).replace(/\.pdf$/i, '');

async function openPath(path) {
  if (opening) return;
  opening = true;
  const loading = $('#loading');
  loading.querySelector('span').textContent = `Opening ${baseName(path)}…`;
  loading.classList.add('on');
  try {
    let bytes;
    try {
      bytes = await api.readFile(path);
    } catch {
      toast('That file could not be found or read.');
      return;
    }
    let cancelled = false;
    let doc;
    try {
      doc = await Doc.open(bytes, {
        onPassword: async (wrong) => {
          loading.classList.remove('on');
          const pw = await promptModal({
            title: 'This book is locked',
            message: wrong ? 'That password was not right. Try again.' : `Enter the password for “${baseName(path)}”.`,
            type: 'password',
            okLabel: 'Unlock',
          });
          if (pw == null) cancelled = true;
          else loading.classList.add('on');
          return pw;
        },
      });
    } catch {
      if (!cancelled) toast('This file does not look like a PDF that can be opened.');
      return;
    }
    if (current) {
      state = await api.setProgress(current.id, reader.page);
      reader.close();
      closeDoc(current.doc);
    }
    const id = doc.fingerprint;
    const known = state.recents.find((r) => r.id === id);
    const title = doc.title && doc.title.length < 90 && !/^untitled|\.(docx?|indd|pdf)$/i.test(doc.title) ? doc.title : baseName(path);
    const cover = known?.cover || (await doc.thumbnail(260).catch(() => ''));
    state = await api.upsertRecent({ id, path, title, numPages: doc.numPages, cover });
    current = { doc, id, title };
    api.setTitle(title);
    setView('reader');
    reader.open(doc, known?.lastPage || 1);
    controls.update({ title, numPages: doc.numPages, page: reader.page, label: reader.labelFor(), settings: settings() });
    controls.activate();
  } finally {
    opening = false;
    loading.classList.remove('on');
  }
}

// ---------- drag & drop ----------
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  dragDepth++;
  document.body.classList.add('dropping');
});
window.addEventListener('dragleave', () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    document.body.classList.remove('dropping');
  }
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dropping');
  const f = [...(e.dataTransfer?.files || [])].find((x) => /\.pdf$/i.test(x.name) || x.type === 'application/pdf');
  if (f) openPath(api.pathForFile(f));
  else if (e.dataTransfer?.files?.length) toast('Only PDF files can be opened.');
});

// ---------- commands ----------
async function goToPrompt() {
  if (!current) return;
  const v = await promptModal({ title: 'Go to page', type: 'number', min: 1, max: current.doc.numPages, placeholder: `1 – ${current.doc.numPages}`, okLabel: 'Go' });
  if (v != null && v !== '') reader.goTo(Number(v));
}

function command(cmd) {
  const reading = !!current && document.body.dataset.view === 'reader';
  switch (cmd) {
    case 'open': return openDialog();
    case 'shelf': return showShelf();
    case 'goto': return goToPrompt();
    case 'zoomIn': return reading && reader.zoomBy(1);
    case 'zoomOut': return reading && reader.zoomBy(-1);
    case 'zoomReset': return reading && reader.zoomBy(0);
    case 'sound': return saveSettings({ sound: !settings().sound });
    case 'next': return reading && reader.next();
    case 'prev': return reading && reader.prev();
  }
}
api.onMenu(command);
api.onOpenFile((p) => openPath(p));
api.onFullscreen?.((on) => document.body.classList.toggle('fullscreen', on));

window.addEventListener('keydown', (e) => {
  if (document.querySelector('.modal')) return;
  const meta = e.metaKey || e.ctrlKey;
  if (!meta && !e.altKey && (e.key === 'm' || e.key === 'M') && current) return command('sound');
  if (e.key === 'Escape' && current && reader.zoom > 1) return command('zoomReset');
  if (e.key === 'Escape' && document.body.classList.contains('fullscreen')) return api.setFullscreen(false);
  if (api.platform !== 'web' || !meta) return; // Electron: the app menu handles shortcuts
  const map = { o: 'open', l: 'shelf', g: 'goto', '=': 'zoomIn', '+': 'zoomIn', '-': 'zoomOut', 0: 'zoomReset' };
  const c = map[e.key.toLowerCase()];
  if (c) {
    e.preventDefault();
    command(c);
  }
});

// ---------- start ----------
applyComfort();
setView('shelf');
await renderShelf();
const startPath = new URLSearchParams(location.search).get('open');
if (startPath) openPath(`url:${startPath}`);
api.ready?.();
