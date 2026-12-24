/**
 * Small soft taps, as of a felt mallet on wood, synthesised. Off until asked for.
 *
 * Every sound is made of the same tap at notes of one scale, so any two that overlap agree. None starts with a hard edge or contains hiss, and
 * the ones that can come in a run (turning, scrubbing) are the quietest and never come faster than the ear can take as separate taps.
 */
export class Sound {
  on = false;
  private ctx?: AudioContext;
  private bus?: AudioNode;
  private last = { tick: -1, land: -1 };

  toggle() {
    this.on = !this.on;
    if (this.on) {
      this.ensure();
      this.release();
    }
    return this.on;
  }
  private ensure() {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext());
      // Everything passes a gentle roof on brightness, then a limiter, so a run of taps never piles up into a loud one.
      const roof = c.createBiquadFilter();
      roof.type = 'lowpass';
      roof.frequency.value = 1900;
      roof.Q.value = 0.4;
      const hold = c.createDynamicsCompressor();
      hold.threshold.value = -14;
      hold.knee.value = 6;
      hold.ratio.value = 6;
      roof.connect(hold).connect(c.destination);
      this.bus = roof;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }
  /** One tap: a round note, with a fainter overtone that is gone almost at once and gives it its touch. */
  private tap(note: number, gain: number, len: number, delay = 0) {
    if (!this.on) return;
    const c = this.ensure(),
      t = c.currentTime + delay;
    // No two taps of a hand are quite the same.
    const f = note * (1 + (Math.random() - 0.5) * 0.012);
    for (const [ratio, part, hold] of [
      [1, 1, 1],
      [3.93, 0.16, 0.28],
    ]) {
      const o = c.createOscillator(),
        g = c.createGain(),
        end = t + 0.004 + len * hold;
      o.frequency.value = f * ratio;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain * part, t + 0.004);
      g.gain.setTargetAtTime(0, t + 0.004, (len * hold) / 5);
      o.connect(g).connect(this.bus!);
      o.start(t);
      o.stop(end + 0.05);
    }
  }
  /** Seconds since this kind of sound was last let through, or nothing when it is too soon for another. */
  private since(kind: 'tick' | 'land', least: number) {
    if (!this.on) return 0;
    const now = this.ensure().currentTime,
      gone = this.last[kind] < 0 ? 9 : now - this.last[kind];
    if (gone < least) return 0;
    this.last[kind] = now;
    return gone;
  }
  /** The smallest step: a moment of the loop, a choice between two things. */
  tick() {
    if (this.since('tick', 0.07)) this.tap(587, 0.035, 0.05);
  }
  /** A choice that changes the picture. */
  detent() {
    this.tap(440, 0.08, 0.11);
  }
  /** The next artwork arrives. Softer the faster they go by. */
  land() {
    const gone = this.since('land', 0.12);
    if (gone) this.tap(294, 0.05 + 0.08 * Math.min(1, gone / 0.6), 0.16);
  }
  /** Something falls into place: another device, a saved picture. */
  lock() {
    this.tap(220, 0.13, 0.18);
    this.tap(330, 0.08, 0.2, 0.075);
  }
  /** The picture stops: two notes down. */
  shutter() {
    this.tap(440, 0.09, 0.11);
    this.tap(294, 0.11, 0.18, 0.08);
  }
  /** It moves on: the same two up. */
  release() {
    this.tap(294, 0.1, 0.12);
    this.tap(440, 0.08, 0.18, 0.08);
  }
}
