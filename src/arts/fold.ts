import {
  Loop,
  clamp,
  cos,
  dot,
  float,
  floor,
  max,
  normalize,
  pow,
  reflect,
  sin,
  smoothstep,
  sqrt,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash22, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/**
 * Round ridges that branch and join as a growing surface does. Many small ripples, each with its own heading, are added together and
 * brought back to one height. Where they disagree the height sinks to the middle, so a ridge ends in a soft shoulder and never a point.
 */
export const fold: ArtDef = {
  id: 'fold',
  name: 'Fold',
  line: 'Soft ridges that branch, join and flow',
  loop: 9,
  params: [
    { id: 'ridges', label: 'Ridges', min: 3.4, max: 8.5, value: 5.6, ends: ['Few', 'Many'] },
    { id: 'wander', label: 'Wander', min: 0.2, max: 1.8, value: 1, ends: ['Straight', 'Winding'] },
    { id: 'depth', label: 'Depth', min: 0.4, max: 1.5, value: 1, ends: ['Shallow', 'Deep'] },
    { id: 'gloss', label: 'Gloss', min: 0, max: 1.5, value: 0.8, ends: ['Matte', 'Glossy'] },
    { id: 'spread', label: 'Colour spread', min: 0.4, max: 2, value: 1, ends: ['Wide', 'Close'] },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'depth'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.92 } },
  presets: [
    { name: 'Reef', seed: 6, palette: ['#01141f', '#0050b8', '#00aee0', '#46fab0', '#f4ffdc'], grain: 0.08 },
    { name: 'Mango', seed: 15, palette: ['#14032e', '#5a12d0', '#ff2c74', '#ff9430', '#ffeec8'], grain: 0.08 },
    {
      name: 'Cobalt',
      seed: 28,
      palette: ['#02021c', '#1414d2', '#2f6bff', '#ff4fae', '#ffe2ee'],
      params: { ridges: 4.6 },
      grain: 0.08,
    },
    {
      name: 'Fern',
      seed: 37,
      palette: ['#011208', '#006238', '#18cc52', '#d6f42c', '#fdffd8'],
      params: { ridges: 6.8, wander: 1.3 },
      grain: 0.08,
    },
  ],
  build: ({ p, th, motion, seed, k, ramp, c }) => {
    const g = p.mul(1.12).toVar(),
      base = floor(g).toVar();
    const re = float(0).toVar(),
      im = float(0).toVar(),
      dre = vec2(0).toVar(),
      dim = vec2(0).toVar();
    const freq = k.ridges.mul(1.12).toVar();
    Loop(25, ({ i }: { i: N }) => {
      const n = float(i).toVar(),
        row = floor(n.div(5)).toVar();
      const cell = base.add(vec2(n.sub(row.mul(5)).sub(2), row.sub(2))).toVar();
      const h = hash22(cell.add(seed.xy)).toVar(),
        at = cell.add(h).toVar(),
        d = g.sub(at).toVar();
      // A window that reaches nothing exactly where the search stops, so no join can show.
      const inside = max(float(1).sub(dot(d, d).div(4)), 0).toVar(),
        w = inside.mul(inside).mul(inside).toVar();
      const heading = sin(at.x.mul(0.62).add(seed.x))
        .add(sin(at.y.mul(0.55).add(seed.y).add(at.x.mul(0.3))))
        .mul(0.95)
        .mul(k.wander)
        .add(0.9)
        .add(
          sin(th.add(h.x.mul(6.2832)))
            .mul(motion)
            .mul(0.16),
        )
        .toVar();
      const dir = vec2(cos(heading), sin(heading)).mul(freq).toVar();
      const phase = dot(d, dir).add(h.y.mul(6.2832)).toVar();
      const co = cos(phase).toVar(),
        si = sin(phase).toVar(),
        dw = d.mul(inside.mul(inside).mul(-1.5)).toVar();
      re.addAssign(w.mul(co));
      im.addAssign(w.mul(si));
      dre.addAssign(dw.mul(co).sub(dir.mul(w.mul(si))));
      dim.addAssign(dw.mul(si).add(dir.mul(w.mul(co))));
    });
    const go = travel(th, motion).toVar(),
      cg = cos(go).toVar(),
      sg = sin(go).toVar();
    const size = sqrt(re.mul(re).add(im.mul(im)).add(0.16)).toVar();
    const v = re.mul(cg).sub(im.mul(sg)).div(size).toVar();
    const dv = dre
      .mul(cg)
      .sub(dim.mul(sg))
      .sub(dre.mul(re).add(dim.mul(im)).mul(v.div(size)))
      .div(size)
      .toVar();
    const h = v.mul(0.5).add(0.5).toVar();
    const n = normalize(vec3(dv.mul(k.depth).mul(-0.19), 1)).toVar();
    const L = normalize(vec3(cos(k.light).mul(0.82), sin(k.light).mul(0.82), 0.62)).toVar();
    const tone = sin(p.y.mul(1.2).sub(p.x.mul(0.8)).mul(k.spread).add(seed.z))
      .mul(0.5)
      .add(0.5)
      .toVar();
    const floorShade = smoothstep(-0.05, 0.75, h).mul(0.9).add(0.1).toVar();
    const col = ramp(tone.mul(0.52).add(0.1).add(h.mul(0.27)))
      .mul(smoothstep(-0.45, 1, dot(n, L)).mul(1.02).add(0.08))
      .mul(floorShade)
      .toVar();
    const back = smoothstep(-0.1, 0.8, dot(n.xy, L.xy).negate());
    col.addAssign(ramp(tone.mul(0.45).add(0.42)).mul(pow(n.z.oneMinus(), 1.5)).mul(back).mul(h).mul(0.6));
    const shine = clamp(dot(reflect(vec3(0, 0, -1), n), L), 0, 1).toVar();
    return col.add(
      c[4]
        .mul(smoothstep(0.82, 1, shine).mul(0.5).add(pow(shine, 5).mul(0.16)))
        .mul(h)
        .mul(k.gloss),
    );
  },
};
