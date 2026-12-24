import { Loop, clamp, cos, exp, float, max, mix, sin, smoothstep, sqrt, vec3, type N } from '../engine/tsl';
import { hash11, noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Wide curved sheets, one in front of the other. Each is solid and bright along its edge and clears away behind it. */
export const veil: ArtDef = {
  id: 'veil',
  name: 'Veil',
  line: 'Sheets of colour, one behind the other',
  loop: 16,
  params: [
    { id: 'sheets', label: 'Sheets', min: 3, max: 9, value: 6, step: 1 },
    { id: 'curve', label: 'Curve', min: 0, max: 1.6, value: 0.9, ends: ['Straight', 'Sweeping'] },
    { id: 'clear', label: 'Clearness', min: 0, max: 1, value: 0.55, ends: ['Solid', 'Clear'] },
    { id: 'edge', label: 'Edge light', min: 0, max: 1.4, value: 0.7 },
    { id: 'lift', label: 'Shadow', min: 0, max: 1.2, value: 0.7, ends: ['Flat', 'Deep'] },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: -0.5 },
  ],
  grab: ['angle', 'curve'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Signal', seed: 7, palette: ['#0b0630', '#3a1fd1', '#e0348f', '#ff8a4c', '#ffe9c9'] },
    {
      name: 'Cobalt',
      seed: 18,
      palette: ['#030a24', '#0b3bbd', '#2f8dff', '#8fd3ff', '#f4fbff'],
      params: { sheets: 5, curve: 1.15 },
    },
    {
      name: 'Verdigris',
      seed: 26,
      palette: ['#021f1c', '#007a62', '#10cf95', '#c3f56b', '#fdf8c6'],
      params: { angle: 0.6 },
    },
    {
      name: 'Afterburn',
      seed: 35,
      palette: ['#1a0118', '#8a0a5e', '#ff2d55', '#ff9a1f', '#fff0a8'],
      params: { lift: 0.9 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const q = rot2(p, k.angle.negate()).toVar();
    const h = (f: N, n: number) =>
      hash11(
        f
          .mul(11.7)
          .add(seed.x.mul(2.9))
          .add(n * 4.13),
      );
    const col = ramp(clamp(q.y.mul(0.16).add(0.2).add(q.x.mul(0.05)), 0.02, 0.5)).toVar();
    Loop(9, ({ i }: N) => {
      const f = float(i).toVar(),
        t = f.div(k.sheets.sub(1)).toVar();
      const on = f.lessThan(k.sheets.sub(0.5)).select(1, 0);
      const w1 = h(f, 1).mul(0.5).add(0.85).toVar(),
        w2 = h(f, 2).mul(0.7).add(1.7).toVar();
      const a1 = q.x
        .mul(w1)
        .add(h(f, 3).mul(6.283))
        .add(
          sin(th.add(f.mul(1.3)))
            .mul(motion)
            .mul(0.5),
        )
        .toVar();
      const a2 = q.x
        .mul(w2)
        .add(h(f, 4).mul(6.283))
        .add(
          sin(th.add(f.mul(2.1)).add(1))
            .mul(motion)
            .mul(0.4),
        )
        .toVar();
      const line = sin(a1).mul(0.34).add(sin(a2).mul(0.12)).mul(k.curve).toVar();
      const slope = cos(a1).mul(w1).mul(0.34).add(cos(a2).mul(w2).mul(0.12)).mul(k.curve).toVar();
      // Far sheets stand high, near ones low.
      const d = q.y
        .sub(mix(float(1.15), float(-1.25), t))
        .sub(line)
        .div(sqrt(slope.mul(slope).add(1)))
        .toVar();
      const inside = smoothstep(px, px.negate(), d).mul(on).toVar();
      const out = max(d, 0);
      col.mulAssign(
        float(1).sub(
          exp(out.div(0.16).negate())
            .mul(0.34)
            .add(exp(out.div(0.035).negate()).mul(0.22))
            .mul(k.lift)
            .mul(on)
            .mul(float(1).sub(inside)),
        ),
      );
      const deep = max(d.negate(), 0).toVar();
      const along = sin(
        q.x
          .mul(0.75)
          .add(h(f, 5).mul(6.283))
          .add(sin(th.add(f)).mul(motion).mul(0.6)),
      )
        .mul(0.5)
        .add(0.5)
        .toVar();
      const tone = along.mul(0.42).add(t.mul(0.28)).add(0.2).add(h(f, 6).sub(0.5).mul(0.16)).toVar();
      const body = mix(ramp(tone.add(0.12)), ramp(tone.sub(0.16)), smoothstep(0, 1.1, deep)).toVar();
      body.addAssign(
        mix(c[3], c[4], 0.6)
          .mul(
            exp(deep.div(0.009).negate())
              .mul(0.5)
              .add(exp(deep.div(0.11).negate()).mul(0.2)),
          )
          .mul(along.mul(0.6).add(0.4))
          .mul(k.edge),
      );
      const hold = mix(float(1), float(1).sub(smoothstep(0.02, 1.15, deep).mul(0.92)), k.clear);
      col.assign(mix(col, body, inside.mul(hold)));
    });
    return col.mul(
      noise(vec3(q.mul(0.6), seed.y))
        .mul(0.05)
        .add(1),
    );
  },
};
