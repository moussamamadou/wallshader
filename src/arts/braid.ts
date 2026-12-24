import {
  Fn,
  abs,
  cos,
  exp,
  float,
  floor,
  max,
  min,
  mix,
  mod,
  pow,
  select,
  sin,
  smoothstep,
  vec2,
  type N,
} from '../engine/tsl';
import { hash11, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Wide satin straps in a twill weave, two over and two under. Light runs along every strap, one way on the warp and the other on the weft. */
export const braid: ArtDef = {
  id: 'braid',
  name: 'Braid',
  line: 'Light running over and under woven straps',
  loop: 8,
  params: [
    { id: 'count', label: 'Straps', min: 1.3, max: 3.8, value: 2.2, ends: ['Wide', 'Narrow'] },
    { id: 'gap', label: 'Gap', min: 0.02, max: 0.24, value: 0.07, ends: ['Tight', 'Loose'] },
    { id: 'reach', label: 'Light length', min: 0.4, max: 1.5, value: 0.8, ends: ['Long', 'Short'] },
    { id: 'round', label: 'Roundness', min: 0, max: 1.4, value: 0.9, ends: ['Flat', 'Round'] },
    { id: 'thread', label: 'Thread', min: 0, max: 1, value: 0.4, ends: ['Smooth', 'Threaded'] },
    { id: 'shade', label: 'Shadow', min: 0.3, max: 1.2, value: 0.9, ends: ['Light', 'Deep'] },
  ],
  grab: ['reach', 'count'],
  poses: { phone: { x: 0, y: 0, zoom: 1, turn: 0.7 }, desktop: { x: 0, y: 0, zoom: 0.9, turn: 0.55 } },
  presets: [
    { name: 'Citrus', seed: 8, palette: ['#02100e', '#006a5a', '#10c878', '#e0f53a', '#fffde0'], grain: 0.08 },
    { name: 'Carnival', seed: 17, palette: ['#0a0420', '#4b18e0', '#ff2f6e', '#ff9c28', '#fff2cc'], grain: 0.08 },
    {
      name: 'Neon',
      seed: 26,
      palette: ['#03031a', '#1b1fe0', '#00a4ff', '#ff4fc8', '#ffeaf6'],
      params: { count: 1.8 },
      grain: 0.08,
    },
    {
      name: 'Chilli',
      seed: 39,
      palette: ['#120204', '#94061a', '#ff2a1c', '#ff9a1f', '#fff0c4'],
      params: { count: 2.7, reach: 1.05 },
      grain: 0.08,
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    const give = vec2(sin(p.y.mul(1.4).add(th)), cos(p.x.mul(1.2).add(th)))
      .mul(motion)
      .mul(0.035);
    const g = p.add(give).mul(k.count).add(0.3).toVar(),
      i = floor(g).toVar(),
      f = g.sub(i).toVar();
    const turn = mod(i.x.add(i.y), 4).toVar(),
      aa = px.mul(k.count).toVar(),
      half = float(0.5).sub(k.gap.mul(0.5)).toVar();
    const strap = Fn(([across, along, id, way, lift]: N[]) => {
      const x = across.div(half).toVar();
      const own = hash11(abs(id).mul(3.7).add(seed.x).add(way.mul(9))).toVar();
      const run = sin(along.mul(k.reach).add(id.mul(1.9)).add(own.mul(1.4)).sub(way.mul(go)))
        .mul(0.5)
        .add(0.5);
      const v = smoothstep(0.05, 1, run).toVar();
      const roll = pow(max(float(1).sub(x.mul(x)), 0), 0.6);
      const thread = sin(x.mul(22))
        .mul(0.5)
        .add(0.5)
        .mul(k.thread)
        .mul(0.2)
        .mul(smoothstep(0.09, 0.03, aa));
      const col = ramp(v.mul(0.83).add(0.08))
        .mul(v.mul(0.95).add(0.2))
        .mul(float(1).sub(thread))
        .mul(mix(float(1), roll.mul(0.8).add(0.32), k.round.min(1.2)))
        .mul(lift.mul(0.85).add(0.28))
        .toVar();
      const gleam = pow(max(float(1).sub(abs(x.add(0.45)).mul(1.5)), 0), 3);
      return col.add(c[4].mul(gleam).mul(lift).mul(v.add(0.2)).mul(k.round).mul(0.24));
    });
    const wave = (at: N) => cos(turn.add(at).sub(1).mul(1.5708)).mul(0.5);
    const warp = strap(f.x.sub(0.5), g.y, i.x, float(1), wave(f.y).add(0.5)).toVar(),
      weft = strap(f.y.sub(0.5), g.x, i.y, float(-1), float(0.5).sub(wave(f.x))).toVar();
    const inWarp = smoothstep(aa.negate(), aa, half.sub(abs(f.x.sub(0.5)))).toVar(),
      inWeft = smoothstep(aa.negate(), aa, half.sub(abs(f.y.sub(0.5)))).toVar();
    // A strap darkens as it dives, starting from its full light on the line between two squares, so nothing breaks there.
    const dive = (at: N) =>
      float(1).sub(smoothstep(0, k.gap.mul(0.5).add(0.02), min(at, at.oneMinus())).mul(k.shade.mul(0.72)));
    const gap = ramp(float(0.02)).mul(0.4);
    // Contact shadow beside the strap that lies on top.
    const near = (at: N, over: N) => float(1).sub(exp(over.sub(half).max(0).div(-0.05)).mul(0.35).mul(at));
    const onWarp = mix(mix(gap, weft.mul(dive(f.x)).mul(near(k.shade, abs(f.x.sub(0.5)))), inWeft), warp, inWarp),
      onWeft = mix(mix(gap, warp.mul(dive(f.y)).mul(near(k.shade, abs(f.y.sub(0.5)))), inWarp), weft, inWeft);
    return select(turn.lessThan(2), onWarp, onWeft);
  },
};
