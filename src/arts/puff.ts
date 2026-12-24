import {
  Fn,
  abs,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  min,
  normalize,
  pow,
  reflect,
  select,
  sign,
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash22, noise, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Quilted cushions full of air. A breath passes from one to the next, and the cloth creases where it is sewn down. */
export const puff: ArtDef = {
  id: 'puff',
  name: 'Puff',
  line: 'Quilted cushions breathing in and out',
  loop: 8,
  params: [
    { id: 'size', label: 'Cushions', min: 0.8, max: 2.4, value: 1.4, ends: ['Large', 'Small'] },
    { id: 'air', label: 'Air', min: 0.5, max: 1.4, value: 1, ends: ['Flat', 'Full'] },
    { id: 'crease', label: 'Creases', min: 0, max: 1.6, value: 1, ends: ['Smooth', 'Creased'] },
    { id: 'gloss', label: 'Gloss', min: 0, max: 1.6, value: 1, ends: ['Matte', 'Glossy'] },
    { id: 'spread', label: 'Colour spread', min: 0.4, max: 2, value: 1, ends: ['Wide', 'Close'] },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.18 },
  ],
  grab: ['light', 'air'],
  poses: { phone: { x: 0, y: 0, zoom: 1, turn: 0.785 }, desktop: { x: 0, y: 0, zoom: 0.92, turn: 0.62 } },
  presets: [
    { name: 'Sherbet', seed: 5, palette: ['#1c0440', '#6414e6', '#ff2a86', '#ff8a2e', '#ffe9c8'], grain: 0.1 },
    { name: 'Pool', seed: 12, palette: ['#011c38', '#005ce0', '#00bdf0', '#4cf7bc', '#f4ffe0'], grain: 0.1 },
    {
      name: 'Lacquer',
      seed: 23,
      palette: ['#16010a', '#8c0424', '#ff1f2e', '#ff6a2a', '#ffe0d0'],
      params: { size: 1.1, gloss: 1.35 },
      grain: 0.1,
    },
    {
      name: 'Lime',
      seed: 31,
      palette: ['#01180f', '#00704a', '#12d060', '#d2f72a', '#fdffdc'],
      params: { size: 1.75 },
      grain: 0.1,
    },
  ],
  build: ({ p, th, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion);
    const bend = vec2(sin(p.y.mul(1.3).add(th)), cos(p.x.mul(1.1).add(th)))
      .mul(motion)
      .mul(0.05);
    const g = p.add(bend).mul(k.size).add(0.2).toVar();
    const height = Fn(([at]: N[]) => {
      const i = floor(at).toVar(),
        u = at.sub(i).mul(2).sub(1).toVar();
      const h = hash22(i.add(seed.xy)).toVar();
      const breath = sin(th.sub(i.x.mul(0.7)).sub(i.y.mul(1.05)).add(h.x.mul(0.8)))
        .mul(0.28)
        .mul(clamp(motion, 0, 1))
        .add(0.72);
      const air = breath.mul(k.air).toVar();
      const a = abs(u).oneMinus().toVar(),
        edge = min(a.x, a.y).toVar();
      // Creases run in from the nearest seam and die out before the crown.
      const alongX = a.x.lessThan(a.y).toVar();
      const along = select(alongX, u.y, u.x).toVar(),
        side = select(alongX, sign(u.x), sign(u.y).mul(2)).toVar();
      const lane = side.mul(7).add(i.x.mul(3)).add(i.y.mul(5)).toVar();
      const crease = noise(vec3(along.mul(5.2).add(h.x.mul(30)), lane.add(edge.mul(1.1)), seed.z))
        .add(noise(vec3(along.mul(11).add(h.y.mul(30)), lane.add(edge.mul(1.8)), 4)).mul(0.5))
        .mul(exp(edge.div(-0.27)))
        .mul(smoothstep(0, 0.12, edge))
        .mul(smoothstep(0.8, 0.3, edge))
        .mul(smoothstep(0, 0.24, abs(a.x.sub(a.y))))
        .mul(k.crease);
      const crown = pow(clamp(u.x.mul(u.x).oneMinus().mul(u.y.mul(u.y).oneMinus()), 0, 1), 0.42);
      return crown
        .mul(air)
        .mul(0.62)
        .add(crease.mul(0.125).mul(breath.mul(-0.5).add(1.25)));
    });
    const e = 0.006,
      here = height(g).toVar();
    const slope = clamp(vec2(height(g.add(vec2(e, 0))).sub(here), height(g.add(vec2(0, e))).sub(here)).div(e), -5, 5);
    const n = normalize(vec3(slope.mul(-0.62), 1)).toVar();
    // The light keeps its place on the screen while the quilt is turned under it.
    const L = normalize(vec3(cos(k.light).mul(0.88), sin(k.light).mul(0.88), 0.55)).toVar();
    const across = rot2(p, 0.785).toVar();
    const tone = sin(across.y.mul(1.25).add(across.x.mul(0.7)).mul(k.spread).add(seed.y).sub(go))
      .mul(0.5)
      .add(0.5)
      .toVar();
    const seam = fract(g).mul(2).sub(1).abs().toVar();
    const open = float(1).sub(seam.x.max(seam.y)).toVar();
    const col = ramp(tone.mul(0.64).add(0.13).add(dot(n.xy, L.xy).mul(0.1)))
      .mul(smoothstep(-0.35, 1, dot(n, L)).mul(1.05).add(0.09))
      .toVar();
    const back = smoothstep(-0.2, 0.8, dot(n.xy, L.xy).negate());
    col.addAssign(ramp(tone.mul(0.5).add(0.35)).mul(pow(n.z.oneMinus(), 2)).mul(back).mul(0.55));
    const shine = dot(reflect(vec3(0, 0, -1), n), L).toVar();
    col.addAssign(
      c[4]
        .mul(
          smoothstep(0.84, 0.98, shine)
            .mul(0.85)
            .add(smoothstep(0.5, 1, shine).mul(0.2)),
        )
        .mul(smoothstep(0.02, 0.2, open))
        .mul(k.gloss),
    );
    return col.mul(float(1).sub(exp(open.div(-0.055)).mul(0.85)));
  },
};
