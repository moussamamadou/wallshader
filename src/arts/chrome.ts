import {
  Fn,
  abs,
  clamp,
  cos,
  dot,
  exp,
  float,
  fract,
  max,
  mix,
  normalize,
  pow,
  reflect,
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { fbm, noise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Molten sheet folded by an iterated sine flow; an airbrushed studio exists only in its reflection. */
export const chrome: ArtDef = {
  id: 'chrome',
  name: 'Chrome',
  line: 'Poured metal under studio light',
  loop: 14,
  params: [
    { id: 'swell', label: 'Swell', min: 0.2, max: 1.5, value: 0.8, ends: ['Flat', 'Full'] },
    { id: 'flow', label: 'Flow', min: 0, max: 1.6, value: 0.95, ends: ['Calm', 'Folded'] },
    { id: 'scale', label: 'Pour', min: 0.5, max: 2.2, value: 1, ends: ['Broad', 'Fine'] },
    { id: 'polish', label: 'Polish', min: 0, max: 1, value: 1, safe: [0.6, 1], ends: ['Brushed', 'Mirror'] },
    { id: 'bands', label: 'Studio', min: 0.5, max: 2.4, value: 1, ends: ['Open', 'Busy'] },
    { id: 'tint', label: 'Tint', min: 0, max: 1, value: 1, ends: ['Steel', 'Colour'] },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 0.5 },
  ],
  grab: ['light', 'swell'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.82, turn: 0.5 } },
  presets: [
    { name: 'Afterglow', seed: 4, palette: ['#0c0322', '#5b16c4', '#ff2f7e', '#ffa04d', '#fff4e2'] },
    {
      name: 'Mercury',
      seed: 12,
      palette: ['#040507', '#2c3440', '#74808f', '#c4ccd6', '#ffffff'],
      params: { flow: 1.1 },
    },
    {
      name: 'Lagoon',
      seed: 33,
      palette: ['#020b2a', '#0a3fd6', '#00b4d8', '#6ff2c4', '#fbfff2'],
      params: { scale: 0.85, light: 1.4 },
    },
    {
      name: 'Molten',
      seed: 28,
      palette: ['#150202', '#8c0f0a', '#f5400c', '#ffb734', '#fff8dc'],
      params: { swell: 1 },
    },
  ],
  build: ({ p, th, motion, seed, k, ramp, c }) => {
    const height = Fn(([q0]: N[]) => {
      const q = q0.mul(k.scale).mul(1.15).add(seed.xy.mul(0.7)).toVar();
      for (const [f, a, h, o] of [
        [0.9, 0.95, 1, 0.3],
        [1.5, 0.5, -1, 1.9],
        [2.3, 0.2, 1, 4.2],
        [3.4, 0.07, -1, 2.6],
      ] as const) {
        const w = th.mul(h).add(o);
        const m = motion.mul(0.42);
        q.addAssign(
          vec2(
            sin(q.y.mul(f).add(sin(w).mul(m)).add(seed.z)),
            sin(
              q.x
                .mul(f * 0.83)
                .add(cos(w).mul(m))
                .add(seed.x),
            ),
          )
            .mul(a)
            .mul(k.flow),
        );
      }
      return sin(q.x.mul(1.15))
        .mul(0.5)
        .add(sin(q.y.mul(0.8).add(q.x.mul(0.35))).mul(0.42))
        .add(sin(q.x.mul(2.1).add(q.y.mul(1.3))).mul(0.1));
    });
    const e = 0.004;
    const h0 = height(p).toVar();
    const g = vec2(height(p.add(vec2(e, 0))).sub(h0), height(p.add(vec2(0, e))).sub(h0))
      .div(e)
      .mul(k.swell)
      .mul(0.62)
      .toVar();
    const rough = float(1).sub(k.polish).toVar();
    const streak = fbm(3)(vec3(p.x.mul(5), p.y.mul(190), h0))
      .mul(rough)
      .mul(0.55);
    const n = normalize(vec3(g.x.negate(), g.y.negate().add(streak), 1)).toVar();
    const r = reflect(vec3(p.x.mul(0.12), p.y.mul(0.12), -1).normalize(), n).toVar();

    // The classic airbrush gradient: floor, bright horizon, hard dark skyline, sky opening to white.
    const studio = Fn(([v]: N[]) => {
      const ca = cos(k.light),
        sa = sin(k.light);
      const y = v.x.mul(sa).add(v.y.mul(ca)).toVar();
      const x = v.x.mul(ca).sub(v.y.mul(sa)).toVar();
      const t = fract(
        y
          .mul(0.5)
          .mul(k.bands)
          .add(0.5)
          .add(x.mul(0.07))
          .add(sin(x.mul(2.2).add(seed.y)).mul(0.035)),
      ).toVar();
      const floorTone = ramp(pow(clamp(t.div(0.5), 0, 1), 0.9));
      const skyTone = ramp(pow(clamp(t.sub(0.5).div(0.5), 0, 1), 1.25).mul(0.97));
      const wide = 0.012;
      const col = mix(floorTone, skyTone, smoothstep(0.5 - wide, 0.5 + wide, t)).toVar();
      // The sky falls back into the floor colour, so the reflection wraps without an edge.
      col.assign(mix(col, ramp(float(0)), smoothstep(0.945, 1.0, t)));
      const grey = vec3(dot(col, vec3(0.3, 0.55, 0.15)));
      col.assign(mix(grey, col, k.tint));
      const strip = exp(abs(x.sub(0.62)).mul(-26)).mul(smoothstep(0.75, 0.1, abs(y)));
      return col.add(mix(vec3(1), c[4], 0.5).mul(strip).mul(1.1));
    });
    const col = studio(r).toVar();
    // Second reflection picked up on steep walls, plus a contact shadow in the troughs.
    const steep = float(1).sub(n.z).toVar();
    col.assign(mix(col, studio(vec3(r.y.negate(), r.x, r.z)).mul(0.8), smoothstep(0.45, 0.85, steep).mul(0.55)));
    col.mulAssign(mix(float(0.5), float(1), smoothstep(-1.0, -0.1, h0)));
    // Two hot softboxes, tight enough to bloom.
    const L = normalize(vec3(sin(k.light).mul(0.7), cos(k.light).mul(0.7), 0.75));
    const spec = max(dot(r, L), 0);
    col.addAssign(
      c[4].mul(
        pow(spec, mix(float(26), float(240), k.polish))
          .mul(1.9)
          .add(pow(spec, 14).mul(0.16)),
      ),
    );
    col.addAssign(c[3].mul(pow(steep, 3)).mul(0.35));
    return col.mul(float(1).add(noise(vec3(p.mul(1.1), 4)).mul(0.05))).mul(1.04);
  },
};
