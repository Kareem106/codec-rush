import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const jobs = new Map();
let mainWindow;

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function makeJobId() {
  return `job-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 900,
    minHeight: 620,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));
}

app.whenReady().then(() => {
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
  shell.showItemInFolder(filePath);
  return true;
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
  const outputPath = generateOutputPath(inputPath);
  const defaultPreset = getPreset(mediaType, settings.preset || "balanced");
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
    settings: { ...defaultPreset, ...settings },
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
      onProgress: (progressState) => {
        const currentJob = jobs.get(job.id);
        if (!currentJob) return;

        currentJob.status = "compressing";
        currentJob.progress = Math.min(
          100,
          Math.max(0, Math.round(progressState.progress || 0)),
        );
        sendToRenderer("compression-update", { ...currentJob });
      },
    });

    const finalJob = jobs.get(job.id) || job;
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
    const failedJob = jobs.get(job.id) || job;
    failedJob.status = "failed";
    failedJob.progress = 0;
    failedJob.error = error.message;
    failedJob.completedAt = new Date().toISOString();
    // sendToRenderer("compression-update", { ...failedJob });
    throw error;
  }
}

ipcMain.handle("compress-media", async (_event, payload) => {
  return startCompressionJob(payload);
});
