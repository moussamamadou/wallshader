import {
  Fn,
  Loop,
  abs,
  clamp,
  cos,
  exp,
  float,
  floor,
  length,
  max,
  mix,
  mod,
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash11, noise, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Rows of lit beads. Neighbouring rows slide opposite ways through the same slow field of light, swelling into bars and shrinking to points. */
export const abacus: ArtDef = {
  id: 'abacus',
  name: 'Abacus',
  line: 'Glowing beads, sliding both ways',
  loop: 10,
  params: [
    { id: 'rows', label: 'Rows', min: 4, max: 20, value: 8.5, ends: ['Few', 'Many'] },
    { id: 'pack', label: 'Spacing', min: 1, max: 4, value: 2.1, ends: ['Apart', 'Packed'] },
    { id: 'swell', label: 'Swell', min: 0, max: 1, value: 0.85, ends: ['Even', 'Varied'] },
    { id: 'scale', label: 'Light field', min: 0.5, max: 1.8, value: 1, ends: ['Broad', 'Fine'] },
    { id: 'halo', label: 'Halo', min: 0, max: 1.4, value: 0.7 },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0.5 },
  ],
  grab: ['angle', 'scale'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Neon', seed: 9, palette: ['#05010f', '#4a0ad8', '#ff1f8f', '#ff9a2b', '#fff2c8'] },
    {
      name: 'Filament',
      seed: 15,
      palette: ['#080201', '#7a0f08', '#ff4a0f', '#ffb52b', '#fff6d0'],
      params: { angle: -0.9 },
    },
    { name: 'Lagoon', seed: 27, palette: ['#010816', '#0038d0', '#00b0ff', '#4dffc0', '#f6ffe0'], params: { pack: 3 } },
    {
      name: 'Acid',
      seed: 36,
      palette: ['#020703', '#0a6a3a', '#2be04a', '#e0ff1f', '#feffdc'],
      params: { rows: 6, pack: 1.4 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const field = Fn(([q0]: N[]) => {
      const q = q0.mul(k.scale).add(seed.xy.mul(0.43)).toVar();
      for (const [f, a, o, s] of [
        [1.2, 0.5, 0.3, 1],
        [2.1, 0.28, 2.4, -1],
        [3.4, 0.12, 4.4, 1],
      ] as const) {
        const w = th.mul(s).add(o);
        q.addAssign(
          vec2(
            sin(q.y.mul(f).add(sin(w).mul(motion).mul(1.15))),
            cos(q.x.mul(f * 0.93).add(cos(w).mul(motion).mul(1.15))),
          ).mul(a),
        );
      }
      return smoothstep(-1.0, 1.5, sin(q.x.mul(1.7)).add(sin(q.y.mul(1.4).add(q.x.mul(0.5))).mul(0.55)));
    });
    const u = rot2(p, k.angle.negate()).mul(k.rows).mul(0.5).toVar();
    const w = px.mul(k.rows).mul(0.5).toVar();
    const row = floor(u.y).toVar(),
      y = u.y.sub(row).sub(0.5).toVar();
    const way = mod(row.add(200), 2).mul(2).sub(1).toVar();
    // Two whole beads per loop, so every row ends where it began.
    const slide = travel(th, motion)
      .div(Math.PI)
      .mul(way)
      .add(hash11(row.add(seed.z).add(70)))
      .toVar();
    const x = u.x.mul(k.pack).add(slide).toVar(),
      i = floor(x).toVar();
    const col = vec3(0).toVar();
    // Beads overlap like thin discs of coloured glass, so take the nearest few on either side.
    Loop(9, ({ i: j }: N) => {
      const n = i.add(float(j).sub(4)).toVar(),
        at = n.add(0.5).sub(slide).div(k.pack).toVar();
      const v = field(rot2(vec2(at, row.add(0.5)).div(k.rows.mul(0.5)), k.angle)).toVar();
      const r = mix(float(0.4), v.mul(0.38).add(0.07), k.swell).toVar();
      const d = length(vec2(u.x.sub(at), y)).toVar(),
        e = d.div(r).toVar();
      const on = smoothstep(r.add(w), r.sub(w), d).toVar();
      const tone = ramp(
        clamp(
          v
            .mul(0.68)
            .add(0.13)
            .add(sin(at.mul(0.55).add(row.mul(0.21)).add(seed.x)).mul(0.1)),
          0,
          1,
        ),
      ).toVar();
      const share = float(1)
        .div(max(r.mul(k.pack).mul(1.75), 1))
        .toVar();
      const disc = float(1.05)
        .sub(e.mul(e).mul(0.55))
        .add(exp(abs(e.sub(0.93)).mul(-16)).mul(0.5));
      col.addAssign(tone.mul(on).mul(disc).mul(share).mul(v.mul(1.05).add(0.16)));
      const halo = exp(max(d.sub(r), 0).mul(-6.5))
        .mul(on.oneMinus())
        .mul(v.mul(v));
      col.addAssign(mix(c[1], tone, 0.45).mul(halo).mul(share).mul(0.34).mul(k.halo));
    });
    col.addAssign(c[0].mul(0.8));
    return col.mul(noise(vec3(p, seed.y)).mul(0.08).add(1.06));
  },
};
