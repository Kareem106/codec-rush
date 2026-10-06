import fs from "node:fs";
import path from "node:path";
import { parseXml, serializeToXml } from "./src/main/settingsManager.js";

console.log("=== Testing XML Parser and Serializer ===");

// 1. Basic roundtrip
const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<Settings>
  <Output>
    <UseCustomOutputDir>true</UseCustomOutputDir>
    <CustomOutputDir>C:\\Users\\Kareem\\Videos &amp; Movies &lt;2026&gt;</CustomOutputDir>
  </Output>
  <General>
    <Theme>dark</Theme>
    <Notifications>true</Notifications>
    <MaxThreads>4</MaxThreads>
  </General>
</Settings>`;

const parsed = parseXml(sampleXml);
console.log("Parsed result:", parsed);

if (
  parsed.Output.UseCustomOutputDir === true &&
  parsed.Output.CustomOutputDir === "C:\\Users\\Kareem\\Videos & Movies <2026>" &&
  parsed.General.Theme === "dark" &&
  parsed.General.Notifications === true &&
  parsed.General.MaxThreads === 4
) {
  console.log("PASS: Basic parsing & type conversions");
} else {
  console.error("FAIL: Basic parsing", parsed);
  process.exit(1);
}

// 2. Future settings preservation on update
function deepMerge(target, source) {
  const output = { ...target };
  for (const key of Object.keys(source)) {
    const sourceVal = source[key];
    if (sourceVal && typeof sourceVal === "object" && !Array.isArray(sourceVal)) {
      output[key] = deepMerge(output[key] || {}, sourceVal);
    } else {
      output[key] = sourceVal;
    }
  }
  return output;
}

const update = {
  Output: {
    CustomOutputDir: "D:\\NewOutputFolder",
  },
};

const merged = deepMerge(parsed, update);
const serialized = serializeToXml(merged);
console.log("\nSerialized XML after update:\n", serialized);

const reParsed = parseXml(serialized);
if (
  reParsed.Output.UseCustomOutputDir === true &&
  reParsed.Output.CustomOutputDir === "D:\\NewOutputFolder" &&
  reParsed.General.Theme === "dark" &&
  reParsed.General.Notifications === true &&
  reParsed.General.MaxThreads === 4
) {
  console.log("PASS: Preserved future settings tags when updating output settings");
} else {
  console.error("FAIL: Future settings preservation", reParsed);
  process.exit(1);
}

// 3. Test empty output directory
const emptyUpdate = {
  Output: {
    UseCustomOutputDir: false,
    CustomOutputDir: "",
  },
};
const emptyMerged = deepMerge(reParsed, emptyUpdate);
const emptySerialized = serializeToXml(emptyMerged);
console.log("\nSerialized XML with empty values:\n", emptySerialized);
const emptyReParsed = parseXml(emptySerialized);
if (
  emptyReParsed.Output.UseCustomOutputDir === false &&
  emptyReParsed.Output.CustomOutputDir === ""
) {
  console.log("PASS: Empty tag correctly preserved");
} else {
  console.error("FAIL: Empty tag preservation", emptyReParsed);
  process.exit(1);
}

console.log("\nAll unit tests passed successfully!");
