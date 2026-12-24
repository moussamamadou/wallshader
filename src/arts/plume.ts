import {
  Fn,
  If,
  abs,
  atan,
  clamp,
  exp,
  float,
  floor,
  length,
  mix,
  sign,
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash11, noise, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Long curved blades spreading from beyond one corner. Rings of light run outward along them, each blade a little behind the last. */
export const plume: ArtDef = {
  id: 'plume',
  name: 'Plume',
  line: 'Light running out along curved blades',
  loop: 14,
  params: [
    { id: 'blades', label: 'Blades', min: 24, max: 110, value: 58, ends: ['Few', 'Many'] },
    { id: 'curl', label: 'Curl', min: -1.2, max: 1.2, value: 0.55, ends: ['Left', 'Right'] },
    { id: 'rings', label: 'Rings', min: 0.5, max: 2.4, value: 1.15, ends: ['Long', 'Short'] },
    { id: 'lag', label: 'Lag', min: 0, max: 1.6, value: 0.7, ends: ['Together', 'Staggered'] },
    { id: 'cup', label: 'Cupping', min: 0, max: 1.5, value: 0.85, ends: ['Flat', 'Cupped'] },
    { id: 'glow', label: 'Light', min: 0.5, max: 1.5, value: 1, ends: ['Dark', 'Bright'] },
  ],
  grab: ['curl', 'rings'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Flare', seed: 7, palette: ['#06010c', '#6a0a8c', '#ff1f5c', '#ff8f1f', '#fff0c0'] },
    {
      name: 'Ultraviolet',
      seed: 14,
      palette: ['#02020f', '#1c12d8', '#7a2bff', '#ff4fc0', '#ffe6f2'],
      params: { curl: -0.7 },
    },
    {
      name: 'Lagoon',
      seed: 21,
      palette: ['#010714', '#0036c8', '#00a8ff', '#3dffc0', '#f4ffd8'],
      params: { blades: 42 },
    },
    {
      name: 'Acid',
      seed: 33,
      palette: ['#020704', '#00583f', '#14d060', '#d0ff1f', '#fdffd4'],
      params: { blades: 76, curl: 0.9 },
    },
  ],
  build: ({ p, px, ext, th, motion, seed, k, ramp, c }) => {
    // The hub sits outside the frame on every format, so there is never a point in the middle to look at.
    const d = p.sub(vec2(ext.x.mul(1.12), ext.y.mul(-1.1))).toVar(),
      r = length(d).toVar();
    const sway = sin(th)
      .mul(motion)
      .mul(0.05)
      .add(
        sin(th.add(r.mul(1.3)))
          .mul(motion)
          .mul(0.035),
      );
    const x = atan(d.y, d.x.negate()).add(r.mul(k.curl).mul(0.34)).add(sway).mul(k.blades.div(6.2832)).add(300).toVar();
    const i = floor(x).toVar(),
      f = x.sub(i).toVar();
    const aa = px
      .mul(k.blades.div(6.2832))
      .mul(float(1).div(r).add(abs(k.curl).mul(0.34)))
      .toVar();
    const go = travel(th, motion);
    const blade = Fn(([n, u]: N[]) => {
      const h = hash11(n.add(seed.x));
      const side = u.mul(2).sub(1).toVar();
      // The light bends into a crescent because the blade is cupped.
      const run = r
        .mul(k.rings)
        .mul(3.1)
        .sub(go)
        .add(n.mul(0.21).add(h.mul(0.5)).mul(k.lag))
        .add(side.mul(side).mul(0.85).mul(k.cup))
        .toVar();
      const wave = sin(run).mul(0.5).add(0.5).toVar();
      const slow = sin(r.mul(1.1).add(n.mul(0.09)).add(seed.y).add(sin(th).mul(motion).mul(0.7)))
        .mul(0.5)
        .add(0.5)
        .toVar();
      const v = smoothstep(0.16, 0.95, wave).mul(slow.mul(0.42).add(0.52)).mul(k.glow).toVar();
      const col = ramp(clamp(v, 0, 1)).toVar();
      const roll = float(1).sub(side.mul(side)).toVar();
      col.mulAssign(mix(float(1), roll.mul(0.85).add(0.2), clamp(k.cup, 0, 1)));
      col.addAssign(c[1].mul(roll).mul(0.07));
      // Each blade lies on top of the next one: a crisp lit edge on one side, its shadow on the other.
      col.mulAssign(float(1).sub(exp(u.max(0).div(0.16).negate()).mul(0.75)));
      const lip = exp(u.oneMinus().max(0).div(aa.max(0.03)).negate());
      const lit = sin(r.mul(k.rings).mul(3.1).sub(go).add(n.mul(0.21).mul(k.lag)).add(1.4))
        .mul(0.5)
        .add(0.5);
      col.addAssign(mix(c[2], c[3], lit).mul(lip).mul(lit.mul(0.55).add(0.05)));
      return col;
    });
    const col = blade(i, f).toVar();
    // Two blades share the pixels their join runs through, or it breaks into steps. Finer than that, they are an even mix.
    const shared = float(0.5)
      .sub(f.min(f.oneMinus()).div(aa.mul(1.5)))
      .toVar();
    If(shared.greaterThan(0), () => {
      const over = sign(f.sub(0.5)).toVar();
      col.assign(mix(col, blade(i.add(over), f.sub(over)), shared));
    });
    return col.mul(
      noise(vec3(p.mul(0.9), seed.z))
        .mul(0.08)
        .add(1.06),
    );
  },
};
