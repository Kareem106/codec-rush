import { contextBridge, ipcRenderer, webUtils } from "electron";

contextBridge.exposeInMainWorld("electronAPI", {
  getPathForFile: (file) => (webUtils ? webUtils.getPathForFile(file) : file.path),
  selectMedia: () => ipcRenderer.invoke("select-media-file"),
  selectOutputDirectory: () => ipcRenderer.invoke("select-output-directory"),
  getMediaMetadata: (filePath) =>
    ipcRenderer.invoke("media-metadata", filePath),
  compressMedia: (payload) => ipcRenderer.invoke("compress-media", payload),
  stopCompression: (jobId) => ipcRenderer.invoke("stop-compression", jobId),
  openFile: (filePath) => ipcRenderer.invoke("open-file", filePath),
  openFolder: (filePath) => ipcRenderer.invoke("open-folder", filePath),
  getAppSettings: () => ipcRenderer.invoke("get-app-settings"),
  saveAppSettings: (settings) => ipcRenderer.invoke("save-app-settings", settings),
  getSettingsPath: () => ipcRenderer.invoke("get-settings-path"),
  openSettingsFile: () => ipcRenderer.invoke("open-settings-file"),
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
