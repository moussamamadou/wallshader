import { clamp, exp, float, floor, max, mix, pow, sin, smoothstep, vec3, type N, TAU } from '../engine/tsl';
import { hash11, noise, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** One long gradient cut into curved bands. Every band has slipped a little further than the last, so the light arrives in steps. */
export const fade: ArtDef = {
  id: 'fade',
  name: 'Fade',
  line: 'One gradient, cut and slipped',
  loop: 18,
  params: [
    { id: 'count', label: 'Bands', min: 1.5, max: 10, value: 4.2, ends: ['Broad', 'Narrow'] },
    { id: 'bend', label: 'Bend', min: 0, max: 1.5, value: 0.8, ends: ['Straight', 'Curved'] },
    { id: 'slip', label: 'Slip', min: 0, max: 1.5, value: 0.8, ends: ['Together', 'Staggered'] },
    { id: 'reach', label: 'Light', min: 0.2, max: 1.4, value: 0.8, ends: ['Short', 'Long'] },
    { id: 'depth', label: 'Depth', min: 0, max: 1.4, value: 0.7, ends: ['Flat', 'Layered'] },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0.45 },
  ],
  grab: ['angle', 'bend'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Ultraviolet', seed: 7, palette: ['#06040f', '#3512b8', '#a426e8', '#ff5fa8', '#ffe3cf'], grain: 0.34 },
    {
      name: 'Signal red',
      seed: 15,
      palette: ['#080304', '#7a0d1c', '#f0312c', '#ff9150', '#ffefd0'],
      params: { count: 3.2 },
      grain: 0.34,
    },
    {
      name: 'Cold light',
      seed: 26,
      palette: ['#02060c', '#0a3f86', '#2f9de0', '#a9e4ea', '#fbfdf4'],
      params: { angle: -0.6, count: 5.6 },
      grain: 0.34,
    },
    {
      name: 'Acid',
      seed: 34,
      palette: ['#02080a', '#00594f', '#12c46b', '#c8f531', '#fbffd6'],
      params: { bend: 0.5 },
      grain: 0.34,
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const q = rot2(p, k.angle.negate()).toVar();
    const lean = (y: N) =>
      sin(y.mul(1.15).add(seed.x))
        .mul(0.42)
        .add(sin(y.mul(2.05).add(seed.y)).mul(0.13))
        .mul(k.bend);
    // Bands breathe in width, so they are never a plain stripe.
    const u0 = q.x.add(lean(q.y)).toVar();
    const u = u0
      .add(sin(u0.mul(1.9).add(seed.z)).mul(0.13))
      .mul(k.count)
      .toVar();
    const go = travel(th, motion).div(TAU).toVar();
    const light = (id: N, y: N) => {
      const h = hash11(id.mul(3.1).add(seed.y)).toVar();
      const at = y
        .mul(0.31)
        .add(sin(id.mul(0.62).add(seed.z)).mul(0.24).add(h.sub(0.5).mul(0.2)).add(id.mul(0.045)).mul(k.slip))
        .sub(go)
        .toVar();
      const f = at.sub(floor(at)).toVar();
      // A slow climb out of the dark, a short burn, and a quick fall.
      const rise = pow(clamp(f.div(0.86), 0, 1), float(2.6).div(k.reach.add(0.25))),
        fall = smoothstep(1, 0.84, f);
      return rise.mul(fall);
    };
    const paint = (id: N) => {
      const x = u.sub(id).sub(0.5).toVar(),
        v = light(id, q.y).toVar();
      const body = ramp(clamp(v.mul(0.98).add(0.015), 0, 1))
        .mul(v.mul(0.55).add(0.5))
        .toVar();
      // Each band stands a little over the next: lit along one side, shaded along the other.
      body.mulAssign(
        float(1)
          .sub(exp(x.add(0.5).mul(-7)).mul(0.62).mul(k.depth))
          .add(x.mul(0.12).mul(k.depth)),
      );
      body.addAssign(
        mix(c[3], c[4], 0.5)
          .mul(exp(float(0.5).sub(x).max(0).div(0.035).negate()))
          .mul(v.mul(0.5).add(0.03))
          .mul(k.depth)
          .mul(0.55),
      );
      return body;
    };
    const id = floor(u).toVar(),
      x = u.sub(id).toVar(),
      aa = px.mul(k.count).toVar();
    const a = paint(id).toVar(),
      before = paint(id.sub(1)).toVar();
    const col = mix(before, a, smoothstep(aa.mul(-0.2), aa.mul(1.4), x)).toVar();
    return max(
      col.mul(
        noise(vec3(p.mul(0.5), seed.x))
          .mul(0.06)
          .add(1),
      ),
      0,
    );
  },
};
