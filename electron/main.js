// PMXChat Electron 主进程：内置启动本地 Node 服务，再用应用窗口打开页面。
// - 源码运行（npm run electron）：数据目录就是项目目录；
// - 打包运行（PMXChat-*-portable.exe / 安装版）：app.asar 只读，data/ 与 assets/ 放到用户数据目录
//   （%APPDATA%\PMXChat），首次启动时把包内的夹具模型与动作复制过去。
import { app, BrowserWindow, shell, dialog } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let win = null;
let serverUrl = '';
let startServer = null;

/** 递归复制目录：目标文件已存在则跳过（不覆盖用户后来放进去的东西） */
function copyBundledDir(src, dst) {
  let entries;
  try { entries = fs.readdirSync(src, { withFileTypes: true }); } catch { return; }
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of entries) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) { copyBundledDir(s, d); continue; }
    try {
      if (!fs.existsSync(d)) fs.writeFileSync(d, fs.readFileSync(s));
    } catch { /* 单个文件失败不影响启动 */ }
  }
}

/** 打包运行时的可写目录准备。必须在动态 import server 之前调用（config.mjs 在加载时读取 PMXCHAT_HOME） */
function prepareHome() {
  if (!app.isPackaged) return;
  const home = process.env.PMXCHAT_HOME || path.join(app.getPath('userData'));
  process.env.PMXCHAT_HOME = home;
  fs.mkdirSync(home, { recursive: true });
  const bundled = path.join(app.getAppPath(), 'assets');
  copyBundledDir(path.join(bundled, 'models'), path.join(home, 'assets', 'models'));
  copyBundledDir(path.join(bundled, 'motions'), path.join(home, 'assets', 'motions'));
}

/** 启动内置服务；如果端口已被占用（例如命令行里已经 npm start 或开了两个窗口），能复用就复用 */
async function resolveServerUrl() {
  const port = Number(process.env.PMXCHAT_PORT) || 8765;
  try {
    const r = await startServer({ port });
    return r.url;
  } catch (e) {
    if (e && e.code === 'EADDRINUSE') {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (res.ok) return `http://127.0.0.1:${port}`;
      } catch { /* 不是 PMXChat 占用 */ }
      throw new Error(`端口 ${port} 已被其它程序占用，请设置环境变量 PMXCHAT_PORT 换一个端口`);
    }
    throw e;
  }
}

function createWindow(url) {
  win = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 640,
    title: 'PMXChat',
    backgroundColor: '#0b1020',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false, // 最小化时也保持 3D 循环与 SSE 连接
    },
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL(url);
  // 外部链接用系统浏览器打开
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//i.test(target)) shell.openExternal(target);
    return { action: 'deny' };
  });
  win.on('closed', () => { win = null; });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      prepareHome();
      ({ startServer } = await import('../server/index.mjs'));
      serverUrl = await resolveServerUrl();
      createWindow(serverUrl);
    } catch (e) {
      dialog.showErrorBox('PMXChat 启动失败', String(e?.stack || e));
      app.quit();
    }
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && serverUrl) createWindow(serverUrl);
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}