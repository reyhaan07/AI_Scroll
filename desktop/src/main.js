const { app, BrowserWindow, Menu, globalShortcut, ipcMain, net, protocol, screen, session, shell, systemPreferences } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const loadInput = require('./input');

const WEB = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '../../web/dist');
const ORIGIN = 'app://aiscroll';
const SHORTCUT = 'CommandOrControl+Alt+G';
const SHORTCUT_TEXT = process.platform === 'darwin' ? 'Cmd+Option+G' : 'Ctrl+Alt+G';
let win, overlay, input, controlling = false;

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
// The camera has to keep running while another app is in front.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
// Hand tracking needs WebGL, so computers without a usable graphics chip emulate it. Only our own pages are ever loaded.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

function serveApp() {
  protocol.handle('app', async (req) => {
    const file = path.normalize(path.join(WEB, decodeURIComponent(new URL(req.url).pathname)));
    if (!file.startsWith(WEB + path.sep)) return new Response('Not found', { status: 404 });
    const res = await net.fetch(pathToFileURL(file).href);
    const headers = new Headers(res.headers);
    headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; worker-src 'self' blob:");
    return new Response(res.body, { status: res.status, headers });
  });
  const ours = (url) => (url || '').startsWith(ORIGIN);
  session.defaultSession.setPermissionRequestHandler((wc, perm, done) => done(perm === 'media' && ours(wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((_wc, perm, origin) => perm === 'media' && ours(origin));
}

const webPreferences = { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false };

function createWindow() {
  win = new BrowserWindow({ width: 1180, height: 780, minWidth: 380, minHeight: 560, backgroundColor: '#f4f1e8', title: 'AI Scroll', webPreferences });
  win.loadURL(`${ORIGIN}/index.html`);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN)) e.preventDefault(); });
  win.on('closed', () => {
    win = null;
    overlay?.close();
  });
}

/** A small always-on-top view of the hand, so you can see it work over other apps. */
function showOverlay() {
  if (overlay) return overlay.showInactive();
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  const [w, h] = [220, 165];
  overlay = new BrowserWindow({
    width: w, height: h, x: x + width - w - 16, y: y + height - h - 16,
    frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false, webPreferences,
  });
  overlay.setAlwaysOnTop(true, 'floating');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.loadURL(`${ORIGIN}/overlay.html`);
  overlay.once('ready-to-show', () => controlling && overlay?.showInactive());
  overlay.on('closed', () => (overlay = null));
}

function setControl(on) {
  let note = `Turn on, then point the mouse at any app. Shortcut: ${SHORTCUT_TEXT}`;
  controlling = false;
  if (on) {
    try {
      if (process.platform === 'darwin' && !systemPreferences.isTrustedAccessibilityClient(true)) {
        note = 'Allow AI Scroll in System Settings > Privacy & Security > Accessibility, then turn this on again.';
      } else {
        input ??= loadInput();
        controlling = true;
        note = input.note || `Your hands now move the app under the mouse. Stop with ${SHORTCUT_TEXT}`;
      }
    } catch (e) {
      note = e.message;
    }
  }
  if (controlling) showOverlay();
  else overlay?.hide();
  win?.webContents.send('control', { on: controlling, note });
}

ipcMain.on('control', (_e, on) => setControl(on));
ipcMain.on('act', (_e, scroll, zoom) => {
  if (!controlling || !Number.isFinite(scroll) || !Number.isFinite(zoom)) return;
  try {
    if (scroll) input.scroll(scroll);
    if (zoom) input.zoom(zoom);
  } catch (e) {
    console.error(e);
    setControl(false);
  }
});
ipcMain.on('hands', (_e, d) => {
  if (overlay?.isVisible()) overlay.webContents.send('hands', d);
});

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  win?.restore();
  win?.focus();
});
app.whenReady().then(async () => {
  // No zoom items here: they would catch the zoom shortcut meant for other apps.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  serveApp();
  if (process.platform === 'darwin') await systemPreferences.askForMediaAccess('camera');
  createWindow();
  globalShortcut.register(SHORTCUT, () => setControl(!controlling));
});
app.on('window-all-closed', () => app.quit());
