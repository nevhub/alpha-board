'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('alphaBoard', {
  getState: () => ipcRenderer.invoke('get-state'),
  getSystemCatalog: () => ipcRenderer.invoke('get-system-catalog'),
  getHarvestables: () => ipcRenderer.invoke('get-harvestables'),
  listTriggerableActions: () => ipcRenderer.invoke('list-triggerable-actions'),
  triggerGameAction: (payload) => ipcRenderer.invoke('trigger-game-action', payload),
  saveShipControlsLayout: (layout) => ipcRenderer.invoke('save-ship-controls-layout', layout),
  connect: (opts) => ipcRenderer.invoke('connect', opts),
  disconnect: () => ipcRenderer.invoke('disconnect'),
  setDemo: (enabled) => ipcRenderer.invoke('set-demo', enabled),
  updateSettings: (settings) => ipcRenderer.invoke('update-settings', settings),
  testAlert: (ruleId) => ipcRenderer.invoke('test-alert', ruleId),
  testVoice: () => ipcRenderer.invoke('test-voice'),
  testChime: () => ipcRenderer.invoke('test-chime'),
  newSession: () => ipcRenderer.invoke('new-session'),
  listSessions: () => ipcRenderer.invoke('list-sessions'),
  loadSession: (sessionId) => ipcRenderer.invoke('load-session', sessionId),
  exportCsv: () => ipcRenderer.invoke('export-csv'),
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  openUpdateFolder: () => ipcRenderer.invoke('open-update-folder'),
  openFlightView: () => ipcRenderer.invoke('open-flight-view'),
  closeFlightView: () => ipcRenderer.invoke('close-flight-view'),
  setFlightViewOnTop: (onTop) => ipcRenderer.invoke('set-flight-view-on-top', onTop),
  setCompanion: (enabled) => ipcRenderer.invoke('set-companion', enabled),
  rotateCompanionCode: () => ipcRenderer.invoke('rotate-companion-code'),
  revokeCompanionTablets: () => ipcRenderer.invoke('revoke-companion-tablets'),
  onUpdate: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('state-update', listener);
    return () => ipcRenderer.removeListener('state-update', listener);
  },
  onCallouts: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('callouts', listener);
    return () => ipcRenderer.removeListener('callouts', listener);
  },
});
