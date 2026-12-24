import type { Tone } from './stage';

/** The ring round Freeze: sixty marks that turn once a loop, and an arc for how far in a held frame lies. Drawn, not laid out, because it moves on every frame. */
export class Gauge {
  private g: CanvasRenderingContext2D;
  private key = '';
  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d')!;
  }

  draw(turn: number, arc: number, { ink, accent }: Tone) {
    const dpr = Math.min(devicePixelRatio || 1, 3),
      key = [turn.toFixed(5), arc.toFixed(5), ink, accent, dpr].join();
    if (key === this.key) return;
    this.key = key;
    const c = this.canvas,
      g = this.g,
      side = Math.round(88 * dpr);
    if (c.width !== side) c.width = c.height = side;
    g.setTransform(dpr, 0, 0, dpr, side / 2, side / 2);
    g.clearRect(-44, -44, 88, 88);
    g.globalAlpha = 0.5;
    g.strokeStyle = ink;
    g.lineWidth = 1.1;
    g.beginPath();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60 - turn) * Math.PI * 2,
        r = i % 5 ? 40.5 : 38.5,
        sn = Math.sin(a),
        cs = -Math.cos(a);
      g.moveTo(sn * r, cs * r);
      g.lineTo(sn * 43, cs * 43);
    }
    g.stroke();
    if (arc <= 0) return;
    g.globalAlpha = 1;
    g.strokeStyle = accent;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, 41, -Math.PI / 2, -Math.PI / 2 + Math.min(arc, 0.9999) * Math.PI * 2);
    g.stroke();
  }
}
