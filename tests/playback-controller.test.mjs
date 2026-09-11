import test from "node:test";
import assert from "node:assert/strict";
import { PlaybackController } from "../src/playback-controller.js";

class FakeAudio {
  constructor(source, deferred = false) {
    this.src = source;
    this.deferred = deferred;
    this.paused = true;
    this.onended = null;
    this.onerror = null;
    this.playCalls = 0;
  }

  play() {
    this.playCalls += 1;
    this.paused = false;
    if (!this.deferred) return Promise.resolve();
    return new Promise((resolve) => { this.resolvePlay = resolve; });
  }

  pause() { this.paused = true; }
  removeAttribute(name) { if (name === "src") this.src = ""; }
  load() {}
  finish() { this.onended?.(); }
}

const items = [
  { audio: "assets/audio/set108/001_one.mp3" },
  { audio: "assets/audio/set108/002_two.mp3" },
  { audio: "assets/audio/set108/003_three.mp3" },
];

function makeItems(count, set = "set108") {
  return Array.from({ length: count }, (_, index) => ({
    audio: `assets/audio/${set}/${String(index + 1).padStart(3, "0")}_item.mp3`,
  }));
}

function setup({ deferred = false, list = items, random = Math.random } = {}) {
  const audios = [];
  const controller = new PlaybackController({
    createAudio: (source) => {
      const audio = new FakeAudio(source, deferred);
      audios.push(audio);
      return audio;
    },
    random,
  });
  controller.loadItems(list);
  return { controller, audios };
}

test("Play, Pause, Resume, and Replay preserve one active audio", async () => {
  const { controller, audios } = setup();
  await controller.togglePlay();
  assert.equal(controller.snapshot.playbackState, "playing");
  await controller.togglePlay();
  assert.equal(controller.snapshot.playbackState, "paused");
  await controller.togglePlay();
  assert.equal(controller.snapshot.playbackState, "playing");
  await controller.replay();
  assert.equal(audios.length, 2);
  assert.equal(audios[0].paused, true);
  assert.equal(audios[0].src, "");
  assert.equal(controller.activeAudio, audios[1]);
});

test("Previous and Next stop and detach the old audio", async () => {
  const { controller, audios } = setup();
  await controller.togglePlay();
  controller.next();
  assert.equal(controller.snapshot.index, 1);
  assert.equal(controller.snapshot.playbackState, "idle");
  assert.equal(audios[0].onended, null);
  assert.equal(audios[0].src, "");
  controller.previous();
  assert.equal(controller.snapshot.index, 0);
});

test("Manual mode stays on the current item after natural completion", async () => {
  const { controller, audios } = setup();
  await controller.togglePlay();
  audios[0].finish();
  assert.equal(controller.snapshot.index, 0);
  assert.equal(controller.snapshot.playbackState, "idle");
});

test("Continuous mode advances and stops safely after the last item", async () => {
  const { controller, audios } = setup();
  controller.setMode("continuous");
  await controller.togglePlay();
  audios[0].finish();
  await Promise.resolve();
  assert.equal(controller.snapshot.index, 1);
  audios[1].finish();
  await Promise.resolve();
  assert.equal(controller.snapshot.index, 2);
  audios[2].finish();
  assert.equal(controller.snapshot.index, 2);
  assert.equal(controller.snapshot.playbackState, "idle");
});

test("A stale play promise cannot revive audio after rapid Next", async () => {
  const { controller, audios } = setup({ deferred: true });
  const pending = controller.togglePlay();
  controller.next();
  audios[0].resolvePlay();
  await pending;
  assert.equal(controller.snapshot.index, 1);
  assert.equal(controller.snapshot.playbackState, "idle");
  assert.equal(audios[0].paused, true);
});

test("Rapid Play during loading still leaves only the newest audio effective", async () => {
  const { controller, audios } = setup({ deferred: true });
  const first = controller.togglePlay();
  const second = controller.togglePlay();
  assert.equal(audios.length, 2);
  assert.equal(audios[0].paused, true);
  assert.equal(audios[0].onended, null);
  audios[0].resolvePlay();
  audios[1].resolvePlay();
  await Promise.all([first, second]);
  assert.equal(controller.activeAudio, audios[1]);
  assert.equal(controller.snapshot.playbackState, "playing");
});

test("Mode changes do not resume paused audio", async () => {
  const { controller, audios } = setup();
  await controller.togglePlay();
  await controller.togglePlay();
  controller.setMode("continuous");
  assert.equal(controller.snapshot.playbackState, "paused");
  assert.equal(audios[0].paused, true);
  assert.equal(audios[0].playCalls, 1);
});

test("Pause followed by Next clears the paused instance", async () => {
  const { controller, audios } = setup();
  await controller.togglePlay();
  await controller.togglePlay();
  controller.next();
  assert.equal(controller.snapshot.index, 1);
  assert.equal(controller.snapshot.playbackState, "idle");
  assert.equal(audios[0].src, "");
});

test("Loading another set resets item, mode, and playback state", async () => {
  const { controller, audios } = setup();
  controller.setMode("continuous");
  await controller.togglePlay();
  controller.next();
  controller.loadItems([{ audio: "assets/audio/set75/001_one.mp3" }]);
  assert.equal(controller.snapshot.index, 0);
  assert.equal(controller.snapshot.mode, "manual");
  assert.equal(controller.snapshot.playbackState, "idle");
  assert.equal(audios[0].src, "");
});

test("Clear implements End Learning without retaining state", async () => {
  const { controller, audios } = setup();
  await controller.togglePlay();
  controller.clear();
  assert.equal(controller.snapshot.items.length, 0);
  assert.equal(controller.snapshot.index, 0);
  assert.equal(controller.snapshot.playbackState, "idle");
  assert.equal(audios[0].src, "");
});

test("Random mode creates one complete permutation without duplicates", () => {
  const list = makeItems(12);
  const { controller } = setup({ list, random: () => 0.37 });
  controller.setMode("random");
  const state = controller.snapshot;
  assert.equal(state.mode, "random");
  assert.equal(state.randomOrder.length, 12);
  assert.equal(new Set(state.randomOrder).size, 12);
  assert.deepEqual([...state.randomOrder].sort((a, b) => a - b), [...Array(12).keys()]);
  assert.equal(state.index, state.randomOrder[0]);
  assert.equal(state.randomPosition, 0);
});

test("Random mode naturally plays at least 10 unique items", async () => {
  const { controller, audios } = setup({ list: makeItems(12), random: () => 0.21 });
  controller.setMode("random");
  await controller.togglePlay();

  const played = [controller.snapshot.index];
  for (let count = 1; count < 10; count += 1) {
    audios.at(-1).finish();
    await Promise.resolve();
    played.push(controller.snapshot.index);
  }

  assert.equal(played.length, 10);
  assert.equal(new Set(played).size, 10);
  assert.equal(controller.snapshot.playbackState, "playing");
});

test("Random Next and Previous follow the generated history while Replay preserves it", async () => {
  const { controller, audios } = setup({ list: makeItems(8), random: () => 0.42 });
  controller.setMode("random");
  const order = controller.snapshot.randomOrder;

  await controller.togglePlay();
  controller.next();
  assert.equal(controller.snapshot.index, order[1]);
  controller.next();
  assert.equal(controller.snapshot.index, order[2]);
  controller.previous();
  assert.equal(controller.snapshot.index, order[1]);

  await controller.replay();
  assert.equal(controller.snapshot.index, order[1]);
  assert.equal(controller.snapshot.randomPosition, 1);
  assert.deepEqual(controller.snapshot.randomOrder, order);
  assert.equal(controller.activeAudio, audios.at(-1));
});

test("Random mode keeps existing Pause and Resume behavior", async () => {
  const { controller, audios } = setup({ list: makeItems(6), random: () => 0.18 });
  controller.setMode("random");
  await controller.togglePlay();
  await controller.togglePlay();
  assert.equal(controller.snapshot.playbackState, "paused");
  await controller.togglePlay();
  assert.equal(controller.snapshot.playbackState, "playing");
  assert.equal(audios[0].playCalls, 2);
});

test("Leaving Random clears its order and entering it builds a fresh round", () => {
  let randomCalls = 0;
  const { controller } = setup({
    list: makeItems(7),
    random: () => {
      randomCalls += 1;
      return randomCalls % 2 === 0 ? 0.8 : 0.1;
    },
  });

  controller.setMode("random");
  const callsAfterFirstRound = randomCalls;
  controller.setMode("manual");
  assert.deepEqual(controller.snapshot.randomOrder, []);
  assert.equal(controller.snapshot.randomPosition, -1);

  controller.setMode("random");
  assert.ok(randomCalls > callsAfterFirstRound);
  assert.equal(controller.snapshot.randomOrder.length, 7);
  controller.setMode("continuous");
  assert.deepEqual(controller.snapshot.randomOrder, []);
});

test("Loading a different set during Random creates an order for only the new set", () => {
  const { controller } = setup({ list: makeItems(9), random: () => 0.33 });
  controller.setMode("random");
  controller.loadItems(makeItems(5, "set75"));
  assert.equal(controller.snapshot.mode, "random");
  assert.equal(controller.snapshot.items.length, 5);
  assert.equal(controller.snapshot.randomOrder.length, 5);
  assert.deepEqual([...controller.snapshot.randomOrder].sort((a, b) => a - b), [0, 1, 2, 3, 4]);
});

test("Random round stops after its final item without reshuffling", async () => {
  const { controller, audios } = setup({ list: makeItems(4), random: () => 0.55 });
  controller.setMode("random");
  const order = controller.snapshot.randomOrder;
  await controller.togglePlay();

  for (let count = 1; count < order.length; count += 1) {
    audios.at(-1).finish();
    await Promise.resolve();
  }
  audios.at(-1).finish();

  assert.equal(controller.snapshot.randomPosition, order.length - 1);
  assert.equal(controller.snapshot.index, order.at(-1));
  assert.equal(controller.snapshot.playbackState, "idle");
  assert.deepEqual(controller.snapshot.randomOrder, order);
  assert.equal(audios.length, order.length);
});

test("A stale Random play promise cannot revive audio after rapid navigation", async () => {
  const { controller, audios } = setup({
    deferred: true,
    list: makeItems(6),
    random: () => 0.24,
  });
  controller.setMode("random");
  const order = controller.snapshot.randomOrder;
  const pending = controller.togglePlay();
  controller.next();
  controller.previous();
  controller.next();
  audios[0].resolvePlay();
  await pending;

  assert.equal(controller.snapshot.index, order[1]);
  assert.equal(controller.snapshot.randomPosition, 1);
  assert.equal(controller.snapshot.playbackState, "idle");
  assert.equal(audios[0].paused, true);
  assert.equal(audios[0].onended, null);
});

test("End Learning clears the active Random round", () => {
  const { controller } = setup({ list: makeItems(6), random: () => 0.66 });
  controller.setMode("random");
  controller.next();
  controller.clear();
  assert.equal(controller.snapshot.mode, "manual");
  assert.deepEqual(controller.snapshot.randomOrder, []);
  assert.equal(controller.snapshot.randomPosition, -1);
  assert.equal(controller.snapshot.items.length, 0);
});
