import sheet from '../assets/sounds/sheet.mp3?url';
import brush from '../assets/sounds/brush.mp3?url';

/**
 * Paper being turned (the owner's choice out of four). Two takes, played at other speeds and strengths for each event. Off until asked for, and
 * nothing is fetched before that.
 */
export class Sound {
  on = false;
  private ctx?: AudioContext;
  private takes: { sheet?: AudioBuffer; brush?: AudioBuffer } = {};
  private last = { tick: -9, land: -9 };
  private odd = false;

  toggle() {
    this.on = !this.on;
    // The first sheet is the answer to the switch, so it waits for the recordings.
    if (this.on) void this.ensure().then(() => this.play('sheet', 0.5));
    return this.on;
  }
  private loading?: Promise<void>;
  private ensure() {
    const c = (this.ctx ??= new AudioContext());
    if (c.state === 'suspended') void c.resume();
    return (this.loading ??= Promise.all(
      Object.entries({ sheet, brush }).map(async ([name, url]) => {
        const file = await (await fetch(url)).arrayBuffer();
        this.takes[name as 'sheet' | 'brush'] = await c.decodeAudioData(file);
      }),
    ).then(
      () => {},
      // Offline: silent now, asked for again next time.
      () => {
        this.loading = undefined;
      },
    ));
  }
  private play(name: 'sheet' | 'brush', gain: number, speed = 1, soft = false) {
    if (!this.on) return;
    void this.ensure();
    const c = this.ctx!,
      take = this.takes[name];
    // Late is worse than silent.
    if (!take || c.state !== 'running') return;
    const s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = take;
    // No two sheets turn quite the same.
    s.playbackRate.value = speed * (1 + (Math.random() - 0.5) * 0.05);
    s.connect(g).connect(c.destination);
    if (soft) {
      // Heavier, quieter paper: it swells in instead of starting, and the crisp top is taken off.
      const dull = c.createBiquadFilter();
      dull.type = 'lowpass';
      dull.frequency.value = 1500;
      dull.Q.value = 0.3;
      g.disconnect();
      g.connect(dull).connect(c.destination);
      g.gain.setValueAtTime(0, c.currentTime);
      g.gain.linearRampToValueAtTime(gain, c.currentTime + 0.035);
    } else g.gain.value = gain;
    s.start();
  }
  /** Seconds since this kind was last let through, or nothing when it is too soon for another. */
  private since(kind: 'tick' | 'land', least: number) {
    const now = performance.now() / 1000,
      gone = now - this.last[kind];
    if (gone < least) return 0;
    this.last[kind] = now;
    return gone;
  }
  /** The smallest step: a moment of the loop, a choice between two things. */
  tick() {
    if (this.since('tick', 0.085)) this.play('brush', 0.13, 1.25);
  }
  /** A choice that changes the picture. */
  detent() {
    this.play('brush', 0.45);
  }
  /** The next artwork arrives: one soft sheet (the owner's request). When they go by fast, softer, and the two takes in turn. */
  land() {
    const gone = this.since('land', 0.12);
    if (!gone) return;
    const run = gone < 0.6;
    this.odd = run && !this.odd;
    this.play(this.odd ? 'brush' : 'sheet', run ? 0.13 : 0.26, 0.94, true);
  }
  /** Something falls into place: another device, a saved picture. */
  lock() {
    this.play('sheet', 0.45, 0.92);
  }
  /** The picture stops. */
  shutter() {
    this.play('sheet', 0.5, 0.84);
  }
  /** It moves on. */
  release() {
    this.play('sheet', 0.45, 1.12);
  }
}
