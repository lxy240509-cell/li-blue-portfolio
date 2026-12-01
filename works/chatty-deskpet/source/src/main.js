import { app, BrowserWindow, ipcMain, protocol, screen, session, powerMonitor } from 'electron';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODES, DEFAULT_MODEL, SESSION_LIMIT_MS, sanitizeSettings, windowBounds } from './config.js';
import { exchangeOffer } from './realtime-service.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appURL = 'app://desk/index.html';
const apiKey = process.env.OPENAI_API_KEY || '';
const model = process.env.OPENAI_REALTIME_MODEL || DEFAULT_MODEL;
delete process.env.OPENAI_API_KEY; // Do not pass the key to later child processes.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
let win, settings, stateFile, pending, micKind = null, micExpiry, callStarted = false, saveQueue = Promise.resolve();

const csp = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
function ownFrame(event) {
  if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || event.senderFrame.url !== appURL) throw new Error('拒绝非应用页面的请求。');
}
function handle(name, handler) {
  ipcMain.handle(`companion:${name}`, async (event, ...args) => {
    ownFrame(event);
    return handler(...args);
  });
}
async function persist() {
  const snapshot = JSON.stringify(settings, null, 2);
  saveQueue = saveQueue.catch(() => {}).then(async () => {
    await mkdir(dirname(stateFile), { recursive: true });
    await writeFile(`${stateFile}.tmp`, snapshot, { mode: 0o600 });
    await rename(`${stateFile}.tmp`, stateFile);
  });
  return saveQueue;
}
function revokeMicrophone(reason, notify = true) {
  micKind = null; callStarted = false;
  clearTimeout(micExpiry);
  pending?.abort(); pending = undefined;
  if (notify && win && !win.isDestroyed()) win.webContents.send('companion:privacy-stop', reason);
}
function setMode(mode) {
  if (!MODES.includes(mode)) throw new Error('无效的窗口模式。');
  if (win.isFullScreen() && mode !== 'fullscreen') win.setFullScreen(false);
  settings.mode = mode;
  if (mode === 'fullscreen') win.setFullScreen(true);
  else {
    const area = screen.getDisplayMatching(win.getBounds()).workArea;
    win.setBounds(windowBounds(mode, area));
  }
  win.webContents.send('companion:mode-changed', mode);
  return mode;
}

async function createWindow() {
  stateFile = join(app.getPath('userData'), 'preferences.json');
  try { settings = sanitizeSettings(JSON.parse(await readFile(stateFile, 'utf8'))); }
  catch { settings = sanitizeSettings(); }
  // Never start fullscreen or open a microphone automatically.
  if (settings.mode === 'fullscreen') settings.mode = 'stage';
  const area = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    ...windowBounds(settings.mode, area), minWidth: 340, minHeight: 520,
    title: 'Chatty · 桌面陪伴', frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: true, show: false, alwaysOnTop: settings.pin, autoHideMenuBar: true,
    webPreferences: { preload: join(root, 'src/preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, spellcheck: false }
  });
  win.setMenu(null);
  const trusted = webContents => webContents === win?.webContents && webContents.getURL() === appURL;
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(Boolean(trusted(contents) && micKind && permission === 'media' && details.mediaTypes?.length && details.mediaTypes.every(type => type === 'audio')));
  });
  session.defaultSession.setPermissionCheckHandler((contents, permission, _origin, details) => Boolean(trusted(contents) && micKind && permission === 'media' && details.mediaType === 'audio'));
  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => callback({}));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  win.webContents.on('render-process-gone', () => { revokeMicrophone('renderer-exit', false); app.quit(); });
  win.webContents.on('did-start-loading', () => revokeMicrophone('reload', false));
  win.on('minimize', () => revokeMicrophone('minimize'));
  win.on('close', () => revokeMicrophone('close', false));
  win.on('leave-full-screen', () => {
    if (settings.mode === 'fullscreen') { settings.mode = 'stage'; win.webContents.send('companion:mode-changed', 'stage'); }
  });
  win.once('ready-to-show', () => win.show());
  await win.loadURL(appURL);
}

app.whenReady().then(async () => {
  const allowed = new Map([
    ['/index.html', 'text/html; charset=utf-8'], ['/renderer/styles.css', 'text/css; charset=utf-8'],
    ['/renderer/app.js', 'text/javascript; charset=utf-8'], ['/renderer/voice.js', 'text/javascript; charset=utf-8'],
    ['/renderer/motion.js', 'text/javascript; charset=utf-8'], ['/assets/character.png', 'image/png']
  ]);
  protocol.handle('app', async request => {
    const url = new URL(request.url);
    if (url.host !== 'desk' || !allowed.has(url.pathname) || request.method !== 'GET') return new Response('Not found', { status: 404 });
    try { return new Response(await readFile(join(root, url.pathname.slice(1))), { headers: { 'Content-Type': allowed.get(url.pathname), 'Content-Security-Policy': csp, 'Cache-Control': 'no-store' } }); }
    catch { return new Response('Not found', { status: 404 }); }
  });
  handle('config', () => ({ settings, configured: Boolean(apiKey), model, sessionLimitSeconds: SESSION_LIMIT_MS / 1000 }));
  handle('settings', async input => {
    settings = sanitizeSettings({ ...settings, ...input, mode: settings.mode });
    win.setAlwaysOnTop(settings.pin);
    await persist(); return settings;
  });
  handle('mode', async mode => { const result = setMode(mode); await persist(); return result; });
  handle('minimize', () => { revokeMicrophone('minimize'); win.minimize(); });
  handle('quit', () => app.quit());
  handle('arm-mic', kind => {
    if (!['local', 'realtime'].includes(kind) || micKind) throw new Error('请先结束当前语音。');
    if (kind === 'realtime' && !apiKey) throw new Error('请先在本机配置 API 密钥。');
    micKind = kind; callStarted = false;
    // Main-process backstop. Actual streams are stopped in the renderer on expiry.
    micExpiry = setTimeout(() => revokeMicrophone('limit'), SESSION_LIMIT_MS);
    return true;
  });
  handle('release-mic', () => { revokeMicrophone('stop', false); return true; });
  handle('call', async offer => {
    if (micKind !== 'realtime' || callStarted || pending) throw new Error('请从开始对话按钮重新连接。');
    callStarted = true;
    const controller = new AbortController(); pending = controller;
    try { return await exchangeOffer({ offer, voice: settings.voice, model, apiKey, signal: controller.signal }); }
    finally { if (pending === controller) pending = undefined; }
  });
  powerMonitor.on('suspend', () => revokeMicrophone('suspend'));
  powerMonitor.on('lock-screen', () => revokeMicrophone('lock'));
  await createWindow();
}).catch(() => { console.error('Chatty 启动失败，请检查安装目录与 Electron 环境。'); app.quit(); });
app.on('window-all-closed', () => app.quit());
