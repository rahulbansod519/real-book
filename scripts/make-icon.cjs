// Renders build/icon.svg to a 1024x1024 transparent PNG (run with: npx electron scripts/make-icon.cjs)
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(__dirname, '../build/icon.svg'), 'utf8');
  const win = new BrowserWindow({ show: false, width: 1024, height: 1024, transparent: true, frame: false, webPreferences: { offscreen: true } });
  const html = `<html><body style="margin:0;background:transparent"><canvas id=c width=1024 height=1024></canvas><script>
    const img = new Image(); img.onload = () => { document.getElementById('c').getContext('2d').drawImage(img, 0, 0, 1024, 1024); document.title = 'done'; };
    img.src = 'data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}';</script></body></html>`;
  await win.loadURL('data:text/html;base64,' + Buffer.from(html).toString('base64'));
  const url = await win.webContents.executeJavaScript(`new Promise(r => { const t = () => document.title === 'done' ? r(document.getElementById('c').toDataURL('image/png')) : setTimeout(t, 20); t(); })`);
  fs.writeFileSync(path.join(__dirname, '../build/icon.png'), Buffer.from(url.split(',')[1], 'base64'));
  app.quit();
});
