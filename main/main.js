// Electron main process: window, menus, files, saved state.
import { app, BrowserWindow, Menu, dialog, ipcMain, protocol, net } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadState, saveState, upsertRecent, setProgress, removeRecent, mergeSettings } from './store.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED = [path.join(root, 'src') + path.sep, path.join(root, 'node_modules', 'pdfjs-dist') + path.sep];
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml',
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

// a separate data folder for automated runs, so they never touch real reading progress
if (process.env.BOOK_USERDATA) app.setPath('userData', path.resolve(process.env.BOOK_USERDATA));

let win = null;
let rendererReady = false;
const pending = [];
let state;
const stateFile = () => path.join(app.getPath('userData'), 'state.json');

let saveTimer = null;
function persist(now = false) {
  clearTimeout(saveTimer);
  const write = () => saveState(stateFile(), state);
  if (now) write();
  else saveTimer = setTimeout(write, 300);
  return state;
}

function openFile(p) {
  if (!p || !/\.pdf$/i.test(p)) return;
  if (win && rendererReady) {
    win.webContents.send('open-file', p);
    if (win.isMinimized()) win.restore();
    win.focus();
  } else pending.push(p);
}

// Finder: double-click / drop on Dock icon (may arrive before 'ready')
app.on('open-file', (e, p) => {
  e.preventDefault();
  openFile(p);
  if (app.isReady() && !win) createWindow();
});

if (!process.env.BOOK_CAPTURE && !app.requestSingleInstanceLock()) app.exit(0); // already running: the other copy opens the file
app.on('second-instance', (_e, argv) => {
  argv.filter((a) => /\.pdf$/i.test(a)).forEach(openFile);
  if (win) win.focus();
});

function send(cmd) {
  if (win) win.webContents.send('menu', cmd);
}

function buildMenu() {
  const isDev = !app.isPackaged;
  const template = [
    { role: 'appMenu' },
    {
      label: 'File',
      submenu: [
        { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
        { label: 'Bookshelf', accelerator: 'CmdOrCtrl+L', click: () => send('shelf') },
        { type: 'separator' },
        { role: 'close' },
      ],
    },
    {
      label: 'Go',
      submenu: [
        { label: 'Next Page', accelerator: 'Right', registerAccelerator: false, click: () => send('next') },
        { label: 'Previous Page', accelerator: 'Left', registerAccelerator: false, click: () => send('prev') },
        { label: 'Go to Page…', accelerator: 'CmdOrCtrl+G', click: () => send('goto') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => send('zoomIn') },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', visible: false, click: () => send('zoomIn') },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => send('zoomOut') },
        { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: () => send('zoomReset') },
        { type: 'separator' },
        { label: 'Page Sound', accelerator: 'M', registerAccelerator: false, click: () => send('sound') },
        { type: 'separator' },
        { label: 'Toggle Full Screen', accelerator: 'Ctrl+Cmd+F', click: () => setFull(!isFull()) },
        ...(isDev ? [{ role: 'toggleDevTools' }] : []),
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// "Simple" full screen covers the whole display, menu bar and Dock included,
// whatever the Mac's "show menu bar in full screen" setting is.
const isFull = () => !!win && win.isSimpleFullScreen();
function setFull(on) {
  if (!win) return;
  win.setSimpleFullScreen(on);
  win.webContents.send('fullscreen', on);
}

function createWindow() {
  const capture = !!process.env.BOOK_CAPTURE;
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 640,
    minHeight: 480,
    backgroundColor: '#140d09',
    fullscreenable: false, // the green button zooms; full screen is our own whole-screen mode
    titleBarStyle: 'hiddenInset',
    title: 'Real Book',
    show: false,
    webPreferences: {
      preload: path.join(root, 'main', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  rendererReady = false;
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.once('ready-to-show', () => {
    win.show();
    if ((!capture || process.env.BOOK_FS_TEST) && !process.env.BOOK_WINDOWED) setFull(true);
  });
  win.on('closed', () => {
    win = null;
    rendererReady = false;
  });
  win.loadURL('app://book/src/index.html');
  if (capture) runCapture(win);
}

app.whenReady().then(() => {
  protocol.handle('app', async (req) => {
    const file = path.normalize(path.join(root, decodeURIComponent(new URL(req.url).pathname)));
    if (!ALLOWED.some((dir) => file.startsWith(dir))) return new Response('Not found', { status: 404 });
    const res = await net.fetch(pathToFileURL(file).toString());
    const type = TYPES[path.extname(file)] || res.headers.get('content-type') || 'application/octet-stream';
    return new Response(res.body, { status: res.status, headers: { 'content-type': type } });
  });

  state = loadState(stateFile());
  ipcMain.handle('state:get', () => state);
  ipcMain.handle('recent:upsert', (_e, b) => ((state = upsertRecent(state, b)), persist()));
  ipcMain.handle('recent:progress', (_e, id, page) => ((state = setProgress(state, id, page)), persist()));
  ipcMain.handle('recent:remove', (_e, id) => ((state = removeRecent(state, id)), persist()));
  ipcMain.handle('settings:save', (_e, s) => ((state = { ...state, settings: mergeSettings(s) }), persist()));
  ipcMain.handle('file:read', async (_e, p) => {
    if (typeof p !== 'string' || !path.isAbsolute(p) || !/\.pdf$/i.test(p)) throw new Error('Only PDF files can be opened');
    return fs.readFile(p);
  });
  ipcMain.handle('file:exists', (_e, list) => (Array.isArray(list) ? list.map((p) => typeof p === 'string' && existsSync(p)) : []));
  ipcMain.handle('dialog:open', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'PDF books', extensions: ['pdf'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('fullscreen:toggle', () => setFull(!isFull()));
  ipcMain.handle('fullscreen:set', (_e, on) => setFull(!!on));
  ipcMain.on('title:set', (_e, t) => win && win.setTitle(String(t).slice(0, 200)));
  ipcMain.on('renderer:ready', () => {
    rendererReady = true;
    win.webContents.send('fullscreen', isFull());
    pending.splice(0).forEach(openFile);
  });

  buildMenu();
  // files passed on the command line (npm start -- book.pdf) or BOOK_OPEN
  process.argv.slice(1).filter((a) => /\.pdf$/i.test(a)).forEach((a) => openFile(path.resolve(a)));
  if (process.env.BOOK_OPEN) openFile(path.resolve(process.env.BOOK_OPEN));
  createWindow();
});

app.on('activate', () => {
  if (!win) createWindow();
});
app.on('before-quit', () => state && persist(true));
app.on('window-all-closed', () => app.quit());

// ---------- automated screenshots (BOOK_CAPTURE=/dir) for checking the real app ----------
async function runCapture(w) {
  const dir = process.env.BOOK_CAPTURE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => fs.writeFile(path.join(dir, name), (await w.webContents.capturePage()).toPNG());
  w.webContents.on('console-message', (e) => console.log('[renderer]', e.message ?? ''));
  await new Promise((r) => ipcMain.once('renderer:ready', r));
  await wait(3000);
  if (process.env.BOOK_FRAMES) return captureFrames(w, dir, wait);
  await shot('1-open.png');
  console.log('SIZES', JSON.stringify(await w.webContents.executeJavaScript('({inner: [innerWidth, innerHeight], screen: [screen.width, screen.height], fullClass: document.body.classList.contains("fullscreen")})')));
  const js = (code) => w.webContents.executeJavaScript(code);
  const key = (k) => js(`window.dispatchEvent(new KeyboardEvent('keydown', {key: '${k}', bubbles: true}))`);
  await key('ArrowRight');
  await wait(900);
  await key('ArrowRight');
  await wait(330);
  await shot('2-midturn.png');
  await wait(900);
  await shot('3-spread.png');
  // frame timing during one animated turn
  const stats = await js(`new Promise((done) => {
    const t = []; let run = true;
    const loop = (x) => { t.push(x); if (run) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    window.dispatchEvent(new KeyboardEvent('keydown', {key: 'ArrowRight', bubbles: true}));
    setTimeout(() => { run = false; const d = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b);
      done({ frames: d.length, median: d[d.length >> 1], p95: d[Math.floor(d.length * 0.95)], max: d[d.length - 1] }); }, 900);
  })`);
  console.log('FRAME_STATS', JSON.stringify(stats));
  await wait(600);
  console.log('STATE', JSON.stringify((({ settings, recents }) => ({ settings, recents: recents.map((r) => ({ title: r.title, lastPage: r.lastPage })) }))(state)));
  app.quit();
}

// BOOK_FRAMES="0.1,0.5,0.9": freeze a keyboard turn at those time fractions and save full-resolution frames
async function captureFrames(w, dir, wait) {
  const js = (code) => w.webContents.executeJavaScript(code);
  await js(`(async () => { __reader.goTo(Number(${JSON.stringify(process.env.BOOK_PAGE || '8')})); })()`);
  await wait(1200);
  await js("document.querySelector('#reader').classList.remove('chrome-on')");
  await wait(400);
  await fs.writeFile(path.join(dir, 'before.png'), (await w.webContents.capturePage()).toPNG());
  const ks = process.env.BOOK_FRAMES.split(',').map(Number);
  for (const k of ks) {
    const info = await js(`(async () => {
      const R = __reader, k = ${k}, dir = ${JSON.stringify(process.env.BOOK_DIR || 'next')};
      const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
      R.finishNow();
      const t = await R.prepare(dir); R.begin(t, 'bottom', 'drag');
      const lift = (t.corner.y === 0 ? 1 : -1) * 0.025 * R.H, e = ease(k);
      t.aim = { x: t.rest.x + (t.done.x - t.rest.x) * e, y: t.rest.y + (t.done.y - t.rest.y) * e + lift * Math.sin(Math.PI * e) };
      t.m = { ...t.aim }; R.drawTurn();
      document.querySelector('#reader').classList.remove('chrome-on');
      const f = t.fold;
      return { k, progress: +f.progress.toFixed(3), r: +f.r.toFixed(1), px: +f.px.toFixed(1), spineX: R.spineX, top: R.bookY, W: R.W, H: R.H };
    })()`);
    await wait(250);
    const img = await w.webContents.capturePage();
    await fs.writeFile(path.join(dir, `k${String(k).padStart(4, '0')}.png`), img.toPNG());
    console.log('FRAME', JSON.stringify(info));
  }
  await js('__reader.turn && __reader.end(true)'); // commit the last turn: rest.png is the spread it lands on
  await wait(600);
  await fs.writeFile(path.join(dir, 'rest.png'), (await w.webContents.capturePage()).toPNG());
  app.quit();
}
