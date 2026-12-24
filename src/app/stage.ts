import gsap from 'gsap';
import { ARTS } from '../arts';
import { hexToOklab, hexToRgb, mixHex, oklabToHex, contrast, luminance, type RGB } from '../engine/color';
import { Engine, type Rect } from '../engine/engine';
import type { View } from '../engine/piece';
import type { Zone } from './exporter';
import type { Look } from '../engine/types';
import { lookOf, type Doc, type Store } from './store';
import type { Sound } from './sound';
import { win } from './win';

const N = ARTS.length;
/*
 * One clock. Where the dial stands, `x`, decides where everything else is: the circle, how far the pictures have turned, the title, the colours
 * and the clicks. Nothing trails behind on a timer of its own, so it all starts together, follows a hand exactly and lands on the same beat.
 */
/** The circle comes out just after the dial starts. */
const LEAD = 0.015;
/** The dial covers most of its way early and then eases in. Undoing a little of that lets the circle leave fast and still climb until it lands. */
const even = (f: number) => f * 0.7 + (1 - Math.sqrt(1 - f)) * 0.3;
/** The circle has covered the last corner at this share of the change, so the next picture is already sharp when it settles. */
const COVERED = 0.92;
/** How far the shadow of the circle reaches over the last picture, as a share of the circle's whole journey. */
const SHADOW = 0.72;
/** How much further the pictures turn than the dial beside them, and how much later in the change, so the turn is still going on as the circle passes. */
const TURN = 1.9,
  LATER = 1.5;
export const wrap = (i: number, n = N) => ((i % n) + n) % n;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Part of a picture, as shares of its size. */
type Tile = NonNullable<View['tile']>;

export interface Tone {
  ground: string;
  ink: string;
  accent: string;
  dark: boolean;
}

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
  const best = doc.palette
    .map((hex, i) => ({ hex, c: Math.hypot(labs[i][1], labs[i][2]), k: contrast(luminance(hex), gl) }))
    .filter((s) => s.k > 3)
    .sort((p, q) => q.c - p.c)[0];
  return {
    ground,
    ink: dark ? '#f6f2ea' : '#17150f',
    accent: best && best.c > 0.04 ? best.hex : dark ? '#f6f2ea' : '#17150f',
    dark,
  };
}

/** The room part of the way from one piece's colours to the next. */
export const toneBetween = (a: Tone, b: Tone, k: number): Tone =>
  k <= 0
    ? a
    : k >= 1
      ? b
      : {
          ground: mixHex(a.ground, b.ground, k),
          ink: mixHex(a.ink, b.ink, k),
          accent: mixHex(a.accent, b.accent, k),
          dark: k < 0.5 ? a.dark : b.dark,
        };

export interface Layout {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  l: number;
  cx: number;
  cy: number;
  R: number;
}
export interface PairLayout {
  a: Rect;
  b: Rect;
}

/** One rectangle with a picture of its own. */
export interface Panel {
  rect: Rect;
  look: Look;
  zone: Zone;
}
/** What to draw while one device becomes another. */
export interface Scene {
  a: Panel;
  b?: Panel & { fade: number };
  focus?: Rect;
  dim: number;
  lit: number;
  fadeA: number;
  bare: number;
  gap: number;
}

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
  look: (doc: Doc, r: { w: number; h: number }) => { look: Look; zone: Zone } = (doc, r) => ({
    look: { ...lookOf(doc, r.w / r.h), quiet: 0 },
    zone: [0.2, 0.2, 0],
  });
  /** The two looks to draw while one melts into the other, and how far that has come. The app replaces this. */
  melt: (doc: Doc) => { a: Doc; b: Doc; v: number; inward: boolean } | null = () => null;
  /**
   * One look opening over another in a circle, from the button that asked for it, or closing back into it. `v` is how far the circle is open.
   * The app replaces this.
   */
  iris: (doc: Doc) => { outer: Doc; inner: Doc; v: number; x: number; y: number } | null = () => null;
  /** While one device becomes another, the app says what stands where. A turn of the dial ends it. */
  scene: (() => Scene) | null = null;
  onTurn?: () => void;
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
  /** How far the dial itself turns from one piece to the next, in radians. The pictures beside it turn the same way, and further. */
  geared: () => number = () => 0.3;
  /** The piece the dial last stood on. The circle rises from it whichever way the dial turns. */
  private base: number;
  private way = 1;
  /** Whether the circle has left the dial. */
  private out = false;
  /** The dial's place at the last step, so a jump of the hand is shared out over the frame. */
  private was: number;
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

  constructor(
    readonly engine: Engine,
    private store: Store,
    private sound: Sound,
    start: number,
  ) {
    this.x = this.was = this.base = this.target = this.announced = start;
    store.on(() => this.poke());
    if (this.reduced) {
      this.playing = false;
      this.flow = 0;
    }
  }

  poke() {
    this.dirty = 3;
    this.idleAt = performance.now();
  }
  setGround(hex: string) {
    this.groundRgb = hexToRgb(hex);
    this.poke();
  }
  get dpr() {
    return Math.min(devicePixelRatio || 1, 2);
  }
  resize() {
    this.engine.size(win.w, win.h, this.dpr);
    this.poke();
  }

  get turning(): boolean {
    return this.dragging || this.x !== Math.round(this.target);
  }
  private place(at: number) {
    this.x = this.was = this.base = at;
    this.vx = 0;
    this.out = false;
  }

  /** How far the hand turns the dial, in radians, to go from one piece to the next: the width of the picture seen from the hub. */
  get slot() {
    const l = this.layout;
    const half = Math.max(
      ...[
        [l.x, l.y + l.h],
        [l.x + l.w, l.y + l.h],
        [l.x, l.y],
        [l.x + l.w, l.y],
      ].map(([px, py]) => Math.abs(Math.atan2(px - l.cx, l.cy - py))),
    );
    return Math.min(half * 2 + 0.02, Math.PI * 1.2);
  }

  /** Turn to a neighbouring detent, or directly to any piece by the short way round. */
  turn(by: number) {
    this.target = Math.round(this.target) + by;
    this.settle();
  }
  /** Change to a neighbouring piece at once, where there is no single picture for the circle to cross. */
  jump(by: number) {
    this.place(Math.round(this.target) + by);
    this.target = this.x;
    this.settle();
  }
  goTo(index: number) {
    const at = Math.round(this.target);
    let d = wrap(index) - wrap(at);
    if (d > N / 2) d -= N;
    if (d < -N / 2) d += N;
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
    if (this.target !== this.announced) {
      this.announced = this.target;
      this.onSettle?.(wrap(this.target));
    }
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
  stop() {
    this.playing = false;
    this.flow = 0;
    this.poke();
  }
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

  private dial(dt: number) {
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    const from = this.was,
      hand = this.x;
    for (let s = 1; s <= steps; s++) {
      if (this.dragging) this.x = from + (hand - from) * (s / steps);
      else {
        // It arrives with a little speed left and stops dead on the mark, the way a detent catches. That stop is the beat the rest lands on.
        const k = 58,
          left = this.target - this.x;
        this.vx += (k * left - 2 * Math.sqrt(k) * 0.86 * this.vx) * h;
        this.x += this.vx * h;
        if (left && left * (this.target - this.x) <= 0) {
          this.x = this.target;
          this.vx = 0;
          if (this.x === this.base) this.sound.lock();
        }
      }
      this.pass();
    }
    if (this.dragging) this.vx = (hand - from) / Math.max(dt, 0.004);
    this.was = this.x;
  }

  /** Keep count of the pieces the dial has passed, and click as the circle leaves the dial and as the next piece locks. */
  private pass() {
    const gone = Math.trunc(this.x - this.base);
    if (gone) {
      this.base += gone;
      this.out = false;
      this.sound.lock();
    }
    if (this.x !== this.base) this.way = Math.sign(this.x - this.base);
    const out = this.train().go > 0;
    if (out && !this.out) this.sound.detent();
    this.out = out;
  }

  /** How far the dial has turned from the last piece towards the next, and how far the change has come. */
  private train() {
    const f = Math.min(1, Math.abs(this.x - this.base));
    return { f, go: clamp((even(f) - LEAD) / (1 - 2 * LEAD), 0, 1) };
  }

  /**
   * The change now: the piece the dial comes from and the one it goes to, how far it has come, and the circle between the two pictures. `r` is its
   * edge and `shadow` how far its shadow reaches. It leaves from under the rim of the dial, its shadow growing as it rises, and goes up past the last
   * corner, on the way back as on the way forward.
   */
  front() {
    const l = this.layout,
      { f, go } = this.train();
    const far = Math.hypot(Math.max(l.cx - l.x, l.x + l.w - l.cx), l.cy - l.y),
      near = l.R - 6 - this.sunk();
    return {
      from: this.base,
      to: this.base + this.way,
      way: this.way,
      f,
      go,
      far,
      near,
      shadow: (far - near) * SHADOW * (1 - (1 - go) ** 4),
      r: near + (far + 1 - near) * Math.min(1, go / COVERED),
    };
  }

  /**
   * The part of a picture that shows between two distances from the dial's centre while it is turned by `angle` and `swell` times its size, as shares
   * of the picture. It can run past the picture's own edge. Only this part is drawn, so there is picture wherever it turns in from and none to spare.
   */
  private shown(inner: number, outer: number, angle: number, swell: number): Tile {
    const { x, y, w, h, cx, cy } = this.layout,
      c = Math.cos(angle) / swell,
      n = Math.sin(angle) / swell;
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      foot = -Infinity;
    const add = (px: number, py: number) => {
      const u = (px * c - py * n + cx - x) / w,
        v = (px * n + py * c + cy - y) / h;
      left = Math.min(left, u);
      right = Math.max(right, u);
      top = Math.min(top, v);
      foot = Math.max(foot, v);
    };
    // Its outline is made of the sides of the screen and the circle, so points along those are enough.
    const side = (px: number, py: number) => {
      const d = Math.hypot(px, py);
      if (d >= inner - 1 && d <= outer + 1) add(px, py);
    };
    const STEPS = 64;
    for (let i = 0; i <= STEPS; i++) {
      const across = x - cx + (w * i) / STEPS,
        down = y - cy + (h * i) / STEPS;
      side(across, y - cy);
      side(across, y + h - cy);
      side(x - cx, down);
      side(x + w - cx, down);
      for (const d of [inner, outer]) {
        const px = across,
          py = -Math.sqrt(Math.max(0, d * d - px * px));
        if (d > Math.abs(px) && py >= y - cy && py <= y + h - cy) add(px, py);
      }
    }
    if (left > right) return { x: 0, y: 0, w: 1, h: 1 };
    const spare = 0.03;
    return { x: left - spare, y: top - spare, w: right - left + 2 * spare, h: foot - top + 2 * spare };
  }

  start() {
    const loop = (t: number) => {
      requestAnimationFrame(loop);
      this.tick(t);
    };
    requestAnimationFrame(loop);
  }

  private tick(t: number) {
    const raw = t - this.last;
    if (this.last && raw < 4) return;
    this.last = t;
    if (this.hold || document.hidden) {
      this.frameMs = 16;
      return;
    }
    const dt = Math.min(raw / 1000, 0.05);
    const turning = this.turning;
    const busy = turning || this.ripple.v > 0.001 || this.flash.v > 0.001;
    // After a while untouched, half the frame rate keeps phones cool. Nobody watching a slow drift can tell.
    const calm = !busy && this.dirty <= 0 && t - this.idleAt > 25_000 && raw < 24;
    if (calm) {
      this.skip = !this.skip;
      if (this.skip) {
        this.last = t - raw;
        return;
      }
    }

    const goal = this.playing ? 1 : 0;
    this.flow += (goal - this.flow) * (1 - Math.exp(-dt * (this.playing ? 2.6 : 7)));
    if (Math.abs(goal - this.flow) < 0.004) this.flow = goal;
    const art = ARTS[wrap(Math.round(this.target))];
    this.phase += (dt * this.flow) / art.loop;
    // Run until the picture stands exactly on its mark, or it stays a fraction of a pixel aside.
    if (turning) {
      this.dial(dt);
      this.dirty = Math.max(this.dirty, 1);
    }
    const live = this.flow > 0 || busy;
    if (!live && this.dirty <= 0) {
      this.onFrame?.(false);
      return;
    }
    this.dirty--;

    this.adapt(raw, live);
    this.paint(live || this.dirty > 0);
    this.onFrame?.(true);
  }

  /** Trade resolution for smoothness, slowly and with memory, so it settles instead of hunting. */
  private adapt(raw: number, live: boolean) {
    if (!live || raw > 400) return;
    this.frameMs += (raw - this.frameMs) * 0.08;
    if (this.frameMs > 21) {
      this.slowFor++;
      this.fastFor = 0;
    } else if (this.frameMs < 17.6) {
      this.fastFor++;
      this.slowFor = 0;
    } else {
      this.slowFor = this.fastFor = 0;
    }
    if (this.slowFor > 14 && this.q > 0.36) {
      this.q = Math.max(0.36, this.q * (this.frameMs > 45 ? 0.68 : 0.86));
      this.slowFor = 0;
      this.frameMs = 16;
      this.ceiling = Math.min(this.ceiling, this.q * 1.1);
    }
    if (this.fastFor > 150 && this.q < this.ceiling) {
      this.q = Math.min(this.ceiling, this.q * 1.08);
      this.fastFor = 0;
    }
  }
  private ceiling = 1;
  /** Called on a new piece: the old limit may not apply to it. */
  relax() {
    this.ceiling = 1;
    this.fastFor = 0;
  }
  get quality() {
    return this.q;
  }

  private paint(live: boolean) {
    if (this.scene && this.turning) this.onTurn?.();
    const l = this.layout,
      e = this.engine;
    const q = live ? this.q : 1;
    const scale = this.dpr * q;
    const turning = this.turning;
    const { from, to, way, f, go, far, near, shadow, r } = this.front();
    /** `k` is the share of full resolution, and `tile` the part of the picture to draw, as shares of its size. */
    const draw = (s: 0 | 1 | 2 | 3, r: { w: number; h: number }, doc: Doc, k = 1, tile?: Tile, as?: Panel) => {
      const w = Math.max(2, r.w),
        h = Math.max(2, r.h);
      const { look, zone } = as ?? this.look(doc, { w, h });
      e.draw(
        s,
        look,
        this.phase,
        w * scale * k,
        h * scale * k,
        {
          width: w * this.dpr,
          height: h * this.dpr,
          tile,
        },
        zone,
      );
    };
    const ground = this.groundRgb;
    const base = {
      ground,
      centre: [l.cx, l.cy] as [number, number],
      flash: this.flash.v,
      ripple: { r: near + (far - near + 160) * this.ripple.t, v: this.ripple.v },
    };
    const doc = this.store.current;
    const scene = turning ? null : this.scene?.();
    if (scene) {
      const { a, b, ...rest } = scene;
      draw(0, a.rect, doc, 1, undefined, a);
      if (b) draw(1, b.rect, doc, 1, undefined, b);
      e.present({ ...base, ...rest, a: a.rect, b: b?.rect, fadeB: b?.fade, grain: [doc.grain, doc.grain] });
    } else if (!turning && this.iris(doc)) {
      const { outer, inner, v, x, y } = this.iris(doc)!,
        rects = this.pair ? [this.pair.a, this.pair.b] : [l];
      // From the nearest point of the picture to its furthest corner, so the circle is seen from the first moment to the last.
      const reach = rects.map((q) => {
        const dx = Math.max(q.x - x, 0, x - q.x - q.w),
          dy = Math.max(q.y - y, 0, y - q.y - q.h);
        return [
          Math.hypot(dx, dy),
          Math.hypot(Math.max(x - q.x, q.x + q.w - x), Math.max(y - q.y, q.y + q.h - y)),
        ] as const;
      });
      const first = Math.max(30, Math.min(...reach.map((q) => q[0]))),
        last = Math.max(...reach.map((q) => q[1]));
      const open = first + (last + 2 - first) * v,
        n = rects.length;
      rects.forEach((q, i) => {
        const [near, end] = reach[i];
        if (open < end) draw(i as 0 | 1, q, outer, 0.75);
        if (open > near) draw((i + n) as 1 | 2 | 3, q, inner, open < end ? 0.75 : 1);
      });
      e.present({
        ...base,
        centre: [x, y],
        change: {
          r: open,
          shadow: 1 + (last - first) * 0.3 * Math.min(1, v * 5),
          turn: [0, 0],
          swell: 1 + (1 - v) * 0.1,
        },
        a: rects[0],
        b: rects[1],
        fadeB: this.pair ? this.pairFade.v : undefined,
        grain: [outer.grain, inner.grain],
        dim: this.pair ? 0 : this.dim.v,
        focus: this.focus,
      });
    } else if (this.pair && !turning) {
      draw(0, this.pair.a, doc);
      draw(1, this.pair.b, doc);
      e.present({ ...base, a: this.pair.a, b: this.pair.b, fadeB: this.pairFade.v, grain: [doc.grain, doc.grain] });
    } else {
      const melt = turning ? null : this.melt(doc);
      const A = melt?.a ?? this.store.docFor(ARTS[wrap(from)].id),
        B = melt?.b ?? this.store.docFor(ARTS[wrap(to)].id);
      // Both pictures turn with the dial, and further than it does. Where the screen is narrow they turn less, as there is less picture beside it to
      // turn in.
      const angle = Math.min(this.geared() * TURN, (1.1 * l.w) / far) * way,
        turned = f ** LATER,
        turn: [number, number] = [turned * angle, (turned - 1) * angle];
      const swell = 1 + (1 - go) * 0.05,
        change = go > 0 ? { r, shadow, turn, swell } : undefined;
      // Two pictures at once cost twice as much, so both are drawn smaller. As soon as only one shows, it is sharp again while it still moves.
      const whole = melt ? -1 : !change ? 0 : r > far ? 1 : -1;
      const share = whole < 0 ? 0.75 : 1;
      if (whole !== 1) draw(0, l, A, share, change && this.shown(r, far, turn[0], 1));
      if (whole !== 0) draw(1, l, B, share, change && this.shown(0, r, turn[1], swell));
      e.present({
        ...base,
        change,
        melt: melt ? { v: melt.v, near, far, inward: melt.inward } : undefined,
        a: this.away && !this.dim.v ? { x: -9, y: -9, w: 1, h: 1, r: 0 } : l,
        grain: [A.grain, B.grain],
        dim: this.dim.v,
        focus: this.away ? { x: -99, y: -99, w: 1, h: 1, r: 0 } : this.focus,
      });
    }
    if (!this.compiled) {
      this.compiled = true;
      void this.warm();
    }
  }

  /** Compile the rest of the collection quietly, nearest pieces first. */
  private async warm() {
    const at = wrap(Math.round(this.target));
    const order = ARTS.map((_, i) => i).sort(
      (a, b) => Math.min(wrap(a - at), wrap(at - a)) - Math.min(wrap(b - at), wrap(at - b)),
    );
    for (const i of order) {
      const piece = this.engine.piece(ARTS[i].id);
      if (piece.ready) continue;
      await new Promise((r) => setTimeout(r, 260));
      while (this.hold || this.turning) await new Promise((r) => setTimeout(r, 200));
      await piece
        .compile(this.engine.renderer, this.engine.live[0])
        .catch((err) => console.warn(`Could not prepare ${ARTS[i].id}`, err));
    }
  }
}
