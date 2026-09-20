import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

import { resolveFFmpegPath, resolveFFprobePath } from "./pathResolver.js";

import { detectMediaType } from "../media/metadata.js";

/* =========================================================
   Output path
========================================================= */

export function generateOutputPath(inputPath, outputFormat, customOutputDir) {
  const directory =
    customOutputDir &&
    typeof customOutputDir === "string" &&
    fs.existsSync(customOutputDir)
      ? customOutputDir
      : path.dirname(inputPath);
  const inputExt = path.extname(inputPath);
  let extension = inputExt;

  if (outputFormat) {
    const fmt = String(outputFormat).toLowerCase().replace(/^\./, "");
    if (fmt === "jpeg" || fmt === "jpg") {
      extension = inputExt.toLowerCase() === ".jpeg" ? ".jpeg" : ".jpg";
    } else {
      extension = `.${fmt}`;
    }
  }

  const baseName = path.basename(inputPath, inputExt);

  let candidate = path.join(directory, `${baseName}_compressed${extension}`);

  let suffix = 1;

  while (fs.existsSync(candidate)) {
    candidate = path.join(
      directory,
      `${baseName}_compressed_${suffix}${extension}`,
    );

    suffix += 1;
  }

  return candidate;
}

/* =========================================================
   Helpers
========================================================= */

function normalizeValue(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  return value;
}

function toFFmpegBitrate(value) {
  if (!value || value === "original") {
    return null;
  }

  if (typeof value === "number") {
    return `${Math.max(1, Math.round(value))}k`;
  }

  return String(value).trim();
}

function isPositiveNumber(value) {
  const number = Number(value);

  return Number.isFinite(number) && number > 0;
}

/* =========================================================
   Validation
========================================================= */

export function validateSettings(mediaType, settings) {
  if (!settings || typeof settings !== "object") {
    return "Settings are required.";
  }

  if (mediaType === "video") {
    if (settings.fps && settings.fps !== "original") {
      if (!isPositiveNumber(settings.fps)) {
        return "Video FPS must be a positive number.";
      }
    }

    if (
      settings.crf !== undefined &&
      settings.crf !== null &&
      settings.crf !== ""
    ) {
      const crf = Number(settings.crf);

      if (!Number.isFinite(crf) || crf < 0 || crf > 51) {
        return "Video CRF must be between 0 and 51.";
      }
    }

    if (settings.bitrate && settings.bitrate !== "original") {
      const bitrate = toFFmpegBitrate(settings.bitrate);

      if (!bitrate || !/^[0-9]+[kKmMgG]?$/.test(bitrate)) {
        return "Video bitrate is invalid.";
      }
    }

    if (
      settings.audioBitrate &&
      settings.audio !== "disable" &&
      settings.audioBitrate !== "original"
    ) {
      const bitrate = toFFmpegBitrate(settings.audioBitrate);

      if (!bitrate || !/^[0-9]+[kKmMgG]?$/.test(bitrate)) {
        return "Audio bitrate is invalid.";
      }
    }

    if (settings.width !== undefined && settings.width !== "") {
      if (!isPositiveNumber(settings.width)) {
        return "Width must be greater than zero.";
      }
    }

    if (settings.height !== undefined && settings.height !== "") {
      if (!isPositiveNumber(settings.height)) {
        return "Height must be greater than zero.";
      }
    }
  }

  if (mediaType === "image") {
    if (
      settings.quality !== undefined &&
      settings.quality !== null &&
      settings.quality !== ""
    ) {
      const quality = Number(settings.quality);

      if (!Number.isFinite(quality) || quality < 1 || quality > 100) {
        return "Image quality must be between 1 and 100.";
      }
    }
  }

  return null;
}

/* =========================================================
   FFmpeg
========================================================= */

function getFFmpegPath() {
  const ffmpegPath = resolveFFmpegPath();

  console.log("[FFmpeg] Path:", ffmpegPath);

  if (!ffmpegPath) {
    throw new Error("FFmpeg executable path could not be resolved.");
  }

  if (!fs.existsSync(ffmpegPath)) {
    throw new Error(`FFmpeg executable was not found:\n${ffmpegPath}`);
  }

  if (!fs.statSync(ffmpegPath).isFile()) {
    throw new Error(`FFmpeg path is not a file:\n${ffmpegPath}`);
  }

  return ffmpegPath;
}

/* =========================================================
   FFprobe
========================================================= */

function getFFprobePath() {
  const ffprobePath = resolveFFprobePath();

  if (!ffprobePath || !fs.existsSync(ffprobePath)) {
    return null;
  }

  if (!fs.statSync(ffprobePath).isFile()) {
    return null;
  }

  return ffprobePath;
}

function getMediaInfo(inputPath) {
  const ffprobePath = getFFprobePath();

  if (!ffprobePath) {
    console.warn("[FFprobe] ffprobe was not found.");

    return {
      duration: 0,
      hasAudio: false,
      width: 0,
      height: 0,
    };
  }

  const result = spawnSync(
    ffprobePath,
    [
      "-v",
      "error",

      "-show_entries",
      "format=duration",

      "-show_entries",
      "stream=codec_type,width,height",

      "-of",
      "json",

      inputPath,
    ],
    {
      encoding: "utf8",
      windowsHide: true,
    },
  );

  if (result.error) {
    console.warn("[FFprobe] Failed:", result.error.message);

    return {
      duration: 0,
      hasAudio: false,
      width: 0,
      height: 0,
    };
  }

  try {
    const data = JSON.parse(result.stdout || "{}");

    const streams = Array.isArray(data.streams) ? data.streams : [];

    const videoStream = streams.find((stream) => stream.codec_type === "video");

    const hasAudio = streams.some((stream) => stream.codec_type === "audio");

    const duration = Number(data?.format?.duration);

    return {
      duration: Number.isFinite(duration) && duration > 0 ? duration : 0,

      hasAudio,

      width: Number(videoStream?.width) || 0,

      height: Number(videoStream?.height) || 0,
    };
  } catch {
    return {
      duration: 0,
      hasAudio: false,
      width: 0,
      height: 0,
    };
  }
}

/* =========================================================
   Video
========================================================= */

function getVideoScaleFilter(settings) {
  /*
    Custom dimensions have priority.
  */

  if (settings.width && settings.height) {
    const width = Number(settings.width);

    const height = Number(settings.height);

    if (
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width > 0 &&
      height > 0
    ) {
      return `scale=${Math.round(width)}:${Math.round(height)}`;
    }
  }

  /*
    Preset resolution.

    Example:
    1280x720
  */

  if (settings.resolution && settings.resolution !== "original") {
    const [width, height] = String(settings.resolution)
      .split("x")
      .map((value) => value.trim());

    if (isPositiveNumber(width) && isPositiveNumber(height)) {
      return `scale=${Math.round(Number(width))}:${Math.round(Number(height))}`;
    }
  }

  return null;
}

function buildVideoArgs({ inputPath, outputPath, settings, mediaInfo }) {
  const codec = settings.codec || "libx264";

  const args = [
    "-y",

    "-i",
    inputPath,

    /*
      Video stream
    */

    "-map",
    "0:v:0",

    "-c:v",
    codec,

    /*
      Encoding speed / compression efficiency

      slower = better compression
      but more CPU/time
    */

    "-preset",
    settings.encoderPreset || "veryslow",
  ];

  /*
    CRF

    Use CRF when bitrate is "original".
  */

  if (
    settings.bitrate === undefined ||
    settings.bitrate === null ||
    settings.bitrate === "original"
  ) {
    const crf = settings.crf !== undefined ? Number(settings.crf) : 23;

    args.push("-crf", String(crf));
  } else {
    /*
      Explicit bitrate mode.
    */

    const bitrate = toFFmpegBitrate(settings.bitrate);

    if (bitrate) {
      args.push("-b:v", bitrate);
    }
  }

  /*
    FPS
  */

  if (settings.fps && settings.fps !== "original") {
    const fps = Number(settings.fps);

    if (Number.isFinite(fps) && fps > 0) {
      args.push("-r", String(fps));
    }
  }

  /*
    Resolution

    Only one -vf is generated.
  */

  const scaleFilter = getVideoScaleFilter(settings);

  if (scaleFilter) {
    args.push("-vf", scaleFilter);
  }

  /*
    Audio
  */

  if (settings.audio === "disable" || !mediaInfo.hasAudio) {
    args.push("-an");
  } else {
    args.push("-map", "0:a:0?", "-c:a", "aac");

    if (settings.audioBitrate && settings.audioBitrate !== "original") {
      const audioBitrate = toFFmpegBitrate(settings.audioBitrate);

      if (audioBitrate) {
        args.push("-b:a", audioBitrate);
      }
    } else {
      args.push("-b:a", "128k");
    }
  }

  /*
    MP4 optimization.

    Only apply this when the output
    is MP4/MOV.
  */

  const extension = path.extname(outputPath).toLowerCase();

  if (extension === ".mp4" || extension === ".m4v" || extension === ".mov") {
    args.push("-movflags", "+faststart");
  }

  /*
    Machine-readable progress.
  */

  args.push("-progress", "pipe:1", "-nostats");

  /*
    Output
  */

  args.push(outputPath);

  return args;
}

/* =========================================================
   Images
========================================================= */

function getImageCodec(outputFormat) {
  if (!outputFormat) {
    return null;
  }

  const format = String(outputFormat).toLowerCase();

  const codecs = {
    jpeg: ["-c:v", "mjpeg"],

    jpg: ["-c:v", "mjpeg"],

    png: ["-c:v", "png"],

    webp: ["-c:v", "libwebp"],

    avif: ["-c:v", "libaom-av1"],
  };

  return codecs[format] || null;
}

function getImageScaleFilter(settings) {
  /*
    Custom size
  */

  if (settings.resize === "custom" && settings.width && settings.height) {
    const width = Number(settings.width);

    const height = Number(settings.height);

    if (
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width > 0 &&
      height > 0
    ) {
      return `scale=${Math.round(width)}:${Math.round(height)}:flags=lanczos`;
    }
  }

  /*
    Percentage
  */

  if (
    settings.resize &&
    settings.resize !== "original" &&
    settings.resize !== "custom"
  ) {
    const percentage = Number.parseFloat(settings.resize);

    if (Number.isFinite(percentage) && percentage > 0 && percentage < 100) {
      return (
        `scale=` +
        `iw*${percentage / 100}:` +
        `ih*${percentage / 100}:` +
        `flags=lanczos`
      );
    }
  }

  return null;
}

function buildImageArgs({ inputPath, outputPath, settings }) {
  const args = ["-y", "-i", inputPath];

  /*
    Resize
  */

  const scaleFilter = getImageScaleFilter(settings);

  if (scaleFilter) {
    args.push("-vf", scaleFilter);
  }

  /*
    Codec
  */

  const codecArgs = getImageCodec(settings.outputFormat);

  if (codecArgs) {
    /*
      IMPORTANT:
      Spread the array.

      Correct:
      "-c:v", "libwebp"

      Incorrect:
      "-c:v libwebp"
    */

    args.push(...codecArgs);
  }

  /*
    Quality
  */

  const quality = Number(settings.quality);

  if (Number.isFinite(quality)) {
    const clampedQuality = Math.max(1, Math.min(100, quality));

    const format = String(
      settings.outputFormat || path.extname(outputPath).replace(".", ""),
    ).toLowerCase();

    if (format === "png") {
      /*
        PNG compression level:

        quality 100 -> compression 0
        quality 1   -> compression 9
      */

      const compressionLevel = Math.round(9 - ((clampedQuality - 1) / 99) * 9);

      args.push("-compression_level", String(compressionLevel));
    } else {
      /*
        JPEG / WebP
      */

      /*
        For JPEG:
        lower q:v = higher quality.

        Our UI uses:
        100 = best
        1 = worst

        Convert it.
      */

      const ffmpegQuality = Math.round(31 - ((clampedQuality - 1) / 99) * 30);

      args.push("-q:v", String(Math.max(1, Math.min(31, ffmpegQuality))));
    }
  }

  /*
    Metadata
  */

  if (settings.preserveMetadata === false) {
    args.push("-map_metadata", "-1");
  }

  /*
    Progress
  */

  args.push("-progress", "pipe:1", "-nostats");

  /*
    Output
  */

  args.push(outputPath);

  return args;
}

/* =========================================================
   Progress
========================================================= */

function parseProgressLine(line, duration) {
  if (!duration || duration <= 0) {
    return null;
  }

  const match = line.match(/^out_time_us=(\d+)/);

  if (!match) {
    return null;
  }

  const microseconds = Number(match[1]);

  if (!Number.isFinite(microseconds)) {
    return null;
  }

  const seconds = microseconds / 1_000_000;

  return Math.min(100, Math.max(0, (seconds / duration) * 100));
}

/* =========================================================
   FFmpeg process
========================================================= */

export function runFFmpegProcess({
  ffmpegPath,
  args,
  inputPath,
  outputPath,
  mediaType,
  duration,
  onProgress,
  onProcess,
}) {
  return new Promise((resolve, reject) => {
    console.log("[FFmpeg] Executable:", ffmpegPath);

    console.log("[FFmpeg] Arguments:", args);

    const child = spawn(ffmpegPath, args, {
      stdio: ["ignore", "pipe", "pipe"],

      windowsHide: true,
    });

    if (typeof onProcess === "function") {
      onProcess(child);
    }

    let combinedOutput = "";

    let progressBuffer = "";

    let lastProgress = 0;

    let settled = false;

    function rejectOnce(error) {
      if (settled) {
        return;
      }

      settled = true;
      reject(error);
    }

    function resolveOnce(value) {
      if (settled) {
        return;
      }

      settled = true;
      resolve(value);
    }

    /*
        Progress stdout
      */

    child.stdout.on("data", (chunk) => {
      progressBuffer += chunk.toString();

      const lines = progressBuffer.split(/\r?\n/);

      progressBuffer = lines.pop() || "";

      for (const line of lines) {
        const progress = parseProgressLine(line, duration);

        if (progress === null) {
          continue;
        }

        lastProgress = progress;

        if (typeof onProgress === "function") {
          onProgress({
            type: "progress",

            progress,

            status: "compressing",
          });
        }
      }
    });

    /*
        FFmpeg logs/errors
      */

    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();

      combinedOutput += text;

      console.log("[FFmpeg]", text.trim());
    });

    /*
        spawn error

        ENOENT / EACCES etc.
      */

    child.on("error", (error) => {
      console.error("[FFmpeg] Spawn error:", error);

      rejectOnce(
        new Error(
          `Failed to start FFmpeg: ${error.message}\nPath: ${ffmpegPath}`,
        ),
      );
    });

    /*
        Process finished
      */

    child.on("close", (code, signal) => {
      if (code === 0) {
        if (typeof onProgress === "function") {
          onProgress({
            type: "progress",
            progress: 100,
            status: "completed",
          });
        }

        resolveOnce({
          inputPath,
          outputPath,
          mediaType,

          status: "completed",

          progress: 100,

          log: combinedOutput,
        });

        return;
      }

      rejectOnce(
        new Error(
          [
            "FFmpeg compression failed.",
            `Exit code: ${code ?? "unknown"}.`,
            `Signal: ${signal ?? "none"}.`,
            "",
            combinedOutput.trim().slice(-3000),
          ].join("\n"),
        ),
      );
    });
  });
}

/* =========================================================
   Main compression
========================================================= */

export async function compressMedia({
  inputPath,
  outputPath,
  mediaType,
  settings = {},
  onProgress,
  onProcess,
}) {
  console.log("======================================");

  console.log("[Compression] Starting");

  console.log("[Compression] Input:", inputPath);

  console.log("[Compression] Output:", outputPath);

  console.log("[Compression] Settings:", settings);

  /*
    Validate input
  */

  if (!inputPath) {
    throw new Error("Input file path is required.");
  }

  if (!fs.existsSync(inputPath)) {
    throw new Error(`Input file does not exist:\n${inputPath}`);
  }

  /*
    Media type
  */

  const type = mediaType || detectMediaType(inputPath);

  if (type !== "video" && type !== "image") {
    throw new Error(`Unsupported media type: ${type}`);
  }

  /*
    Settings
  */

  const validationError = validateSettings(type, settings);

  if (validationError) {
    throw new Error(validationError);
  }

  /*
    FFmpeg
  */

  const ffmpegPath = getFFmpegPath();

  /*
    Metadata

    ffprobe is called ONCE,
    not once per progress update.
  */

  const mediaInfo = getMediaInfo(inputPath);

  console.log("[Media] Type:", type);

  console.log("[Media] Duration:", mediaInfo.duration);

  console.log("[Media] Resolution:", `${mediaInfo.width}x${mediaInfo.height}`);

  console.log("[Media] Has audio:", mediaInfo.hasAudio);

  /*
    Build FFmpeg command
  */

  let args;

  if (type === "video") {
    args = buildVideoArgs({
      inputPath,
      outputPath,
      settings,
      mediaInfo,
    });
  } else {
    args = buildImageArgs({
      inputPath,
      outputPath,
      settings,
    });
  }

  /*
    Run
  */

  const result = await runFFmpegProcess({
    ffmpegPath,
    args,
    inputPath,
    outputPath,
    mediaType: type,
    duration: mediaInfo.duration,
    onProgress,
    onProcess,
  });

  /*
    Verify output
  */

  if (!fs.existsSync(outputPath)) {
    throw new Error(
      `FFmpeg finished successfully but output file was not created:\n${outputPath}`,
    );
  }

  const stats = fs.statSync(outputPath);

  if (stats.size <= 0) {
    throw new Error("FFmpeg created an empty output file.");
  }

  console.log("[Compression] Output size:", stats.size, "bytes");

  console.log("[Compression] Finished");

  console.log("======================================");

  return result;
}
