const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('carga', {
  alMensaje: (cb) => ipcRenderer.on('carga', (_e, datos) => cb(datos)),
});
