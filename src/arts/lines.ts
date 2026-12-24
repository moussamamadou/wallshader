import {
  Fn,
  abs,
  clamp,
  cos,
  dot,
  float,
  floor,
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
import { hash11, noise, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Straight lines drawn over something that is not flat. The shape underneath is never shown, only what it does to the lines. */
export const lines: ArtDef = {
  id: 'lines',
  name: 'Lines',
  line: 'Straight lines over a hidden shape',
  loop: 16,
  params: [
    { id: 'count', label: 'Lines', min: 3, max: 16, value: 7.5, ends: ['Few', 'Many'] },
    { id: 'push', label: 'Push', min: 0, max: 1.5, value: 0.78, ends: ['Straight', 'Pushed'] },
    { id: 'weight', label: 'Weight', min: 0.15, max: 0.9, value: 0.56, ends: ['Fine', 'Heavy'] },
    { id: 'swell', label: 'Thick and thin', min: 0, max: 1.4, value: 0.8 },
    { id: 'tint', label: 'Colour spread', min: 0, max: 1.4, value: 0.9 },
    { id: 'angle', label: 'Angle', min: -1.57, max: 1.57, value: 0.35 },
  ],
  grab: ['angle', 'push'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Current', seed: 9, palette: ['#0a0a3c', '#3a22d8', '#f2387f', '#ff9a52', '#fff0d2'] },
    {
      name: 'Black and cream',
      seed: 16,
      palette: ['#0c0c0e', '#29282b', '#8d8983', '#e3dccf', '#faf5ea'],
      params: { tint: 0.1, weight: 0.5, swell: 0.5, push: 0.55, angle: 0, count: 10 },
    },
    {
      name: 'Electric',
      seed: 28,
      palette: ['#02102e', '#0647c9', '#17b1f2', '#8af0d8', '#fbffe8'],
      params: { angle: -0.5 },
    },
    {
      name: 'Chilli',
      seed: 33,
      palette: ['#ffe9c7', '#ffc06b', '#ff5a2b', '#c4002f', '#3d0016'],
      params: { count: 5.5 },
    },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp }) => {
    const shape = Fn(([v]: N[]) =>
      noise(vec3(v.mul(0.95).add(seed.xy), seed.z.add(orbit.x.mul(0.4)))).add(
        noise(vec3(v.mul(1.7).add(seed.yz), orbit.y.mul(0.4))).mul(0.28),
      ),
    );
    const q = rot2(p, k.angle.negate()).toVar(),
      e = 0.012;
    const h = shape(q).toVar();
    const g = vec2(shape(q.add(vec2(e, 0))).sub(h), shape(q.add(vec2(0, e))).sub(h))
      .div(e)
      .mul(k.push)
      .mul(0.62)
      .toVar();
    const slope = vec2(g.x, g.y.add(1)).toVar();
    // One whole line passes in a loop, so the pattern moves on without a jump.
    const u = q.y.add(h.mul(k.push).mul(0.62)).mul(k.count).add(travel(th, motion).div(TAU).mul(2)).toVar();
    const row = floor(u),
      x = u.sub(row).sub(0.5).mul(2).toVar();
    const w = clamp(
      k.weight.mul(
        float(1).add(
          sin(q.x.mul(1.15).add(h.mul(2.6)).add(seed.x).add(sin(th).mul(motion).mul(0.5)))
            .mul(0.42)
            .mul(k.swell),
        ),
      ),
      0.06,
      0.94,
    ).toVar();
    const aa = length(slope).mul(k.count).mul(px).mul(2).toVar();
    const on = smoothstep(aa, aa.negate(), abs(x).sub(w));
    const drift = noise(vec3(p.mul(0.6).add(seed.zx), orbit.y.mul(0.3).add(3))).toVar();
    const n = normalize(vec3(g.mul(-0.9), 1)),
      lit = clamp(dot(n, normalize(vec3(-0.5, 0.6, 1))), 0, 1);
    const ground = ramp(clamp(drift.mul(0.12).mul(k.tint).add(0.07), 0, 0.3)).mul(lit.mul(0.4).add(0.72));
    const tone = float(0.68).add(
      h
        .mul(0.62)
        .add(drift.mul(0.3))
        .add(hash11(row.mod(2).add(seed.y)).sub(0.5).mul(0.08))
        .mul(k.tint),
    );
    const ink = ramp(clamp(tone, 0.2, 1))
      .mul(lit.mul(0.32).add(0.76))
      .mul(cos(x.div(w).clamp(-1, 1).mul(1.1)).mul(0.16).add(0.88));
    return mix(ground, ink, on);
  },
};
