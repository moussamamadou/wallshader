import { Loop, cos, dot, exp, float, max, mix, sin, smoothstep, vec2, vec3, type N } from '../engine/tsl';
import { hash11, noise } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Panes of light that cross. Each is cut hard along one side and fades out from it, and where two overlap they add up. */
export const beam: ArtDef = {
  id: 'beam',
  name: 'Beam',
  line: 'Panes of light, crossing',
  loop: 11,
  params: [
    { id: 'count', label: 'Panes', min: 3, max: 10, value: 7, step: 1 },
    { id: 'width', label: 'Width', min: 0.3, max: 1.8, value: 0.9, ends: ['Narrow', 'Broad'] },
    { id: 'fan', label: 'Spread', min: 0, max: 1.5, value: 0.75, ends: ['Parallel', 'Crossed'] },
    { id: 'edge', label: 'Edge light', min: 0, max: 1.4, value: 0.7 },
    { id: 'glow', label: 'Brightness', min: 0.4, max: 1.6, value: 1 },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0.75 },
  ],
  grab: ['angle', 'fan'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    {
      name: 'Spectrum',
      seed: 9,
      palette: ['#04020f', '#2a10ff', '#ff1f8f', '#ff8b1f', '#fff0cf'],
      params: { glow: 1.15 },
    },
    { name: 'Laser', seed: 19, palette: ['#00060f', '#003fb8', '#00a6ff', '#7ef0e6', '#ffffff'], params: { fan: 1.1 } },
    {
      name: 'Furnace',
      seed: 27,
      palette: ['#0c0202', '#7d0f12', '#f0401f', '#ffa23a', '#fff1c8'],
      params: { width: 1.2 },
    },
    {
      name: 'Acid',
      seed: 42,
      palette: ['#010a06', '#008a4a', '#2bff6a', '#e6ff1f', '#fbffd0'],
      params: { count: 5, width: 1.3, glow: 1.15 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const col = c[0]
      .mul(
        noise(vec3(p.mul(0.5), seed.x))
          .mul(0.3)
          .add(1),
      )
      .toVar();
    Loop(10, ({ i }: N) => {
      const f = float(i).toVar();
      const on = f.lessThan(k.count.sub(0.5)).select(1, 0);
      const h = (n: number) =>
        hash11(
          f
            .mul(9.7)
            .add(seed.x.mul(1.7))
            .add(n * 6.31),
        );
      const flip = f.mod(2).mul(2).sub(1).toVar();
      const a = k.angle
        .add(h(1).mul(0.7).add(0.3).mul(flip).mul(k.fan))
        .add(
          sin(th.add(h(2).mul(6.283)))
            .mul(0.12)
            .mul(motion),
        )
        .toVar();
      const across = vec2(cos(a), sin(a)),
        along = vec2(sin(a).negate(), cos(a));
      const spread = f.add(0.5).div(k.count).sub(0.5).mul(3.3);
      const d = dot(p, across)
        .sub(spread)
        .sub(
          sin(th.add(h(3).mul(6.283)))
            .mul(0.14)
            .mul(motion),
        )
        .mul(flip)
        .toVar();
      const w = h(4).mul(0.6).add(0.5).mul(k.width).toVar();
      const inside = smoothstep(px.negate(), px, d).mul(on).toVar();
      const deep = max(d, 0).toVar();
      const run = sin(
        dot(p, along)
          .mul(0.8)
          .add(h(5).mul(6.283))
          .add(sin(th.add(f)).mul(0.5).mul(motion)),
      )
        .mul(0.5)
        .add(0.5)
        .toVar();
      const body = exp(deep.div(w).mul(-2.1)).mul(run.mul(0.75).add(0.25)).toVar();
      const tint = ramp(mix(float(0.3), float(0.78), h(6)).add(run.mul(0.16)).add(deep.div(w).mul(-0.12)));
      const add = tint
        .mul(body)
        .mul(0.62)
        .add(
          mix(tint, c[4], 0.55)
            .mul(
              exp(deep.div(0.008).negate())
                .mul(0.42)
                .add(exp(deep.div(0.06).negate()).mul(0.12)),
            )
            .mul(run)
            .mul(k.edge),
        )
        .mul(inside)
        .mul(k.glow)
        .toVar();
      // Light added to light, but never past white all at once.
      col.assign(
        vec3(1).sub(
          vec3(1)
            .sub(col.min(1))
            .mul(vec3(1).sub(add.min(0.98))),
        ),
      );
    });
    return col;
  },
};
