import {
  asin,
  clamp,
  cos,
  dot,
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
  sqrt,
  vec2,
  vec3,
  abs,
} from '../engine/tsl';
import { hash11, travel } from '../engine/lib';
import type { ArtDef } from '../engine/types';

/** Thick three-strand ropes side by side. Each one rolls on its own axis, so its strands climb, and the next one is laid the other way. */
export const cord: ArtDef = {
  id: 'cord',
  name: 'Cord',
  line: 'Twisted ropes rolling side by side',
  loop: 8,
  params: [
    { id: 'count', label: 'Ropes', min: 0.9, max: 3.4, value: 1.7, ends: ['Thick', 'Thin'] },
    { id: 'lay', label: 'Twist', min: 0.7, max: 2.2, value: 1.25, ends: ['Loose', 'Tight'] },
    { id: 'yarn', label: 'Yarn', min: 0, max: 1, value: 0.55, ends: ['Smooth', 'Threaded'] },
    { id: 'bend', label: 'Bend', min: 0, max: 1.6, value: 0.8, ends: ['Straight', 'Winding'] },
    { id: 'gloss', label: 'Gloss', min: 0, max: 1.5, value: 0.8, ends: ['Matte', 'Glossy'] },
    { id: 'light', label: 'Light angle', min: -3.14, max: 3.14, value: 2.2 },
  ],
  grab: ['light', 'bend'],
  poses: { phone: { x: 0, y: 0, zoom: 1, turn: 0.42 }, desktop: { x: 0, y: 0, zoom: 0.92, turn: 0.9 } },
  presets: [
    { name: 'Regatta', seed: 4, palette: ['#02031f', '#1622e4', '#009cff', '#3cf2d2', '#fbffe2'], grain: 0.08 },
    { name: 'Candy', seed: 13, palette: ['#1a0230', '#7a10e8', '#ff2482', '#ff9a3c', '#fff0d0'], grain: 0.08 },
    {
      name: 'Mint',
      seed: 22,
      palette: ['#01140f', '#006e54', '#0cd488', '#d8f53a', '#fbffe0'],
      params: { count: 2.3 },
      grain: 0.08,
    },
    {
      name: 'Ember',
      seed: 35,
      palette: ['#120103', '#9a0820', '#ff3014', '#ffae22', '#fff4cc'],
      params: { count: 1.3, lay: 1.45 },
      grain: 0.08,
    },
  ],
  build: ({ p, px, th, motion, seed, k, ramp, c }) => {
    const go = travel(th, motion).toVar();
    // The ropes bend together, so none ever crosses another.
    const lean = p.y.mul(1.25).add(seed.x).toVar();
    const bent = p.x.add(
      sin(lean.add(sin(th).mul(motion).mul(0.35)))
        .mul(0.17)
        .mul(k.bend),
    );
    const g = bent.mul(k.count).add(0.5).toVar(),
      i = floor(g).toVar(),
      f = g.sub(i).mul(2).sub(1).toVar(),
      aa = px.mul(k.count).mul(2).toVar();
    const way = select(mod(i, 2).lessThan(1), 1, -1).toVar(),
      own = hash11(abs(i).mul(3.1).add(seed.y).add(7)).toVar();
    // Three strands pass in one loop, which brings every colour back to its own place.
    const round = asin(clamp(f, -1, 1)).toVar();
    const s = p.y
      .mul(k.count)
      .mul(k.lay)
      .add(way.mul(round).mul(0.52))
      .add(own.mul(3))
      .add(go.mul(way).mul(3 / (2 * Math.PI)))
      .add(300)
      .toVar();
    const strand = floor(s).toVar(),
      u = s.sub(strand).mul(2).sub(1).toVar(),
      which = mod(strand, 3).toVar();
    const full = sqrt(max(float(1).sub(u.mul(u)), 0)).toVar();
    const edge = float(0.84).add(full.mul(0.15)).toVar();
    const along = vec2(way.mul(0.58), 0.81);
    const n = normalize(
      vec3(
        vec2(f.mul(0.95), 0).add(along.mul(u).mul(0.95)),
        full.mul(0.7).add(sqrt(max(float(1).sub(f.mul(f)), 0)).mul(0.65)),
      ),
    ).toVar();
    const l2 = vec2(cos(k.light), sin(k.light));
    const L = normalize(vec3(l2.mul(0.85), 0.75)).toVar();
    const fine = asin(clamp(u, -1, 1))
      .mul(5)
      .add(p.y.mul(k.count).mul(7))
      .sub(way.mul(round).mul(4));
    const yarn = sin(fine.mul(1.7))
      .mul(0.5)
      .add(0.5)
      .mul(k.yarn)
      .mul(smoothstep(0.12, 0.03, aa))
      .toVar();
    const tone = sin(p.y.mul(1.5).add(i.mul(0.9)).add(seed.z).sub(go.mul(way)))
      .mul(0.5)
      .add(0.5)
      .toVar();
    const dye = select(which.lessThan(1), 0.78, select(which.lessThan(2), 0.5, 0.24)).toVar();
    const lit = dot(n, L).toVar();
    const col = ramp(dye.add(tone.sub(0.5).mul(0.3)).add(lit.sub(0.5).mul(0.16)))
      .mul(smoothstep(-0.4, 0.95, lit).mul(1.08).add(0.05))
      .mul(float(1).sub(yarn.mul(0.3)))
      .mul(tone.mul(0.5).add(0.62))
      .toVar();
    const spec = max(dot(n, normalize(L.add(vec3(0, 0, 1)))), 0).toVar();
    col.addAssign(
      mix(c[4], vec3(1), 0.3)
        .mul(pow(spec, 40).mul(0.6).add(pow(spec, 9).mul(0.16)))
        .mul(float(1).sub(yarn.mul(0.6)))
        .mul(k.gloss),
    );
    // Strands press into each other, and the ropes into the dark between them.
    col.mulAssign(smoothstep(0, 0.42, full).mul(0.9).add(0.1));
    col.mulAssign(
      smoothstep(0, 0.3, edge.sub(abs(f)))
        .mul(0.75)
        .add(0.25),
    );
    return mix(ramp(float(0.02)).mul(0.3), col, smoothstep(aa.negate(), aa, edge.sub(abs(f))));
  },
};
