import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const iconsDir = path.join(__dirname, "..", "icons");
const outputFile = path.join(iconsDir, "icon.ico");

const iconSpecs = [
  { file: "icon_16.png", width: 16, height: 16 },
  { file: "icon_32.png", width: 32, height: 32 },
  { file: "icon_48.png", width: 48, height: 48 },
  { file: "icon_64.png", width: 64, height: 64 },
  { file: "icon_128.png", width: 128, height: 128 },
  { file: "icon_256.png", width: 256, height: 256 },
];

const images = [];

for (const spec of iconSpecs) {
  const filePath = path.join(iconsDir, spec.file);
  if (fs.existsSync(filePath)) {
    const data = fs.readFileSync(filePath);
    images.push({
      width: spec.width,
      height: spec.height,
      data,
    });
  } else {
    console.warn(`Warning: ${spec.file} not found.`);
  }
}

if (images.length === 0) {
  console.error("No icons found to generate ICO.");
  process.exit(1);
}

const numImages = images.length;
const headerSize = 6;
const dirEntrySize = 16;
let currentOffset = headerSize + numImages * dirEntrySize;

const header = Buffer.alloc(headerSize);
header.writeUInt16LE(0, 0); // Reserved
header.writeUInt16LE(1, 2); // Type 1 = ICO
header.writeUInt16LE(numImages, 4);

const entries = [];
const imageBuffers = [];

for (const img of images) {
  const entry = Buffer.alloc(dirEntrySize);
  entry.writeUInt8(img.width === 256 ? 0 : img.width, 0);
  entry.writeUInt8(img.height === 256 ? 0 : img.height, 1);
  entry.writeUInt8(0, 2); // Color palette
  entry.writeUInt8(0, 3); // Reserved
  entry.writeUInt16LE(1, 4); // Color planes
  entry.writeUInt16LE(32, 6); // Bits per pixel
  entry.writeUInt32LE(img.data.length, 8); // Size
  entry.writeUInt32LE(currentOffset, 12); // Offset

  entries.push(entry);
  imageBuffers.push(img.data);
  currentOffset += img.data.length;
}

const icoBuffer = Buffer.concat([header, ...entries, ...imageBuffers]);
fs.writeFileSync(outputFile, icoBuffer);
console.log(`Successfully generated ${outputFile} (${icoBuffer.length} bytes, ${numImages} sizes).`);
