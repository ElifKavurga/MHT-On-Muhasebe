const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('lisans', {
  uret: (request) => ipcRenderer.invoke('lisans:uret', request),
  kopyala: (text) => ipcRenderer.invoke('lisans:kopyala', text)
})
