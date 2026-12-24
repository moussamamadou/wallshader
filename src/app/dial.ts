import { mixHex } from '../engine/color';
import type { Layout, Tone } from './stage';
import { win } from './win';

/** What the ring measures: the moment in the loop. Every artwork has a loop, and so a scale, of its own. */
export interface Scale {
  id: string;
  /** Radians the ring turns per unit of value. */
  pitch: number;
  min: number;
  max: number;
  /** Wraps around instead of stopping. */
  loop?: boolean;
  /** Units between engraved labels, and the fine ticks between them. */
  major: number;
  minor: number;
  label: (v: number) => string;
  value: () => number;
  /** Text for assistive tech. */
  text: () => string;
  name: string;
  begin?: () => void;
  input: (v: number) => void;
  end?: (velocity: number) => void;
  step: (dir: number) => void;
  /** A tap on the ring, at the value under the finger. */
  tap?: (v: number) => void;
}

/** One artwork giving way to the next. The ring turns with the change, and the next scale comes round behind the last one. */
export interface Change {
  from: Scale;
  to: Scale;
  way: number;
  /** How far the ring has gone, from 0 to 1. */
  f: number;
  /** Radians it turns for one artwork. */
  pitch: number;
}

const RING = 58;
/** How tall the canvas is, in app.css too. */
export const TALL = 190;

/** The instrument: a disc rising from the bottom edge, engraved on canvas, turned with a finger. */
export class Dial {
  scale!: Scale;
  tone: Tone = { ground: '#111111', ink: '#ffffff', accent: '#ffffff', dark: true };
  /** 0 = sunk below the edge, 1 = up. */
  rise = { v: 0 };
  private g: CanvasRenderingContext2D;
  private key = '';
  private drag: {
    id: number;
    a: number;
    v: number;
    t: number;
    vel: number;
    moved: number;
    x: number;
    y: number;
  } | null = null;
  hot = false;
  private lit = false;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private layout: () => Layout,
    private onTouch: () => void,
    private change: () => Change | null = () => null,
  ) {
    this.g = canvas.getContext('2d')!;
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.up);
    let acc = 0;
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (win.scrolls) return;
        e.preventDefault();
        acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (Math.abs(acc) > 34) {
          this.scale.step(Math.sign(acc));
          acc = 0;
          this.onTouch();
        }
      },
      { passive: false },
    );
    // The rim lights up for whoever comes to it with the keyboard.
    for (const type of ['focus', 'blur'] as const)
      canvas.addEventListener(type, () => {
        this.lit = type === 'focus' && canvas.matches(':focus-visible');
        this.draw(true);
      });
    canvas.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (d) {
        e.preventDefault();
        e.stopPropagation();
        this.scale.step(d * (e.shiftKey ? 5 : 1));
        this.aria();
      }
    });
  }

  set(scale: Scale) {
    this.scale = scale;
    this.key = '';
    this.aria();
  }
  aria() {
    const c = this.canvas,
      s = this.scale;
    c.setAttribute('aria-label', s.name);
    c.setAttribute('aria-valuemin', String(s.min));
    c.setAttribute('aria-valuemax', String(s.max));
    c.setAttribute('aria-valuenow', String(Math.round(s.value() * 1000) / 1000));
    c.setAttribute('aria-valuetext', s.text());
  }

  private angle(e: PointerEvent) {
    const l = this.layout();
    return Math.atan2(e.clientX - l.cx, l.cy + this.drop() - e.pageY);
  }
  drop() {
    return (1 - this.rise.v) * TALL;
  }
  /** Is a point on the ring? Used so the artwork below still receives touches either side of it. */
  hits(x: number, y: number) {
    const l = this.layout();
    return Math.hypot(x - l.cx, y - l.cy - this.drop()) < l.R + 10;
  }

  private down = (e: PointerEvent) => {
    if (e.button > 0 || !this.hits(e.clientX, e.pageY)) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.drag = {
      id: e.pointerId,
      a: this.angle(e),
      v: this.scale.value(),
      t: e.timeStamp,
      vel: 0,
      moved: 0,
      x: e.clientX,
      y: e.clientY,
    };
    this.scale.begin?.();
    this.hot = true;
    this.key = '';
    this.onTouch();
  };
  private move = (e: PointerEvent) => {
    const d = this.drag,
      s = this.scale;
    if (!d || e.pointerId !== d.id) return;
    d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
    if (d.moved < 5) return;
    const a = this.angle(e);
    const dv = -(a - d.a) / s.pitch;
    let v = d.v + dv;
    if (!s.loop) v = Math.min(s.max, Math.max(s.min, v));
    const dt = Math.max(1, e.timeStamp - d.t);
    d.vel = d.vel * 0.7 + ((v - d.v) / dt) * 0.3;
    d.a = a;
    d.v = v;
    d.t = e.timeStamp;
    s.input(v);
    this.onTouch();
  };
  private up = (e: PointerEvent) => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    this.hot = false;
    this.key = '';
    this.scale.end?.(e.timeStamp - d.t > 70 ? 0 : d.vel * 1000);
    if (d.moved < 5 && e.type === 'pointerup') this.scale.tap?.(this.scale.value() + this.angle(e) / this.scale.pitch);
    this.aria();
  };

  draw(force = false) {
    const l = this.layout(),
      s = this.scale;
    if (!s) return;
    // The size is known, never asked for: this runs on every frame, and asking would force a layout.
    const W = win.w,
      H = TALL;
    const v = s.value(),
      c = this.change();
    const key = [
      W,
      H,
      l.cx.toFixed(1),
      l.cy.toFixed(1),
      l.R.toFixed(1),
      v.toFixed(4),
      this.rise.v.toFixed(3),
      c ? `${c.from.id} ${c.to.id} ${(c.way * c.f).toFixed(4)}` : '',
      this.tone.ground,
      this.tone.accent,
      s.id,
      this.hot,
    ].join();
    if (!force && key === this.key) return;
    this.key = key;
    const dpr = Math.min(devicePixelRatio || 1, 2.5);
    if (this.canvas.width !== Math.round(W * dpr) || this.canvas.height !== Math.round(H * dpr)) {
      this.canvas.width = Math.round(W * dpr);
      this.canvas.height = Math.round(H * dpr);
    }
    const g = this.g;
    const top = win.h - H;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (this.rise.v < 0.01) return;
    const cx = l.cx,
      cy = l.cy - top + this.drop(),
      R = l.R;
    const { ground, ink, accent, dark } = this.tone;
    const half = Math.min(Math.acos(Math.max(-1, Math.min(1, (l.cy + this.drop() - win.h) / R))) + 0.03, Math.PI / 2);

    // Body, then a second, slightly raised disc inside the ring.
    g.fillStyle = mixHex(ground, ink, dark ? 0.045 : 0);
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = mixHex(ground, ink, dark ? 0.0 : 0.05);
    g.beginPath();
    g.arc(cx, cy, R - RING, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = mixHex(ground, ink, 0.24);
    g.beginPath();
    g.arc(cx, cy, R - RING, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = mixHex(ground, ink, dark ? 0.42 : 0.3);
    g.beginPath();
    g.arc(cx, cy, R - 0.5, 0, Math.PI * 2);
    g.stroke();

    if (this.lit) {
      g.lineWidth = 4;
      g.strokeStyle = ink;
      g.beginPath();
      g.arc(cx, cy, R - 2, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 1;
    }

    const ray = (a: number, r0: number, r1: number) => {
      const sn = Math.sin(a),
        cs = Math.cos(a);
      g.moveTo(cx + sn * r0, cy - cs * r0);
      g.lineTo(cx + sn * r1, cy - cs * r1);
    };

    // Two scales are never legible at once: the last one is gone before the next one shows. Only the knurling runs on between them.
    const engrave = (sc: Scale, rim: number, shift: number, alpha = 1) => {
      const at = sc.value();
      // Knurling: turns with the ring, so movement is felt even between marks.
      const kn = 0.0052 * (900 / R);
      const off = (((-at * sc.pitch + shift) % kn) + kn) % kn;
      g.globalAlpha = 0.34 * rim;
      g.strokeStyle = ink;
      g.lineWidth = 1;
      g.beginPath();
      for (let a = -half + off; a < half; a += kn) ray(a, R - 1, R - 6);
      g.stroke();
      if (!alpha) {
        g.globalAlpha = 1;
        return;
      }
      const first = Math.floor((at - half / sc.pitch) / sc.minor),
        last = Math.ceil((at + half / sc.pitch) / sc.minor);
      for (let i = first; i <= last; i++) {
        const val = i * sc.minor;
        if (!sc.loop && (val < sc.min - 1e-6 || val > sc.max + 1e-6)) continue;
        const a = (val - at) * sc.pitch + shift;
        if (Math.abs(a) > half) continue;
        const ratio = val / sc.major;
        const major = Math.abs(ratio - Math.round(ratio)) < 1e-4;
        const near = Math.max(0, 1 - Math.abs(a) / (half * 1.02));
        g.globalAlpha = alpha * (major ? 0.72 + 0.28 * near : 0.2 + 0.35 * near);
        if (major) {
          this.text(
            sc.label(val),
            cx,
            cy,
            R - 37,
            a,
            Math.abs(val - at) < sc.major * 0.5 ? ink : mixHex(ground, ink, 0.8),
          );
        } else {
          g.strokeStyle = ink;
          g.beginPath();
          ray(a, R - 12, R - 19);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
    };
    if (c) {
      engrave(c.from, 1 - c.f, -c.way * c.f * c.pitch, Math.max(0, 1 - c.f / 0.45));
      engrave(c.to, c.f, c.way * (1 - c.f) * c.pitch, Math.max(0, (c.f - 0.45) / 0.55));
    } else engrave(s, 1, 0);

    // Index mark. It is the one thing that never turns.
    g.fillStyle = accent;
    g.beginPath();
    g.moveTo(cx - 6, cy - R - 1);
    g.lineTo(cx + 6, cy - R - 1);
    g.lineTo(cx, cy - R + (this.hot ? 14 : 11));
    g.closePath();
    g.fill();
  }

  /** Lettering that follows the ring, set glyph by glyph like an engraving machine would. */
  private text(str: string, cx: number, cy: number, r: number, a: number, color: string) {
    const g = this.g;
    g.font = '600 17px "Mona Sans Variable", system-ui, sans-serif';
    (g as any).fontStretch = 'expanded';
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const total = g.measureText(str).width;
    for (let i = 0; i < str.length; i++) {
      const before = g.measureText(str.slice(0, i)).width,
        w = g.measureText(str.slice(0, i + 1)).width - before;
      const th = a + (before + w / 2 - total / 2) / r;
      g.save();
      g.translate(cx + Math.sin(th) * r, cy - Math.cos(th) * r);
      g.rotate(th);
      g.fillText(str[i], 0, 0);
      g.restore();
    }
  }
}
