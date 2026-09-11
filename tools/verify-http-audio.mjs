import { readFile } from "node:fs/promises";
import { request } from "node:http";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const baseUrl = process.argv[2] || "http://127.0.0.1:4173/";
const manifest = JSON.parse(await readFile(path.join(root, "manifest", "audio-manifest.json"), "utf8"));
const items = [...manifest.sets.SET_108, ...manifest.sets.SET_75];

function verifyOne(item) {
  return new Promise((resolve) => {
    const url = new URL(item.audio, baseUrl);
    const req = request(url, { headers: { Range: "bytes=0-0" } }, (response) => {
      response.resume();
      resolve({ item, status: response.statusCode, ok: response.statusCode === 206 || response.statusCode === 200 });
    });
    req.on("error", () => resolve({ item, status: 0, ok: false }));
    req.end();
  });
}

const failures = [];
for (let start = 0; start < items.length; start += 12) {
  const results = await Promise.all(items.slice(start, start + 12).map(verifyOne));
  failures.push(...results.filter((result) => !result.ok));
}

console.log(JSON.stringify({ checked: items.length, failures: failures.map(({ item, status }) => ({ audio: item.audio, status })) }, null, 2));
if (failures.length) process.exitCode = 1;
