import fs from "node:fs";
import path from "node:path";
import electron from "electron";

const app = electron?.app ?? null;

function getFFmpegDirectories() {
  const directories = [];

  if (app) {
    directories.push(path.join(app.getAppPath(), "binaries", "ffmpeg"));
  }

  if (process.resourcesPath) {
    directories.push(path.join(process.resourcesPath, "binaries", "ffmpeg"));
  }

  directories.push(path.join(process.cwd(), "binaries", "ffmpeg"));

  return [...new Set(directories)];
}

export function resolveBundledExecutable(fileName) {
  const directories = getFFmpegDirectories();

  for (const directory of directories) {
    const candidate = path.join(directory, fileName);

    console.log("[FFmpeg] Checking:", candidate);

    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      console.log("[FFmpeg] Found:", candidate);

      return candidate;
    }
  }

  console.error(`[FFmpeg] ${fileName} was not found. Checked:`);

  for (const directory of directories) {
    console.error(path.join(directory, fileName));
  }

  return null;
}

export function resolveFFmpegPath() {
  return resolveBundledExecutable(
    process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg",
  );
}

export function resolveFFprobePath() {
  return resolveBundledExecutable(
    process.platform === "win32" ? "ffprobe.exe" : "ffprobe",
  );
}
