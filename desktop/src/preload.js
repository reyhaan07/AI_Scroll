const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('aiscroll', {
  setControl: (on) => ipcRenderer.send('control', !!on),
  onControl: (fn) => ipcRenderer.on('control', (_e, s) => fn(s)),
  act: (o) => ipcRenderer.send('act', o.scroll, Math.log(o.zoom)),
  sendHands: (d) => ipcRenderer.send('hands', d),
  onHands: (fn) => ipcRenderer.on('hands', (_e, d) => fn(d)),
});
