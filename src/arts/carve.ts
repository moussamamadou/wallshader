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
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { noise, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Thick sheets with curved openings, stacked into deep steps. New sheets keep closing in from the outside, and each throws a shadow on the one below. */
export const carve: ArtDef = {
  id: 'carve',
  name: 'Carve',
  line: 'Stacked sheets cut into deep, moving steps',
  loop: 9,
  params: [
    { id: 'steps', label: 'Sheets', min: 2.2, max: 9, value: 4.6, ends: ['Few', 'Many'] },
    { id: 'scale', label: 'Shape', min: 0.5, max: 1.6, value: 0.9, ends: ['Broad', 'Fine'] },
    { id: 'wind', label: 'Winding', min: 0.2, max: 1.5, value: 0.9, ends: ['Calm', 'Winding'] },
    { id: 'shade', label: 'Shadow', min: 0.3, max: 1.6, value: 1, ends: ['Short', 'Long'] },
    { id: 'edge', label: 'Edge', min: 0, max: 1.6, value: 0.9, ends: ['Thin', 'Thick'] },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.3 },
  ],
  grab: ['light', 'shade'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Canyon', seed: 9, palette: ['#1a0330', '#6a10d8', '#ff2a68', '#ff8c22', '#ffefc4'], grain: 0.1 },
    { name: 'Deep', seed: 18, palette: ['#010c2a', '#0038d0', '#00a2f2', '#38f2c0', '#f2ffe0'], grain: 0.1 },
    {
      name: 'Pepper',
      seed: 27,
      palette: ['#160104', '#a00822', '#ff2a18', '#ffa020', '#fff2c8'],
      params: { steps: 3.6 },
      grain: 0.1,
    },
    {
      name: 'Pistachio',
      seed: 36,
      palette: ['#01150e', '#00684a', '#16c95c', '#d4f430', '#fbffdc'],
      params: { steps: 6 },
      grain: 0.1,
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const height = Fn(([at]: N[]) => {
      const q = at.mul(k.scale).add(seed.xy.mul(0.61)).toVar();
      q.addAssign(
        vec2(sin(q.y.mul(1.5).add(sin(th).mul(motion).mul(0.5))), cos(q.x.mul(1.35).add(cos(th).mul(motion).mul(0.5))))
          .mul(0.5)
          .mul(k.wind),
      );
      q.addAssign(
        vec2(sin(q.y.mul(2.3).add(1.7)), cos(q.x.mul(2.1).add(0.4)))
          .mul(0.2)
          .mul(k.wind),
      );
      return sin(q.x.mul(1.7))
        .add(sin(q.y.mul(1.5).add(q.x.mul(0.5)).add(1.2)))
        .mul(0.5);
    });
    // Four sheets close in per loop.
    const go = travel(th, motion)
      .mul(4 / (2 * Math.PI))
      .toVar();
    const lift = (at: N) => height(at).mul(k.steps).add(go).add(60);
    const h = lift(p).toVar(),
      e = px.max(0.002).toVar();
    const slope = vec2(lift(p.add(vec2(e, 0))).sub(h), lift(p.add(vec2(0, e))).sub(h))
      .div(e)
      .toVar();
    const steep = max(length(slope), 0.05).toVar();
    const L = vec2(cos(k.light), sin(k.light)).toVar();
    const sheet = Fn(([n]: N[]) => {
      // Its colour belongs to its height, so a sheet changes as it climbs and the loop still closes.
      const rank = clamp(n.sub(60).sub(go).div(k.steps).mul(0.5).add(0.5), 0, 1).toVar();
      // What the sheet above keeps from it: a tight shadow, and a long soft one.
      const near = lift(p.add(L.mul(0.035).mul(k.shade)))
          .sub(n.add(1))
          .toVar(),
        far = lift(p.add(L.mul(0.12).mul(k.shade)))
          .sub(n.add(1))
          .toVar();
      const shade = smoothstep(-0.12, 0.3, near)
        .mul(0.5)
        .add(smoothstep(-0.35, 0.6, far).mul(0.42))
        .toVar();
      const sweep = dot(p, L).mul(0.16);
      return ramp(rank.mul(0.8).add(0.1).add(sweep.mul(0.5)))
        .mul(rank.mul(0.55).add(0.62).add(sweep))
        .mul(shade.oneMinus());
    });
    const n = floor(h).toVar(),
      f = h.sub(n).toVar();
    const aa = steep.mul(px).toVar();
    // Distance on the screen from the cut edge of this sheet.
    const inside = f.div(steep).toVar();
    const facing = dot(slope.div(steep), L).negate().toVar();
    const wide = k.edge.mul(0.02).add(0.001).toVar();
    const lip = smoothstep(wide.add(px), wide.sub(px), inside)
      .mul(smoothstep(0.02, 0.1, k.edge))
      .toVar();
    const here = sheet(n).toVar();
    const rank = clamp(n.sub(60).sub(go).div(k.steps).mul(0.5).add(0.5), 0, 1).toVar();
    const cut = ramp(rank.mul(0.8).add(facing.mul(0.12)).add(0.12))
      .mul(smoothstep(-0.9, 1, facing).mul(1.25).add(0.18))
      .toVar();
    cut.addAssign(c[4].mul(smoothstep(0.3, 1, facing)).mul(0.35));
    here.assign(mix(here, cut, lip));
    here.mulAssign(
      noise(vec3(p.mul(5), 2))
        .mul(0.03)
        .add(1),
    );
    // The pixels a cut runs through are shared by both sheets.
    const mine = smoothstep(aa.negate(), aa, f).toVar(),
      next = smoothstep(aa.negate(), aa, f.sub(1)).toVar();
    const below = sheet(n.sub(1)).toVar();
    const above = mix(sheet(n.add(1)), cut, clamp(wide.div(px), 0, 1).mul(smoothstep(0.02, 0.1, k.edge)));
    return mix(mix(below, here, mine), above, next).mul(float(1).add(exp(inside.mul(-30)).mul(0.05)));
  },
};
