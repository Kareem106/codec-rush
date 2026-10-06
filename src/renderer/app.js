const mediaPickerInput = document.querySelector("#media-picker");
const selectFileButton = document.querySelector("#select-file-btn");
const settingsPanel = document.querySelector("#settings-panel");
const selectedFileName = document.querySelector("#selected-file-name");
const selectedFileType = document.querySelector("#selected-file-type");
const selectedFilePanel = document.querySelector("#selected-file-panel");
const compressButton = document.querySelector("#compress-btn");
const historyList = document.querySelector("#history-list");
const appContainer = document.querySelector(".app");
const settingsRail = document.querySelector("#settings-rail");
const closeSettingsBtn = document.querySelector("#close-settings-btn");
const dropzoneContent = document.querySelector("#dropzone-content");
const dropzoneLoading = document.querySelector("#dropzone-loading");
const dropzoneLoadingText = document.querySelector("#dropzone-loading-text");

// Navigation & Pages
const pageCompress = document.querySelector("#page-compress");
const pageSettings = document.querySelector("#page-settings");
const sidebarItems = document.querySelectorAll(".sidebar-item");

// Settings Page Elements
const toggleCustomOutput = document.querySelector("#toggle-custom-output");
const customOutputContainer = document.querySelector("#custom-output-container");
const customOutputPathText = document.querySelector("#custom-output-path-text");
const browseOutputDirBtn = document.querySelector("#browse-output-dir-btn");
const openOutputDirBtn = document.querySelector("#open-output-dir-btn");
const outputModeBadge = document.querySelector("#output-mode-badge");
const outputDirHint = document.querySelector("#output-dir-hint");
const settingsFilePathText = document.querySelector("#settings-file-path-text");
const openSettingsFileBtn = document.querySelector("#open-settings-file-btn");

// Rail Output Destination Element
const railOutputDestination = document.querySelector("#rail-output-destination");

// App Settings & XML Storage
const appSettings = {
  useCustomOutputDir: false,
  customOutputDir: null,
};

async function loadAppSettings() {
  try {
    if (window.electronAPI?.getAppSettings) {
      const data = await window.electronAPI.getAppSettings();
      if (data) {
        if (data.Output) {
          if (typeof data.Output.UseCustomOutputDir === "boolean") {
            appSettings.useCustomOutputDir = data.Output.UseCustomOutputDir;
          }
          if (typeof data.Output.CustomOutputDir === "string") {
            const trimmed = data.Output.CustomOutputDir.trim();
            appSettings.customOutputDir = trimmed.length > 0 ? trimmed : null;
          }
        }
      }
    }
  } catch (err) {
    console.error("Failed to load app settings from settings.xml:", err);
  }

  try {
    if (window.electronAPI?.getSettingsPath && settingsFilePathText) {
      const filePath = await window.electronAPI.getSettingsPath();
      if (filePath) {
        settingsFilePathText.textContent = filePath;
        settingsFilePathText.title = filePath;
      }
    }
  } catch (err) {
    console.error("Failed to get settings file path:", err);
  }

  renderAppSettingsUI();
}

async function saveAppSettings() {
  try {
    if (window.electronAPI?.saveAppSettings) {
      await window.electronAPI.saveAppSettings({
        Output: {
          UseCustomOutputDir: Boolean(appSettings.useCustomOutputDir),
          CustomOutputDir: appSettings.customOutputDir || "",
        },
      });
    }
  } catch (err) {
    console.error("Failed to save app settings to settings.xml:", err);
  }
}

function updateRailOutputDestination() {
  if (!railOutputDestination) return;

  if (appSettings.useCustomOutputDir && appSettings.customOutputDir) {
    railOutputDestination.textContent = appSettings.customOutputDir;
    railOutputDestination.title = appSettings.customOutputDir;
  } else {
    railOutputDestination.textContent = "Same as input file";
    railOutputDestination.title =
      "Media will be saved in the same directory as the original file.";
  }
}

function renderAppSettingsUI() {
  if (toggleCustomOutput) {
    toggleCustomOutput.checked = Boolean(appSettings.useCustomOutputDir);
  }

  if (appSettings.useCustomOutputDir) {
    customOutputContainer?.classList.remove("hidden");
    if (appSettings.customOutputDir) {
      if (customOutputPathText) {
        customOutputPathText.textContent = appSettings.customOutputDir;
        customOutputPathText.title = appSettings.customOutputDir;
      }
      if (outputModeBadge) {
        outputModeBadge.textContent = "Active";
        outputModeBadge.className = "badge badge-success";
      }
      openOutputDirBtn?.classList.remove("hidden");
      if (outputDirHint) {
        outputDirHint.textContent =
          "Compressed files will be saved directly into this directory.";
      }
    } else {
      if (customOutputPathText) {
        customOutputPathText.textContent =
          "No folder selected. Click Browse to choose one.";
        customOutputPathText.title = "No folder selected";
      }
      if (outputModeBadge) {
        outputModeBadge.textContent = "Pick a Folder";
        outputModeBadge.className = "badge badge-warning";
      }
      openOutputDirBtn?.classList.add("hidden");
      if (outputDirHint) {
        outputDirHint.textContent =
          "Please choose a folder to save your compressed media files.";
      }
    }
  } else {
    customOutputContainer?.classList.add("hidden");
  }

  updateRailOutputDestination();
}

let currentView = "compress";

function switchView(viewName) {
  currentView = viewName;

  sidebarItems.forEach((btn) => {
    if (btn.dataset.nav === viewName) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });

  if (viewName === "compress") {
    pageCompress?.classList.remove("hidden");
    pageSettings?.classList.add("hidden");
    if (state.selectedFile) {
      settingsRail?.classList.remove("hidden");
      appContainer?.classList.add("has-settings");
    } else {
      settingsRail?.classList.add("hidden");
      appContainer?.classList.remove("has-settings");
    }
  } else if (viewName === "settings") {
    pageCompress?.classList.add("hidden");
    pageSettings?.classList.remove("hidden");
    settingsRail?.classList.add("hidden");
    appContainer?.classList.remove("has-settings");
  }
}

function setMediaLoading(isLoading, message = "Analyzing media file...") {
  if (isLoading) {
    if (dropzoneLoadingText) dropzoneLoadingText.textContent = message;
    dropzoneContent?.classList.add("hidden");
    dropzoneLoading?.classList.remove("hidden");
  } else {
    dropzoneContent?.classList.remove("hidden");
    dropzoneLoading?.classList.add("hidden");
  }
}

function detectFileFormat(filePath, mediaType) {
  const ext = String(filePath || "").split(".").pop().toLowerCase();
  if (mediaType === "image") {
    if (ext === "jpg" || ext === "jpeg") return "jpeg";
    if (ext === "png") return "png";
    if (ext === "webp") return "webp";
    if (ext === "avif") return "avif";
    return "jpeg";
  }
  if (mediaType === "video") {
    if (["mp4", "mov", "mkv", "webm"].includes(ext)) return ext;
    return "mp4";
  }
  return null;
}

const presetDefinitions = {
  image: {
    light: {
      quality: 30,
      resize: "50%",
      preserveMetadata: false,
      preset: "light",
    },
    balanced: {
      quality: 68,
      resize: "75%",
      preserveMetadata: false,
      preset: "balanced",
    },
    quality: {
      quality: 82,
      resize: "original",
      preserveMetadata: false,
      preset: "quality",
    },
    custom: {
      quality: 75,
      resize: "original",
      preserveMetadata: false,
      preset: "custom",
    },
  },
  video: {
    light: {
      codec: "libx264",
      resolution: "854x480",
      fps: "30",
      crf: "28",
      encoderPreset: "veryslow",
      audio: "keep",
      audioBitrate: "96k",
      preset: "light",
    },
    balanced: {
      codec: "libx264",
      resolution: "1280x720",
      fps: "30",
      crf: "24",
      encoderPreset: "veryslow",
      audio: "keep",
      audioBitrate: "128k",
      preset: "balanced",
    },
    quality: {
      codec: "libx264",
      resolution: "1920x1080",
      fps: "30",
      crf: "20",
      encoderPreset: "veryslow",
      audio: "keep",
      audioBitrate: "192k",
      preset: "quality",
    },
    custom: {
      codec: "libx264",
      resolution: "original",
      fps: "original",
      crf: "23",
      encoderPreset: "veryslow",
      audio: "keep",
      audioBitrate: "128k",
      preset: "custom",
    },
  },
};

const state = {
  selectedFile: null,
  mediaType: null,
  preset: "balanced",
  outputFormat: null,
  userChangedOutputFormat: false,
  settings: {},
  jobs: [],
  activeJobId: null,
};

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }

  return `${size.toFixed(size >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

function formatDuration(seconds) {
  if (!seconds || Number.isNaN(seconds)) return "00:00";
  const totalSeconds = Math.max(0, Math.floor(seconds));
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(
    2,
    "0",
  );
  const secs = String(totalSeconds % 60).padStart(2, "0");
  return hours === "00" ? `${minutes}:${secs}` : `${hours}:${minutes}:${secs}`;
}

function currentSettings() {
  const baseSettings =
    presetDefinitions[state.mediaType]?.[state.preset] ||
    presetDefinitions.image.balanced;
  return {
    ...baseSettings,
    ...state.settings,
    outputFormat: state.outputFormat || (state.mediaType === "video" ? "mp4" : "jpeg"),
  };
}

function setPreset(presetName) {
  state.preset = presetName;
  const base = presetDefinitions[state.mediaType]?.[presetName] || {};
  state.settings = {
    ...base,
    outputFormat: state.outputFormat,
  };
  renderSidebar();
}

function renderEmptyHistory() {
  historyList.innerHTML = `
    <div class="empty-state">
      <div class="empty-state-icon">🎬</div>
      <div class="empty-state-title">Select a media file to begin</div>
      <div class="empty-state-description">Compression jobs will appear here as they run and complete.</div>
    </div>
  `;
}

function renderHistory() {
  if (state.jobs.length === 0) {
    renderEmptyHistory();
    return;
  }

  historyList.innerHTML = state.jobs
    .slice()
    .reverse()
    .map((job) => {
      const statusClass =
        {
          queued: "badge-neutral",
          compressing: "badge-primary",
          completed: "badge-success",
          failed: "badge-danger",
          cancelled: "badge-warning",
        }[job.status] || "badge-neutral";

      const originalSize = job.inputSize
        ? formatBytes(job.inputSize)
        : "Unknown";
      const outputSize = job.outputSize
        ? formatBytes(job.outputSize)
        : "Pending";
      const percent = Number.isFinite(job.progress)
        ? Math.min(100, Math.max(0, job.progress))
        : 0;
      const savedDifference =
        job.outputSize && job.inputSize
          ? ((job.inputSize - job.outputSize) / job.inputSize) * 100
          : null;
      const savedLabel =
        savedDifference === null
          ? "Waiting for output"
          : savedDifference >= 0
            ? `Saved ${Math.abs(savedDifference).toFixed(0)}%`
            : `Size increased by ${Math.abs(savedDifference).toFixed(0)}%`;

      return `
        <article class="history-card">
          <div class="history-card__header">
            <div>
              <div class="history-card__name">${job.fileName}</div>
              <div class="history-card__meta">${job.mediaType.toUpperCase()} · ${originalSize} → ${outputSize}</div>
            </div>
            <span class="badge ${statusClass}">${job.status}</span>
          </div>

          <div class="history-card__body">
            <div class="history-progress-bar">
              <div class="history-progress-fill" style="width: ${percent}%"></div>
            </div>
            <div class="history-progress-meta">
              <span>${percent}%</span>
              <span>${job.status === "completed" ? "Completed" : job.status === "failed" ? "Failed" : job.status === "compressing" ? "Compressing..." : "Queued"}</span>
            </div>

            ${job.error ? `<div class="history-error">${job.error}</div>` : ""}
            ${job.outputSize ? `<div class="history-summary">${savedLabel}</div>` : ""}

            <div class="history-actions">
              ${
                job.status === "completed"
                  ? `
                <button class="btn btn-secondary btn-sm" data-open-file="${job.outputPath}">Open File</button>
                <button class="btn btn-secondary btn-sm" data-open-folder="${job.outputPath}">Open Folder</button>
              `
                  : job.status === "compressing" || job.status === "queued"
                    ? `
                <button class="btn btn-sm btn-stop" data-stop-job="${job.id}">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>
                  Stop
                </button>
              `
                    : ""
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  historyList.querySelectorAll("[data-open-file]").forEach((button) => {
    button.addEventListener("click", () =>
      window.electronAPI.openFile(button.dataset.openFile),
    );
  });

  historyList.querySelectorAll("[data-open-folder]").forEach((button) => {
    button.addEventListener("click", () =>
      window.electronAPI.openFolder(button.dataset.openFolder),
    );
  });

  historyList.querySelectorAll("[data-stop-job]").forEach((button) => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "Stopping...";
      try {
        await window.electronAPI.stopCompression(button.dataset.stopJob);
      } catch (err) {
        console.error("Failed to stop compression:", err);
      }
      if (compressButton.textContent === "Compressing...") {
        compressButton.textContent = "Compress";
        compressButton.disabled = false;
      }
    });
  });
}

function renderSidebar() {
  if (!state.selectedFile) {
    settingsPanel.innerHTML = "";
    compressButton.disabled = true;
    return;
  }

  compressButton.disabled = false;
  const mediaType = state.mediaType;
  const selectedSettings = currentSettings();

  const presetMarkup = ["light", "balanced", "quality", "custom"]
    .map(
      (presetName) => `
      <label class="preset-option ${state.preset === presetName ? "selected" : ""}">
        <input type="radio" name="preset" value="${presetName}" ${state.preset === presetName ? "checked" : ""} />
        <span>${presetName.charAt(0).toUpperCase() + presetName.slice(1)}</span>
      </label>
    `,
    )
    .join("");

  const mediaSpecificSettings =
    mediaType === "video"
      ? `
      <div class="form-group">
        <label class="form-label">Output Format</label>
        <select class="select" data-setting="outputFormat">
          <option value="mp4" ${selectedSettings.outputFormat === "mp4" ? "selected" : ""}>MP4</option>
          <option value="mov" ${selectedSettings.outputFormat === "mov" ? "selected" : ""}>MOV</option>
          <option value="mkv" ${selectedSettings.outputFormat === "mkv" ? "selected" : ""}>MKV</option>
          <option value="webm" ${selectedSettings.outputFormat === "webm" ? "selected" : ""}>WebM</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Codec</label>
        <select class="select" data-setting="codec">
          <option value="libx264" ${selectedSettings.codec === "libx264" ? "selected" : ""}>H.264</option>
          <option value="libx265" ${selectedSettings.codec === "libx265" ? "selected" : ""}>H.265 / HEVC</option>
          <option value="libvpx-vp9" ${selectedSettings.codec === "libvpx-vp9" ? "selected" : ""}>VP9</option>
          <option value="libaom-av1" ${selectedSettings.codec === "libaom-av1" ? "selected" : ""}>AV1</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Resolution</label>
        <select class="select" data-setting="resolution">
          <option value="original" ${selectedSettings.resolution === "original" ? "selected" : ""}>Original</option>
          <option value="3840x2160" ${selectedSettings.resolution === "3840x2160" ? "selected" : ""}>3840 × 2160</option>
          <option value="2560x1440" ${selectedSettings.resolution === "2560x1440" ? "selected" : ""}>2560 × 1440</option>
          <option value="1920x1080" ${selectedSettings.resolution === "1920x1080" ? "selected" : ""}>1920 × 1080</option>
          <option value="1280x720" ${selectedSettings.resolution === "1280x720" ? "selected" : ""}>1280 × 720</option>
          <option value="854x480" ${selectedSettings.resolution === "854x480" ? "selected" : ""}>854 × 480</option>
          <option value="640x360" ${selectedSettings.resolution === "640x360" ? "selected" : ""}>640 × 360</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Frame Rate</label>
        <select class="select" data-setting="fps">
          <option value="original" ${selectedSettings.fps === "original" ? "selected" : ""}>Original</option>
          <option value="24" ${selectedSettings.fps === "24" ? "selected" : ""}>24 FPS</option>
          <option value="25" ${selectedSettings.fps === "25" ? "selected" : ""}>25 FPS</option>
          <option value="30" ${selectedSettings.fps === "30" ? "selected" : ""}>30 FPS</option>
          <option value="50" ${selectedSettings.fps === "50" ? "selected" : ""}>50 FPS</option>
          <option value="60" ${selectedSettings.fps === "60" ? "selected" : ""}>60 FPS</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">CRF</label>
        <select class="select" data-setting="crf">
          <option value="18" ${selectedSettings.crf === "18" ? "selected" : ""}>18 - High quality</option>
          <option value="20" ${selectedSettings.crf === "20" ? "selected" : ""}>20 - Very good</option>
          <option value="23" ${selectedSettings.crf === "23" ? "selected" : ""}>23 - Balanced</option>
          <option value="26" ${selectedSettings.crf === "26" ? "selected" : ""}>26 - Smaller</option>
          <option value="28" ${selectedSettings.crf === "28" ? "selected" : ""}>28 - Small file</option>
          <option value="32" ${selectedSettings.crf === "32" ? "selected" : ""}>32 - Very small</option>
          <option value="36" ${selectedSettings.crf === "36" ? "selected" : ""}>36 - Extreme</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Audio</label>
        <select class="select" data-setting="audio">
          <option value="keep" ${selectedSettings.audio === "keep" ? "selected" : ""}>Keep</option>
          <option value="disable" ${selectedSettings.audio === "disable" ? "selected" : ""}>Disable</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Audio Bitrate</label>
        <select class="select" data-setting="audioBitrate">
          <option value="64k" ${selectedSettings.audioBitrate === "64k" ? "selected" : ""}>64 kbps</option>
          <option value="96k" ${selectedSettings.audioBitrate === "96k" ? "selected" : ""}>96 kbps</option>
          <option value="128k" ${selectedSettings.audioBitrate === "128k" ? "selected" : ""}>128 kbps</option>
          <option value="192k" ${selectedSettings.audioBitrate === "192k" ? "selected" : ""}>192 kbps</option>
          <option value="256k" ${selectedSettings.audioBitrate === "256k" ? "selected" : ""}>256 kbps</option>
        </select>
      </div>
    `
      : `
      <div class="form-group">
        <label class="form-label">Quality</label>
        <input class="input" type="number" min="1" max="100" value="${selectedSettings.quality ?? 75}" data-setting="quality" />
      </div>
      <div class="form-group">
        <label class="form-label">Output Format</label>
        <select class="select" data-setting="outputFormat">
          <option value="jpeg" ${selectedSettings.outputFormat === "jpeg" ? "selected" : ""}>JPEG</option>
          <option value="png" ${selectedSettings.outputFormat === "png" ? "selected" : ""}>PNG</option>
          <option value="webp" ${selectedSettings.outputFormat === "webp" ? "selected" : ""}>WebP</option>
          <option value="avif" ${selectedSettings.outputFormat === "avif" ? "selected" : ""}>AVIF</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Resize</label>
        <select class="select" data-setting="resize">
          <option value="original" ${selectedSettings.resize === "original" ? "selected" : ""}>Original</option>
          <option value="25%" ${selectedSettings.resize === "25%" ? "selected" : ""}>25%</option>
          <option value="50%" ${selectedSettings.resize === "50%" ? "selected" : ""}>50%</option>
          <option value="75%" ${selectedSettings.resize === "75%" ? "selected" : ""}>75%</option>
          <option value="custom" ${selectedSettings.resize === "custom" ? "selected" : ""}>Custom</option>
        </select>
      </div>
    `;

  settingsPanel.innerHTML = `
    <div class="settings-header">
      <div class="settings-title">Compression</div>
    </div>

    <div class="settings-section">
      <div class="settings-label">Preset</div>
      <div class="preset-grid">${presetMarkup}</div>
    </div>

    <hr class="divider" />

    <div class="settings-section">
      <div class="settings-label">${mediaType === "video" ? "Video Settings" : "Image Settings"}</div>
      ${mediaSpecificSettings}
    </div>
  `;

  settingsPanel.querySelectorAll('input[name="preset"]').forEach((radio) => {
    radio.addEventListener("change", (event) => setPreset(event.target.value));
  });

  settingsPanel.querySelectorAll("[data-setting]").forEach((field) => {
    field.addEventListener("change", (event) => {
      const key = event.target.dataset.setting;
      const value =
        event.target.type === "checkbox"
          ? event.target.checked
          : event.target.value;

      if (key === "outputFormat") {
        state.outputFormat = value;
        state.userChangedOutputFormat = true;
      }

      state.preset = "custom";
      state.settings[key] = value;
      renderSidebar();
    });
  });
}

function setSelectedFile(fileResult) {
  console.log(fileResult);
  if (!fileResult) return;

  const metadata = fileResult.metadata || {};
  state.selectedFile = fileResult;
  state.mediaType = fileResult.mediaType || metadata.mediaType || "image";
  state.preset = "balanced";

  const detectedFormat = detectFileFormat(fileResult.filePath, state.mediaType);
  state.outputFormat = detectedFormat;
  state.userChangedOutputFormat = false;

  const baseSettings = presetDefinitions[state.mediaType]?.balanced || {};
  state.settings = {
    ...baseSettings,
    outputFormat: state.outputFormat,
  };

  selectedFileName.textContent = fileResult.filePath.split(/[\\/]/).pop();
  selectedFileType.textContent = `${state.mediaType.toUpperCase()} · ${metadata.fileSize ? formatBytes(metadata.fileSize) : "Unknown size"}`;
  selectedFilePanel.classList.remove("hidden");

  if (currentView === "compress") {
    settingsRail?.classList.remove("hidden");
    appContainer?.classList.add("has-settings");
  }

  updateRailOutputDestination();
  renderSidebar();
}

function clearSelectedFile() {
  state.selectedFile = null;
  state.mediaType = null;
  state.outputFormat = null;
  state.userChangedOutputFormat = false;
  state.settings = {};
  mediaPickerInput.value = "";
  selectedFilePanel.classList.add("hidden");
  settingsRail?.classList.add("hidden");
  appContainer?.classList.remove("has-settings");
  settingsPanel.innerHTML = "";
  compressButton.disabled = true;
  updateRailOutputDestination();
}

closeSettingsBtn?.addEventListener("click", () => {
  clearSelectedFile();
});

selectFileButton.addEventListener("click", async () => {
  try {
    setMediaLoading(true, "Selecting media file...");
    const selected = await window.electronAPI.selectMedia();
    if (selected) {
      setMediaLoading(true, "Analyzing media file...");
      setSelectedFile(selected);
    }
  } catch (err) {
    console.error("Failed to select media:", err);
  } finally {
    setMediaLoading(false);
  }
});

mediaPickerInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  setMediaLoading(true, `Analyzing ${file.name}...`);
  try {
    const resolvedPath = window.electronAPI.getPathForFile
      ? window.electronAPI.getPathForFile(file)
      : file.path || file.name;

    const selected = await window.electronAPI.getMediaMetadata(resolvedPath);
    setSelectedFile({
      filePath: resolvedPath,
      mediaType:
        selected?.mediaType ||
        (file.type.startsWith("video") ? "video" : "image"),
      metadata: selected,
    });
  } catch (err) {
    console.error("Failed to read file metadata:", err);
  } finally {
    setMediaLoading(false);
  }
});

const dropzone = document.querySelector(".dropzone");
if (dropzone) {
  ["dragenter", "dragover"].forEach((eventName) => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove("dragover");
    });
  });

  dropzone.addEventListener("drop", async (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;

    setMediaLoading(true, `Analyzing ${file.name}...`);
    try {
      const resolvedPath = window.electronAPI.getPathForFile
        ? window.electronAPI.getPathForFile(file)
        : file.path || file.name;

      const selected = await window.electronAPI.getMediaMetadata(resolvedPath);
      setSelectedFile({
        filePath: resolvedPath,
        mediaType:
          selected?.mediaType ||
          (file.type.startsWith("video") ? "video" : "image"),
        metadata: selected,
      });
    } catch (err) {
      console.error("Failed to read dropped file metadata:", err);
    } finally {
      setMediaLoading(false);
    }
  });
}

compressButton.addEventListener("click", async () => {
  if (!state.selectedFile) return;

  compressButton.disabled = true;
  compressButton.textContent = "Compressing...";

  try {
    const customDir =
      appSettings.useCustomOutputDir && appSettings.customOutputDir
        ? appSettings.customOutputDir
        : null;

    const payload = {
      inputPath: state.selectedFile.filePath,
      mediaType: state.mediaType,
      settings: { ...currentSettings() },
      ...(customDir ? { outputDir: customDir } : {}),
    };
    console.log(payload);
    const job = await window.electronAPI.compressMedia(payload);
    state.activeJobId = job?.id || state.activeJobId;
    state.jobs = [job, ...state.jobs.filter((entry) => entry.id !== job?.id)];
    renderHistory();
  } catch (error) {
    const failedJob = {
      id: `local-${Date.now()}`,
      fileName: state.selectedFile.filePath.split(/[\\/]/).pop(),
      mediaType: state.mediaType,
      status: "failed",
      progress: 0,
      inputSize: state.selectedFile.metadata?.fileSize || 0,
      outputSize: null,
      error: error.message,
      outputPath: null,
    };
    state.jobs = [failedJob, ...state.jobs];
    renderHistory();
  } finally {
    compressButton.textContent = "Compress";
    compressButton.disabled = false;
  }
});

// Sidebar navigation event listeners
sidebarItems.forEach((item) => {
  item.addEventListener("click", () => {
    const targetNav = item.dataset.nav;
    if (targetNav) {
      switchView(targetNav);
    }
  });
});

// Settings page event listeners
toggleCustomOutput?.addEventListener("change", async (e) => {
  appSettings.useCustomOutputDir = Boolean(e.target.checked);
  renderAppSettingsUI();
  await saveAppSettings();
});

browseOutputDirBtn?.addEventListener("click", async () => {
  try {
    const selectedDir = await window.electronAPI.selectOutputDirectory();
    if (selectedDir) {
      appSettings.customOutputDir = selectedDir;
      renderAppSettingsUI();
      await saveAppSettings();
    }
  } catch (err) {
    console.error("Failed to select output directory:", err);
  }
});

openOutputDirBtn?.addEventListener("click", () => {
  if (appSettings.customOutputDir) {
    window.electronAPI.openFolder(appSettings.customOutputDir);
  }
});

openSettingsFileBtn?.addEventListener("click", async () => {
  try {
    if (window.electronAPI?.openSettingsFile) {
      await window.electronAPI.openSettingsFile();
    }
  } catch (err) {
    console.error("Failed to open settings file:", err);
  }
});

window.electronAPI.onCompressionJobCreated((job) => {
  state.jobs = [job, ...state.jobs.filter((entry) => entry.id !== job.id)];
  renderHistory();
});

window.electronAPI.onCompressionUpdate((job) => {
  state.jobs = [job, ...state.jobs.filter((entry) => entry.id !== job.id)];
  renderHistory();
});

renderEmptyHistory();
settingsPanel.innerHTML = "";
settingsRail?.classList.add("hidden");
appContainer?.classList.remove("has-settings");
loadAppSettings();
switchView("compress");
