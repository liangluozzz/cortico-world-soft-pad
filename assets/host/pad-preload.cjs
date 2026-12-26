const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('padHost', {
  ready: (kind) => ipcRenderer.send('pad:ready', String(kind || '')),
  dragStart: (offset) => ipcRenderer.send('pad:dragStart', offset),
  dragEnd: () => ipcRenderer.send('pad:dragEnd'),
  hover: (inside) => ipcRenderer.send('pad:hover', !!inside),
  update: (patch, immediate) => ipcRenderer.send('pad:update', patch, !!immediate),
  action: (name) => ipcRenderer.send('pad:action', String(name || '')),
  setBarMode: (drawer) => ipcRenderer.send('pad:barMode', String(drawer || '')),
  onState: (cb) => ipcRenderer.on('pad:state', (_e, st) => cb(st)),
  onPress: (cb) => ipcRenderer.on('pad:press', (_e, impact) => cb(impact)),
  onLocate: (cb) => ipcRenderer.on('pad:locate', () => cb()),
  onDragState: (cb) => ipcRenderer.on('pad:dragState', (_e, active) => cb(!!active)),
  onBarPhase: (cb) => ipcRenderer.on('pad:barPhase', (_e, info) => cb(info)),
});
