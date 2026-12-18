'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Explicit methods only. No generic invoke helper is exposed.
const call = (channel) => (input) => ipcRenderer.invoke(channel, input);

contextBridge.exposeInMainWorld('api', Object.freeze({
  app: Object.freeze({
    getInfo: call('app:getInfo'),
    getSettings: call('app:getSettings'),
    setSetting: call('app:setSetting'),
  }),
}));
