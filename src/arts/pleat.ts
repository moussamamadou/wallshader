import {
  Fn,
  clamp,
  cos,
  exp,
  float,
  floor,
  length,
  max,
  min,
  mix,
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { noise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Accordion pleats, each side dyed differently. As the cloth sways one colour closes and the other opens. */
export const pleat: ArtDef = {
  id: 'pleat',
  name: 'Pleat',
  line: 'Two colours in every fold',
  loop: 16,
  params: [
    { id: 'count', label: 'Pleats', min: 3, max: 22, value: 10, ends: ['Few', 'Many'] },
    { id: 'sway', label: 'Sway', min: 0, max: 1.5, value: 0.9, ends: ['Straight', 'Flowing'] },
    { id: 'open', label: 'Swap', min: 0.2, max: 1.2, value: 0.9, ends: ['Even', 'Full'] },
    { id: 'depth', label: 'Depth', min: 0, max: 1.3, value: 0.8, ends: ['Flat', 'Deep'] },
    { id: 'sheen', label: 'Sheen', min: 0, max: 1.4, value: 0.6 },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0.4 },
  ],
  grab: ['angle', 'sway'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.85 } },
  presets: [
    { name: 'Flamenco', seed: 11, palette: ['#120018', '#5a0ad0', '#ff1f5a', '#ff8a1f', '#ffe9b8'] },
    {
      name: 'Cobalt',
      seed: 19,
      palette: ['#02031c', '#0a22d8', '#1f7bff', '#ff5a2b', '#ffe2c0'],
      params: { count: 7 },
    },
    {
      name: 'Lime',
      seed: 28,
      palette: ['#02140f', '#007a5a', '#00d98a', '#d8ff2b', '#fdffd6'],
      params: { angle: -0.6 },
    },
    {
      name: 'Neon',
      seed: 37,
      palette: ['#06021a', '#2b1fff', '#e01fd0', '#00d0ff', '#eaffff'],
      params: { count: 14, sway: 1.2 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const ca = cos(k.angle).toVar(),
      sa = sin(k.angle).toVar();
    const cloth = Fn(([q0]: N[]) => {
      const q = vec2(q0.x.mul(ca).add(q0.y.mul(sa)), q0.y.mul(ca).sub(q0.x.mul(sa))).toVar();
      const a = sin(q.y.mul(1.25).add(seed.x).add(sin(th).mul(motion).mul(0.7)).add(q.x.mul(0.5))).mul(0.42);
      const b = sin(q.y.mul(2.3).add(seed.y).sub(cos(th).mul(motion).mul(0.8)).sub(q.x.mul(0.8))).mul(0.15);
      const squeeze = sin(
        q.x
          .mul(1.5)
          .add(seed.z)
          .add(q.y.mul(0.7))
          .add(cos(th.add(1)).mul(motion).mul(0.5)),
      ).mul(0.26);
      return q.x.add(a.add(b).add(squeeze).mul(k.sway)).mul(k.count).mul(0.8).add(80);
    });
    const v = cloth(p).toVar(),
      e = px.max(0.0008).toVar();
    const g = vec2(cloth(p.add(vec2(e, 0))).sub(v), cloth(p.add(vec2(0, e))).sub(v))
      .div(e)
      .toVar();
    const aa = length(g).mul(px).max(1e-4).toVar();
    const f = v.sub(floor(v)).toVar();
    // How far each fold leans: near 0 only the left side is seen, near 1 only the right.
    const lean = sin(
      p.x
        .mul(1.2)
        .add(p.y.mul(0.9))
        .add(seed.y)
        .add(sin(p.y.mul(1.4).add(seed.x)).mul(0.8))
        .add(sin(th.add(0.6)).mul(motion).mul(1.5)),
    ).toVar();
    const s = clamp(lean.mul(0.44).mul(k.open).add(0.5), 0.04, 0.96).toVar();
    const wash = sin(p.y.mul(1.05).sub(p.x.mul(0.6)).add(seed.z).add(cos(th).mul(motion).mul(0.8)))
      .mul(0.5)
      .add(0.5)
      .toVar();
    const deep = k.depth.toVar();
    const near = ramp(wash.mul(0.4).add(0.42)).toVar(),
      away = ramp(wash.oneMinus().mul(0.36).add(0.02)).toVar();
    // Left side climbs to the crest, right side falls into the next valley.
    const one = (f: N) =>
      near.mul(mix(float(1), clamp(f.div(s), 0, 1).mul(0.85).add(0.3), deep)).add(
        mix(c[3], c[4], 0.7)
          .mul(exp(max(s.sub(f), 0).div(0.05).negate()))
          .mul(0.55)
          .mul(k.sheen),
      );
    const two = (f: N) =>
      away.mul(mix(float(1), clamp(f.sub(s).div(s.oneMinus()), 0, 1).oneMinus().mul(0.9).add(0.25), deep)).add(
        c[2]
          .mul(exp(max(f.sub(s), 0).div(0.12).negate()))
          .mul(0.25)
          .mul(k.sheen),
      );
    const col = mix(one(f), two(f), smoothstep(aa.mul(-0.7), aa.mul(0.7), f.sub(s))).toVar();
    // The valley floor: both sides meet in one colour, the foot of each, so the wrap leaves no step.
    const floorD = min(f, f.oneMinus()).toVar();
    col.assign(
      mix(
        col,
        one(float(0))
          .add(two(float(1)))
          .mul(0.35),
        smoothstep(aa, 0, floorD),
      ),
    );
    col.mulAssign(float(1).sub(exp(floorD.div(0.06).negate()).mul(0.55).mul(deep)));
    return col.mul(
      noise(vec3(p.mul(1.1), seed.x))
        .mul(0.08)
        .add(1.08),
    );
  },
};
