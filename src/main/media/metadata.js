import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { resolveFFprobePath } from "../ffmpeg/pathResolver.js";

const IMAGE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "bmp",
  "tif",
  "tiff",
  "avif",
  "heic",
  "heif",
]);

const VIDEO_EXTENSIONS = new Set([
  "mp4",
  "mov",
  "mkv",
  "avi",
  "webm",
  "m4v",
  "wmv",
  "flv",
  "mpeg",
  "mpg",
  "ts",
]);

export function detectMediaType(filePath) {
  const extension = path.extname(filePath).toLowerCase().replace(".", "");

  if (IMAGE_EXTENSIONS.has(extension)) {
    return "image";
  }

  if (VIDEO_EXTENSIONS.has(extension)) {
    return "video";
  }

  return "unknown";
}

function parseFrameRate(value) {
  if (!value || value === "0/0") {
    return 0;
  }

  const [numerator, denominator] = String(value).split("/");
  const num = Number(numerator);
  const den = Number(denominator);

  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) {
    return 0;
  }

  return num / den;
}

export function getMediaMetadata(filePath) {
  return new Promise((resolve, reject) => {
    if (!filePath || !fs.existsSync(filePath)) {
      reject(new Error("Media file could not be found."));
      return;
    }

    const executablePath = resolveFFprobePath();
    if (!executablePath) {
      reject(new Error("FFprobe executable could not be found."));
      return;
    }

    const args = [
      "-v",
      "error",
      "-show_entries",
      "format=duration,size:stream=codec_name,codec_type,width,height,avg_frame_rate,bit_rate",
      "-of",
      "json",
      filePath,
    ];

    const child = spawn(executablePath, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      reject(error);
    });

    child.on("close", (code) => {
      if (code !== 0) {
        reject(
          new Error(stderr.trim() || "FFprobe failed to read file metadata."),
        );
        return;
      }

      try {
        const parsed = JSON.parse(stdout || "{}");
        const format = parsed.format || {};
        const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
        const videoStream =
          streams.find((stream) => stream.codec_type === "video") || {};
        const audioStream =
          streams.find((stream) => stream.codec_type === "audio") || {};

        const durationSeconds = Number(format.duration || 0);
        const inputSize = Number(format.size || 0);
        const width = Number(videoStream.width || 0);
        const height = Number(videoStream.height || 0);
        const fps = parseFrameRate(videoStream.avg_frame_rate || "0/0");

        const inferredType = detectMediaType(filePath);
        const mediaType =
          inferredType !== "unknown"
            ? inferredType
            : width && height
              ? "video"
              : "image";

        resolve({
          fileName: path.basename(filePath),
          mediaType,
          fileSize: inputSize,
          format:
            path.extname(filePath).replace(".", "").toUpperCase() || "UNKNOWN",
          width,
          height,
          fps,
          durationSeconds,
          codec: videoStream.codec_name || audioStream.codec_name || "unknown",
        });
      } catch (error) {
        reject(error);
      }
    });
  });
}
