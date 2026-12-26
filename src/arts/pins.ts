import {
  Break,
  Fn,
  If,
  Loop,
  abs,
  clamp,
  cos,
  cross,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  normalize,
  select,
  sign,
  smoothstep,
  step,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { ceiling, fbm, hash11, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

const terrain = fbm(2);
/** True isometric: the camera looks down the diagonal of a cube. */
const EL = 0.6155;

/**
 * ShaderPaper's Pin Field: an isometric field of square columns, like pin art or a voxel landscape. Waves of height travel
 * across it, so the columns themselves rise and sink and the tops ride up and down the screen. Tops take the colour of
 * their height, the two sides take the shade. Traced cell by cell, two rays a pixel.
 */
export const pins: ArtDef = {
  id: 'pins',
  name: 'Pins',
  line: 'Square columns rising and sinking in waves',
  loop: 10,
  params: [
    { id: 'count', label: 'Columns', min: 5, max: 17, value: 8, ends: ['Chunky', 'Fine'] },
    { id: 'high', label: 'Height', min: 0.12, max: 0.75, value: 0.4, ends: ['Low', 'Tall'] },
    { id: 'wave', label: 'Waves', min: 0.6, max: 3, value: 1.4, ends: ['Long', 'Short'] },
    { id: 'rough', label: 'Terrain', min: 0, max: 1, value: 0.3, ends: ['Ripple', 'Terrain'] },
    { id: 'steps', label: 'Terraces', min: 0, max: 1, value: 0, ends: ['Smooth', 'Stepped'] },
    { id: 'light', label: 'Light', min: 0.12, max: 1, value: 0.3, ends: ['Dim', 'Bright'] },
  ],
  grab: ['wave', 'high'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Ember', seed: 4, palette: ['#080202', '#3a0c04', '#8a2406', '#d44a0c', '#ff7a1c'], grain: 0.06 },
    {
      name: 'Glacier',
      seed: 13,
      palette: ['#01040c', '#061a40', '#0a3c8a', '#1a6ad0', '#3a9aff'],
      params: { count: 11, rough: 0.6 },
      grain: 0.06,
    },
    {
      name: 'Fuchsia',
      seed: 22,
      palette: ['#07010a', '#2e0438', '#700a74', '#c0129a', '#ff3ab8'],
      params: { high: 0.55, wave: 1, steps: 0.5 },
      grain: 0.06,
    },
    {
      name: 'Lime',
      seed: 35,
      palette: ['#020602', '#0c2408', '#1e5a0e', '#3c9416', '#7ac21e'],
      params: { count: 6, high: 0.3, wave: 2 },
      grain: 0.06,
    },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp }) => {
    const go = travel(th, motion).toVar();
    const h = (n: number) => hash11(seed.x.mul(4.9).add(n * 3.3));
    const S = k.count.toVar(),
      A = S.mul(k.high).toVar();
    const from = vec2(h(1).sub(0.5).mul(1.2), h(2).sub(0.5).mul(1.2).sub(0.6)).toVar();
    const levels = floor(mix(14, 3, k.steps)).toVar(),
      stepped = k.steps.greaterThan(0.04).toVar();
    // One wave of height runs out from a point near the middle, once in a loop; the terrain under it drifts and comes back.
    const height = Fn(([cell]: N[]) => {
      const q = cell.add(0.5).div(S);
      const ripple = cos(length(q.sub(from)).mul(k.wave).mul(6.2832).sub(go))
        .mul(0.5)
        .add(0.5);
      const land = smoothstep(-0.45, 0.45, terrain(vec3(q.mul(1.2).add(orbit.mul(0.3)), seed.z)));
      const v = clamp(mix(ripple, land, k.rough), 0, 1).toVar();
      v.assign(select(stepped, floor(v.mul(levels).add(0.5)).div(levels), v));
      return v.mul(A).add(0.02);
    });
    const fw = vec3(Math.SQRT1_2 * Math.cos(EL), -Math.sin(EL), Math.SQRT1_2 * Math.cos(EL)),
      rt = normalize(cross(vec3(0, 1, 0), fw)),
      up = cross(fw, rt);
    const top = A.add(0.05).toVar();
    const trace = Fn(([s]: N[]) => {
      const ro = vec3(0, A.mul(0.4), 0)
        .add(rt.mul(s.x).add(up.mul(s.y)).mul(S.mul(1.15)))
        .sub(fw.mul(200));
      // Start on the plane over the tallest column, then walk the grid one wall at a time.
      const p0 = ro.add(fw.mul(ro.y.sub(top).div(fw.y.negate()))).toVar();
      const cell = floor(p0.xz).toVar(),
        st = sign(fw.xz),
        tD = abs(vec2(1).div(fw.xz));
      const tM = cell.add(step(0, fw.xz)).sub(p0.xz).div(fw.xz).toVar();
      const t = float(0).toVar(),
        side = float(-1).toVar(),
        hh = float(0).toVar();
      Loop(64, () => {
        hh.assign(height(cell));
        If(p0.y.add(fw.y.mul(t)).lessThanEqual(hh), () => {
          Break();
        });
        const tn = min(tM.x, tM.y);
        If(p0.y.add(fw.y.mul(tn)).lessThanEqual(hh), () => {
          t.assign(hh.sub(p0.y).div(fw.y));
          side.assign(2);
          Break();
        });
        const across = tM.x.lessThan(tM.y);
        t.assign(tn);
        tM.assign(tM.add(select(across, vec2(tD.x, 0), vec2(0, tD.y))));
        cell.assign(cell.add(select(across, vec2(st.x, 0), vec2(0, st.y))));
        side.assign(select(across, float(0), float(1)));
      });
      const at = p0.add(fw.mul(t)).toVar();
      const tone = clamp(hh.sub(0.02).div(A), 0, 1).mul(0.8).add(0.12).toVar();
      // The top, with a faint bevel round its edge.
      const f = abs(fract(at.xz).sub(0.5));
      const lid = ramp(tone.add(0.06)).mul(smoothstep(0.5, 0.44, max(f.x, f.y)).mul(0.14).add(0.86));
      // The sides: one lit, one in shade, both darker further down between their neighbours.
      const down = clamp(hh.sub(at.y).div(max(A.mul(0.5), 0.5)), 0, 1);
      const wall = select(side.lessThan(0.5), ramp(tone.sub(0.16)), ramp(tone.sub(0.36)).mul(0.92)).mul(
        down.mul(-0.3).add(1),
      );
      return select(side.greaterThan(1.5), lid, wall);
    });
    // Two rays a pixel, across its diagonal, so the edges of the columns stay clean.
    const o = px.mul(0.25);
    const col = trace(p.add(vec2(o, o.mul(-0.5))))
      .add(trace(p.sub(vec2(o, o.mul(-0.5)))))
      .mul(0.5);
    return ceiling(col, k.light);
  },
};
