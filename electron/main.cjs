// Electron shell: one window that loads the built game (or the dev server with --dev).
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('node:path');

const DEV = process.argv.includes('--dev');

// Prefer the discrete GPU and keep frame pacing smooth.
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0d0f12',
    title: 'Warhost: Empires Battle Simulator',
    icon: path.join(__dirname, '..', DEV ? 'public' : 'dist', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());

  // keep navigation inside the app; open any external link in the browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://') && !(DEV && url.startsWith('http://localhost:5173'))) e.preventDefault();
  });

  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.key === 'F12' && DEV) win.webContents.toggleDevTools();
  });

  if (DEV) win.loadURL('http://localhost:5173');
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // Smoke test: `electron . --snapshot=out.png` saves the title screen after
  // a few seconds and exits; a renderer error exits with code 1.
  const snap = process.argv.find(a => a.startsWith('--snapshot='));
  if (snap) {
    let failed = false;
    win.webContents.on('console-message', (_e, level, msg) => { if (level >= 3) { failed = true; console.error(msg); } });
    win.webContents.on('render-process-gone', () => { failed = true; });
    setTimeout(async () => {
      const img = await win.webContents.capturePage();
      const out = path.resolve(snap.slice('--snapshot='.length));
      require('node:fs').mkdirSync(path.dirname(out), { recursive: true });
      require('node:fs').writeFileSync(out, img.toPNG());
      app.exit(failed ? 1 : 0);
    }, 8000);
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
