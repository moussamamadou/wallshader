import gsap from 'gsap';
import { ARTS } from '../arts';
import { hexToOklab, hexToRgb, oklabToHex, contrast, luminance, type RGB } from '../engine/color';
import { BANDS, Engine, type Rect } from '../engine/engine';
import type { Zone } from './exporter';
import type { Look } from '../engine/types';
import { lookOf, type Doc, type Store } from './store';
import type { Sound } from './sound';
import { win } from './win';

const N = ARTS.length;
/** Outer bands are heavier, but not in strict order, so they fall into place like tumblers. */
const LAG = [0, 2, 1, 4, 3, 6, 5, 8, 7];
export const wrap = (i: number, n = N) => ((i % n) + n) % n;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface Tone { ground: string; ink: string; accent: string; dark: boolean }

/** The room takes its colour from the picture: its shadow tone, pushed until text on it is easy to read. */
export function toneOf(doc: Doc): Tone {
  const labs = doc.palette.map(hexToOklab);
  const [L, a, b] = labs[0];
  const dark = L < 0.72;
  const chroma = Math.hypot(a, b);
  const keep = Math.min(1, (dark ? 0.045 : 0.03) / Math.max(chroma, 1e-4));
  const ground = oklabToHex([dark ? 0.175 : 0.93, a * keep, b * keep]);
  const gl = luminance(ground);
  // The accent is the liveliest stop that still stands clear of the ground.
  const best = doc.palette.map((hex, i) => ({ hex, c: Math.hypot(labs[i][1], labs[i][2]), k: contrast(luminance(hex), gl) }))
    .filter((s) => s.k > 3).sort((p, q) => q.c - p.c)[0];
  return { ground, ink: dark ? '#f6f2ea' : '#17150f', accent: best && best.c > 0.04 ? best.hex : dark ? '#f6f2ea' : '#17150f', dark };
}

export interface Layout { x: number; y: number; w: number; h: number; r: number; l: number; cx: number; cy: number; R: number }
export interface PairLayout { a: Rect; b: Rect }

export class Stage {
  /** Position on the dial in pieces, unbounded; whole numbers are detents. */
  x: number;
  target: number;
  dragging = false;
  phase = 0.12;
  playing = true;
  layout: Layout = { x: 0, y: 0, w: 1, h: 1, r: 0, l: 0, cx: 0, cy: 0, R: 100 };
  pair: PairLayout | null = null;
  pairFade = { v: 0 };
  /** The screen being previewed on the picture itself, and how far the picture around it has gone grey. */
  focus: Rect = { x: 0, y: 0, w: 1, h: 1, r: 0 };
  dim = { v: 0 };
  /** What to draw in a rectangle. The app replaces this while a screen is being framed. */
  look: (doc: Doc, r: { w: number; h: number }) => { look: Look; zone: Zone } = (doc, r) => ({ look: { ...lookOf(doc, r.w / r.h), quiet: 0 }, zone: [0.2, 0.2, 0] });
  /** While exporting, the screen holds still and the GPU belongs to the export. */
  hold = false;
  /** While a phone folds, it is drawn over the stage, which leaves its place empty. */
  away = false;
  /** Legibility zones per shape. */
  zones: Record<'tall' | 'wide', Zone> = { tall: [0.17, 0.13, 0], wide: [0.02, 0.07, 0] };
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  onSettle?: (index: number) => void;
  onFrame?: (moving: boolean) => void;
  private bands: { p: number; v: number }[];
  private vx = 0;
  private lo: number;
  private flow = 1;
  private kick = { v: 0 };
  private flash = { v: 0 };
  private last = 0;
  private dirty = 3;
  private q = 1;
  private frameMs = 16;
  private slowFor = 0;
  private fastFor = 0;
  private announced: number;
  private groundRgb: RGB = [0, 0, 0];
  private compiled = false;
  private idleAt = performance.now();
  private skip = false;

  constructor(readonly engine: Engine, private store: Store, private sound: Sound, start: number) {
    this.x = this.target = this.lo = this.announced = start;
    this.bands = Array.from({ length: BANDS }, () => ({ p: start, v: 0 }));
    store.on(() => this.poke());
    if (this.reduced) { this.playing = false; this.flow = 0; }
  }

  poke() { this.dirty = 3; this.idleAt = performance.now(); }
  setGround(hex: string) { this.groundRgb = hexToRgb(hex); this.poke(); }
  get dpr() { return Math.min(devicePixelRatio || 1, 2); }
  resize() { this.engine.size(win.w, win.h, this.dpr); this.poke(); }

  get turning() { return this.dragging || this.bands.some((b) => Math.abs(b.p - Math.round(this.target)) > 0.0015); }

  /** Angle that separates neighbouring pictures: just wider than the picture seen from the hub. */
  get slot() {
    const l = this.layout;
    const half = Math.max(...[[l.x, l.y + l.h], [l.x + l.w, l.y + l.h], [l.x, l.y], [l.x + l.w, l.y]].map(([px, py]) => Math.abs(Math.atan2(px - l.cx, l.cy - py))));
    return Math.min(half * 2 + 0.02, Math.PI * 1.2);
  }

  /** Turn to a neighbouring detent, or directly to any piece by the short way round. */
  turn(by: number) {
    this.target = Math.round(this.target) + by;
    this.settle();
  }
  goTo(index: number) {
    const at = Math.round(this.target);
    let d = wrap(index) - wrap(at);
    if (d > N / 2) d -= N; if (d < -N / 2) d += N;
    if (!d) return;
    // A long way round would flash every piece between, so jump next door first.
    if (Math.abs(d) > 1) {
      const base = at + d - Math.sign(d);
      this.x = base; this.lo = d > 0 ? base : base - 1; this.vx = 0;
      this.bands.forEach((b) => { b.p = base; b.v = 0; });
      this.target = base + Math.sign(d);
    } else this.target = at + d;
    this.settle();
  }
  settle() {
    this.target = Math.round(this.target);
    if (this.reduced) {
      this.x = this.lo = this.target; this.bands.forEach((b) => { b.p = this.target; b.v = 0; });
    }
    if (this.target !== this.announced) { this.announced = this.target; this.onSettle?.(wrap(this.target)); }
    this.poke();
  }

  freeze() {
    if (!this.playing) return;
    // Time stops on the frame that was on screen. Nothing runs down and nothing moves, only the light blinks.
    this.stop();
    this.sound.shutter();
    if (this.reduced) return;
    gsap.killTweensOf([this.kick, this.flash]);
    this.kick.v = 0;
    gsap.fromTo(this.flash, { v: 0.4 }, { v: 0, duration: 0.4, ease: 'power3.out' });
  }
  /** Hold still at once, without light or sound. */
  stop() { this.playing = false; this.flow = 0; this.poke(); }
  release() {
    if (this.playing) return;
    this.playing = true;
    this.sound.release();
    this.poke();
    if (!this.reduced) gsap.fromTo(this.kick, { v: 0 }, { v: -0.35, duration: 0.18, yoyo: true, repeat: 1, ease: 'sine.inOut' });
  }

  /** A single bright beat through every band: the picture has been saved. */
  salute() {
    this.poke();
    if (this.reduced) return;
    gsap.fromTo(this.flash, { v: 0.7 }, { v: 0, duration: 0.8, ease: 'power3.out' });
    gsap.timeline().to(this.kick, { v: 0.5, duration: 0.1 }).to(this.kick, { v: 0, duration: 0.6, ease: 'elastic.out(1, 0.45)' });
  }

  private dial(dt: number) {
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    const before = this.x;
    for (let s = 0; s < steps; s++) {
      if (!this.dragging) {
        const k = 130;
        this.vx += (k * (this.target - this.x) - 2 * Math.sqrt(k) * 0.9 * this.vx) * h;
        this.x += this.vx * h;
      }
      this.bands.forEach((b, i) => {
        const k = 320 / (1 + LAG[i] * 1.55);
        b.v += (k * (this.x - b.p) - 2 * Math.sqrt(k) * 0.86 * b.v) * h;
        b.p += b.v * h;
      });
    }
    if (this.dragging) this.vx = (this.x - before) / Math.max(dt, 0.004);
    if (Math.floor(before + 0.5) !== Math.floor(this.x + 0.5)) this.sound.detent();
    // Only two neighbours exist at once; bands that lag further are caught by the ratchet.
    while (this.x > this.lo + 1.04) this.lo++;
    while (this.x < this.lo - 0.04) this.lo--;
    for (const b of this.bands) {
      const c = clamp(b.p, this.lo, this.lo + 1);
      if (c !== b.p) { b.p = c; b.v = 0; }
    }
    if (!this.dragging && Math.abs(this.x - this.target) < 0.0015 && Math.abs(this.vx) < 0.02 && this.bands.every((b) => Math.abs(b.p - this.target) < 0.0015 && Math.abs(b.v) < 0.03)) {
      const was = this.x !== this.target || this.bands[BANDS - 1].p !== this.target;
      this.x = this.lo = this.target; this.vx = 0;
      this.bands.forEach((b) => { b.p = this.target; b.v = 0; });
      if (was) { this.sound.lock(); this.poke(); }
    }
  }

  start() {
    const loop = (t: number) => { requestAnimationFrame(loop); this.tick(t); };
    requestAnimationFrame(loop);
  }

  private tick(t: number) {
    const raw = t - this.last;
    if (this.last && raw < 4) return;
    this.last = t;
    if (this.hold || document.hidden) { this.frameMs = 16; return; }
    const dt = Math.min(raw / 1000, 0.05);
    const turning = this.turning;
    const busy = turning || this.kick.v !== 0 || this.flash.v > 0.001;
    // After a while untouched, half the frame rate keeps phones cool. Nobody watching a slow drift can tell.
    const calm = !busy && this.dirty <= 0 && t - this.idleAt > 25_000 && raw < 24;
    if (calm) { this.skip = !this.skip; if (this.skip) { this.last = t - raw; return; } }

    const goal = this.playing ? 1 : 0;
    this.flow += (goal - this.flow) * (1 - Math.exp(-dt * (this.playing ? 2.6 : 7)));
    if (Math.abs(goal - this.flow) < 0.004) this.flow = goal;
    const art = ARTS[wrap(Math.round(this.target))];
    this.phase += (dt * this.flow) / art.loop;
    // Run until every band is exactly in register, or a hairline seam stays on the picture.
    if (turning || this.x !== this.target || this.bands.some((b) => b.p !== this.target)) { this.dial(dt); this.dirty = Math.max(this.dirty, 1); }
    const live = this.flow > 0 || busy;
    if (!live && this.dirty <= 0) { this.onFrame?.(false); return; }
    this.dirty--;

    this.adapt(raw, live);
    this.paint(live || this.dirty > 0);
    this.onFrame?.(true);
  }

  /** Trade resolution for smoothness, slowly and with memory, so it settles instead of hunting. */
  private adapt(raw: number, live: boolean) {
    if (!live || raw > 400) return;
    this.frameMs += (raw - this.frameMs) * 0.08;
    if (this.frameMs > 21) { this.slowFor++; this.fastFor = 0; } else if (this.frameMs < 17.6) { this.fastFor++; this.slowFor = 0; } else { this.slowFor = this.fastFor = 0; }
    if (this.slowFor > 14 && this.q > 0.36) { this.q = Math.max(0.36, this.q * (this.frameMs > 45 ? 0.68 : 0.86)); this.slowFor = 0; this.frameMs = 16; this.ceiling = Math.min(this.ceiling, this.q * 1.1); }
    if (this.fastFor > 150 && this.q < this.ceiling) { this.q = Math.min(this.ceiling, this.q * 1.08); this.fastFor = 0; }
  }
  private ceiling = 1;
  /** Called on a new piece: the old limit may not apply to it. */
  relax() { this.ceiling = 1; this.fastFor = 0; }
  get quality() { return this.q; }

  private paint(live: boolean) {
    const l = this.layout, e = this.engine;
    const q = live ? this.q : 1;
    const scale = this.dpr * q;
    const slot = this.slot;
    const turning = this.turning;
    const lo = this.lo;
    const angles = this.bands.map((b, i) => -(b.p - lo) * slot + this.kick.v * (i % 2 ? 1 : -1) * (0.012 + 0.05 / (1 + i * 0.5)));
    const draw = (s: 0 | 1, r: { w: number; h: number }, doc: Doc, k = 1) => {
      const w = Math.max(2, r.w), h = Math.max(2, r.h);
      const { look, zone } = this.look(doc, { w, h });
      e.draw(s, look, this.phase, w * scale * k, h * scale * k, {
        width: w * this.dpr, height: h * this.dpr, tile: turning ? { x: -0.24, y: -0.1, w: 1.48, h: 1.2 } : undefined,
      }, zone);
    };
    const ground = this.groundRgb;
    const radius: [number, number] = [l.R, Math.max(40, (Math.hypot(Math.max(l.cx - l.x, l.x + l.w - l.cx), l.cy - l.y) - l.R) / BANDS)];
    const base = { ground, centre: [l.cx, l.cy] as [number, number], radius, slot, angles, flash: this.flash.v };
    const doc = this.store.current;
    if (this.pair && !turning) {
      draw(0, this.pair.a, doc);
      draw(1, this.pair.b, doc);
      e.present({ ...base, a: this.pair.a, b: this.pair.b, fadeB: this.pairFade.v, grain: [doc.grain, doc.grain], angles: angles.map((a) => (Math.abs(a) < 1e-5 ? 0 : a)) });
    } else {
      const A = this.store.docFor(ARTS[wrap(lo)].id), B = this.store.docFor(ARTS[wrap(lo + 1)].id);
      const half = turning ? 0.72 : 1;
      const f = this.bands.map((b) => b.p - lo);
      if (f.some((v) => v < 0.999)) draw(0, l, A, half);
      if (f.some((v) => v > 0.001)) draw(1, l, B, half);
      e.present({ ...base, a: this.away && !this.dim.v ? { x: -9, y: -9, w: 1, h: 1, r: 0 } : l, grain: [A.grain, A.grain], dim: this.dim.v, focus: this.away ? { x: -99, y: -99, w: 1, h: 1, r: 0 } : this.focus });
    }
    if (!this.compiled) { this.compiled = true; void this.warm(); }
  }

  /** Compile the rest of the collection quietly, nearest pieces first. */
  private async warm() {
    const at = wrap(this.lo);
    const order = ARTS.map((_, i) => i).sort((a, b) => Math.min(wrap(a - at), wrap(at - a)) - Math.min(wrap(b - at), wrap(at - b)));
    for (const i of order) {
      const piece = this.engine.piece(ARTS[i].id);
      if (piece.ready) continue;
      await new Promise((r) => setTimeout(r, 260));
      while (this.hold || this.turning) await new Promise((r) => setTimeout(r, 200));
      await piece.compile(this.engine.renderer, this.engine.live[0]).catch((err) => console.warn(`Could not prepare ${ARTS[i].id}`, err));
    }
  }
}
