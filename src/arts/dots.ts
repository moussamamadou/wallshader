import {
  Loop,
  clamp,
  float,
  floor,
  length,
  max,
  mix,
  normalize,
  dot,
  cos,
  sin,
  pow,
  smoothstep,
  vec2,
  vec3,
  type N,
} from '../engine/tsl';
import { noise, rot2, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** A halftone screen blown up until each dot is an object. A slow field swells and shrinks them, and gives each its colour. */
export const dots: ArtDef = {
  id: 'dots',
  name: 'Dots',
  line: 'A halftone, seen from very close',
  loop: 14,
  params: [
    { id: 'count', label: 'Dots', min: 2, max: 10, value: 4.4, ends: ['Large', 'Small'] },
    { id: 'size', label: 'Size', min: 0.4, max: 1.4, value: 0.95 },
    { id: 'swell', label: 'Contrast', min: 0, max: 1.5, value: 1, ends: ['Even', 'Varied'] },
    { id: 'spread', label: 'Pattern', min: 0.4, max: 2, value: 0.9, ends: ['Broad', 'Tight'] },
    { id: 'round', label: 'Relief', min: 0, max: 1.2, value: 0.6, ends: ['Print', 'Beads'] },
    { id: 'angle', label: 'Screen angle', min: -0.8, max: 0.8, value: 0.42 },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'size'],
  poses: { phone: { x: 0, y: 0, zoom: 1 }, desktop: { x: 0, y: 0, zoom: 1 } },
  presets: [
    { name: 'Press', seed: 6, palette: ['#17103f', '#4b2be0', '#ff4d5e', '#ffa14a', '#ffeecb'] },
    {
      name: 'Acid',
      seed: 13,
      palette: ['#050807', '#0c3b22', '#1fbf4f', '#c6f52e', '#fbffd0'],
      params: { round: 0.15 },
    },
    {
      name: 'Pool',
      seed: 22,
      palette: ['#04263f', '#0a6f9e', '#22c0c9', '#a5ecd0', '#fffbe0'],
      params: { count: 3.4, round: 0.9 },
    },
    {
      name: 'Arcade',
      seed: 34,
      palette: ['#2a0550', '#8a12d9', '#ff2e93', '#ffb000', '#fff4c9'],
      params: { count: 5.4 },
    },
  ],
  build: ({ p, px, th, orbit, motion, seed, k, ramp, c }) => {
    const n = k.count.toVar(),
      go = travel(th, motion).toVar();
    const g = rot2(p, k.angle).mul(n).toVar(),
      id = floor(g).toVar();
    const L = normalize(vec3(cos(k.light), sin(k.light), 0.8)).toVar();
    const aa = px.mul(n).toVar();
    const col = ramp(
      noise(vec3(p.mul(0.45).add(seed.zx), orbit.x.mul(0.25)))
        .mul(0.12)
        .add(0.1),
    ).toVar();
    // Shadows of all the dots first, then the dots, so none is shaded by a neighbour drawn later.
    const field = (at: N) => {
      const w = at.div(n).toVar();
      const v = noise(vec3(w.mul(k.spread).add(seed.xy), seed.z.add(orbit.y.mul(0.35))))
        .mul(0.75)
        .add(sin(w.x.mul(1.5).add(w.y.mul(1.1)).mul(k.spread).sub(go)).mul(0.24));
      return clamp(v.mul(k.swell).mul(0.8).add(0.5), 0.02, 1);
    };
    const shade = float(0).toVar();
    const each = (draw: (at: N, v: N, r: N) => void) =>
      Loop(9, ({ i }: N) => {
        const at = id
          .add(vec2(float(i).mod(3), floor(float(i).div(3))))
          .sub(0.5)
          .toVar();
        const v = field(at).toVar();
        const r = v.mul(0.44).add(0.07).mul(k.size).toVar();
        draw(at, v, r);
      });
    each((at, _, r) =>
      shade.assign(max(shade, smoothstep(0.16, -0.1, length(g.sub(at).add(L.xy.mul(r).mul(0.32))).sub(r)))),
    );
    col.mulAssign(float(1).sub(shade.mul(0.55).mul(k.round.min(1))));
    each((at, v, r) => {
      const q = g.sub(at).div(r).toVar(),
        d = length(q).toVar(),
        w = aa.div(r);
      const nn = normalize(vec3(q.mul(k.round).mul(0.85), 1)).toVar();
      const lit = clamp(dot(nn, L).div(L.z), 0, 1.5);
      const body = ramp(v.mul(0.66).add(0.3))
        .mul(mix(float(1), lit.mul(0.6).add(0.42), k.round.min(1)))
        .toVar();
      body.addAssign(
        c[4]
          .mul(pow(max(dot(nn, normalize(L.add(vec3(0, 0, 1)))), 0), 60))
          .mul(k.round)
          .mul(0.4),
      );
      col.assign(mix(col, body, smoothstep(w.add(1), float(1).sub(w), d)));
    });
    return col;
  },
};
