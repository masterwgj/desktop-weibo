'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function on(channel, cb) {
  const listener = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('wb', {
  info: () => ipcRenderer.invoke('app:info'),
  win: {
    minimize: () => ipcRenderer.invoke('win:minimize'),
    toggleMax: () => ipcRenderer.invoke('win:toggle-max'),
    close: () => ipcRenderer.invoke('win:close'),
    isMax: () => ipcRenderer.invoke('win:is-max'),
    openLogin: () => ipcRenderer.invoke('win:open-login'),
    showMain: () => ipcRenderer.invoke('win:show-main'),
    onMaxChange: (cb) => on('win:maximized-changed', cb),
  },
  app: {
    quit: () => ipcRenderer.invoke('app:quit'),
  },
  session: {
    get: () => ipcRenderer.invoke('session:get'),
    save: (s) => ipcRenderer.invoke('session:save', s),
    onChanged: (cb) => on('session-changed', cb),
  },
  data: {
    load: () => ipcRenderer.invoke('data:load'),
    save: (d) => ipcRenderer.invoke('data:save', d),
    reset: () => ipcRenderer.invoke('data:reset'),
  },
  secrets: {
    available: () => ipcRenderer.invoke('secrets:available'),
    encrypt: (s) => ipcRenderer.invoke('secrets:encrypt', s),
    decrypt: (s) => ipcRenderer.invoke('secrets:decrypt', s),
  },
  dialog: {
    pickImages: () => ipcRenderer.invoke('dialog:pick-images'),
  },
  oauth: {
    start: (p) => ipcRenderer.invoke('oauth:start', p),
    startInApp: (p) => ipcRenderer.invoke('oauth:start-in-app', p),
    exchange: (p) => ipcRenderer.invoke('oauth:exchange', p),
    profile: (p) => ipcRenderer.invoke('oauth:profile', p),
  },
  weibo: {
    call: (p) => ipcRenderer.invoke('weibo:call', p),
    upload: (p) => ipcRenderer.invoke('weibo:upload', p),
  },
  ai: {
    chat: (p) => ipcRenderer.invoke('ai:chat', p),
  },
  shell: {
    openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
    openDataDir: () => ipcRenderer.invoke('shell:open-data-dir'),
  },
  login: {
    done: () => ipcRenderer.invoke('login:done'),
    cancel: () => ipcRenderer.invoke('login:cancel'),
  },
  tray: {
    setStatus: (status) => ipcRenderer.invoke('tray:set-tray-status', status),
  },
  onCommand: (cb) => on('wb:command', cb),
  onStatus: (cb) => on('wb:status', cb),
});