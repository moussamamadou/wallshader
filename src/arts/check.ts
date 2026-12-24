import {
  clamp,
  cos,
  dot,
  float,
  length,
  mix,
  normalize,
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
  TAU,
} from '../engine/tsl';
import { noise, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** A chequered cloth pushed up from below. The squares swell where it comes toward you and pinch where it falls away. */
export const check: ArtDef = {
  id: 'check',
  name: 'Check',
  line: 'A flat grid, pushed out of shape',
  loop: 16,
  params: [
    { id: 'count', label: 'Squares', min: 1.5, max: 8, value: 3.6, ends: ['Large', 'Small'] },
    { id: 'push', label: 'Push', min: 0, max: 1.5, value: 0.9, ends: ['Flat', 'Swollen'] },
    { id: 'spread', label: 'Swellings', min: 0.4, max: 1.8, value: 0.85, ends: ['Broad', 'Tight'] },
    { id: 'shade', label: 'Shading', min: 0, max: 1.4, value: 0.8 },
    { id: 'tint', label: 'Colour spread', min: 0, max: 1.4, value: 0.8 },
    { id: 'angle', label: 'Angle', min: -1.57, max: 1.57, value: 0.5 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'push'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Flag', seed: 5, palette: ['#0b0f3a', '#2b2fd6', '#ff4f6d', '#ffb0a0', '#fff4e4'] },
    {
      name: 'Op',
      seed: 12,
      palette: ['#0b0b0d', '#1c1c1f', '#b9b5ad', '#e4dfd5', '#fbf8f0'],
      params: { tint: 0.15, push: 1.15 },
    },
    {
      name: 'Lime',
      seed: 24,
      palette: ['#041f1a', '#007a52', '#b6f52b', '#d8ff3d', '#f4ffa8'],
      params: { count: 2.8 },
    },
    {
      name: 'Hot pink',
      seed: 31,
      palette: ['#1a0430', '#7a0ad6', '#ff1f8f', '#ff6fb5', '#ffd0e6'],
      params: { angle: 0, count: 4.4 },
    },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp }) => {
    // Five long waves crossing: height in z, slope in xy. Sines, so the slope is exact and the whole cloth is cheap to draw.
    const cloth = (q: N) => {
      let sum: N = vec3(0);
      for (const [turn, f, a, o, go] of [
        [0.4, 1.25, 0.42, 0, 1],
        [1.7, 1.6, 0.34, 2.1, -1],
        [2.9, 2.05, 0.2, 4.4, 1],
        [4.3, 2.7, 0.12, 1.2, -1],
        [5.4, 3.3, 0.07, 5.2, 1],
      ]) {
        const d = vec2(Math.cos(turn), Math.sin(turn)),
          w = k.spread.mul(f);
        const at = dot(q, d)
          .mul(w)
          .add(seed.x.mul(1 + turn))
          .add(seed.y)
          .add(o)
          .add(sin(th.mul(go).add(o)).mul(motion).mul(0.7))
          .toVar();
        sum = sum.add(vec3(d.mul(cos(at)).mul(w), sin(at)).mul(a));
      }
      return sum;
    };
    const here = cloth(p).toVar(),
      h = here.z,
      g = here.xy;
    // Seen from above, what stands higher is nearer and larger.
    const slide = travel(th, motion).div(TAU).mul(2).toVar();
    const lay = (q: N, at: N) =>
      rot2(q.add(at.xy.mul(k.push).mul(-0.12)).mul(float(1).sub(at.z.mul(0.34).mul(k.push))), k.angle)
        .mul(k.count)
        .add(vec2(slide, 0));
    const u = lay(p, here).toVar(),
      d = 0.004;
    const near = (o: N) => lay(p.add(o), cloth(p.add(o)));
    const ux = near(vec2(d, 0)).sub(u).div(d).toVar(),
      uy = near(vec2(0, d)).sub(u).div(d).toVar();
    const wide = vec2(length(vec2(ux.x, uy.x)), length(vec2(ux.y, uy.y)))
      .mul(px)
      .mul(Math.PI)
      .max(1e-4)
      .toVar();
    // A soft-edged sign of the two waves, exactly one pixel wide, that fades to an even mix where squares get too small.
    const s = sin(u.mul(Math.PI)).toVar();
    const edge = clamp(s.div(wide), -1, 1);
    const on = edge.x.mul(edge.y).mul(0.5).add(0.5).toVar();
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.9)).toVar();
    const n = normalize(vec3(g.mul(k.push).mul(-0.85), 1)).toVar();
    const lit = clamp(dot(n, L).div(L.z), 0, 1.6).toVar();
    const drift = noise(vec3(p.mul(0.7).add(seed.zx), orbit.x.mul(0.3).add(5)))
      .mul(k.tint)
      .toVar();
    const dark = ramp(clamp(drift.mul(0.3).add(0.12).add(h.mul(0.06)), 0, 0.4));
    const pale = ramp(clamp(drift.mul(0.4).add(0.86).add(h.mul(0.1)), 0.45, 1));
    const col = mix(dark, pale, on)
      .mul(mix(float(1), lit.mul(0.42).add(0.6), k.shade))
      .toVar();
    return col.mul(mix(float(1), smoothstep(-0.7, 0.35, h).mul(0.12).add(0.9), k.shade));
  },
};
