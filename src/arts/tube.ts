import {
  Fn,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  length,
  max,
  mix,
  normalize,
  pow,
  sin,
  smoothstep,
  sqrt,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { noise, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Glossy tubes packed side by side along the contours of a hidden shape, thick where it is flat and thin where it is steep. */
export const tube: ArtDef = {
  id: 'tube',
  name: 'Tube',
  line: 'Lacquered tubes, packed tight',
  loop: 18,
  params: [
    { id: 'count', label: 'Tubes', min: 1.5, max: 9, value: 3.8, ends: ['Fat', 'Thin'] },
    { id: 'wind', label: 'Winding', min: 0.2, max: 1.5, value: 0.9, ends: ['Calm', 'Winding'] },
    { id: 'scale', label: 'Shape', min: 0.5, max: 1.7, value: 0.9, ends: ['Broad', 'Fine'] },
    { id: 'gloss', label: 'Gloss', min: 0, max: 1.4, value: 0.9, ends: ['Matte', 'Wet'] },
    { id: 'drift', label: 'Colour run', min: 0.3, max: 2, value: 1, ends: ['Slow', 'Quick'] },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.1 },
  ],
  grab: ['light', 'wind'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.85 } },
  presets: [
    { name: 'Arcade', seed: 5, palette: ['#08021e', '#3f14f0', '#ff1f86', '#ff9320', '#fff0bf'] },
    {
      name: 'Molten',
      seed: 16,
      palette: ['#0d0102', '#98061c', '#ff2e12', '#ffb01f', '#fff6d0'],
      params: { count: 2.8 },
    },
    {
      name: 'Lagoon',
      seed: 29,
      palette: ['#010a22', '#0036d6', '#00aaff', '#2bffb4', '#f6ffd0'],
      params: { count: 5 },
    },
    {
      name: 'Orchid',
      seed: 34,
      palette: ['#0c0118', '#7a0ad0', '#ff2fd0', '#ff8f7a', '#fff0e0'],
      params: { wind: 1.2 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const shape = Fn(([q0]: N[]) => {
      const q = q0.mul(k.scale).add(seed.xy.mul(0.53)).toVar();
      for (const [f, a, o, s] of [
        [1.15, 0.6, 0.4, 1],
        [1.8, 0.3, 2.6, -1],
        [2.7, 0.1, 5.1, 1],
      ] as const) {
        const w = th.mul(s).add(o);
        q.addAssign(
          vec2(
            sin(q.y.mul(f).add(sin(w).mul(motion).mul(0.55))),
            cos(q.x.mul(f * 0.92).add(cos(w).mul(motion).mul(0.55))),
          )
            .mul(a)
            .mul(k.wind),
        );
      }
      return q.x.mul(0.75).add(q.y.mul(0.6)).mul(k.count);
    });
    // Whole tubes roll outward: one step per loop lands the pattern exactly on itself.
    const v0 = shape(p).toVar(),
      e = px.max(0.001).toVar();
    const g = vec2(shape(p.add(vec2(e, 0))).sub(v0), shape(p.add(vec2(0, e))).sub(v0))
      .div(e)
      .toVar();
    const steep = length(g).max(1e-3).toVar(),
      aa = steep.mul(px).toVar();
    const v = v0.add(travel(th, motion).div(Math.PI)).add(100).toVar();
    const f = v.sub(floor(v)).mul(2).sub(1).toVar();
    const x = clamp(f.mul(1.02), -1, 1).toVar();
    const dir = g.div(steep).toVar();
    const n = vec3(dir.mul(x), sqrt(max(float(1).sub(x.mul(x)), 0))).toVar();
    const l2 = vec2(cos(k.light), sin(k.light)).toVar();
    const lamp = normalize(vec3(l2.mul(0.85), 0.75)).toVar();
    // Colour runs along the tubes and across the whole picture, never tube by tube.
    const run = sin(
      p.x
        .mul(0.95)
        .add(p.y.mul(0.75))
        .mul(k.drift)
        .add(seed.z)
        .add(sin(p.y.mul(1.3).sub(p.x.mul(0.5)).add(seed.x)).mul(0.9))
        .add(sin(th).mul(motion).mul(0.8)),
    )
      .mul(0.5)
      .add(0.5)
      .toVar();
    const lit = dot(n, lamp).toVar();
    const tone = run.mul(0.62).add(0.16).toVar();
    const col = ramp(clamp(tone.add(lit.sub(0.45).mul(0.34)), 0, 1))
      .mul(smoothstep(-0.35, 0.85, lit).mul(1.05).add(0.05))
      .toVar();
    // Light bounced back from the neighbour on the dark side.
    const back = max(dot(n, normalize(vec3(l2.mul(-0.9), 0.35))), 0);
    col.addAssign(
      ramp(clamp(tone.sub(0.24), 0, 1))
        .mul(pow(back, 3))
        .mul(0.75),
    );
    const halfway = normalize(lamp.add(vec3(0, 0, 1)));
    const spec = max(dot(n, halfway), 0).toVar();
    col.addAssign(
      mix(c[4], vec3(1), 0.4)
        .mul(pow(spec, 90).mul(0.95).add(pow(spec, 14).mul(0.14)))
        .mul(k.gloss),
    );
    // Deep crevice between two tubes; it settles to an even shade once tubes are finer than a pixel.
    const near = float(1).sub(f.abs()).toVar();
    col.mulAssign(
      smoothstep(0, max(aa.mul(2), 0.22), near)
        .mul(0.92)
        .add(0.08),
    );
    return col.mul(float(1).add(exp(near.mul(-6)).mul(0.04))).mul(noise(vec3(p, seed.y)).mul(0.08).add(1.08));
  },
};
