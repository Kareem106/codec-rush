import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  compressMedia,
  generateOutputPath,
  validateSettings,
} from "./main/ffmpeg/compressor.js";
import { resolveFFmpegPath } from "./main/ffmpeg/pathResolver.js";
import { getPreset } from "./main/ffmpeg/presets.js";
import { detectMediaType, getMediaMetadata } from "./main/media/metadata.js";
import {
  getSettings,
  getSettingsFilePath,
  loadSettings,
  openSettingsFile,
  saveSettings,
} from "./main/settingsManager.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const jobs = new Map();
const activeProcesses = new Map();
let mainWindow;

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function makeJobId() {
  return `job-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function getAppIconPath() {
  const icoPath = path.join(__dirname, "..", "icons", "icon.ico");
  const pngPath = path.join(__dirname, "..", "icons", "icon_128.png");

  if (process.platform === "win32" && fs.existsSync(icoPath)) {
    return icoPath;
  }
  return fs.existsSync(pngPath) ? pngPath : undefined;
}

function createWindow() {
  const appIcon = getAppIconPath();

  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 900,
    minHeight: 620,
    ...(appIcon ? { icon: appIcon } : {}),
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#ffffff",
      symbolColor: "#475467",
      height: 38,
    },
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.removeMenu();
  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));
}

app.whenReady().then(() => {
  loadSettings();
  if (process.platform === "win32") {
    app.setAppUserModelId("codec-rush");
  }
  Menu.setApplicationMenu(null);
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

ipcMain.handle("select-media-file", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openFile"],
    filters: [
      {
        name: "Images",
        extensions: [
          "jpg",
          "jpeg",
          "png",
          "webp",
          "gif",
          "bmp",
          "tif",
          "tiff",
          "avif",
        ],
      },
      {
        name: "Videos",
        extensions: [
          "mp4",
          "mov",
          "mkv",
          "avi",
          "webm",
          "m4v",
          "wmv",
          "mpeg",
          "mpg",
        ],
      },
      {
        name: "All media",
        extensions: [
          "jpg",
          "jpeg",
          "png",
          "webp",
          "gif",
          "bmp",
          "tif",
          "tiff",
          "avif",
          "mp4",
          "mov",
          "mkv",
          "avi",
          "webm",
          "m4v",
          "wmv",
          "mpeg",
          "mpg",
        ],
      },
    ],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  const filePath = result.filePaths[0];
  const mediaType = detectMediaType(filePath);

  try {
    const metadata = await getMediaMetadata(filePath);
    return { filePath, mediaType: metadata.mediaType || mediaType, metadata };
  } catch (error) {
    return {
      filePath,
      mediaType,
      metadata: {
        fileName: path.basename(filePath),
        mediaType,
        fileSize: fs.existsSync(filePath) ? fs.statSync(filePath).size : 0,
        error: error.message,
      },
    };
  }
});

ipcMain.handle("select-output-directory", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory", "createDirectory"],
    title: "Select Custom Output Directory",
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  return result.filePaths[0];
});

ipcMain.handle("media-metadata", async (_event, filePath) => {
  if (!filePath) {
    throw new Error("No file path provided.");
  }

  return getMediaMetadata(filePath);
});

ipcMain.handle("open-file", async (_event, filePath) => {
  if (!filePath) return false;
  const result = await shell.openPath(filePath);
  return result === "";
});

ipcMain.handle("open-folder", async (_event, filePath) => {
  if (!filePath) return false;
  if (fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
    return true;
  }
  const folder = path.dirname(filePath);
  if (fs.existsSync(folder)) {
    const result = await shell.openPath(folder);
    return result === "";
  }
  return false;
});

async function startCompressionJob(payload = {}) {
  const inputPath = payload.inputPath;
  const mediaType = payload.mediaType || detectMediaType(inputPath);

  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error("The selected media file could not be found.");
  }

  if (mediaType === "unknown") {
    throw new Error(
      "Unsupported media type. Please select an image or video file.",
    );
  }

  const settings = payload.settings || {};
  const validationError = validateSettings(mediaType, settings);
  if (validationError) {
    throw new Error(validationError);
  }

  const ffmpegPath = resolveFFmpegPath();
  if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
    throw new Error(
      "FFmpeg executable was not found in the bundled application files.",
    );
  }

  const inputSize = fs.statSync(inputPath).size;
  const defaultPreset = getPreset(mediaType, settings.preset || "balanced");
  const mergedSettings = { ...defaultPreset, ...settings };
  let outputDir =
    payload.outputDir &&
    typeof payload.outputDir === "string" &&
    fs.existsSync(payload.outputDir)
      ? payload.outputDir
      : null;

  if (!outputDir) {
    const current = getSettings();
    if (
      current.Output?.UseCustomOutputDir &&
      current.Output?.CustomOutputDir &&
      typeof current.Output.CustomOutputDir === "string" &&
      fs.existsSync(current.Output.CustomOutputDir)
    ) {
      outputDir = current.Output.CustomOutputDir;
    }
  }
  const outputPath = generateOutputPath(
    inputPath,
    mergedSettings.outputFormat,
    outputDir,
  );
  const job = {
    id: makeJobId(),
    inputPath,
    outputPath,
    fileName: path.basename(inputPath),
    mediaType,
    status: "queued",
    progress: 0,
    inputSize,
    outputSize: null,
    settings: mergedSettings,
    error: null,
    createdAt: new Date().toISOString(),
    completedAt: null,
  };

  jobs.set(job.id, job);
  sendToRenderer("compression-job-created", job);

  try {
    const result = await compressMedia({
      inputPath,
      outputPath,
      mediaType,
      settings: job.settings,
      onProcess: (child) => {
        activeProcesses.set(job.id, child);
      },
      onProgress: (progressState) => {
        const currentJob = jobs.get(job.id);
        if (!currentJob || currentJob.status === "cancelled") return;

        currentJob.status = "compressing";
        currentJob.progress = Math.min(
          100,
          Math.max(0, Math.round(progressState.progress || 0)),
        );
        sendToRenderer("compression-update", { ...currentJob });
      },
    });

    const finalJob = jobs.get(job.id) || job;
    if (finalJob.status === "cancelled") {
      return finalJob;
    }
    finalJob.status = "completed";
    finalJob.progress = 100;
    finalJob.outputSize =
      result && fs.existsSync(result.outputPath)
        ? fs.statSync(result.outputPath).size
        : null;
    finalJob.completedAt = new Date().toISOString();

    sendToRenderer("compression-update", { ...finalJob });
    return finalJob;
  } catch (error) {
    const currentJob = jobs.get(job.id) || job;
    if (currentJob.status === "cancelled") {
      return currentJob;
    }
    currentJob.status = "failed";
    currentJob.progress = 0;
    currentJob.error = error.message;
    currentJob.completedAt = new Date().toISOString();
    sendToRenderer("compression-update", { ...currentJob });
    throw error;
  } finally {
    activeProcesses.delete(job.id);
  }
}

ipcMain.handle("compress-media", async (_event, payload) => {
  return startCompressionJob(payload);
});

ipcMain.handle("stop-compression", async (_event, jobId) => {
  if (!jobId) return false;

  const child = activeProcesses.get(jobId);
  const job = jobs.get(jobId);

  if (job) {
    job.status = "cancelled";
    job.error = "Compression stopped by user.";
    job.completedAt = new Date().toISOString();
  }

  if (child) {
    try {
      if (process.platform === "win32" && child.pid) {
        spawn("taskkill", ["/pid", String(child.pid), "/f", "/t"]);
      } else {
        child.kill("SIGKILL");
      }
    } catch (err) {
      console.error("Failed to kill child process:", err);
      try {
        child.kill();
      } catch {}
    }
    activeProcesses.delete(jobId);
  }

  if (job) {
    if (job.outputPath && fs.existsSync(job.outputPath)) {
      try {
        fs.unlinkSync(job.outputPath);
      } catch (err) {
        console.error("Failed to delete partial file:", err);
      }
    }

    sendToRenderer("compression-update", { ...job });
    return true;
  }

  return false;
});

ipcMain.handle("get-app-settings", async () => {
  return getSettings();
});

ipcMain.handle("save-app-settings", async (_event, updates) => {
  return saveSettings(updates);
});

ipcMain.handle("get-settings-path", async () => {
  return getSettingsFilePath();
});

ipcMain.handle("open-settings-file", async () => {
  return openSettingsFile();
});

