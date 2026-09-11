export class PlaybackController {
  constructor({ createAudio, onChange = () => {}, onError = () => {}, random = Math.random }) {
    this.createAudio = createAudio;
    this.onChange = onChange;
    this.onError = onError;
    this.random = random;
    this.items = [];
    this.index = 0;
    this.mode = "manual";
    this.randomOrder = [];
    this.randomPosition = -1;
    this.playbackState = "idle";
    this.activeAudio = null;
    this.sequence = 0;
  }

  get snapshot() {
    return {
      items: this.items,
      index: this.index,
      item: this.items[this.index] ?? null,
      mode: this.mode,
      randomOrder: [...this.randomOrder],
      randomPosition: this.randomPosition,
      playbackState: this.playbackState,
    };
  }

  loadItems(items) {
    const keepRandomMode = this.mode === "random";
    this.stop();
    this.items = [...items];
    this.index = 0;
    this.clearRandomOrder();
    if (keepRandomMode) {
      this.mode = "random";
      this.buildRandomOrder();
    } else {
      this.mode = "manual";
    }
    this.emit();
  }

  setMode(mode) {
    if (mode !== "manual" && mode !== "continuous" && mode !== "random") {
      throw new Error(`Unsupported playback mode: ${mode}`);
    }

    if (mode === this.mode) {
      this.emit();
      return;
    }

    if (mode === "random" || this.mode === "random") {
      this.releaseAudio(false);
    }

    this.mode = mode;
    if (mode === "random") {
      this.buildRandomOrder();
    } else {
      this.clearRandomOrder();
    }
    this.emit();
  }

  buildRandomOrder() {
    this.randomOrder = Array.from({ length: this.items.length }, (_, index) => index);
    for (let index = this.randomOrder.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.min(index, Math.floor(this.random() * (index + 1)));
      [this.randomOrder[index], this.randomOrder[swapIndex]] = [
        this.randomOrder[swapIndex],
        this.randomOrder[index],
      ];
    }

    this.randomPosition = this.randomOrder.length > 0 ? 0 : -1;
    if (this.randomPosition === 0) {
      this.index = this.randomOrder[0];
    }
  }

  clearRandomOrder() {
    this.randomOrder = [];
    this.randomPosition = -1;
  }

  async togglePlay() {
    if (!this.items.length) return;
    if (this.playbackState === "playing") {
      this.activeAudio?.pause();
      this.playbackState = "paused";
      this.emit();
      return;
    }
    if (this.playbackState === "paused" && this.activeAudio) {
      await this.resume();
      return;
    }
    await this.startCurrent();
  }

  async resume() {
    const audio = this.activeAudio;
    const token = this.sequence;
    if (!audio || this.playbackState !== "paused") return;
    try {
      await audio.play();
      if (token !== this.sequence || audio !== this.activeAudio) {
        audio.pause();
        return;
      }
      this.playbackState = "playing";
      this.emit();
    } catch (error) {
      if (token === this.sequence) this.handleError(error);
    }
  }

  async replay() {
    if (!this.items.length) return;
    this.releaseAudio(false);
    await this.startCurrent();
  }

  previous() {
    if (this.mode === "random") {
      if (this.randomPosition <= 0) return;
      this.releaseAudio(false);
      this.randomPosition -= 1;
      this.index = this.randomOrder[this.randomPosition];
      this.emit();
      return;
    }

    if (this.index === 0) return;
    this.releaseAudio(false);
    this.index -= 1;
    this.emit();
  }

  next() {
    if (this.mode === "random") {
      if (this.randomPosition >= this.randomOrder.length - 1) return;
      this.releaseAudio(false);
      this.randomPosition += 1;
      this.index = this.randomOrder[this.randomPosition];
      this.emit();
      return;
    }

    if (this.index >= this.items.length - 1) return;
    this.releaseAudio(false);
    this.index += 1;
    this.emit();
  }

  stop() {
    this.releaseAudio(false);
    this.emit();
  }

  clear() {
    this.releaseAudio(false);
    this.items = [];
    this.index = 0;
    this.mode = "manual";
    this.clearRandomOrder();
    this.emit();
  }

  async startCurrent() {
    const item = this.items[this.index];
    if (!item) return;

    this.releaseAudio(false);
    const token = this.sequence;
    const audio = this.createAudio(item.audio);
    this.activeAudio = audio;
    this.playbackState = "loading";
    this.emit();

    audio.onended = () => this.handleEnded(audio, token);
    audio.onerror = () => {
      if (token === this.sequence && audio === this.activeAudio) {
        this.handleError(new Error(`Unable to load ${item.audio}`));
      }
    };

    try {
      await audio.play();
      if (token !== this.sequence || audio !== this.activeAudio) {
        audio.pause();
        return;
      }
      this.playbackState = "playing";
      this.emit();
    } catch (error) {
      if (token === this.sequence && audio === this.activeAudio) {
        this.handleError(error);
      }
    }
  }

  handleEnded(audio, token) {
    if (token !== this.sequence || audio !== this.activeAudio) return;
    const shouldAdvanceRandom =
      this.mode === "random" && this.randomPosition < this.randomOrder.length - 1;
    const shouldAdvanceContinuous =
      this.mode === "continuous" && this.index < this.items.length - 1;
    this.releaseAudio(false);
    if (shouldAdvanceRandom) {
      this.randomPosition += 1;
      this.index = this.randomOrder[this.randomPosition];
      this.emit();
      void this.startCurrent();
      return;
    }
    if (shouldAdvanceContinuous) {
      this.index += 1;
      this.emit();
      void this.startCurrent();
      return;
    }
    this.emit();
  }

  handleError(error) {
    this.releaseAudio(false);
    this.onError(error);
    this.emit();
  }

  releaseAudio(emit = true) {
    this.sequence += 1;
    const audio = this.activeAudio;
    this.activeAudio = null;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    this.playbackState = "idle";
    if (emit) this.emit();
  }

  emit() {
    this.onChange(this.snapshot);
  }
}
