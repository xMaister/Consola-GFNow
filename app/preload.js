// Puente seguro entre la interfaz y el proceso principal.
const { contextBridge, ipcRenderer } = require('electron');

const escuchar = (canal) => (cb) => {
  const f = (_e, datos) => cb(datos);
  ipcRenderer.on(canal, f);
  return () => ipcRenderer.removeListener(canal, f);
};

contextBridge.exposeInMainWorld('consola', {
  estado: () => ipcRenderer.invoke('estado'),
  jugar: (id) => ipcRenderer.invoke('jugar', id),
  favorito: (id) => ipcRenderer.invoke('favorito', id),
  ajuste: (clave, valor) => ipcRenderer.invoke('ajuste', clave, valor),
  reescanear: () => ipcRenderer.invoke('reescanear'),
  actualizar: (id) => ipcRenderer.invoke('actualizar', id),
  candidatos: (texto) => ipcRenderer.invoke('candidatos', texto),
  corregir: (id, eleccion) => ipcRenderer.invoke('corregir', id, eleccion),
  probarCarga: (id) => ipcRenderer.invoke('probarCarga', id),
  probarCaptura: () => ipcRenderer.invoke('probarCaptura'),
  abrirCarpeta: (cual) => ipcRenderer.invoke('abrirCarpeta', cual),
  salir: () => ipcRenderer.invoke('salir'),
  apagar: () => ipcRenderer.invoke('apagar'),
  alBiblioteca: escuchar('biblioteca'),
  alAviso: escuchar('aviso'),
  alProgreso: escuchar('progreso'),
  alDetector: escuchar('detector'),
  alSesion: escuchar('sesion'),
});
