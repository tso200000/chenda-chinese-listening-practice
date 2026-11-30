import { PlaybackController } from "./src/playback-controller.js";

const selectionScreen = document.querySelector("#set-selection");
const playerScreen = document.querySelector("#player");
const setOptions = document.querySelector("#set-options");
const setTitle = document.querySelector("#set-title");
const progressBar = document.querySelector("#progress-bar");
const progressText = document.querySelector("#progress-text");
const continuousMode = document.querySelector("#continuous-mode");
const manualMode = document.querySelector("#manual-mode");
const randomMode = document.querySelector("#random-mode");
const playButton = document.querySelector("#play-button");
const playIcon = document.querySelector("#play-icon");
const pauseIcon = document.querySelector("#pause-icon");
const playLabel = document.querySelector("#play-label");
const modeStatus = document.querySelector("#mode-status");
const previousButton = document.querySelector("#previous-button");
const replayButton = document.querySelector("#replay-button");
const nextButton = document.querySelector("#next-button");
const endButton = document.querySelector("#end-button");
const audioMessage = document.querySelector("#audio-message");

let manifest;
let currentSetKey = null;

const controller = new PlaybackController({
  createAudio: (source) => new Audio(source),
  onChange: renderPlayer,
  onError: () => {
    audioMessage.innerHTML = '<span class="zh">音檔無法播放，請重新嘗試。</span><span class="en">Audio could not be played. Please try again.</span>';
  },
});

function bilingual(zh, en) {
  return `<span class="zh">${zh}</span><span class="en">${en}</span>`;
}

function setMetadata(key) {
  return key === "SET_108"
    ? { zh: "簡單單字（舊練習集）｜132 項", en: "Simple Words (Previous Practice Set)｜132 Items" }
    : { zh: "習慣對話（下階段）｜尚未開放", en: "Everyday Conversations (Next Stage)｜Not Yet Available" };
}

function renderSetOptions() {
  setOptions.innerHTML = "";
  for (const key of ["SET_108", "SET_75"]) {
    const meta = setMetadata(key);
    const button = document.createElement("button");
    button.className = "set-button";
    button.type = "button";
    button.dataset.set = key;
    button.disabled = key !== "SET_108";
    button.innerHTML = `<span>${bilingual(meta.zh, meta.en)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>`;
    button.addEventListener("click", () => selectSet(key));
    setOptions.append(button);
  }
}

function selectSet(key) {
  if (key !== "SET_108") return;
  controller.clear();
  currentSetKey = key;
  audioMessage.textContent = "";
  controller.loadItems(manifest.sets[key]);
  selectionScreen.hidden = true;
  playerScreen.hidden = false;
  window.scrollTo({ top: 0, behavior: "instant" });
}

function renderPlayer(state) {
  if (!currentSetKey || !state.items.length) return;
  const meta = setMetadata(currentSetKey);
  const total = state.items.length;
  const current = state.index + 1;

  setTitle.innerHTML = bilingual(meta.zh, meta.en);
  progressText.innerHTML = bilingual(`練習 ${current} / ${total}`, `Practice ${current} / ${total}`);
  progressBar.style.width = `${(current / total) * 100}%`;

  continuousMode.setAttribute("aria-pressed", String(state.mode === "continuous"));
  manualMode.setAttribute("aria-pressed", String(state.mode === "manual"));
  randomMode.setAttribute("aria-pressed", String(state.mode === "random"));
  modeStatus.innerHTML = state.mode === "random"
    ? bilingual("隨機播放模式", "Random Mode")
    : state.mode === "continuous"
      ? bilingual("連續播放模式", "Continuous Mode")
      : bilingual("手動播放模式", "Manual Mode");

  const isPlaying = state.playbackState === "playing" || state.playbackState === "loading";
  const isPaused = state.playbackState === "paused";
  playIcon.hidden = isPlaying;
  pauseIcon.hidden = !isPlaying;
  if (isPlaying) {
    playLabel.innerHTML = bilingual("暫停", "Pause");
    playButton.setAttribute("aria-label", "暫停 Pause");
  } else if (isPaused) {
    playLabel.innerHTML = bilingual("繼續", "Resume");
    playButton.setAttribute("aria-label", "繼續 Resume");
  } else {
    playLabel.innerHTML = bilingual("播放", "Play");
    playButton.setAttribute("aria-label", "播放 Play");
  }

  previousButton.disabled = state.mode === "random"
    ? state.randomPosition <= 0
    : state.index === 0;
  nextButton.disabled = state.mode === "random"
    ? state.randomPosition >= state.randomOrder.length - 1
    : state.index === total - 1;
}

function endLearning() {
  controller.clear();
  currentSetKey = null;
  playerScreen.hidden = true;
  selectionScreen.hidden = false;
  audioMessage.textContent = "";
  document.querySelector(".set-button")?.focus();
  window.scrollTo({ top: 0, behavior: "instant" });
}

continuousMode.addEventListener("click", () => controller.setMode("continuous"));
manualMode.addEventListener("click", () => controller.setMode("manual"));
randomMode.addEventListener("click", () => controller.setMode("random"));
playButton.addEventListener("click", () => {
  audioMessage.textContent = "";
  void controller.togglePlay();
});
previousButton.addEventListener("click", () => {
  audioMessage.textContent = "";
  controller.previous();
});
replayButton.addEventListener("click", () => {
  audioMessage.textContent = "";
  void controller.replay();
});
nextButton.addEventListener("click", () => {
  audioMessage.textContent = "";
  controller.next();
});
endButton.addEventListener("click", endLearning);

async function initialize() {
  try {
    const response = await fetch("manifest/audio-manifest.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`Manifest request failed: ${response.status}`);
    manifest = await response.json();
    renderSetOptions();
  } catch (error) {
    console.error(error);
    setOptions.innerHTML = bilingual("無法載入練習集。", "Unable to load practice sets.");
  }
}

void initialize();
