/**
 * The sound of Groove, the owner's other piece, played by this one: soft chimes in D major pentatonic with a long echo, and a quiet chord that
 * wakes under them and dies away. Moving through the artworks walks up and down the scale, one chime for each, so scrolling makes a small
 * tune. Everything is made here, nothing is fetched. Off until asked for.
 */
const midi = (note: number) => 440 * 2 ** ((note - 69) / 12);
const MASTER = 0.8;
/** Most chimes that may ring at once. */
const VOICES = 24;
// D major pentatonic, A3 to A5.
const SCALE = [57, 59, 62, 64, 66, 69, 71, 74, 76, 78, 81].map(midi);
// Dadd9, Bm7, Gmaj7, Asus2.
const CHORDS = [
  [50, 57, 64, 66],
  [47, 54, 62, 69],
  [43, 50, 59, 66],
  [45, 52, 57, 59],
];
/** The chord moves on at the first sound after this many seconds. */
const CHORD = 9;
/** Silent for this long, the whole instrument is put to sleep. Longer than the last echo. */
const SLEEP = 9000;

interface Instrument {
  ctx: AudioContext;
  master: GainNode;
  bus: GainNode;
  noise: AudioBuffer;
  pad: GainNode;
  strings: OscillatorNode[];
}

/** A room: noise dying away over a few seconds, darker towards the end. */
function room(ctx: AudioContext, seconds: number) {
  const length = Math.floor(ctx.sampleRate * seconds),
    buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = buffer.getChannelData(side);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      smooth += (0.6 - t * 0.5) * (Math.random() * 2 - 1 - smooth);
      data[i] = smooth * (1 - t) ** 2.6;
    }
  }
  return buffer;
}

function build(): Instrument {
  const ctx = new AudioContext();
  // Everything goes by the bus, straight and through the room, then loses its sharp top and is held together.
  const bus = ctx.createGain(),
    dry = ctx.createGain(),
    wet = ctx.createGain(),
    echo = ctx.createConvolver(),
    tone = ctx.createBiquadFilter(),
    glue = ctx.createDynamicsCompressor(),
    master = ctx.createGain();
  dry.gain.value = 0.7;
  wet.gain.value = 0.55;
  echo.buffer = room(ctx, 3.4);
  tone.type = 'lowpass';
  tone.frequency.value = 3600;
  tone.Q.value = 0.5;
  glue.threshold.value = -20;
  glue.knee.value = 18;
  glue.ratio.value = 3;
  glue.attack.value = 0.02;
  glue.release.value = 0.4;
  master.gain.value = MASTER;
  bus.connect(dry).connect(tone);
  bus.connect(echo).connect(wet).connect(tone);
  tone.connect(glue).connect(master).connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate),
    data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  const veil = ctx.createBiquadFilter(),
    pad = ctx.createGain();
  veil.type = 'lowpass';
  veil.frequency.value = 640;
  veil.Q.value = 0.4;
  pad.gain.value = 0;
  veil.connect(pad).connect(bus);
  const strings = CHORDS[0].map((note, i) => {
    const string = ctx.createOscillator(),
      level = ctx.createGain();
    string.type = 'triangle';
    string.frequency.value = midi(note);
    string.detune.value = i % 2 ? 4 : -4;
    level.gain.value = 0.22;
    string.connect(level).connect(veil);
    string.start();
    return string;
  });
  return { ctx, master, bus, noise, pad, strings };
}

export class Sound {
  on = false;
  private made?: Instrument;
  private voices = 0;
  private step = 4;
  private chord = 0;
  private chordAt = 0;
  private last = { tick: -9, land: -9, strum: -9 };
  private sleep = 0;

  toggle() {
    this.on = !this.on;
    if (this.on) this.strum(0.4);
    else if (this.made) {
      const { master, ctx } = this.made;
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    }
    return this.on;
  }

  /** The instrument, awake, or nothing while sound is off. */
  private wake() {
    if (!this.on) return;
    const m = (this.made ??= build());
    if (m.ctx.state !== 'running') void m.ctx.resume();
    m.master.gain.setTargetAtTime(MASTER, m.ctx.currentTime, 0.02);
    clearTimeout(this.sleep);
    this.sleep = window.setTimeout(() => void m.ctx.suspend(), SLEEP);
    return m;
  }

  /** The chord swells a little with every sound and is gone a few seconds after the last. */
  private swell({ ctx, pad, strings }: Instrument, strength: number) {
    const t = ctx.currentTime;
    if (t - this.chordAt > CHORD) {
      this.chordAt = t;
      this.chord = (this.chord + 1) % CHORDS.length;
      strings.forEach((string, i) => string.frequency.setTargetAtTime(midi(CHORDS[this.chord][i]), t, 0.9));
    }
    pad.gain.cancelScheduledValues(t);
    pad.gain.setTargetAtTime(strength * 0.05, t, 0.5);
    pad.gain.setTargetAtTime(0, t + 1.2, 1.1);
  }

  private chime({ ctx, bus }: Instrument, freq: number, velocity: number, at: number) {
    if (this.voices >= VOICES) return;
    this.voices++;
    const decay = 1.4 + (1 - Math.min(1, freq / 1200)) * 1.4,
      end = at + decay + 0.05;
    const env = ctx.createGain(),
      pan = ctx.createStereoPanner(),
      body = ctx.createOscillator(),
      partial = ctx.createOscillator(),
      ring = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(0.025 + velocity * 0.085, at + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    ring.gain.setValueAtTime(0.0001, at);
    ring.gain.exponentialRampToValueAtTime(0.1, at + 0.008);
    ring.gain.exponentialRampToValueAtTime(0.0001, at + decay * 0.35);
    pan.pan.value = Math.random() * 1.2 - 0.6;
    body.frequency.value = freq;
    partial.frequency.value = freq * 2.001;
    body.connect(env);
    partial.connect(ring).connect(env);
    env.connect(pan).connect(bus);
    for (const o of [body, partial]) {
      o.start(at);
      o.stop(end);
    }
    body.onended = () => {
      this.voices--;
      pan.disconnect();
    };
  }

  /** A wandering step along the scale, turned back at both ends. */
  private next() {
    const moves = [-2, -1, -1, 1, 1, 2];
    this.step += moves[Math.floor(Math.random() * moves.length)];
    if (this.step < 0) this.step = 1;
    if (this.step >= SCALE.length) this.step = SCALE.length - 2;
    return SCALE[this.step];
  }

  /** The chord let go note by note, with a breath of air. */
  private strum(k: number) {
    const m = this.wake();
    if (!m) return;
    const t = m.ctx.currentTime;
    if (t - this.last.strum < 0.25) return;
    this.last.strum = t;
    this.swell(m, k);
    const notes = CHORDS[this.chord],
      count = 3 + Math.round(k * 3);
    for (let i = 0; i < count; i++)
      this.chime(
        m,
        midi(notes[i % notes.length] + 12 * (1 + Math.floor(i / notes.length))),
        0.3 + k * 0.4 - i * 0.03,
        t + i * (0.085 - k * 0.02),
      );
    const src = m.ctx.createBufferSource(),
      dull = m.ctx.createBiquadFilter(),
      gain = m.ctx.createGain();
    src.buffer = m.noise;
    dull.type = 'lowpass';
    dull.Q.value = 0.3;
    dull.frequency.setValueAtTime(380, t);
    dull.frequency.linearRampToValueAtTime(700 + k * 500, t + 0.35);
    dull.frequency.exponentialRampToValueAtTime(260, t + 1.6);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.012 + k * 0.022, t + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    src.connect(dull).connect(gain).connect(m.bus);
    src.start(t, Math.random());
    src.stop(t + 1.7);
  }

  /** One chime of a kind, unless the last of that kind is too recent. */
  private one(kind: 'tick' | 'land', least: number, velocity: number, swell: number) {
    const m = this.wake();
    if (!m) return;
    const t = m.ctx.currentTime;
    if (t - this.last[kind] < least) return;
    this.last[kind] = t;
    this.swell(m, swell);
    this.chime(m, this.next(), velocity, t);
  }
  /** Notes of the present chord one after the other. */
  private pair(notes: [number, number]) {
    const m = this.wake();
    if (!m) return;
    const t = m.ctx.currentTime;
    this.swell(m, 0.3);
    notes.forEach((n, i) => this.chime(m, midi(CHORDS[this.chord][n] + 12), 0.3, t + i * 0.11));
  }

  /** The smallest step: a moment of the loop, a choice between two things. */
  tick() {
    this.one('tick', 0.16, 0.08, 0.25);
  }
  /** A choice that changes something. */
  detent() {
    this.one('tick', 0.09, 0.3, 0.3);
  }
  /** The next artwork arrives: one soft chime. */
  land() {
    this.one('land', 0.1, 0.18, 0.4);
  }
  /** A new picture out of the hat. */
  roll() {
    this.strum(0.4);
  }
  /** Something falls into place: another device, a saved picture. */
  lock() {
    this.strum(0.6);
  }
  /** The picture stops: two notes down. */
  shutter() {
    this.pair([3, 1]);
  }
  /** It moves on: the same two up. */
  release() {
    this.pair([1, 3]);
  }
}
