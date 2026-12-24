import { clamp, exp, float, mix, vec2, vec3, type N } from '../engine/tsl';
import { luma, noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Nothing but colour. Five fields share the whole surface, and at every point the strongest ones mix. */
export const blend: ArtDef = {
  id: 'blend',
  name: 'Blend',
  line: 'Five colours, no edges',
  loop: 12,
  params: [
    { id: 'size', label: 'Field size', min: 0.5, max: 2.4, value: 1.05, ends: ['Small', 'Large'] },
    { id: 'define', label: 'Definition', min: 0.3, max: 3, value: 1.35, ends: ['Misty', 'Defined'] },
    { id: 'stretch', label: 'Stretch', min: 0, max: 1.4, value: 0.6, ends: ['Round', 'Drawn out'] },
    { id: 'swirl', label: 'Swirl', min: 0, max: 1.4, value: 0.7 },
    { id: 'depth', label: 'Dark areas', min: 0, max: 1.4, value: 0.7, ends: ['Few', 'Many'] },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0.6 },
  ],
  grab: ['angle', 'swirl'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Neon', seed: 5, palette: ['#120a3e', '#4b24e6', '#ff2f92', '#ff8f3f', '#ffe6b8'] },
    {
      name: 'Lagoon',
      seed: 14,
      palette: ['#03104a', '#0050ff', '#00c8d7', '#5dffa8', '#f4ff9a'],
      params: { angle: -0.7, define: 1.7 },
    },
    {
      name: 'Furnace',
      seed: 23,
      palette: ['#1d0010', '#c2002f', '#ff4a12', '#ffb000', '#fff2b0'],
      params: { size: 1.2, define: 1.8 },
    },
    {
      name: 'Acid',
      seed: 38,
      palette: ['#0b0033', '#6a00ff', '#00c2ff', '#3dff8f', '#f6ff4d'],
      params: { define: 1.6 },
    },
  ],
  build: ({ p, orbit, seed, k, c }) => {
    const q = rot2(p, k.angle.negate()).div(k.size).mul(0.72).toVar();
    q.assign(q.mul(vec2(float(1).sub(k.stretch.mul(0.5)), k.stretch.mul(0.35).add(1))));
    const at = (v: N, n: number, go: number) =>
      noise(
        vec3(
          v.add(seed.xy.mul(1.3 + n * 0.21)).add(vec2(n * 5.7, n * -3.1)),
          seed.z.add(n * 9.1).add((n % 2 ? orbit.x : orbit.y).mul(go)),
        ),
      );
    q.addAssign(
      vec2(at(q.mul(1.1), 7, 0.35), at(q.mul(1.1), 8, 0.35))
        .mul(0.55)
        .mul(k.swirl),
    );
    q.addAssign(
      vec2(at(q.mul(1.9), 9, 0.3), at(q.mul(1.9), 10, 0.3))
        .mul(0.2)
        .mul(k.swirl),
    );
    const sum = vec3(0).toVar(),
      all = float(0).toVar();
    for (let i = 0; i < 5; i++) {
      const lean = i === 0 ? k.depth.sub(0.75).mul(0.35) : i === 4 ? -0.08 : 0;
      const w = exp(at(q, i, 0.5).add(lean).mul(k.define).mul(5.2)).toVar();
      sum.addAssign(c[i].mul(w));
      all.addAssign(w);
    }
    const col = sum.div(all).toVar();
    // Mixing dulls colour a little, so some of it is given back.
    return clamp(mix(vec3(luma(col)), col, 1.32), 0, 1.4);
  },
};
