export const PRESET_DEFINITIONS = {
  image: {
    light: {
      quality: 60,
      outputFormat: "webp",
      resize: "50%",
      preserveMetadata: false,
      custom: false,
    },

    balanced: {
      quality: 75,
      outputFormat: "webp",
      resize: "75%",
      preserveMetadata: false,
      custom: false,
    },

    quality: {
      quality: 85,
      outputFormat: "webp",
      resize: "original",
      preserveMetadata: false,
      custom: false,
    },

    custom: {
      quality: 75,
      outputFormat: "webp",
      resize: "original",
      preserveMetadata: false,
      custom: true,
    },
  },

  video: {
    light: {
      codec: "libx264",

      // Quality-based encoding
      crf: 28,
      encoderPreset: "fast",

      resolution: "854x480",
      fps: "30",

      // null means don't force bitrate
      bitrate: "original",

      audio: "keep",
      audioBitrate: "96k",

      custom: false,
    },

    balanced: {
      codec: "libx264",

      crf: 23,
      encoderPreset: "medium",

      resolution: "1280x720",
      fps: "30",

      bitrate: "original",

      audio: "keep",
      audioBitrate: "128k",

      custom: false,
    },

    quality: {
      codec: "libx264",

      crf: 20,
      encoderPreset: "slow",

      // Don't force the source to 1080p.
      // "original" preserves the input resolution.
      resolution: "original",
      fps: "original",

      bitrate: "original",

      audio: "keep",
      audioBitrate: "160k",

      custom: false,
    },

    custom: {
      codec: "libx264",

      crf: 23,
      encoderPreset: "medium",

      resolution: "original",
      fps: "original",

      // Custom users can choose bitrate if desired.
      bitrate: "original",

      audio: "keep",
      audioBitrate: "128k",

      custom: true,
    },
  },
};

export function getPreset(mediaType, presetName = "balanced") {
  const typePresets = PRESET_DEFINITIONS[mediaType] || PRESET_DEFINITIONS.image;

  const preset = typePresets[presetName] || typePresets.balanced;

  return JSON.parse(JSON.stringify(preset));
}
