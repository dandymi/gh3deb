'use strict';
/**
 * preload.js — the only bridge between the sandboxed renderer and the main
 * process. Exposes a minimal promise API on window.gh3deb.
 */

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('gh3deb', {
  // catalog
  catalogList: invoke('catalog:list'),
  catalogCategories: invoke('catalog:categories'),
  catalogAdd: invoke('catalog:add'),
  catalogRemove: invoke('catalog:remove'),
  // releases
  releasesList: invoke('releases:list'),
  // install lifecycle
  installStart: invoke('install:start'),
  appUpdate: invoke('app:update'),
  appUninstall: invoke('app:uninstall'),
  installCancel: invoke('install:cancel'),
  // installed
  installedList: invoke('installed:list'),
  appVerify: invoke('app:verify'),
  appLaunch: invoke('app:launch'),
  // updates
  updatesCheck: invoke('updates:check'),
  updatesStatus: invoke('updates:status'),
  // settings / system
  settingsGet: invoke('settings:get'),
  settingsSet: invoke('settings:set'),
  systemInfo: invoke('system:info'),
  shellOpen: invoke('shell:openExternal'),
  shellShowItem: invoke('shell:showItem'),
  jobsList: invoke('jobs:list'),
  // live events: progress, job status
  onJob: (cb) => {
    const listener = (_e, job) => cb(job);
    ipcRenderer.on('job', listener);
    return () => ipcRenderer.removeListener('job', listener);
  },
});
