import {
  If,
  Loop,
  abs,
  atan,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  length,
  max,
  pow,
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash22, noise, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Turned metal discs lying over each other. Their grooves gather the light into fans, which go round one way on some and the other way on the rest. */
export const lathe: ArtDef = {
  id: 'lathe',
  name: 'Lathe',
  line: 'Brushed discs whose fans of light keep turning',
  loop: 9,
  params: [
    { id: 'size', label: 'Discs', min: 0.7, max: 1.5, value: 1, ends: ['Small', 'Large'] },
    { id: 'fan', label: 'Fans', min: 2, max: 12, value: 5, ends: ['Wide', 'Narrow'] },
    { id: 'brush', label: 'Brushing', min: 0, max: 1.6, value: 0.9, ends: ['Polished', 'Brushed'] },
    { id: 'grooves', label: 'Grooves', min: 0, max: 1, value: 0.45, ends: ['Smooth', 'Ribbed'] },
    { id: 'shadow', label: 'Shadow', min: 0, max: 1, value: 0.8, ends: ['Flat', 'Raised'] },
    { id: 'glow', label: 'Light', min: 0.5, max: 1.5, value: 1, ends: ['Dark', 'Bright'] },
  ],
  grab: ['fan', 'size'],
  poses: { phone: { x: 0, y: 0, zoom: 1, turn: 0.12 }, desktop: { x: 0, y: 0, zoom: 0.9, turn: -0.3 } },
  presets: [
    { name: 'Steel blue', seed: 14, palette: ['#020a14', '#0a3ab0', '#1090ff', '#6ff0ff', '#ffffff'], grain: 0.08 },
    { name: 'Sunset', seed: 11, palette: ['#0b0318', '#4a14b8', '#ff2f5c', '#ffa030', '#fff4d8'], grain: 0.08 },
    {
      name: 'Copper',
      seed: 23,
      palette: ['#100302', '#7c1408', '#f04a10', '#ffb03c', '#fff3cc'],
      params: { size: 1.2 },
      grain: 0.08,
    },
    {
      name: 'Beetle',
      seed: 35,
      palette: ['#040316', '#3a10b0', '#00a88c', '#8af53c', '#fdffd8'],
      params: { fan: 7 },
      grain: 0.08,
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const cell = 2.3;
    const g = p.div(k.size).toVar(),
      aa = px.div(k.size).toVar();
    const go = travel(th, motion).mul(0.5).toVar();
    const col = vec3(0).toVar(),
      left = float(1).toVar();
    // Eight layers, front to back. A disc never leaves its own square of its layer, so one look per layer finds it, and because every
    // layer is laid out differently the discs overlap in all directions instead of lying in rows.
    Loop(8, ({ i }: { i: N }) => {
      const n = float(i).toVar();
      const slide = vec2(n.mul(0.7549), n.mul(0.5698)).add(seed.xy.mul(0.37)).mul(cell).toVar();
      const square = floor(g.add(slide).div(cell)).toVar();
      const h = hash22(square.add(seed.xy).add(n.mul(17))).toVar(),
        h2 = hash22(square.add(seed.yz).add(n.mul(29))).toVar();
      const R = h2.x.mul(0.36).add(0.7).toVar();
      const drift = vec2(cos(th.add(h.x.mul(6.2832))), sin(th.add(h.x.mul(6.2832))))
        .mul(motion.min(1.5))
        .mul(0.03);
      const at = square
        .add(0.5)
        .mul(cell)
        .sub(slide)
        .add(h.sub(0.5).mul(float(cell - 0.1).sub(R.mul(2))))
        .add(drift);
      const d = g.sub(at).toVar(),
        l = length(d).toVar(),
        rim = R.sub(l).toVar();
      const cover = smoothstep(aa.mul(-0.8), aa.mul(0.8), rim).mul(left).toVar();
      If(cover.greaterThan(0.002), () => {
        const way = smoothstep(0.49, 0.51, h2.y).mul(2).sub(1).toVar();
        // Scratches finer than a pixel would sparkle, so they fade out first.
        const fine = noise(vec3(l.mul(110), h.x.mul(90), 1)).mul(smoothstep(0.013, 0.004, aa)),
          coarse = noise(vec3(l.mul(42), h.y.mul(90), 2)).mul(smoothstep(0.035, 0.01, aa));
        const scratch = fine.mul(0.5).add(coarse.mul(0.6)).mul(k.brush).toVar();
        const a = atan(d.y, d.x).sub(way.mul(go)).sub(h.y.mul(6.2832)).add(scratch.mul(0.36)).toVar();
        const wide = pow(abs(cos(a)), k.fan).toVar(),
          thin = pow(abs(cos(a.add(1.15))), k.fan.mul(3.4)).toVar();
        const metal = ramp(wide.mul(0.66).add(thin.mul(0.42)).add(0.09).add(scratch.mul(0.05)))
          .mul(wide.mul(1.05).add(thin.mul(0.8)).add(0.15).mul(k.glow))
          .toVar();
        metal.mulAssign(
          float(1).sub(
            sin(l.mul(40))
              .mul(0.5)
              .add(0.5)
              .mul(k.grooves)
              .mul(0.42)
              .mul(smoothstep(0.05, 0.02, aa)),
          ),
        );
        const line = max(aa, 0.007);
        metal.mulAssign(float(1).sub(exp(abs(rim.sub(0.042)).div(line).negate()).mul(0.5)));
        metal.addAssign(c[4].mul(exp(abs(rim.sub(0.012)).div(line).negate())).mul(wide.mul(0.75).add(0.1)));
        col.addAssign(metal.mul(cover));
        left.subAssign(cover);
      });
      // What lies further back is in this disc's shadow.
      const shade = float(1).sub(exp(max(rim.negate(), 0).div(-0.12)).mul(k.shadow).mul(0.92));
      left.mulAssign(shade);
    });
    return col.add(ramp(float(0.03)).mul(clamp(dot(left, 1), 0, 1)));
  },
};
