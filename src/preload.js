import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  selectMedia: () => ipcRenderer.invoke("select-media-file"),
  getMediaMetadata: (filePath) =>
    ipcRenderer.invoke("media-metadata", filePath),
  compressMedia: (payload) => ipcRenderer.invoke("compress-media", payload),
  openFile: (filePath) => ipcRenderer.invoke("open-file", filePath),
  openFolder: (filePath) => ipcRenderer.invoke("open-folder", filePath),
  onCompressionJobCreated: (callback) => {
    const handler = (_event, value) => callback(value);
    ipcRenderer.on("compression-job-created", handler);
    return () => ipcRenderer.removeListener("compression-job-created", handler);
  },
  onCompressionUpdate: (callback) => {
    const handler = (_event, value) => callback(value);
    ipcRenderer.on("compression-update", handler);
    return () => ipcRenderer.removeListener("compression-update", handler);
  },
});
