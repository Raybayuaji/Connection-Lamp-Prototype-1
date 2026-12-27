/** Every sound is synthesised, so there is nothing to download or license. */
export class Sound {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  /** Browsers only allow audio after a tap or key press; call this from one. */
  unlock(): void {
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
    } catch {
      /* no audio device: the booth is just quiet */
    }
  }

  countdown(n: number): void {
    this.tone(n === 1 ? 990 : 660, 0.12, 'square', 0.12);
  }

  shutter(): void {
    this.hiss(3500, 0.05, 0.5);
    this.hiss(1800, 0.09, 0.4, 0.07);
  }

  /** One motor step. Darker bands grind lower and louder. */
  printStep(density: number): void {
    this.hiss(2600 - density * 1500, 0.05, 0.16 + density * 0.3);
    this.tone(190 - density * 70, 0.045, 'sawtooth', 0.05);
  }

  tear(): void {
    this.hiss(5200, 0.22, 0.45);
    this.hiss(3000, 0.1, 0.4, 0.16);
  }

  /** Cash register. */
  done(): void {
    this.tone(1318, 0.5, 'triangle', 0.22, 0.3);
    this.tone(1976, 0.8, 'triangle', 0.2, 0.42);
  }

  private tone(hz: number, secs: number, type: OscillatorType, gain: number, delay = 0): void {
    if (this.ctx?.state !== 'running') return;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    osc.connect(this.envelope(secs, gain, delay));
    osc.start(this.ctx.currentTime + delay);
    osc.stop(this.ctx.currentTime + delay + secs);
  }

  private hiss(hz: number, secs: number, gain: number, delay = 0): void {
    if (this.ctx?.state !== 'running') return;
    if (!this.noise) {
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = hz;
    src.connect(filter).connect(this.envelope(secs, gain, delay));
    src.start(this.ctx.currentTime + delay, Math.random() * 0.5, secs);
  }

  private envelope(secs: number, gain: number, delay: number): GainNode {
    const ctx = this.ctx!;
    const node = ctx.createGain();
    const at = ctx.currentTime + delay;
    node.gain.setValueAtTime(gain, at);
    node.gain.exponentialRampToValueAtTime(0.001, at + secs);
    node.connect(ctx.destination);
    return node;
  }
}
