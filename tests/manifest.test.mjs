import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile, stat } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const manifestPath = path.join(root, "manifest", "audio-manifest.json");

test("audio manifest contains complete, separate SET_108 and SET_75 sequences", async () => {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  for (const [setName, expected] of [["SET_108", 108], ["SET_75", 75]]) {
    const items = manifest.sets[setName];
    assert.equal(items.length, expected);
    assert.deepEqual(items.map((item) => item.number), Array.from({ length: expected }, (_, index) => index + 1));
    assert.equal(new Set(items.map((item) => item.number)).size, expected);
    for (const item of items) {
      assert.equal(item.set, setName);
      assert.match(item.itemNumber, /^\d{3}$/);
      assert.ok(!path.isAbsolute(item.audio));
      await access(path.join(root, ...item.audio.split("/")));
      assert.ok((await stat(path.join(root, ...item.audio.split("/")))).size > 0);
    }
  }
});

test("non-audio checklist files are not included", async () => {
  const raw = await readFile(manifestPath, "utf8");
  assert.equal(raw.includes("處理核對清單"), false);
});
