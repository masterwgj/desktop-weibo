'use strict';

const {
  app, BrowserWindow, Tray, Menu, ipcMain, protocol, net,
  dialog, shell, nativeImage, safeStorage, Notification,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const weibo = require('./weibo');
const ai = require('./ai');

const APP_NAME = '桌面微博';
const APP_ID = 'com.wenguangjie.desktopweibo';
const IS_DEV = !app.isPackaged;

app.setName(APP_NAME);
app.setAppUserModelId(APP_ID);
if (process.env.WB_USER_DATA) {
  app.setPath('userData', process.env.WB_USER_DATA);
} else {
  app.setPath('userData', path.join(app.getPath('appData'), 'desktop-weibo'));
}

const SRC_ROOT = path.join(__dirname, '..');
const ASSET = (...p) => path.join(SRC_ROOT, 'assets', ...p);
const TRAY_ICON = ASSET('brand', 'app-icon.ico');
const TRAY_ICON_PNG = ASSET('brand', 'app-icon-256.png');

let mainWindow = null;
let loginWindow = null;
let tray = null;
let isQuitting = false;
let currentTrayStatus = '在线';
let lastBalloonAt = 0;

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
]);

const STATE_FILE = () => path.join(app.getPath('userData'), 'state.json');

function readAll() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE(), 'utf8'));
  } catch {
    return null;
  }
}

function writeAll(obj) {
  const file = STATE_FILE();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function defaultSession() {
  return {
    autoLogin: false,
    firstRun: true, // 首次启动先走登录窗；登录窗里「下次自动登录」默认勾选
    activeSlot: 0,
    accounts: [
      {
        mode: 'demo',
        name: '文少',
        avatar: 'assets/brand/bluebird.png',
        uid: 'u_wenshao',
        note: '离线演示账号 · 2013 年的那只蓝鸟',
        savedAt: new Date().toISOString(),
      },
      null, null, null, null,
    ],
  };
}

function ensureState() {
  let all = readAll();
  if (!all || typeof all !== 'object') {
    all = { version: 2, session: defaultSession(), data: null };
    writeAll(all);
  }
  if (!all.session) all.session = defaultSession();
  if (!Array.isArray(all.session.accounts) || all.session.accounts.length !== 5) {
    const d = defaultSession();
    all.session.accounts = d.accounts;
    if (all.session.activeSlot == null) all.session.activeSlot = 0;
  }
  if (process.env.WB_SEED_DEMO === '1' && !all.session.autoLogin) {
    all.session.autoLogin = true;
    all.session.activeSlot = 0;
    if (!all.session.accounts[0]) all.session.accounts[0] = defaultSession().accounts[0];
    writeAll(all);
  }
  return all;
}

function getSession() {
  return ensureState().session;
}

function saveSession(session) {
  const all = readAll() || { version: 2 };
  all.session = session;
  writeAll(all);
}

function getData() {
  const all = readAll();
  return all ? all.data : null;
}

function saveData(data) {
  const all = readAll() || { version: 2, session: defaultSession() };
  all.data = data;
  writeAll(all);
}

// ---------------------------------------------------------------------------
// Protocol: app://bundle/... -> src/...
// ---------------------------------------------------------------------------
function registerAppProtocol() {
  protocol.handle('app', (request) => {
    try {
      const url = new URL(request.url);
      let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if (!rel) rel = 'renderer/index.html';
      const full = path.normalize(path.join(SRC_ROOT, rel));
      if (!full.startsWith(SRC_ROOT + path.sep) && full !== SRC_ROOT) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        return new Response('Not found', { status: 404 });
      }
      return net.fetch(pathToFileURL(full).toString());
    } catch (err) {
      return new Response('Error: ' + err.message, { status: 500 });
    }
  });
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------
function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    showMainWindow();
    return mainWindow;
  }
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 890,
    minWidth: 1120,
    minHeight: 700,
    frame: false,
    show: false,
    backgroundColor: '#eef2f7',
    icon: TRAY_ICON,
    title: '桌面微博 v2.0 · 文少重制版',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });
  mainWindow.loadURL('app://bundle/renderer/index.html');

  mainWindow.once('ready-to-show', () => {
    if (process.env.WB_HIDDEN !== '1') mainWindow.show();
  });
  mainWindow.on('maximize', () => mainWindow.webContents.send('win:maximized-changed', true));
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('win:maximized-changed', false));
  mainWindow.on('close', (event) => {
    if (isQuitting) return;
    const data = getData();
    const closeToTray = !(data && data.settings && data.settings.closeToTray === false);
    if (closeToTray) {
      event.preventDefault();
      mainWindow.hide();
      if (Date.now() - lastBalloonAt > 60000) {
        lastBalloonAt = Date.now();
        notifyTray('新浪微博', '文少微博客户端还在托盘里，点一下蓝鸟就回来。');
      }
    } else {
      isQuitting = true;
      app.quit();
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
  return mainWindow;
}

function createLoginWindow() {
  if (loginWindow && !loginWindow.isDestroyed()) {
    loginWindow.show();
    loginWindow.focus();
    return loginWindow;
  }
  loginWindow = new BrowserWindow({
    width: 1000,
    height: 660,
    minWidth: 920,
    minHeight: 620,
    frame: false,
    show: false,
    resizable: true,
    maximizable: false,
    backgroundColor: '#dff0ff',
    icon: TRAY_ICON,
    title: '登录 · 桌面微博 v2.0',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  loginWindow.loadURL('app://bundle/renderer/login.html');
  loginWindow.once('ready-to-show', () => loginWindow.show());
  loginWindow.on('closed', () => { loginWindow = null; });
  return loginWindow;
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function sendToMain(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function notifyTray(title, body) {
  try {
    if (tray && process.platform === 'win32') {
      tray.displayBalloon({ title, content: body, iconType: 'info' });
    }
  } catch { /* ignore */ }
  try {
    if (Notification.isSupported()) {
      const n = new Notification({ title, body, icon: TRAY_ICON_PNG, silent: false });
      n.on('click', showMainWindow);
      n.show();
    }
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------
const TRAY_STATUSES = ['在线', '隐身', '忙碌', '离开'];

function updateTrayMenu() {
  if (!tray) return;
  const session = getSession();
  const active = session.accounts[session.activeSlot];
  const who = active ? active.name : '未登录';
  const menu = Menu.buildFromTemplate([
    { label: `打开桌面微博（${who}）`, click: showMainWindow },
    { label: '发微博…', click: () => { showMainWindow(); sendToMain('wb:command', { type: 'compose' }); } },
    { type: 'separator' },
    {
      label: '状态',
      submenu: TRAY_STATUSES.map((s) => ({
        label: s,
        type: 'radio',
        checked: currentTrayStatus === s,
        click: () => setTrayStatus(s),
      })),
    },
    { type: 'separator' },
    { label: '切换用户', click: () => createLoginWindow() },
    { label: '设置', click: () => { showMainWindow(); sendToMain('wb:command', { type: 'settings' }); } },
    { label: '关于', click: () => { showMainWindow(); sendToMain('wb:command', { type: 'about' }); } },
    { type: 'separator' },
    { label: '退出', click: () => { isQuitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu);
  tray.setToolTip(`桌面微博 v2.0 · 文少重制版\n${who} · ${currentTrayStatus}`);
}

function setTrayStatus(status) {
  if (!TRAY_STATUSES.includes(status)) return;
  currentTrayStatus = status;
  updateTrayMenu();
  sendToMain('wb:status', { status });
  if (process.env.WB_NO_NOTIFY !== '1') {
    notifyTray('新浪微博', `状态已切换为「${status}」`);
  }
}

function createTray() {
  try {
    const icon = fs.existsSync(TRAY_ICON) ? TRAY_ICON : TRAY_ICON_PNG;
    tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 32, height: 32 }));
    tray.on('click', () => {
      if (mainWindow && mainWindow.isVisible() && mainWindow.isFocused()) {
        mainWindow.hide();
      } else if (loginWindow && loginWindow.isVisible() && !mainWindow) {
        loginWindow.show();
      } else {
        showMainWindow();
      }
    });
    tray.on('double-click', showMainWindow);
    updateTrayMenu();
  } catch (err) {
    console.error('tray init failed', err);
  }
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
function registerIpc() {
  ipcMain.handle('app:info', () => ({
    name: APP_NAME,
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    isDev: IS_DEV,
    dataDir: app.getPath('userData'),
    legacy: {
      name: '桌面微博 v0.1.1',
      date: '2013-06-28',
      author: 'wenguangjie',
      project: 'WeiBoWinForm',
      assemblyVersion: '1.0.0.0',
      clickonceVersion: '1.0.0.3',
      line: '桌面微博v0.1.1 copyrihtt:wenguangjie',
    },
  }));

  ipcMain.handle('win:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
  ipcMain.handle('win:toggle-max', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (!w) return;
    if (w.isMaximized()) w.unmaximize(); else w.maximize();
  });
  ipcMain.handle('win:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());
  ipcMain.handle('win:is-max', (e) => !!BrowserWindow.fromWebContents(e.sender)?.isMaximized());
  ipcMain.handle('win:open-login', () => { createLoginWindow(); });
  ipcMain.handle('win:show-main', () => { showMainWindow(); });
  ipcMain.handle('app:quit', () => { isQuitting = true; app.quit(); });

  ipcMain.handle('session:get', () => getSession());
  ipcMain.handle('session:save', (_e, session) => {
    saveSession(session);
    updateTrayMenu();
    sendToMain('session-changed', session);
    return true;
  });
  ipcMain.handle('data:load', () => getData());
  ipcMain.handle('data:save', (_e, data) => { saveData(data); return true; });
  ipcMain.handle('data:reset', () => {
    const all = readAll() || { version: 2, session: defaultSession() };
    all.data = null;
    writeAll(all);
    return true;
  });

  ipcMain.handle('login:done', () => {
    if (loginWindow && !loginWindow.isDestroyed()) loginWindow.close();
    const session = getSession();
    const active = session.accounts[session.activeSlot];
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('session-changed', session);
      showMainWindow();
    } else if (active) {
      createMainWindow();
    }
    updateTrayMenu();
    return true;
  });
  ipcMain.handle('login:cancel', () => {
    if (loginWindow && !loginWindow.isDestroyed()) loginWindow.close();
    if (mainWindow && !mainWindow.isDestroyed()) showMainWindow();
    else if (tray) { /* stay in tray */ }
    else app.quit();
  });

  ipcMain.handle('secrets:available', () => {
    try { return safeStorage.isEncryptionAvailable(); } catch { return false; }
  });
  ipcMain.handle('secrets:encrypt', (_e, plain) => {
    try {
      if (safeStorage.isEncryptionAvailable()) {
        return { enc: 'safe:' + safeStorage.encryptString(String(plain)).toString('base64') };
      }
    } catch { /* fall through */ }
    return { enc: 'plain:' + Buffer.from(String(plain), 'utf8').toString('base64') };
  });
  ipcMain.handle('secrets:decrypt', (_e, blob) => {
    try {
      const s = String(blob || '');
      if (s.startsWith('safe:')) {
        return safeStorage.decryptString(Buffer.from(s.slice(5), 'base64'));
      }
      if (s.startsWith('plain:')) return Buffer.from(s.slice(6), 'base64').toString('utf8');
    } catch { /* ignore */ }
    return '';
  });

  ipcMain.handle('dialog:pick-images', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win, {
      title: '选择图片（最多 9 张）',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '图片文件', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp'] }],
    });
    if (res.canceled || !res.filePaths.length) return [];
    const out = [];
    for (const p of res.filePaths.slice(0, 9)) {
      try {
        const stat = fs.statSync(p);
        if (stat.size > 25 * 1024 * 1024) continue;
        const ext = path.extname(p).toLowerCase();
        let dataUrl;
        let width = 0;
        let height = 0;
        if (ext === '.gif') {
          const buf = fs.readFileSync(p);
          dataUrl = 'data:image/gif;base64,' + buf.toString('base64');
        } else {
          const img = nativeImage.createFromPath(p);
          const size = img.getSize();
          width = size.width; height = size.height;
          let finalImg = img;
          if (Math.max(size.width, size.height) > 1600) {
            finalImg = size.width >= size.height
              ? img.resize({ width: 1600, quality: 'good' })
              : img.resize({ height: 1600, quality: 'good' });
          }
          dataUrl = 'data:image/jpeg;base64,' + finalImg.toJPEG(86).toString('base64');
        }
        out.push({ name: path.basename(p), dataUrl, width, height, size: stat.size });
      } catch (err) {
        console.error('pick image failed', p, err);
      }
    }
    return out;
  });

  ipcMain.handle('oauth:start', async (_e, { appKey, redirectUri }) => {
    if (!appKey) throw new Error('请先填写 App Key');
    const state = Math.random().toString(36).slice(2, 10);
    const url = new URL(process.env.WB_OAUTH_AUTHORIZE_URL || 'https://api.weibo.com/oauth2/authorize');
    url.searchParams.set('client_id', appKey.trim());
    url.searchParams.set('redirect_uri', redirectUri || 'https://api.weibo.com/oauth2/default.html');
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('state', state);
    await shell.openExternal(url.toString());
    return { url: url.toString(), state };
  });

  // 窗口内授权：在应用内弹出小窗口，截获回调地址里的 code 后自动关闭
  ipcMain.handle('oauth:start-in-app', async (_e, { appKey, redirectUri }) => {
    if (!appKey) throw new Error('请先填写 App Key');
    const redirect = (redirectUri || 'https://api.weibo.com/oauth2/default.html').trim();
    const auth = new URL(process.env.WB_OAUTH_AUTHORIZE_URL || 'https://api.weibo.com/oauth2/authorize');
    auth.searchParams.set('client_id', appKey.trim());
    auth.searchParams.set('redirect_uri', redirect);
    auth.searchParams.set('response_type', 'code');
    auth.searchParams.set('state', Math.random().toString(36).slice(2, 10));
    auth.searchParams.set('forcelogin', 'true');
    return new Promise((resolve) => {
      const win = new BrowserWindow({
        width: 620,
        height: 760,
        parent: loginWindow || undefined,
        modal: false,
        show: false,
        autoHideMenuBar: true,
        title: '微博授权登录',
        backgroundColor: '#ffffff',
        webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
      });
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        resolve(result);
        setTimeout(() => { if (!win.isDestroyed()) win.close(); }, 150);
      };
      const inspect = (rawUrl) => {
        try {
          const u = new URL(rawUrl);
          const code = u.searchParams.get('code');
          const err = u.searchParams.get('error') || u.searchParams.get('error_code');
          if (code) { finish({ code, state: u.searchParams.get('state') || '' }); return true; }
          if (err && (u.hostname.endsWith('weibo.com') || u.href.startsWith(redirect))) {
            finish({ error: decodeURIComponent(u.searchParams.get('error_description') || err) });
            return true;
          }
          if (rawUrl.startsWith(redirect)) { finish({ error: '回调地址里没有 code' }); return true; }
        } catch { /* ignore */ }
        return false;
      };
      const onNavigate = (event, url) => { if (inspect(url)) event.preventDefault(); };
      win.webContents.on('will-redirect', onNavigate);
      win.webContents.on('will-navigate', onNavigate);
      win.webContents.on('did-navigate', (_e, url) => { if (inspect(url) && !win.isDestroyed()) win.close(); });
      win.on('closed', () => { if (!settled) { settled = true; resolve({ cancelled: true }); } });
      win.once('ready-to-show', () => win.show());
      win.loadURL(auth.toString()).catch(() => {});
      // 兜底超时：12 分钟
      setTimeout(() => { if (!settled) finish({ cancelled: true, timeout: true }); }, 12 * 60 * 1000);
    });
  });

  ipcMain.handle('oauth:exchange', async (_e, payload) => weibo.exchangeCode(payload));
  ipcMain.handle('oauth:profile', async (_e, payload) => weibo.profileByToken(payload || {}));
  ipcMain.handle('weibo:call', async (_e, payload) => weibo.call(payload));
  ipcMain.handle('weibo:upload', async (_e, payload) => weibo.uploadStatus(payload));
  ipcMain.handle('ai:chat', async (_e, payload) => ai.chat(payload || {}));

  ipcMain.handle('shell:open-external', async (_e, url) => {
    try {
      const u = new URL(String(url));
      if (!/^https?:$/.test(u.protocol)) return false;
      await shell.openExternal(u.toString());
      return true;
    } catch { return false; }
  });
  ipcMain.handle('shell:open-data-dir', async () => {
    await shell.openPath(app.getPath('userData'));
    return true;
  });
  ipcMain.handle('tray:set-status', () => updateTrayMenu());
  ipcMain.handle('tray:set-tray-status', (_e, status) => { setTrayStatus(status); return true; });
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) showMainWindow();
    else if (loginWindow && !loginWindow.isDestroyed()) { loginWindow.show(); loginWindow.focus(); }
  });

  app.whenReady().then(() => {
    registerAppProtocol();
    registerIpc();
    createTray();

    const all = ensureState();
    const session = all.session;
    const active = session.accounts[session.activeSlot];
    const startMode = process.env.WB_START || '';
    if (startMode === 'login') {
      createLoginWindow();
    } else if (startMode === 'main' || (session.autoLogin && active)) {
      createMainWindow();
    } else {
      createLoginWindow();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });

    // 自动截图 / 验收驱动（仅开发态 + 显式设置 WB_CAPTURE=1 时加载，正常使用与安装包均不会触发）
    if (!app.isPackaged && process.env.WB_CAPTURE === '1') {
      try {
        const driver = require('../../scripts/capture-driver.js');
        Promise.resolve(driver({
          app, BrowserWindow,
          getMainWindow: () => mainWindow,
          getLoginWindow: () => loginWindow,
          showMainWindow, createLoginWindow,
        })).catch((err) => {
          console.error('[capture] driver failed:', err);
          setTimeout(() => app.exit(1), 300);
        });
      } catch (err) {
        console.error('[capture] driver load failed:', err);
        setTimeout(() => app.exit(1), 300);
      }
    }
  });

  app.on('before-quit', () => { isQuitting = true; });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      // Keep running in tray unless quitting explicitly
      if (isQuitting) app.quit();
    }
  });
}