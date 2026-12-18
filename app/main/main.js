'use strict';
/**
 * main.js — gh3deb desktop (Electron main process).
 * Window bootstrap + service wiring; all real logic lives in core/.
 */

const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');

const { Settings } = require('./core/config');
const { Store } = require('./core/store');
const { Catalog } = require('./core/catalog');
const { JobManager } = require('./core/jobs');
const ipc = require('./ipc');

// wire the services once; reused by IPC handlers
const settings = new Settings();
const store = new Store();
const catalog = new Catalog();

const ctx = {
  settings,
  store,
  catalog,
  jobs: null, // set after the window exists (needs webContents.send)
  tokens() {
    return { github: settings.get('githubToken') || undefined, gitlab: settings.get('gitlabToken') || undefined };
  },
};

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 940,
    minHeight: 620,
    title: 'gh3deb',
    backgroundColor: '#0f1115',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false, // preload needs require() for contextBridge
      spellcheck: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  if (process.env.GH3DEB_DEVTOOLS === '1') win.webContents.openDevTools({ mode: 'bottom' });

  ctx.jobs = new JobManager((event, payload) => {
    if (win && !win.isDestroyed()) win.webContents.send(event, payload);
  });

  win.on('closed', () => { win = null; });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(() => {
    ipc.register(ctx);
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
