const { contextBridge, ipcRenderer } = require('electron');
const subscribe = (channel, callback) => {
  const listener = (_event, value) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};
contextBridge.exposeInMainWorld('companion', Object.freeze({
  native: true,
  getConfig: () => ipcRenderer.invoke('companion:config'),
  saveSettings: settings => ipcRenderer.invoke('companion:settings', settings),
  setMode: mode => ipcRenderer.invoke('companion:mode', mode),
  minimize: () => ipcRenderer.invoke('companion:minimize'),
  quit: () => ipcRenderer.invoke('companion:quit'),
  armMicrophone: kind => ipcRenderer.invoke('companion:arm-mic', kind),
  createCall: offer => ipcRenderer.invoke('companion:call', offer),
  releaseMicrophone: () => ipcRenderer.invoke('companion:release-mic'),
  onMode: callback => subscribe('companion:mode-changed', callback),
  onPrivacyStop: callback => subscribe('companion:privacy-stop', callback)
}));
