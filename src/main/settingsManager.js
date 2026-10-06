import electron from "electron";

const { app, shell } = electron || {};
import fs from "node:fs";
import path from "node:path";

export const DEFAULT_SETTINGS = {
  Output: {
    UseCustomOutputDir: false,
    CustomOutputDir: "",
  },
};

let cachedSettings = null;

function escapeXml(unsafe) {
  return String(unsafe).replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case "'":
        return "&apos;";
      case '"':
        return "&quot;";
      default:
        return c;
    }
  });
}

function unescapeXml(safe) {
  return String(safe)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function parseValue(val) {
  const trimmed = val.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (trimmed !== "" && !isNaN(trimmed) && !/^\s+$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!isNaN(num)) return num;
  }
  return unescapeXml(trimmed);
}

export function parseXml(xmlString) {
  let clean = xmlString
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  clean = clean.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_m, c) => escapeXml(c));

  const tokenRegex =
    /<(\/)?([a-zA-Z0-9_\-:]+)((?:\s+[^>]*?)?)(\/)?>|([^<]+)/g;

  const root = {};
  const stack = [{ name: "__root__", obj: root, hasChildren: false }];

  let match;
  while ((match = tokenRegex.exec(clean)) !== null) {
    const isClosing = Boolean(match[1]);
    const tagName = match[2];
    const isSelfClosing = Boolean(match[4]);
    const textContent = match[5];

    if (textContent !== undefined) {
      const top = stack[stack.length - 1];
      if (top) {
        top.text = (top.text || "") + textContent;
      }
    } else if (isClosing) {
      if (stack.length > 1) {
        const popped = stack.pop();
        const parent = stack[stack.length - 1];
        let val;
        if (popped.hasChildren) {
          val = popped.obj;
        } else if (popped.text !== undefined) {
          val = parseValue(popped.text);
        } else {
          val = "";
        }
        parent.obj[popped.name] = val;
        parent.hasChildren = true;
      }
    } else if (isSelfClosing) {
      const top = stack[stack.length - 1];
      top.obj[tagName] = "";
      top.hasChildren = true;
    } else {
      const newNode = { name: tagName, obj: {}, hasChildren: false };
      stack.push(newNode);
    }
  }

  const rootKeys = Object.keys(root);
  if (rootKeys.length === 1 && typeof root[rootKeys[0]] === "object") {
    return root[rootKeys[0]];
  }
  return root;
}

export function serializeToXml(obj, rootName = "Settings", indent = "  ") {
  function serializeNode(key, value, level) {
    const spaces = indent.repeat(level);
    if (value === null || value === undefined || value === "") {
      return `${spaces}<${key}></${key}>\n`;
    }
    if (typeof value === "object" && !Array.isArray(value)) {
      let inner = "";
      for (const [k, v] of Object.entries(value)) {
        inner += serializeNode(k, v, level + 1);
      }
      return `${spaces}<${key}>\n${inner}${spaces}</${key}>\n`;
    }
    const safeVal = typeof value === "string" ? escapeXml(value) : String(value);
    return `${spaces}<${key}>${safeVal}</${key}>\n`;
  }

  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<${rootName}>\n`;
  for (const [k, v] of Object.entries(obj)) {
    xml += serializeNode(k, v, 1);
  }
  xml += `</${rootName}>\n`;
  return xml;
}

function deepMerge(target, source) {
  const output = { ...target };
  for (const key of Object.keys(source)) {
    const sourceVal = source[key];
    if (
      sourceVal &&
      typeof sourceVal === "object" &&
      !Array.isArray(sourceVal)
    ) {
      output[key] = deepMerge(output[key] || {}, sourceVal);
    } else {
      output[key] = sourceVal;
    }
  }
  return output;
}

export function getSettingsFilePath() {
  const localPath = path.join(app.getAppPath(), "settings.xml");

  // In development mode, always prefer the project root settings.xml
  if (!app.isPackaged) {
    return localPath;
  }

  // In packaged mode, if a local settings.xml exists next to the app, use it
  if (fs.existsSync(localPath)) {
    try {
      fs.accessSync(localPath, fs.constants.W_OK);
      return localPath;
    } catch {
      // Not writable, fall through to userData
    }
  }

  return path.join(app.getPath("userData"), "settings.xml");
}

export function loadSettings() {
  const filePath = getSettingsFilePath();
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, "utf-8");
      if (content.trim()) {
        const parsed = parseXml(content);
        cachedSettings = deepMerge(DEFAULT_SETTINGS, parsed);
        return cachedSettings;
      }
    }
  } catch (err) {
    console.error(`Failed to read settings from ${filePath}:`, err);
  }

  cachedSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  saveSettings(cachedSettings);
  return cachedSettings;
}

export function getSettings() {
  if (!cachedSettings) {
    return loadSettings();
  }
  return cachedSettings;
}

export function saveSettings(updates = {}) {
  const current = getSettings();
  const merged = deepMerge(current, updates);
  cachedSettings = merged;

  const filePath = getSettingsFilePath();
  const dir = path.dirname(filePath);

  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const xml = serializeToXml(merged);
    fs.writeFileSync(filePath, xml, "utf-8");
    return merged;
  } catch (err) {
    console.error(`Failed to save settings to ${filePath}:`, err);
    throw err;
  }
}

export async function openSettingsFile() {
  const filePath = getSettingsFilePath();
  if (!fs.existsSync(filePath)) {
    saveSettings(DEFAULT_SETTINGS);
  }
  const result = await shell.openPath(filePath);
  return result === "";
}
