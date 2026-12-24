import {
  Fn,
  If,
  abs,
  clamp,
  cos,
  exp,
  float,
  floor,
  max,
  mix,
  sign,
  sin,
  smoothstep,
  sqrt,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash11, noise, rot2 } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Ribbed glass in front of moving light. Every rib is a lens, so one soft glow is broken into dozens of narrow copies. */
export const reed: ArtDef = {
  id: 'reed',
  name: 'Reed',
  line: 'Light behind ribbed glass',
  loop: 10,
  params: [
    { id: 'ribs', label: 'Ribs', min: 2, max: 16, value: 5.5, ends: ['Wide', 'Narrow'] },
    { id: 'bend', label: 'Bending', min: 0, max: 1.6, value: 0.9, ends: ['Clear', 'Bent'] },
    { id: 'glow', label: 'Light', min: 0.5, max: 1.5, value: 1, ends: ['Dark', 'Bright'] },
    { id: 'scale', label: 'Shapes', min: 0.5, max: 1.8, value: 1, ends: ['Broad', 'Fine'] },
    { id: 'edge', label: 'Glass edge', min: 0, max: 1.4, value: 0.7 },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0.35 },
  ],
  grab: ['angle', 'bend'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Furnace', seed: 6, palette: ['#050106', '#7a0628', '#ff2a1a', '#ff9a1f', '#fff2c4'] },
    {
      name: 'Ultraviolet',
      seed: 15,
      palette: ['#03020f', '#2a0fd0', '#c81fff', '#ff5f9e', '#ffe9d6'],
      params: { ribs: 7.5 },
    },
    {
      name: 'Lagoon',
      seed: 23,
      palette: ['#010812', '#0038c4', '#00b2ff', '#4dffc3', '#f6ffd2'],
      params: { angle: -0.5 },
    },
    {
      name: 'Acid',
      seed: 32,
      palette: ['#020805', '#006b4a', '#1fe05a', '#dcff1f', '#fdffd8'],
      params: { ribs: 4, bend: 1.2 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    // The scene behind the glass: broad folds of light that swell, cross and leave real black between them.
    const light = Fn(([q0]: N[]) => {
      const q = q0.mul(k.scale).add(seed.xy.mul(0.61)).toVar();
      for (const [f, a, o, s] of [
        [1.1, 0.55, 0.7, 1],
        [1.7, 0.34, 2.9, -1],
        [2.9, 0.13, 4.6, 1],
      ] as const) {
        const w = th.mul(s).add(o);
        q.addAssign(
          vec2(
            sin(q.y.mul(f).add(sin(w).mul(motion).mul(0.8))),
            cos(q.x.mul(f * 0.9).add(cos(w).mul(motion).mul(0.8))),
          ).mul(a),
        );
      }
      const v = sin(q.x.mul(1.5).add(sin(th).mul(motion).mul(0.7)))
        .mul(0.6)
        .add(sin(q.y.mul(1.25).sub(q.x.mul(0.6)).add(cos(th).mul(motion).mul(0.6))).mul(0.4));
      return smoothstep(-0.62, 0.98, v).mul(k.glow);
    });
    const u = rot2(p, k.angle.negate()).toVar();
    const x = u.x.mul(k.ribs).toVar(),
      i = floor(x).toVar(),
      f = x.sub(i).mul(2).sub(1).toVar();
    const w = px.mul(k.ribs).mul(2).toVar();
    const rib = Fn(([i, f]: N[]) => {
      const h = hash11(i.add(seed.z).add(200)).toVar();
      // A round rib looks further sideways the nearer you are to its edge, and shows its neighbours the wrong way round.
      const lens = f.mul(abs(f).mul(abs(f)).mul(0.75).add(0.35)).negate();
      const off = lens.mul(k.bend).mul(0.62).add(h.sub(0.5).mul(0.1).mul(k.bend)).toVar();
      const at = (o: N) =>
        light(rot2(vec2(i.add(0.5).div(k.ribs).add(o), u.y.add(h.sub(0.5).mul(0.07).mul(k.bend))), k.angle));
      const v = at(off.add(f.div(k.ribs.mul(2)))).toVar();
      const col = ramp(clamp(v, 0, 1)).toVar();
      col.addAssign(c[3].mul(smoothstep(0.72, 1.15, v)).mul(0.6));
      // The join: glass goes dark where it turns away, and catches one thin line of light beside that.
      const side = abs(f).toVar();
      const turn = sqrt(max(float(1).sub(side.mul(side)), 0)).toVar();
      col.mulAssign(mix(float(1), smoothstep(0, 0.42, turn).mul(0.85).add(0.15), clamp(k.edge, 0, 1)));
      const line = exp(abs(f.sub(-0.86)).div(max(w, 0.035)).negate());
      const near = at(off.negate()).toVar();
      col.addAssign(mix(c[3], c[4], 0.5).mul(line).mul(near.mul(0.75).add(0.03)).mul(k.edge));
      const far = exp(abs(f.sub(0.7)).div(0.09).negate()).mul(sign(f).max(0));
      col.addAssign(c[2].mul(far).mul(near).mul(0.35).mul(k.edge));
      return col;
    });
    const col = rib(i, f).toVar();
    // Two ribs share the pixels their join runs through, or it breaks into steps.
    const shared = float(0.5)
      .sub(abs(f).oneMinus().div(w.mul(1.5)))
      .toVar();
    If(shared.greaterThan(0), () => {
      const over = sign(f).toVar();
      col.assign(mix(col, rib(i.add(over), f.sub(over.mul(2))), shared));
    });
    return col.mul(
      noise(vec3(u.mul(0.8), seed.x))
        .mul(0.06)
        .add(1),
    );
  },
};
