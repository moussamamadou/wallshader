import {
  Fn,
  cos,
  dot,
  exp,
  float,
  floor,
  max,
  mix,
  mod,
  normalize,
  pow,
  select,
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash11, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Rows of gathered cloth, each hanging over the next. The folds run sideways, one row to the left and the next to the right, and lift the hem as they pass. */
export const frill: ArtDef = {
  id: 'frill',
  name: 'Frill',
  line: 'Rows of ruffled cloth rippling past each other',
  loop: 9,
  params: [
    { id: 'rows', label: 'Rows', min: 0.9, max: 3.2, value: 1.65, ends: ['Few', 'Many'] },
    { id: 'folds', label: 'Folds', min: 2, max: 7.5, value: 4, ends: ['Wide', 'Narrow'] },
    { id: 'flare', label: 'Flare', min: 0.2, max: 1.4, value: 0.9, ends: ['Flat', 'Full'] },
    { id: 'sheen', label: 'Sheen', min: 0, max: 1.5, value: 0.8, ends: ['Matte', 'Satin'] },
    { id: 'shade', label: 'Shadow', min: 0.3, max: 1.3, value: 0.9, ends: ['Light', 'Deep'] },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.4 },
  ],
  grab: ['light', 'flare'],
  poses: { phone: { x: 0, y: 0, zoom: 1, turn: 0.3 }, desktop: { x: 0, y: 0, zoom: 0.92, turn: 0.22 } },
  presets: [
    { name: 'Flamenco', seed: 3, palette: ['#16010f', '#98063c', '#ff1f3c', '#ff8a2a', '#ffeacc'], grain: 0.08 },
    { name: 'Violet', seed: 11, palette: ['#0c0226', '#4a14e4', '#c42cff', '#ff5a9c', '#ffe8e0'], grain: 0.08 },
    { name: 'Peacock', seed: 21, palette: ['#01122a', '#004cd4', '#00b4e8', '#3ef4a4', '#f6ffd8'], grain: 0.08 },
    {
      name: 'Citron',
      seed: 32,
      palette: ['#04140a', '#007048', '#2ccc48', '#e6f22c', '#ffffe0'],
      params: { rows: 2.1 },
      grain: 0.08,
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    const g = vec2(p.x, p.y.add(sin(p.x.mul(1.3).add(seed.x)).mul(0.12)).mul(k.rows)).toVar(),
      aa = px.mul(k.rows).mul(1.3).toVar();
    // Where a fold stands at x on a given row. Folds are uneven, and each row has its own.
    const phase = Fn(([j, x]: N[]) => {
      const r = hash11(j.add(seed.y).add(90)).toVar(),
        way = select(mod(j, 2).lessThan(1), 1, -1);
      return x
        .mul(k.folds)
        .add(sin(x.mul(1.9).add(r.mul(20))).mul(0.95))
        .add(r.mul(40))
        .sub(way.mul(go));
    });
    const size = Fn(([j, x]: N[]) =>
      sin(x.mul(1.1).add(j.mul(2.4)).add(seed.z))
        .mul(0.28)
        .add(0.72),
    );
    const hem = (j: N, x: N, late: number) => j.add(sin(phase(j, x).add(late)).mul(size(j, x)).mul(k.flare).mul(0.3));
    const l2 = vec2(cos(k.light), sin(k.light)).toVar();
    const L = normalize(vec3(l2.mul(0.85), 0.6)).toVar();
    const cloth = Fn(([j]: N[]) => {
      const y0 = hem(j, g.x, 0).toVar(),
        up = max(g.y.sub(y0), 0).toVar();
      const a = phase(j, g.x.add(up.mul(0.05))).toVar();
      const loose = exp(up.mul(-0.75)).mul(size(j, g.x)).mul(k.flare).toVar();
      const n = normalize(
        vec3(cos(a).mul(-1.5).mul(loose), float(0.35).sub(up.mul(0.6)).add(sin(a).mul(0.3).mul(loose)), 1),
      ).toVar();
      const lit = dot(n, L).toVar();
      const crest = sin(a.add(2.2)).mul(0.5).add(0.5).toVar();
      const tone = sin(g.x.mul(1.1).add(j.mul(1.35)).add(seed.x).add(go))
        .mul(0.5)
        .add(0.5)
        .toVar();
      const col = ramp(tone.mul(0.5).add(0.2).add(lit.sub(0.4).mul(0.26)))
        .mul(smoothstep(-0.35, 0.95, lit).mul(1.05).add(0.06))
        .mul(mix(float(1), crest.mul(0.6).add(0.4), loose.min(1).mul(0.7)))
        .toVar();
      const spec = max(dot(n, normalize(L.add(vec3(0, 0, 1)))), 0).toVar();
      col.addAssign(c[4].mul(pow(spec, 22)).mul(k.sheen).mul(0.55));
      // The row above lies over this one.
      const above = max(hem(j.add(1), g.x.sub(l2.x.mul(0.05)), 0).sub(g.y), 0).toVar();
      col.mulAssign(float(1).sub(exp(above.div(-0.2)).mul(k.shade).mul(0.72)));
      // A bright hem.
      col.addAssign(
        ramp(tone.mul(0.4).add(0.55))
          .mul(smoothstep(0.035, 0.015, up))
          .mul(lit.mul(0.6).add(0.4))
          .mul(0.5),
      );
      return col;
    });
    const under = Fn(([j]: N[]) => {
      const a = phase(j, g.x).toVar();
      const tone = sin(g.x.mul(1.1).add(j.mul(1.35)).add(seed.x).add(go))
        .mul(0.5)
        .add(0.5);
      const y0 = hem(j, g.x, 0).toVar();
      return ramp(tone.mul(0.4).add(0.1))
        .mul(cos(a).mul(0.25).add(0.4))
        .mul(
          exp(max(y0.sub(g.y), 0).mul(-5))
            .mul(-0.75)
            .add(1),
        );
    });
    const top = floor(g.y).add(1).toVar();
    const out = vec3(0).toVar();
    // From the lowest row that can reach this point up to the one on top.
    for (const back of [2, 1, 0]) {
      const j = top.sub(back).toVar();
      const inFront = smoothstep(aa.negate(), aa, g.y.sub(hem(j, g.x, 0))).toVar(),
        inBack = smoothstep(aa.negate(), aa, g.y.sub(hem(j, g.x, -1.15).add(0.02))).toVar();
      out.assign(mix(out, under(j), inBack));
      out.assign(mix(out, cloth(j), inFront));
    }
    return out;
  },
};
