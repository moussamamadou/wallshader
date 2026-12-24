/** Small mechanical sounds, synthesised. Off until asked for. */
export class Sound {
  on = false;
  private ctx?: AudioContext;
  private noise?: AudioBuffer;

  toggle() {
    this.on = !this.on;
    if (this.on) { this.ensure(); this.lock(); }
    return this.on;
  }
  private ensure() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const b = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.2, this.ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }
  private click(freq: number, q: number, gain: number, len: number, delay = 0) {
    if (!this.on) return;
    const c = this.ensure(), t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise!;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(1e-4, t + len);
    s.connect(f).connect(g).connect(c.destination); s.start(t); s.stop(t + len + 0.01);
  }
  private thud(f0: number, f1: number, gain: number, len: number, delay = 0) {
    if (!this.on) return;
    const c = this.ensure(), t = c.currentTime + delay;
    const o = c.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(1e-4, t + len);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + len + 0.01);
  }
  tick() { this.click(3400, 5, 0.1, 0.018); }
  detent() { this.click(2100, 3, 0.22, 0.03); this.thud(240, 120, 0.05, 0.04); }
  /** One ring of the picture falling into place. Each is a little higher than the one inside it. */
  notch(ring: number) { this.click(1700 + ring * 190, 6, 0.1, 0.022); }
  lock() { this.click(1500, 2, 0.25, 0.04); this.thud(150, 62, 0.16, 0.13, 0.012); this.click(2900, 6, 0.1, 0.03, 0.05); }
  shutter() { this.click(2600, 1.5, 0.35, 0.03); this.thud(190, 70, 0.2, 0.1, 0.02); this.click(1700, 2, 0.25, 0.05, 0.085); }
  release() { this.click(1900, 2, 0.16, 0.05); this.thud(80, 170, 0.09, 0.2); }
}
