import fs from 'node:fs/promises';
import path from 'node:path';

import { app, BrowserWindow, ipcMain, Menu, safeStorage, shell } from 'electron';

const APP_TITLE =
  typeof __SYLVIE_APP_TITLE__ !== 'undefined'
    ? __SYLVIE_APP_TITLE__
    : '月影物语 · Moonlit Tale';
const APP_ID =
  typeof __SYLVIE_APP_ID__ !== 'undefined'
    ? __SYLVIE_APP_ID__
    : 'com.sylvie.moonlittale';
const WINDOW_WIDTH = 1280;
const WINDOW_HEIGHT = 720;
const MAX_SAVE_BYTES = 5 * 1024 * 1024;
const MAX_SAVE_FILE_BYTES = MAX_SAVE_BYTES * 2;
const SAVE_PREFIX = 'ENC1:';

let mainWindow: BrowserWindow | null = null;

function isValidSlot(slot: unknown): slot is number {
  return typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 && slot <= 3;
}

function saveDirectory(): string {
  return path.join(app.getPath('userData'), 'saves');
}

function savePath(slot: number): string {
  return path.join(saveDirectory(), `slot-${slot}.json`);
}

async function ensureSaveDirectory(): Promise<void> {
  await fs.mkdir(saveDirectory(), { recursive: true });
}

function canEncryptSaves(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function encryptSave(data: string): string {
  if (!canEncryptSaves()) {
    return data;
  }
  return `${SAVE_PREFIX}${safeStorage.encryptString(data).toString('base64')}`;
}

function decryptSave(raw: string): string {
  if (!raw.startsWith(SAVE_PREFIX)) {
    // 旧版本明文存档直接兼容；下次保存时自动转为加密格式
    return raw;
  }
  if (!canEncryptSaves()) {
    throw new Error('系统加密不可用');
  }
  return safeStorage.decryptString(
    Buffer.from(raw.slice(SAVE_PREFIX.length), 'base64'),
  );
}

async function readSave(slot: unknown): Promise<string | null> {
  if (!isValidSlot(slot)) {
    return null;
  }
  try {
    const file = savePath(slot);
    const stat = await fs.stat(file);
    if (stat.size > MAX_SAVE_FILE_BYTES) {
      return null;
    }
    return decryptSave(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function writeSave(slot: unknown, data: unknown): Promise<boolean> {
  if (!isValidSlot(slot) || typeof data !== 'string' || data.length > MAX_SAVE_BYTES) {
    return false;
  }
  try {
    await ensureSaveDirectory();
    // 存档文件很小，直接覆盖写入；Windows 下 rename 覆盖已有文件并不可靠
    await fs.writeFile(savePath(slot), encryptSave(data), 'utf8');
    return true;
  } catch {
    return false;
  }
}

async function deleteSave(slot: unknown): Promise<boolean> {
  if (!isValidSlot(slot)) {
    return false;
  }
  try {
    await fs.unlink(savePath(slot));
    return true;
  } catch {
    return false;
  }
}

function buildWindow(): BrowserWindow {
  const icon = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(__dirname, '../../assets/icon.png');

  const window = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    minWidth: 960,
    minHeight: 540,
    useContentSize: true,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#05060c',
    title: APP_TITLE,
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });

  window.once('ready-to-show', () => {
    window.show();
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (!app.isPackaged) {
    window.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') {
        event.preventDefault();
        window.webContents.toggleDevTools();
      }
    });
  }

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    void window.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    void window.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  return window;
}

ipcMain.handle('save:read', (_event, slot: unknown) => readSave(slot));
ipcMain.handle('save:write', (_event, slot: unknown, data: unknown) => writeSave(slot, data));
ipcMain.handle('save:delete', (_event, slot: unknown) => deleteSave(slot));

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) {
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  });

  app
    .whenReady()
    .then(() => {
      Menu.setApplicationMenu(null);
      app.setAppUserModelId(APP_ID);
      mainWindow = buildWindow();
      mainWindow.on('closed', () => {
        mainWindow = null;
      });
    })
    .catch((error: unknown) => {
      console.error('[desktop] 启动失败', error);
      app.quit();
    });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = buildWindow();
    }
  });
}
