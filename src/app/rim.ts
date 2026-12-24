import type { Rect } from '../engine/engine';
import { win } from './win';

/** The edge of one device: the glass it goes round, its black border and its metal in pixels, and the spine of a folded phone. */
export interface Edge {
  rect: Rect;
  bezel: number;
  rim: number;
  metal: string;
  /** How far the spine stands out, from 0 to 1. */
  spine: number;
  alpha?: number;
}

/**
 * Devices drawn while they change shape. Stretching a finished frame would thicken two of its sides and flatten its corners, so for as long as
 * the proportions are wrong the frame is drawn here at its true size, and the laid out one waits.
 */
export class Rim {
  private g: CanvasRenderingContext2D;
  private clean = true;
  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
  }

  /** Back to front: each device hides what it stands on. */
  draw(list: Edge[]) {
    if (!list.length && this.clean) return;
    const c = this.canvas,
      g = this.g,
      dpr = Math.min(devicePixelRatio || 1, 2),
      W = Math.round(win.w * dpr),
      H = Math.round(win.h * dpr);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, win.w, win.h);
    this.clean = !list.length;
    for (const { rect: r, bezel, rim, metal, spine, alpha = 1 } of list) {
      if (alpha <= 0) continue;
      g.globalAlpha = alpha;
      const box = (by: number) => {
        const right = r.r && r.r + by,
          left = (r.l ?? r.r) && (r.l ?? r.r) + by;
        g.roundRect(r.x - by, r.y - by, r.w + by * 2, r.h + by * 2, [left, right, right, left]);
      };
      const ring = (by: number, colour: string) => {
        g.fillStyle = colour;
        g.beginPath();
        box(by);
        box(0);
        g.fill('evenodd');
      };
      const edge = bezel + rim;
      g.globalCompositeOperation = 'destination-out';
      g.beginPath();
      box(edge);
      g.fill();
      g.globalCompositeOperation = 'source-over';
      ring(edge, metal);
      ring(bezel, '#08080a');
      if (spine < 0.01) continue;
      const w = r.h * 0.019 * spine,
        x = r.x - edge - w,
        round = Math.min(w, r.h * 0.014),
        fade = g.createLinearGradient(x, 0, x + w, 0);
      fade.addColorStop(0, metal);
      fade.addColorStop(0.6, '#151518');
      fade.addColorStop(1, '#040405');
      g.fillStyle = fade;
      g.beginPath();
      g.roundRect(x, r.y + r.h * 0.001, w, r.h * 0.998, [round, 0, 0, round]);
      g.fill();
    }
    g.globalAlpha = 1;
  }
}
