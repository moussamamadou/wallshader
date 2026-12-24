import {
  Break,
  If,
  Loop,
  abs,
  dot,
  exp,
  float,
  floor,
  length,
  max,
  mix,
  mod,
  normalize,
  pow,
  sin,
  smoothstep,
  sqrt,
  vec2,
  vec3,
  cos,
  type N,
} from '../engine/tsl';
import { hash21, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Round columns packed together and seen from above. Waves pass under them, so each one is pushed up into the light and sinks again. */
export const rise: ArtDef = {
  id: 'rise',
  name: 'Rise',
  line: 'Round columns rising and sinking in waves',
  loop: 8,
  params: [
    { id: 'count', label: 'Columns', min: 1.6, max: 4.6, value: 2.1, ends: ['Wide', 'Narrow'] },
    { id: 'high', label: 'Height', min: 0.3, max: 1.8, value: 1.45, ends: ['Low', 'Tall'] },
    { id: 'wave', label: 'Wave', min: 0.3, max: 1.6, value: 0.85, ends: ['Long', 'Short'] },
    { id: 'loose', label: 'Scatter', min: 0, max: 1.6, value: 0.5, ends: ['Even', 'Scattered'] },
    { id: 'gloss', label: 'Gloss', min: 0, max: 1.5, value: 0.8, ends: ['Matte', 'Glossy'] },
    { id: 'light', label: 'Light angle', min: 0.3, max: 2.84, value: 2.3 },
  ],
  grab: ['light', 'high'],
  poses: { phone: { x: 0, y: 0, zoom: 1, turn: 0.16 }, desktop: { x: 0, y: 0, zoom: 0.9, turn: 0.16 } },
  presets: [
    { name: 'Sunset', seed: 7, palette: ['#0e0326', '#4a10d8', '#ff2470', '#ff8f28', '#fff0c8'], grain: 0.08 },
    { name: 'Lagoon', seed: 14, palette: ['#011028', '#0046d8', '#00b0f4', '#3cf5b4', '#f6ffdc'], grain: 0.08 },
    {
      name: 'Signal',
      seed: 25,
      palette: ['#140206', '#a00a24', '#ff2c1c', '#ffa41e', '#fff3cc'],
      params: { count: 1.7 },
      grain: 0.08,
    },
    {
      name: 'Acid',
      seed: 33,
      palette: ['#03120c', '#00704c', '#14cc58', '#dcf72a', '#fdffe0'],
      params: { count: 2.8 },
      grain: 0.08,
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    const R = 0.485,
      TILT = 0.52,
      ROW = 0.866 * TILT,
      CAP = R * TILT;
    const g = p.mul(k.count).add(vec2(0.37, 0.2)).toVar(),
      aa = px.mul(k.count).toVar();
    const first = floor(g.y.sub(k.high).sub(CAP).div(ROW)).toVar();
    const l2 = vec2(cos(k.light), sin(k.light)).toVar();
    const lamp = normalize(vec3(l2.x.mul(0.9), 0.25, 0.75)).toVar();
    const sum = vec3(0).toVar(),
      left = float(1).toVar();
    // Nearest row first. A row can only hide what stands behind it, so the search ends as soon as nothing shows through.
    Loop(8, ({ i }: { i: N }) => {
      const row = first.add(float(i)).toVar(),
        shift = mod(row, 2).mul(0.5).toVar();
      const col = floor(g.x.sub(shift)).toVar(),
        cx = col.add(shift).add(0.5).toVar(),
        cy = row.mul(ROW).toVar();
      const rnd = hash21(vec2(col, row).add(seed.xy).add(200)).toVar();
      const at = cx.mul(0.75).add(row.mul(0.5)).mul(k.wave).toVar();
      const swell = sin(at.sub(go).add(rnd.sub(0.5).mul(k.loose).mul(2)))
        .mul(0.62)
        .add(sin(cx.mul(-0.62).add(row.mul(0.33)).mul(k.wave).sub(go).add(seed.z)).mul(0.38))
        .mul(0.5)
        .add(0.5)
        .toVar();
      const x = g.x.sub(cx).div(R).toVar(),
        round = sqrt(max(float(1).sub(x.mul(x)), 0)).toVar();
      const dy = g.y.sub(cy).sub(swell.mul(k.high)).toVar(),
        brim = round.mul(CAP).toVar();
      const cover = smoothstep(aa.negate(), aa, float(1).sub(abs(x)).mul(R))
        .mul(smoothstep(aa.negate(), aa, brim.sub(dy)))
        .toVar();
      If(cover.greaterThan(0.001), () => {
        const deep = max(dy.add(brim).negate(), 0).toVar();
        const tone = swell.mul(0.78).add(0.06).add(rnd.sub(0.5).mul(0.14)).toVar();
        // The side: a cylinder that loses the light as it goes down between its neighbours.
        const n = vec3(x, 0, round).toVar(),
          lit = dot(n, lamp).toVar();
        const spec = max(dot(n, normalize(lamp.add(vec3(0, 0, 1)))), 0).toVar();
        const side = ramp(tone.sub(0.1).add(lit.mul(0.1)))
          .mul(smoothstep(-0.35, 1, lit).mul(0.85).add(0.05))
          .add(c[4].mul(pow(spec, 40)).mul(k.gloss).mul(0.35))
          .mul(exp(deep.mul(-1.35)))
          .add(
            ramp(tone.mul(0.6))
              .mul(pow(abs(x), 3))
              .mul(0.16)
              .mul(exp(deep.mul(-0.8))),
          )
          .toVar();
        // The top: a shallow dish with a rounded rim.
        const d = vec2(x, dy.div(CAP)).toVar(),
          ring = length(d).toVar();
        const slant = dot(d, l2).toVar();
        const rim = smoothstep(0.8, 0.9, ring).toVar();
        const top = ramp(tone.add(0.1).sub(slant.mul(0.1)))
          .mul(float(0.86).sub(slant.mul(0.3)).mul(swell.mul(0.85).add(0.25)))
          .toVar();
        top.addAssign(
          ramp(tone.add(0.24))
            .mul(rim)
            .mul(smoothstep(-0.5, 1, slant))
            .mul(k.gloss.mul(0.7).add(0.3)),
        );
        top.mulAssign(float(1).sub(smoothstep(0.7, 0.86, ring).mul(rim.oneMinus()).mul(0.3)));
        const onTop = smoothstep(aa.negate(), aa, dy.add(brim));
        sum.addAssign(mix(side, top, onTop).mul(cover).mul(left));
        left.mulAssign(cover.oneMinus());
      });
      If(left.lessThan(0.004), () => {
        Break();
      });
    });
    return sum.add(ramp(float(0.03)).mul(left).mul(0.4));
  },
};
