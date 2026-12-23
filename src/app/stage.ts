import gsap from 'gsap';
import { ARTS } from '../arts';
import { hexToOklab, hexToRgb, oklabToHex, contrast, luminance, type RGB } from '../engine/color';
import { Engine, RINGS, ringAt, type Rect } from '../engine/engine';
import type { Zone } from './exporter';
import type { Look } from '../engine/types';
import { lookOf, type Doc, type Store } from './store';
import type { Sound } from './sound';
import { win } from './win';

const N = ARTS.length;
/** Not in strict order, so the rings fall into place one after another like the tumblers of a lock. */
const LAG = [0, 1.5, 1, 2.6, 2, 3.2];
/** The rings loosen before the circle comes out and lock after it has left: this much of the movement at either end. */
const LEAD = 0.1;
/** A spring sets off slowly and arrives slowly. Undoing most of that makes the circle appear at once and cross the screen at an even pace. */
const even = (f: number) => f + (0.5 - Math.sin(Math.asin(1 - 2 * f) / 3) - f) * 0.7;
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
  /** How far the dial has sunk below its place, in pixels. The circle comes out from under its rim. */
  sunk: () => number = () => 0;
  onSettle?: (index: number) => void;
  onFrame?: (moving: boolean) => void;
  /** Where the picture itself is between two pieces. It follows the dial a little behind, so the circle glides however the dial is moved. */
  private p: number;
  private vp = 0;
  /** Each ring's own place between two pieces. They wait for the circle, turn as it passes, and lock behind it. */
  private rings: { p: number; v: number; due: number }[];
  private vx = 0;
  private flow = 1;
  private ripple = { t: 0, v: 0 };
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
    this.x = this.target = this.p = this.announced = start;
    this.rings = Array.from({ length: RINGS }, () => ({ p: start, v: 0, due: start }));
    store.on(() => this.poke());
    if (this.reduced) { this.playing = false; this.flow = 0; }
  }

  poke() { this.dirty = 3; this.idleAt = performance.now(); }
  setGround(hex: string) { this.groundRgb = hexToRgb(hex); this.poke(); }
  get dpr() { return Math.min(devicePixelRatio || 1, 2); }
  resize() { this.engine.size(win.w, win.h, this.dpr); this.poke(); }

  /** The largest distance between a mark and the picture or any of its rings. */
  private off(mark: number) { return Math.max(Math.abs(this.p - mark), ...this.rings.map((b) => Math.abs(b.p - mark))); }
  get turning(): boolean { return this.dragging || this.off(Math.round(this.target)) > 0.0015; }
  private place(at: number) { this.x = this.p = at; this.vx = this.vp = 0; for (const b of this.rings) { b.p = b.due = at; b.v = 0; } }

  /** How far the hand turns the dial, in radians, to go from one piece to the next: the width of the picture seen from the hub. */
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
      this.place(base);
      this.target = base + Math.sign(d);
    } else this.target = at + d;
    this.settle();
  }
  settle() {
    this.target = Math.round(this.target);
    if (this.reduced) this.place(this.target);
    if (this.target !== this.announced) { this.announced = this.target; this.onSettle?.(wrap(this.target)); }
    this.poke();
  }

  freeze() {
    if (!this.playing) return;
    // Time stops on the frame that was on screen. Nothing runs down and nothing moves, only the light blinks.
    this.stop();
    this.sound.shutter();
    if (this.reduced) return;
    gsap.killTweensOf([this.ripple, this.flash]);
    this.ripple.v = 0;
    gsap.fromTo(this.flash, { v: 0.4 }, { v: 0, duration: 0.4, ease: 'power3.out' });
  }
  /** Hold still at once, without light or sound. */
  stop() { this.playing = false; this.flow = 0; this.poke(); }
  release() {
    if (this.playing) return;
    this.playing = true;
    this.sound.release();
    this.poke();
    if (!this.reduced) this.send(0.35, 0.9);
  }

  /** One soft ripple across the picture, out from the dial. */
  private send(strength: number, seconds: number) {
    gsap.killTweensOf(this.ripple);
    gsap.fromTo(this.ripple, { t: 0, v: strength }, { t: 1, v: 0, duration: seconds, ease: 'power2.out' });
  }

  /** A bright beat and a ripple: the picture has been saved. */
  salute() {
    this.poke();
    if (this.reduced) return;
    gsap.fromTo(this.flash, { v: 0.45 }, { v: 0, duration: 0.8, ease: 'power3.out' });
    this.send(0.8, 1.3);
  }

  /** How far round ring `i` should be when the change is a share `f` of the way: half way exactly as the circle crosses it. */
  private due(i: number, f: number) {
    const mid = LEAD + (1 - 2 * LEAD) * (ringAt(i) + ringAt(i + 1)) / 2;
    const a = Math.max(0, mid - 0.42), b = Math.min(1, mid + 0.42);
    if (f <= mid) { const t = clamp((f - a) / (mid - a), 0, 1); return t * t / 2; }
    const t = clamp((b - f) / (b - mid), 0, 1);
    return 1 - t * t / 2;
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
      // No bounce: a circle that opens past its mark and comes back looks nervous.
      const k = 70;
      this.vp += (k * (this.x - this.p) - 2 * Math.sqrt(k) * this.vp) * h;
      this.p += this.vp * h;
      const lo = Math.floor(this.p + 1e-6), at = even(clamp(this.p - lo, 0, 1));
      this.rings.forEach((b, i) => {
        const k = 420 / (1 + LAG[i] * 0.5), due = lo + this.due(i, at), pace = (due - b.due) / h;
        b.v += (k * (due - b.p) + 2 * Math.sqrt(k) * 0.8 * (pace * 0.6 - b.v)) * h;
        b.p += b.v * h; b.due = due;
      });
    }
    if (this.dragging) this.vx = (this.x - before) / Math.max(dt, 0.004);
    if (Math.floor(before + 0.5) !== Math.floor(this.x + 0.5)) this.sound.detent();
    if (!this.dragging && Math.abs(this.x - this.target) < 0.0015 && Math.abs(this.vx) < 0.02 && Math.abs(this.vp) < 0.03 && this.off(this.target) < 0.0015 && this.rings.every((b) => Math.abs(b.v) < 0.03)) {
      const was = this.x !== this.target || this.off(this.target) > 0;
      this.place(this.target);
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
    const busy = turning || this.ripple.v > 0.001 || this.flash.v > 0.001;
    // After a while untouched, half the frame rate keeps phones cool. Nobody watching a slow drift can tell.
    const calm = !busy && this.dirty <= 0 && t - this.idleAt > 25_000 && raw < 24;
    if (calm) { this.skip = !this.skip; if (this.skip) { this.last = t - raw; return; } }

    const goal = this.playing ? 1 : 0;
    this.flow += (goal - this.flow) * (1 - Math.exp(-dt * (this.playing ? 2.6 : 7)));
    if (Math.abs(goal - this.flow) < 0.004) this.flow = goal;
    const art = ARTS[wrap(Math.round(this.target))];
    this.phase += (dt * this.flow) / art.loop;
    // Run until the picture stands exactly on its mark, or it stays a fraction of a pixel aside.
    if (turning || this.x !== this.target || this.off(this.target) > 0) { this.dial(dt); this.dirty = Math.max(this.dirty, 1); }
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
    const turning = this.turning;
    // The circle belongs to the later of the two pieces: it opens on the way forward and closes back into the dial on the way back.
    const lo = Math.floor(this.p + 1e-6), f = clamp(this.p - lo, 0, 1);
    /** `k` is the share of full resolution, `past` how much more picture to draw left, right, and above and below, for the turning to use. */
    const draw = (s: 0 | 1, r: { w: number; h: number }, doc: Doc, k = 1, past?: [number, number, number]) => {
      const w = Math.max(2, r.w), h = Math.max(2, r.h);
      const { look, zone } = this.look(doc, { w, h });
      e.draw(s, look, this.phase, w * scale * k, h * scale * k, {
        width: w * this.dpr, height: h * this.dpr, tile: past ? { x: -past[0], y: -past[2], w: 1 + past[0] + past[1], h: 1 + past[2] * 2 } : undefined,
      }, zone);
    };
    const ground = this.groundRgb;
    const far = Math.hypot(Math.max(l.cx - l.x, l.x + l.w - l.cx), l.cy - l.y);
    const near = l.R - 6 - this.sunk();
    const base = {
      ground, centre: [l.cx, l.cy] as [number, number], flash: this.flash.v,
      ripple: { r: near + (far - near + 160) * this.ripple.t, v: this.ripple.v },
    };
    const doc = this.store.current;
    if (this.pair && !turning) {
      draw(0, this.pair.a, doc);
      draw(1, this.pair.b, doc);
      e.present({ ...base, a: this.pair.a, b: this.pair.b, fadeB: this.pairFade.v, grain: [doc.grain, doc.grain] });
    } else {
      const A = this.store.docFor(ARTS[wrap(lo)].id), B = this.store.docFor(ARTS[wrap(lo + 1)].id);
      const w = clamp(Math.min(l.w, l.h) * 0.16, 56, 150);
      // It starts out of sight under the rim of the dial and ends well past the last corner, so neither end of the movement is ever seen.
      const go = clamp((even(f) - LEAD) / (1 - 2 * LEAD), 0, 1);
      const r = near - w * 0.2 + (far + w * 1.6 - near) * go;
      const ring = go > 0 ? { r, w, swell: 1 + (1 - go) * 0.05, open: Math.min(1, go / 0.12) } : undefined;
      // How far a ring goes round from one piece to the next, the way the dial turns. A narrow screen has less picture beside it to turn in.
      const gap = Math.min(0.34, (0.56 * l.w) / far);
      const span = far - l.R;
      const turns = this.rings.map((b) => clamp(b.p - lo, -0.6, 1.6));
      const lock = turning ? { from: l.R, span, angles: turns.map((v) => v * gap), gap } : undefined;
      // Two pictures at once cost twice as much, so both are drawn smaller. As soon as only one shows, it is sharp again while it still moves.
      const whole = !ring || r < near - 2 ? 0 : r - w > far ? 1 : -1;
      const share = whole < 0 ? 0.8 : 1;
      // Real picture is drawn only on the side a ring turns in from, and only as far as the rings now on show need.
      const past = (on: (i: number) => boolean, off: number): [number, number, number] | undefined => {
        if (!lock) return undefined;
        let left = 0.02, right = 0.02, up = 0.02;
        turns.forEach((v, i) => {
          if (!on(i)) return;
          const a = (v - off) * gap, side = (Math.abs(a) * (l.R + span * ringAt(i + 1))) / l.w;
          if (a > 0) right = Math.max(right, side); else left = Math.max(left, side);
          up = Math.max(up, (Math.abs(a) * l.w * 0.5) / l.h);
        });
        const lens = whole < 0 ? (w * 0.3) / l.h : 0;
        return [Math.min(left, 0.4), Math.min(right, 0.4), Math.min(up + lens, 0.2)];
      };
      if (whole !== 1) draw(0, l, A, share, past((i) => l.R + span * ringAt(i + 1) > r || whole === 0, 0));
      if (whole !== 0) draw(1, l, B, share, past((i) => l.R + span * ringAt(i) < r, 1));
      e.present({ ...base, ring, lock, a: this.away && !this.dim.v ? { x: -9, y: -9, w: 1, h: 1, r: 0 } : l, grain: [A.grain, B.grain], dim: this.dim.v, focus: this.away ? { x: -99, y: -99, w: 1, h: 1, r: 0 } : this.focus });
    }
    if (!this.compiled) { this.compiled = true; void this.warm(); }
  }

  /** Compile the rest of the collection quietly, nearest pieces first. */
  private async warm() {
    const at = wrap(Math.round(this.target));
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
