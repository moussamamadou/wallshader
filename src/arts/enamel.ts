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
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash11, noise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Thick paints poured together. They fold into hundreds of thin layers in some places and lie open and calm in others. */
export const enamel: ArtDef = {
  id: 'enamel',
  name: 'Enamel',
  line: 'Paints that will not mix',
  loop: 14,
  params: [
    { id: 'layers', label: 'Layers', min: 1, max: 11, value: 6, ends: ['Few', 'Many'] },
    { id: 'fold', label: 'Folding', min: 0.2, max: 1.5, value: 0.95, ends: ['Smooth', 'Folded'] },
    { id: 'calm', label: 'Open areas', min: 0, max: 1, value: 0.75, ends: ['Dense', 'Open'] },
    { id: 'scale', label: 'Pour', min: 0.5, max: 2, value: 1, ends: ['Broad', 'Fine'] },
    { id: 'gloss', label: 'Gloss', min: 0, max: 1.4, value: 0.7 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'fold'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Oxblood', seed: 6, palette: ['#14060a', '#6d0f22', '#e2452f', '#f2b9a0', '#f6efe4'] },
    {
      name: 'Petrol',
      seed: 13,
      palette: ['#03101c', '#005f7a', '#ff6a1f', '#0fc2c0', '#c9f7ea'],
      params: { layers: 5 },
    },
    {
      name: 'Arcade',
      seed: 24,
      palette: ['#090314', '#4a12d6', '#ff3d9a', '#ffb23e', '#fdf6e8'],
      params: { layers: 8 },
    },
    {
      name: 'Cobalt',
      seed: 39,
      palette: ['#04061c', '#0a1fb8', '#1f5bff', '#19c8ff', '#fff3df'],
      params: { calm: 0.9, layers: 5 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp }) => {
    const flow = Fn(([q0]: N[]) => {
      const q = q0.mul(k.scale).mul(0.95).add(seed.xy).toVar();
      for (const [f, a, o, s] of [
        [1.1, 0.62, 0.4, 1],
        [1.9, 0.4, 2.2, -1],
        [3.3, 0.21, 4.1, 1],
        [5.9, 0.105, 1.3, -1],
        [10.7, 0.034, 5.5, 1],
        [19, 0.009, 3.2, -1],
      ] as const) {
        const w = sin(th.mul(s).add(o))
          .mul(motion)
          .mul(0.34 / Math.sqrt(f));
        q.addAssign(
          vec2(
            sin(q.y.mul(f).add(o).add(w)),
            cos(
              q.x
                .mul(f * 0.93)
                .add(o * 1.7)
                .sub(w),
            ),
          )
            .mul(a)
            .mul(k.fold),
        );
      }
      const v = q.x.mul(0.8).add(q.y.mul(0.45)).toVar();
      // Where this curve is flat one paint lies open; where it is steep many layers are pressed together.
      return vec2(v.add(sin(v.mul(1.7)).mul(k.calm).div(1.7)), q.y);
    }).setLayout({ name: 'enamelFlow', type: 'vec2', inputs: [{ name: 'q0', type: 'vec2' }] });
    const e = px.mul(0.75).max(0.0009).toVar();
    const w = flow(p).toVar(),
      v = w.x.mul(k.layers).toVar();
    const g = vec2(flow(p.add(vec2(e, 0))).x.sub(w.x), flow(p.add(vec2(0, e))).x.sub(w.x))
      .div(e)
      .mul(k.layers)
      .toVar();
    const steep = length(g).toVar(),
      aa = steep.mul(px).toVar();
    const tone = (i: N) => {
      const h = hash11(i.mul(7.3).add(seed.z.mul(3)));
      return h.mul(h).mul(3).sub(h.mul(h).mul(h).mul(2));
    };
    const i = floor(v).toVar(),
      f = v.sub(i).toVar();
    const here = tone(i).toVar(),
      left = tone(i.sub(1)),
      right = tone(i.add(1));
    const layer = (t: N) => ramp(clamp(t.mul(0.92).add(0.05), 0, 1));
    const cloud = noise(vec3(p.mul(1.2), seed.x))
      .mul(0.04)
      .toVar();
    const col = layer(here.add(f.sub(0.5).mul(0.07)).add(cloud)).toVar();
    // Soft on both joins by exactly the width of a pixel, and an even mix once the layers are finer than that.
    const soft = clamp(aa, 0.0005, 0.5).toVar();
    col.assign(
      mix(col, layer(left.add(0.035).add(cloud)), smoothstep(soft, soft.negate(), f).mul(smoothstep(1.1, 0.35, aa))),
    );
    col.assign(
      mix(
        col,
        layer(right.sub(0.035).add(cloud)),
        smoothstep(soft, soft.negate(), float(1).sub(f)).mul(smoothstep(1.1, 0.35, aa)),
      ),
    );
    // Paint gathers to a thin dark seam where two layers touch, and stands up beside it.
    const near = f.min(float(1).sub(f)).div(steep.max(1e-3)).toVar();
    col.mulAssign(
      float(1).sub(
        exp(near.div(0.0042).negate())
          .mul(0.5)
          .mul(smoothstep(0.9, 0.2, aa)),
      ),
    );
    const L = vec2(cos(k.light), sin(k.light)),
      dir = g.div(steep.max(1e-3));
    // The light changes sides at a join. Both sides share it over the width of a pixel, or it breaks into steps.
    const other = float(0.5)
      .sub(f.min(float(1).sub(f)).div(soft.mul(2)))
      .max(0)
      .toVar();
    const rim = exp(near.div(0.02).negate()).mul(side(f)).mul(dot(dir, L)).toVar();
    col.mulAssign(rim.mul(other.mul(-2).add(1)).mul(0.55).mul(k.gloss).add(1));
    const shineOf = (rim: N) => {
      const n = normalize(vec3(dir.mul(rim.mul(1.2).add(0.12)), 1));
      return pow(max(dot(n, normalize(vec3(L.mul(0.7), 1))), 0), 26);
    };
    const shine = mix(shineOf(rim), shineOf(rim.negate()), other);
    col.addAssign(vec3(1, 0.97, 0.93).mul(shine).mul(k.gloss).mul(0.13));
    return col;
  },
};

/** Which side of a layer: -1 beside its start, 1 beside its end. */
const side = (f: N): N => smoothstep(0.35, 0.65, f).mul(2).sub(1);
