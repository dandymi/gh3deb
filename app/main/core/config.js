'use strict';
/**
 * config.js — application settings and filesystem layout.
 * Settings live in the Electron userData dir (or GH3DEB_USER_DIR for tests).
 */

const path = require('path');
const os = require('os');
const fs = require('fs');

const DEFAULTS = {
  // where AppImage files and portable apps are installed
  appsDir: path.join(os.homedir(), 'Applications'),
  // download cache for .deb/.rpm before system installation
  cacheDir: null, // default: <userData>/cache
  // optional GitHub token (raises the API rate limit); never synced anywhere
  githubToken: '',
  // optional GitLab token
  gitlabToken: '',
  // background update check: 0 = off, otherwise hours
  checkIntervalHours: 24,
  // keep the .desktop entry also on the user's Desktop folder
  createDesktopShortcut: true,
};

function userDataDir() {
  if (process.env.GH3DEB_USER_DIR) return process.env.GH3DEB_USER_DIR;
  try {
    // Electron main process
    const { app } = require('electron');
    if (app && app.getPath) return app.getPath('userData');
  } catch { /* plain node (tests) */ }
  return path.join(os.homedir(), '.config', 'gh3deb');
}

class Settings {
  constructor(dir = userDataDir()) {
    this.dir = dir;
    this.file = path.join(dir, 'settings.json');
    this.data = { ...DEFAULTS };
    this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = { ...DEFAULTS, ...raw };
    } catch { /* first run */ }
    return this.data;
  }

  get(key) { return this.data[key]; }

  all() {
    // expose a copy; the token is masked for the UI
    return { ...this.data, githubToken: this.mask(this.data.githubToken), gitlabToken: this.mask(this.data.gitlabToken), _hasGithubToken: !!this.data.githubToken, _hasGitlabToken: !!this.data.gitlabToken };
  }

  mask(v) { return v ? `${v.slice(0, 4)}…${v.slice(-4)}` : ''; }

  set(patch) {
    // empty string = keep existing token (the UI sends masked values back)
    if (patch.githubToken === '' ) delete patch.githubToken;
    if (patch.gitlabToken === '') delete patch.gitlabToken;
    if (patch.githubToken === '__MASKED__') delete patch.githubToken;
    if (patch.gitlabToken === '__MASKED__') delete patch.gitlabToken;
    this.data = { ...this.data, ...patch };
    this.save();
    return this.data;
  }

  save() {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  cachePath() {
    return this.data.cacheDir || path.join(this.dir, 'cache');
  }
}

module.exports = { Settings, DEFAULTS, userDataDir };
