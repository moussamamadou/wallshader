import {
  Fn,
  abs,
  clamp,
  cos,
  exp,
  float,
  floor,
  length,
  max,
  min,
  mix,
  sin,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { hash21, noise, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** A wall of two-sided tiles. A slow wave crosses it and turns each one over, so the picture is always half way to another. */
export const flip: ArtDef = {
  id: 'flip',
  name: 'Flip',
  line: 'A wall of tiles, turning over',
  loop: 18,
  params: [
    { id: 'count', label: 'Tiles', min: 1.6, max: 8, value: 3.6, ends: ['Large', 'Small'] },
    { id: 'spread', label: 'Wave', min: 0.3, max: 2, value: 1, ends: ['Together', 'Scattered'] },
    { id: 'round', label: 'Corners', min: 0, max: 1, value: 0.22, ends: ['Square', 'Round'] },
    { id: 'gap', label: 'Gap', min: 0, max: 0.3, value: 0.05 },
    { id: 'gloss', label: 'Gloss', min: 0, max: 1.4, value: 0.8, ends: ['Matte', 'Lacquer'] },
    { id: 'angle', label: 'Angle', min: -3.14, max: 3.14, value: 0.6 },
  ],
  grab: ['angle', 'spread'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 0.9 } },
  presets: [
    { name: 'Arcade', seed: 8, palette: ['#07031c', '#3a12e0', '#ff1f7a', '#ff9a1f', '#fff0c4'] },
    {
      name: 'Signal',
      seed: 17,
      palette: ['#0a0203', '#a3081f', '#ff3418', '#ffb01f', '#fff4d8'],
      params: { count: 2.6, round: 1 },
    },
    {
      name: 'Lagoon',
      seed: 25,
      palette: ['#010a1c', '#0040d8', '#00b8ff', '#3dffb0', '#f8ffd0'],
      params: { angle: 0, count: 4.4 },
    },
    {
      name: 'Acid',
      seed: 36,
      palette: ['#03060a', '#4a12c8', '#12c46b', '#d4ff1f', '#fbffd8'],
      params: { angle: -0.35, round: 0.5 },
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp }) => {
    const u = rot2(p, k.angle.negate()).mul(k.count).toVar();
    const cell = floor(u).toVar(),
      f = u.sub(cell).sub(0.5).toVar();
    const mid = cell.add(0.5).div(k.count).toVar();
    const h = hash21(cell.add(seed.xy.floor()).add(100)).toVar();
    const field = Fn(([q]: N[]) =>
      sin(
        q.x
          .mul(1.35)
          .add(seed.x)
          .add(sin(q.y.mul(1.1).add(seed.y)).mul(0.9)),
      )
        .add(
          sin(
            q.y
              .mul(1.55)
              .add(seed.z)
              .add(sin(q.x.mul(0.9).add(seed.x)).mul(1.1)),
          ),
        )
        .mul(0.5),
    );
    const a0 = travel(th, motion).add(field(mid).mul(3.1).mul(k.spread)).add(h.sub(0.5).mul(0.5).mul(k.spread)).toVar();
    // Each tile rests on its face or its back for a while, then goes over quickly.
    const a = a0.sub(sin(a0.mul(2)).mul(0.42)).toVar();
    const ca = cos(a).toVar(),
      sa = sin(a).toVar();
    // Turning about its own upright axis with a little perspective: the near edge grows, the far one shrinks.
    const wide = max(abs(ca), 0.004).toVar();
    const depth = f.x.div(wide).mul(sa).mul(ca.greaterThan(0).select(1, -1)).mul(0.42).toVar();
    const l = vec2(f.x.div(wide), f.y.mul(depth.add(1))).toVar();
    const half = float(0.5).sub(k.gap).toVar(),
      r = k.round.mul(half).toVar();
    const box = (q: N) => {
      const d = abs(q).sub(half).add(r);
      return length(max(d, 0))
        .add(min(max(d.x, d.y), 0))
        .sub(r);
    };
    const d = box(l)
      .mul(mix(wide, float(1), smoothstep(half.sub(0.02), half, abs(l.y))))
      .toVar();
    const w = px.mul(k.count).toVar();
    const on = smoothstep(w.mul(0.75), w.mul(-0.75), d).toVar();
    // Two unrelated gradients, one on each side.
    const at = mid.add(rot2(l, float(0)).div(k.count).mul(0.8)).toVar();
    const front = sin(at.x.mul(1.1).add(at.y.mul(0.7)).add(seed.y))
      .mul(0.5)
      .add(0.5);
    const back = sin(at.y.mul(1.3).sub(at.x.mul(0.6)).add(seed.z))
      .mul(0.5)
      .add(0.5);
    const face = smoothstep(-0.02, 0.02, ca).toVar();
    const tone = mix(back.mul(0.4).add(0.02), front.mul(0.42).add(0.4), face).add(h.sub(0.5).mul(0.1)).toVar();
    const lit = sa.mul(ca.greaterThan(0).select(1, -1)).toVar();
    const col = ramp(clamp(tone.add(l.y.mul(0.1)), 0, 1)).toVar();
    col.mulAssign(
      lit
        .mul(0.6)
        .add(1)
        .mul(mix(float(0.55), float(1), wide)),
    );
    // One long window reflected in the lacquer slides across a tile as it goes over.
    const slide = l.x.mul(0.9).add(l.y.mul(0.5)).add(lit.mul(2.2)).sub(0.75).toVar();
    col.addAssign(
      ramp(float(0.93))
        .mul(exp(slide.mul(slide).mul(-14)))
        .mul(0.55)
        .mul(k.gloss),
    );
    const rim = exp(d.negate().max(0).div(0.018).negate()).mul(smoothstep(-0.4, 0.6, l.y.sub(l.x)));
    col.addAssign(ramp(tone.add(0.25)).mul(rim).mul(0.5).mul(k.gloss));
    // Behind the tiles: near black, a little lit by whatever is turning above it. It dies out before the next tile's begins.
    const under = ramp(float(0.03))
      .mul(0.5)
      .add(
        ramp(tone)
          .mul(exp(max(d, 0).mul(-9)))
          .mul(
            clamp(
              float(0.5)
                .sub(max(abs(f.x), abs(f.y)))
                .mul(16),
              0,
              1,
            ),
          )
          .mul(0.16),
      );
    return mix(under, col, on).mul(
      noise(vec3(u.mul(0.35), seed.x))
        .mul(0.08)
        .add(1),
    );
  },
};
