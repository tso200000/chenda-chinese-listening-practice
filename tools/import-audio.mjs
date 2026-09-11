import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const projectRoot = path.resolve(import.meta.dirname, "..");
const sourceSets = {
  SET_108: {
    expected: 108,
    source: "C:\\Users\\user\\Downloads\\育仁資料\\05_教育訓練與宣導\\英文錄音檔\\01-108_中文三遍_間隔2秒_最新版",
    destination: path.join(projectRoot, "assets", "audio", "set108"),
  },
  SET_75: {
    expected: 75,
    source: "C:\\Users\\user\\Downloads\\育仁資料\\05_教育訓練與宣導\\英文錄音檔\\01-75_中文三遍_間隔2秒_正式版",
    destination: path.join(projectRoot, "assets", "audio", "set75"),
  },
};

async function sha256(filePath) {
  const bytes = await readFile(filePath);
  return createHash("sha256").update(bytes).digest("hex");
}

async function listMp3(folder) {
  const { readdir } = await import("node:fs/promises");
  const entries = await readdir(folder, { withFileTypes: true });
  return entries.filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".mp3")).map((entry) => entry.name);
}

function validateNumbering(names, expected, setName) {
  const byNumber = new Map();
  for (const name of names) {
    const match = /^(\d{3})_/.exec(name);
    if (!match) throw new Error(`${setName}: filename has no three-digit prefix: ${name}`);
    const number = Number(match[1]);
    if (byNumber.has(number)) throw new Error(`${setName}: duplicate number ${match[1]}`);
    byNumber.set(number, name);
  }
  const missing = [];
  for (let number = 1; number <= expected; number += 1) {
    if (!byNumber.has(number)) missing.push(String(number).padStart(3, "0"));
  }
  if (names.length !== expected || missing.length) {
    throw new Error(`${setName}: expected ${expected}, found ${names.length}; missing ${missing.join(", ") || "none"}`);
  }
  return [...byNumber.entries()].sort(([a], [b]) => a - b);
}

const manifest = { sets: {} };
const report = { sets: {}, totalBytes: 0, largestFile: null, sourceFilesUnchanged: true };

for (const [setName, config] of Object.entries(sourceSets)) {
  const numberedFiles = validateNumbering(await listMp3(config.source), config.expected, setName);
  await mkdir(config.destination, { recursive: true });
  const sourceBefore = new Map();
  const items = [];
  let setBytes = 0;

  for (const [number, fileName] of numberedFiles) {
    const sourcePath = path.join(config.source, fileName);
    const destinationPath = path.join(config.destination, fileName);
    const sourceInfo = await stat(sourcePath);
    const sourceHash = await sha256(sourcePath);
    sourceBefore.set(fileName, { hash: sourceHash, size: sourceInfo.size, mtimeMs: sourceInfo.mtimeMs });

    try {
      const destinationInfo = await stat(destinationPath);
      const destinationHash = await sha256(destinationPath);
      if (destinationInfo.size !== sourceInfo.size || destinationHash !== sourceHash) {
        throw new Error(`${setName}: existing destination differs from source: ${fileName}`);
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await copyFile(sourcePath, destinationPath);
    }

    const destinationHash = await sha256(destinationPath);
    if (destinationHash !== sourceHash) throw new Error(`${setName}: copy hash mismatch: ${fileName}`);

    setBytes += sourceInfo.size;
    if (!report.largestFile || sourceInfo.size > report.largestFile.bytes) {
      report.largestFile = { set: setName, fileName, bytes: sourceInfo.size };
    }
    items.push({
      set: setName,
      number,
      itemNumber: String(number).padStart(3, "0"),
      audio: path.posix.join("assets", "audio", setName === "SET_108" ? "set108" : "set75", fileName),
    });
  }

  for (const [fileName, before] of sourceBefore) {
    const sourcePath = path.join(config.source, fileName);
    const afterInfo = await stat(sourcePath);
    const afterHash = await sha256(sourcePath);
    if (afterHash !== before.hash || afterInfo.size !== before.size || afterInfo.mtimeMs !== before.mtimeMs) {
      report.sourceFilesUnchanged = false;
      throw new Error(`${setName}: source changed during import: ${fileName}`);
    }
  }

  manifest.sets[setName] = items;
  report.sets[setName] = { count: items.length, totalBytes: setBytes, missing: [], duplicates: [] };
  report.totalBytes += setBytes;
}

await mkdir(path.join(projectRoot, "manifest"), { recursive: true });
await mkdir(path.join(projectRoot, "evidence"), { recursive: true });
await writeFile(path.join(projectRoot, "manifest", "audio-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
await writeFile(path.join(projectRoot, "evidence", "audio-import-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");

console.log(JSON.stringify(report, null, 2));
