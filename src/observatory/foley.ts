/** Resonant mechanical sounds. Only a user gesture can start the context. */
export class Foley {
  #audio: AudioContext | undefined;
  #master: GainNode | undefined;
  #enabled = false;
  get enabled(): boolean { return this.#enabled; }

  toggle(): boolean {
    if (!this.#audio) {
      if (typeof AudioContext === "undefined") return false;
      this.#audio = new AudioContext();
      this.#master = this.#audio.createGain();
      this.#master.connect(this.#audio.destination);
    }
    const audio = this.#audio;
    this.#enabled = !this.#enabled;
    void audio.resume();
    this.#master!.gain.setTargetAtTime(this.#enabled ? 0.22 : 0, audio.currentTime, 0.007);
    if (this.#enabled) this.click();
    return this.#enabled;
  }

  #partial(hz: number, amplitude: number, duration: number, delay = 0, fall = 1): void {
    if (!this.#enabled || !this.#audio || !this.#master) return;
    const audio = this.#audio;
    const start = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.setValueAtTime(hz, start);
    osc.frequency.exponentialRampToValueAtTime(hz * fall, start + duration);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(amplitude, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(this.#master);
    osc.start(start);
    osc.stop(start + duration + 0.01);
  }

  click(delay = 0, pitch = 1): void {
    this.#partial(580 * pitch, 0.34, 0.05, delay, 0.48);
    this.#partial(2115 * pitch, 0.18, 0.046, delay);
    this.#partial(4078 * pitch, 0.12, 0.031, delay);
    this.#partial(890 * pitch, 0.13, 0.11, delay + 0.009);
  }

  latch(): void {
    this.click(0, 0.86);
    this.click(0.084, 1.12);
    this.#partial(1445, 0.14, 0.26, 0.088);
  }

  shift(): void {
    this.click(0, 0.62);
    this.#partial(180, 0.18, 0.22, 0.026, 0.65);
    this.#partial(505, 0.13, 0.35, 0.036, 0.81);
    this.click(0.43, 0.79);
  }

  reward(step: number): void {
    this.click(0, 1.32);
    this.click(.071, .94);
    const tone = [392, 440, 523.25, 587.33][step % 4]!;
    for (const [i, ratio] of (step % 4 === 3 ? [1, 1.5, 2, 2.5] : [1, 1.5]).entries()) {
      this.#partial(tone * ratio, .18 / (1 + .32 * i), .92, .1 * i);
      this.#partial(tone * ratio * 2.01, .033, .72, .1 * i + .009);
    }
  }

  travel(): void {
    this.#partial(115, .15, .78, 0, 2.01);
    this.#partial(226, .068, 1.14, .06, 1.99);
    this.#partial(448, .045, 1.4, .13, 1.51);
  }

  glass(): void {
    for (const [i, hz] of [2350, 3078, 4210, 5318].entries()) {
      this.#partial(hz, 0.11 / (1 + i * 0.5), 0.52 - i * 0.06, i * 0.017);
    }
  }

  dispose(): void { void this.#audio?.close(); }
}
